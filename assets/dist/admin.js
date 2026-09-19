(function () {
    'use strict';

    const config = window.ppmConfig || {};
    const DRAFT_SAVE_DELAY = 1500;
    const statusLabels = {
        matched: 'Eşleşti', unmatched: 'Eşleşmedi', invalid: 'Geçersiz', duplicate: 'Yinelenen SKU',
        review: 'İnceleme Gerekli', unsupported: 'Desteklenmiyor', changed: 'Değişti', unchanged: 'Değişmedi', live_unmatched: 'Dosyada Yok',
    };
    let previewTimer;
    let readOnly = false;
    let comparisonReady = false;
    const savedRows = new WeakMap();
    const saleValues = new WeakMap();
    const regularValues = new WeakMap();
    let priceDigits = 0;
    const brandLabels = { matched: 'Marka eşleşiyor', different: 'Marka farklı', empty: 'Marka boş', none: 'Ürün bulunamadı' };
    const saves = new Map();
    const saveTimers = new Map();
    const failedRows = new Set();
    const saveBatch = new Set();
    let saveProgressTimer;
    let saveDialog;
    let activeSaveRequests = 0;
    const saveWaiters = [];
    let pricePhase = 'idle';
    let priceDialog;
    let applyUncertain = false;

    function closeSaveProgress() {
        clearTimeout(saveProgressTimer);
        if (saveDialog?.open) saveDialog.close();
        if (!saves.size && !saveTimers.size && !failedRows.size) saveBatch.clear();
    }

    function showPriceProgress(message) {
        if (!priceDialog) {
            priceDialog = document.createElement('dialog'); priceDialog.className = 'ppm-save-dialog';
            priceDialog.setAttribute('aria-label', 'Fiyat güncelleme işlemi');
            priceDialog.innerHTML = '<span class="spinner is-active"></span><h2></h2><p role="status" aria-live="polite"></p><progress aria-label="İşlem devam ediyor"></progress>';
            priceDialog.addEventListener('cancel', event => event.preventDefault());
            document.body.appendChild(priceDialog);
        }
        priceDialog.querySelector('h2').textContent = pricePhase === 'preparing' ? 'Fiyat güncellemesi hazırlanıyor' : 'Ürün fiyatları güncelleniyor';
        priceDialog.querySelector('p').textContent = message;
        if (!priceDialog.open) priceDialog.showModal();
    }

    async function withSaveSlot(callback) {
        if (activeSaveRequests >= 4) await new Promise(resolve => saveWaiters.push(resolve));
        else activeSaveRequests++;
        try { return await callback(); }
        finally {
            const next = saveWaiters.shift();
            if (next) next(); else activeSaveRequests--;
        }
    }

    function scheduleSaveProgress() {
        clearTimeout(saveProgressTimer);
        saveProgressTimer = setTimeout(renderSaveProgress, 0);
    }

    function renderSaveProgress() {
        if (pricePhase !== 'idle' || !isDraftEditor() || !saveBatch.size || typeof document.createElement !== 'function') return;
        if (!saveDialog) {
            saveDialog = document.createElement('dialog'); saveDialog.className = 'ppm-save-dialog';
            saveDialog.setAttribute('aria-labelledby','ppm-save-title');
            saveDialog.innerHTML = '<span class="spinner is-active"></span><h2 id="ppm-save-title">Taslak kaydediliyor</h2><p class="ppm-save-count" role="status" aria-live="polite"></p><progress max="1" value="0" aria-label="Kaydedilen satırlar"></progress><p class="ppm-save-explanation"></p><div class="ppm-save-recovery" hidden><button type="button" class="button button-primary" data-retry>Başarısız Kayıtları Tekrar Dene</button> <button type="button" class="button" data-back>Düzenlemeye Dön</button></div>';
            saveDialog.addEventListener('cancel', event => event.preventDefault());
            saveDialog.querySelector('[data-retry]').onclick = () => { for (const row of failedRows) saveRow(row); };
            saveDialog.querySelector('[data-back]').onclick = () => saveDialog.close();
            document.body.appendChild(saveDialog);
        }
        const pending = [...saveBatch].filter(row => saves.has(row) || saveTimers.has(row)).length;
        const failed = [...saveBatch].filter(row => failedRows.has(row) && !saves.has(row)).length;
        const completed = saveBatch.size - pending - failed;
        saveDialog.querySelector('h2').textContent = pending ? 'Taslak kaydediliyor' : failed ? 'Bazı kayıtlar tamamlanamadı' : 'Taslak kaydedildi';
        saveDialog.querySelector('.spinner').hidden = !pending;
        saveDialog.querySelector('.ppm-save-count').textContent = `${completed.toLocaleString('tr-TR')} / ${saveBatch.size.toLocaleString('tr-TR')} satır kaydedildi${failed ? ` · ${failed} başarısız` : ''}`;
        const progress = saveDialog.querySelector('progress'); progress.max = saveBatch.size; progress.value = completed;
        saveDialog.querySelector('.ppm-save-explanation').textContent = pending ? 'Seçimleriniz ve taslak fiyatlarınız kaydediliyor. Kayıt bitene kadar lütfen bu sayfada kalın. Bu işlem ürün fiyatlarını uygulamaz.' : failed ? 'Kaydedilmeyen değişiklikler var. Sayfadan ayrılmadan önce tekrar deneyin.' : 'Taslak kaydedildi. Ürün fiyatları uygulanmadı. Devam edebilirsiniz.';
        saveDialog.querySelector('.ppm-save-recovery').hidden = pending > 0 || !failed;
        if (!saveDialog.open) saveDialog.showModal();
        if (!pending && !failed) {
            saveProgressTimer = setTimeout(() => {
                if (saves.size || saveTimers.size || failedRows.size) return;
                saveDialog.close(); saveBatch.clear();
            }, 600);
        }
    }

    function isDraftEditor() {
        return Boolean(comparisonReady && config.sessionId && !readOnly && document.getElementById('ppm-comparison-app'));
    }

    function rowPayload(row) {
        const input = row.querySelector('.ppm-sale');
        const raw = saleValues.has(input) ? saleValues.get(input) : input.value;
        const payload = { proposed_sale: raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw };
        const manual = row.dataset.status === 'live_unmatched' ? row.querySelector('.ppm-manual-entry') : null;
        if (manual) { const regular=row.querySelector('.ppm-regular'); payload.manual_entry = manual.checked; payload.proposed_regular = regularValues.has(regular) ? regularValues.get(regular) : regular.value; }
        return JSON.stringify(payload);
    }

    function busy(message, counts = undefined, progressValue = null) {
        let overlay = document.getElementById('ppm-busy');
        if (!overlay) {
            overlay = document.createElement('div'); overlay.id = 'ppm-busy'; overlay.className = 'ppm-modal';
            overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-label', 'İşlem devam ediyor');
            overlay.innerHTML = '<div class="ppm-modal__panel" role="status"><span class="spinner is-active"></span><p></p><div class="ppm-import-counts" hidden></div><progress max="100" aria-label="İşlem ilerlemesi"></progress><span class="ppm-progress-label" aria-hidden="true"></span><small>Lütfen işlem tamamlanana kadar bekleyin.</small></div>';
            document.body.appendChild(overlay);
        }
        overlay.hidden = !message;
        overlay.querySelector('p').textContent = message || '';
        const details = overlay.querySelector('.ppm-import-counts');
        if (!message) { details.hidden = true; details.innerHTML = ''; }
        else if (counts !== undefined) { details.hidden = !counts; details.innerHTML = counts ? importCountsHtml(counts) : ''; }
        const progress = overlay.querySelector('progress');
        const progressLabel = overlay.querySelector('.ppm-progress-label');
        if (Number.isFinite(progressValue)) {
            progress.value = Math.max(0, Math.min(100, progressValue));
            progressLabel.textContent = `%${Math.round(progress.value)}`;
        } else {
            progress.removeAttribute('value');
            progressLabel.textContent = 'İşlem devam ediyor';
        }
    }

    function importCountsHtml(counts) {
        const number = value => Number.isInteger(value) && value >= 0 ? value.toLocaleString('tr-TR') : (counts.failed ? 'Alınamadı' : 'Hesaplanıyor…');
        if (counts.session) {
            return `<dl><div><dt>Marka</dt><dd>${escapeHtml(String(counts.manufacturer).toUpperCase())}</dd></div><div><dt>Oturumdaki toplam satır</dt><dd>${number(counts.file)}</dd></div><div><dt>Tam eşleşme</dt><dd>${number(counts.matched)}</dd></div><div><dt>Sitedekiler dosyada yok</dt><dd>${number(counts.liveMissing)}</dd></div><div><dt>Dosyadakiler sitede yok</dt><dd>${number(counts.sourceMissing)}</dd></div></dl>`;
        }
        return `<dl><div><dt>Web sitesindeki toplam ürün</dt><dd>${number(counts.total)}</dd></div><div><dt>Seçili marka: ${escapeHtml(String(counts.manufacturer).toUpperCase())}</dt><dd>${number(counts.brand)}</dd></div><div><dt>Yüklenen dosyadaki ürün satırı</dt><dd>${number(counts.file)}</dd></div></dl><small>Site sayıları taslak ve gizli ürünleri içerir; çöp kutusu ve varyasyonlar hariçtir. Dosyada aynı kodun tekrarları ayrı satır sayılır.</small>`;
    }

    function notice(message, type = 'info') {
        const host = document.getElementById('ppm-notices');
        if (!host) return;
        host.innerHTML = '';
        const item = document.createElement('div');
        item.className = `notice notice-${type} is-dismissible`;
        const paragraph = document.createElement('p');
        paragraph.textContent = message;
        item.appendChild(paragraph);
        host.appendChild(item);
    }

    function apiUrl(path) {
        const queryIndex = path.indexOf('?');
        const route = queryIndex < 0 ? path : path.slice(0, queryIndex);
        const url = config.restUrl + route;
        return queryIndex < 0 ? url : url + (url.includes('?') ? '&' : '?') + path.slice(queryIndex + 1);
    }

    async function api(path, options = {}) {
        const response = await fetch(apiUrl(path), {
            ...options,
            headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': config.nonce, ...(options.headers || {}) },
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.success) throw new Error(payload.message || 'İşlem tamamlanamadı.');
        return payload.data;
    }

    function normalizeLabel(value) {
        return String(value ?? '').trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
    }

    function parseLocaleNumber(value) {
        if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
        let text = String(value ?? '').trim().replace(/\s/g, '');
        if (!text || /ücretsiz|bedelsiz|free/i.test(text)) return null;
        if (text.includes(',') && text.includes('.')) {
            text = text.lastIndexOf(',') > text.lastIndexOf('.') ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
        } else if (text.includes(',')) {
            text = text.replace(/\./g, '').replace(',', '.');
        }
        text = text.replace(/[^0-9.+-]/g, '');
        const number = Number(text);
        return Number.isFinite(number) && number >= 0 ? number : null;
    }

    function parseCsv(text) {
        const rows = []; let row = []; let cell = ''; let quoted = false;
        for (let index = 0; index < text.length; index++) {
            const char = text[index];
            if (char === '"') {
                if (quoted && text[index + 1] === '"') { cell += '"'; index++; } else quoted = !quoted;
            } else if (char === ',' && !quoted) { row.push(cell); cell = ''; }
            else if ((char === '\n' || char === '\r') && !quoted) {
                if (char === '\r' && text[index + 1] === '\n') index++;
                row.push(cell); rows.push(row); row = []; cell = '';
            } else cell += char;
        }
        if (cell || row.length) { row.push(cell); rows.push(row); }
        return rows;
    }

    function extractTabularRows(detected) {
        const { profile, sheet, headerIndex, columns } = detected;
        const skuIndex = columns.sku; const nameIndex = columns.name;
        const priceIndex = columns.price; const currencyIndex = columns.currency;
        const output = [];
        for (let index = headerIndex + 1; index < sheet.rows.length; index++) {
            const source = sheet.rows[index]; const sku = String(source[skuIndex] ?? '').trim();
            if (!sku) continue;
            if (normalizeLabel(sku) === normalizeLabel(sheet.rows[headerIndex][skuIndex]) && normalizeLabel(source[priceIndex]) === normalizeLabel(sheet.rows[headerIndex][priceIndex])) continue;
            output.push({
                source_row: index + 1, sku, name: nameIndex >= 0 ? String(source[nameIndex] ?? '').trim() : '',
                price: parseLocaleNumber(source[priceIndex]),
                currency: currencyIndex >= 0 ? normalizeCurrency(source[currencyIndex], profile.default_currency) : profile.default_currency,
            });
        }
        return output;
    }

    function normalizeCurrency(value, fallback = 'TRY') {
        const text = String(value ?? '').toLocaleUpperCase('tr-TR').trim();
        if (/EUR|€/.test(text)) return 'EUR'; if (/USD|\$/.test(text)) return 'USD'; if (/TRY|TL|₺/.test(text)) return 'TRY';
        return fallback || text;
    }

    async function readFile(file, manufacturer) {
        const extension = file.name.split('.').pop().toLowerCase();
        if (!['xlsx', 'xls', 'csv', 'pdf'].includes(extension)) throw new Error('Desteklenmeyen dosya türü.');
        if (file.size > 75 * 1024 * 1024) throw new Error('Dosya 75 MB sınırını aşıyor.');
        const profiles = config.profiles || [];
        let detected; let rows; let declared;
        if (extension === 'pdf') {
            if (!config.pdfJsUrl || !window.PPMPdfParser) throw new Error('PDF okuyucu yüklenemedi. Sayfayı yenileyip tekrar deneyin.');
            const pdfjs = await import(config.pdfJsUrl);
            const parsed = await window.PPMPdfParser.parse(file, pdfjs, profiles, (stage,current,total) => {
                if (typeof stage === 'number') busy(`PDF metni okunuyor: ${stage.toLocaleString('tr-TR')} / ${current.toLocaleString('tr-TR')} sayfa…`, undefined, Math.min(40, 10 + (stage / current) * 30));
                else if (stage === 'ocr') busy(`OCR ile tablo okunuyor: ${current.toLocaleString('tr-TR')} / ${total.toLocaleString('tr-TR')} sayfa…`, undefined, 40 + (current / total) * 20);
                else if (stage === 'region') busy('OCR bölümleri hazırlanıyor…', undefined, 50);
                else if (stage === 'detect') busy(`Dosyanın marka ve tablo yapısı tanınıyor: %${Math.round(current * 100)}…`, undefined, 40 + current * 10);
                else if (stage === 'recognize') {
                    const section = Math.min(total, Math.max(1, Math.ceil(current)));
                    const ratio = total ? current / total : 0;
                    busy(`OCR analizi: ${section.toLocaleString('tr-TR')} / ${total.toLocaleString('tr-TR')}. bölüm çözümleniyor…`, undefined, 50 + ratio * 35);
                }
            });
            detected = {profile:parsed.profile}; rows = parsed.rows; declared = [parsed.profile.manufacturer];
        } else {
            let sheets;
            if (extension === 'csv') sheets = [{ name: 'CSV', rows: parseCsv(await file.text()) }];
            else {
            const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
            sheets = workbook.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, raw: true, defval: '' }) }));
            }
            const matches = PPMProfileDetector.findMatches(sheets, profiles, null, extension);
            if (!matches.length) throw new Error('Dosya hiçbir desteklenen marka şablonuyla uyuşmadı. Marka veya şablon belirlenemedi; ürün eşleştirmesi başlatılmadı.');
            if (matches.length !== 1) throw new Error(`Birden fazla uyumlu tablo veya marka şablonu bulundu (${[...new Set(matches.map(match => match.profile.manufacturer.toUpperCase()))].join(', ')}). Güvenli seçim yapılamadı. Tek markaya ait tek fiyat tablosu içeren dosya yükleyin.`);
            detected = matches[0];
            rows = extractTabularRows(detected);
            declared = PPMProfileDetector.textBrands(detected, [...new Set(profiles.map(profile => profile.manufacturer))]);
        }
        if (!rows.length) throw new Error('Dosyada işlenebilir ürün satırı bulunamadı.');
        busy('Ürün kodları seçili marka kataloğunda doğrulanıyor…');
        const resolved = await api('catalog-resolve-skus', {method:'POST', body:JSON.stringify({manufacturer:detected.profile.manufacturer, skus:rows.map(row => row.sku)})});
        rows = rows.map(row => {
            const match = resolved[row.sku];
            if (!match || !match.sku || match.sku === row.sku) return row;
            if (detected.profile.parser !== 'pdf-ocr') return {...row, sku:match.sku};
            return {...row, original_sku:row.sku, sku:match.sku, ocr_note:match.method === 'format' ? 'SKU yazımı katalogdaki biçime getirildi.' : 'OCR karakteri, seçili marka kataloğundaki tek adayla düzeltildi.'};
        });
        busy('Dosyanın marka bilgisi ve örnek ürün kodları kontrol ediliyor…');
        const evidence = await api('brand-evidence', {method:'POST', body:JSON.stringify({skus:PPMProfileDetector.sampleSkus(rows)})});
        const assessment = PPMProfileDetector.assess(detected.profile.manufacturer, declared, evidence);
        if (assessment.blocked) throw new Error(assessment.reason);
        const different = detected.profile.manufacturer !== manufacturer;
        // Missing catalog evidence is not a brand mismatch. Only changing the user's brand needs consent.
        if (different) {
            busy(null);
            const summary = assessment.strong
                    ? `${manufacturer.toUpperCase()} seçtiniz. Dosya ${detected.profile.manufacturer.toUpperCase()} şablonuyla uyumlu görünüyor. Bu marka ile devam edilsin mi?`
                    : `${manufacturer.toUpperCase()} seçtiniz. Dosyanın tablo yapısı ${detected.profile.manufacturer.toUpperCase()} şablonuyla uyumlu, ancak marka bilgisi ve örnek ürün kodları bunu yeterince doğrulamadı. Bu bir kesin marka tespiti değildir. Dosyanın bu markaya ait olduğunu doğrulayıp devam etmek ister misiniz?`;
            const detail = `Dosyada açık marka bilgisi: ${declared.length ? declared.map(brand => brand.toUpperCase()).join(', ') : 'Bulunamadı'}. Kontrol edilen ${evidence.sampled} farklı ürün kodundan ${assessment.count} tanesi bu markayla eşleşti; ${evidence.unknown} kod bulunamadı veya marka bilgisi boş. Bu örnek kontrol tüm dosyanın doğruluğunu garanti etmez. Mevcut eşleştirme yöntemi korunur; bu onay fiyat uygulamaz.`;
            if (!await confirmFileBrand(summary, detail, detected.profile.manufacturer, !assessment.strong)) throw new Error('Analiz iptal edildi. Marka değiştirilmedi ve taslak oluşturulmadı.');
        }
        return { profile: detected.profile, rows };
    }

    function confirmFileBrand(summary, detail, manufacturer, needsVerification = false) {
        return new Promise(resolve => {
            const dialog = document.createElement('dialog'); dialog.className = 'ppm-brand-dialog';
            dialog.setAttribute('aria-labelledby', 'ppm-brand-dialog-title');
            dialog.innerHTML = '<h2 id="ppm-brand-dialog-title">Dosya markasını doğrulayın</h2><p class="ppm-brand-summary"></p><p class="ppm-brand-detail"></p><div class="ppm-modal__actions"><button type="button" class="button" data-cancel>Vazgeç</button> <button type="button" class="button button-primary" data-continue></button></div>';
            dialog.querySelector('.ppm-brand-summary').textContent = summary;
            dialog.querySelector('.ppm-brand-detail').textContent = detail;
            dialog.querySelector('[data-continue]').textContent = `${needsVerification ? 'Markayı Doğruluyorum — ' : ''}${manufacturer.toUpperCase()} ile Devam Et`;
            let accepted = false;
            dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
            dialog.querySelector('[data-continue]').onclick = () => { accepted = true; dialog.close(); };
            dialog.addEventListener('close', () => { dialog.remove(); resolve(accepted); }, {once:true});
            document.body.appendChild(dialog); dialog.showModal(); dialog.querySelector('[data-cancel]').focus();
        });
    }

    function confirmExpandedSearch(manufacturer, checked) {
        return new Promise(resolve => {
            const dialog = document.createElement('dialog'); dialog.className = 'ppm-brand-dialog';
            dialog.setAttribute('aria-labelledby', 'ppm-scope-dialog-title');
            dialog.innerHTML = '<h2 id="ppm-scope-dialog-title">Seçili markada eşleşme bulunamadı</h2><p class="ppm-brand-summary"></p><p class="ppm-brand-detail"></p><div class="ppm-modal__actions"><button type="button" class="button" data-cancel>Vazgeç</button> <button type="button" class="button button-primary" data-expand>Tüm Ürünlerde SKU Ara</button></div>';
            dialog.querySelector('.ppm-brand-summary').textContent = `${manufacturer.toUpperCase()} markasına bağlı ürünlerde, yüklediğiniz fiyat listesindeki ürün kodlarıyla eşleşme bulunamadı.`;
            dialog.querySelector('.ppm-brand-detail').textContent = `${checked.toLocaleString('tr-TR')} farklı ürün kodu kontrol edildi. İsterseniz işlem oluşturmadan yükleme ekranında kalabilir veya aramayı markadan bağımsız olarak tüm ürünlere genişletebilirsiniz.`;
            let expand = false;
            dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
            dialog.querySelector('[data-expand]').onclick = () => { expand = true; dialog.close(); };
            dialog.addEventListener('close', () => { dialog.remove(); resolve(expand); }, {once:true});
            document.body.appendChild(dialog); dialog.showModal(); dialog.querySelector('[data-cancel]').focus();
        });
    }

    async function sha256(file) {
        const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    }

    function initUpload() {
        initDraftDeletion();
        const form = document.getElementById('ppm-upload-form'); if (!form) return;
        const rateInputs = [...document.querySelectorAll('.ppm-currency-rate')];
        const rateStatus = document.getElementById('ppm-rate-status');
        const refreshRates = document.getElementById('ppm-refresh-rates');
        const manuallyEdited = {};rateInputs.forEach(input=>input.addEventListener('input',()=>{manuallyEdited[input.dataset.currency]=true;}));
        async function loadRates(force = false) {
            refreshRates.disabled = true;
            rateStatus.textContent = 'TCMB döviz satış kurları alınıyor…';
            try {
                const rates = await api('exchange-rates');
                rateInputs.forEach(input=>{const code=input.dataset.currency;if(rates[code]&&(force||!manuallyEdited[code]))input.value=rates[code];});
                if (force) rateInputs.forEach(input=>{manuallyEdited[input.dataset.currency]=false;});
                const shownDate = new Date(`${rates.date}T12:00:00`).toLocaleDateString('tr-TR');
                rateStatus.textContent = `${shownDate} tarihli ${rates.source||'aktif kur bilgisi'} getirildi.`;
                rateStatus.classList.remove('ppm-rate-status--error');
            } catch (error) {
                rateStatus.textContent = `${error.message} Alanları elle doldurabilirsiniz.`;
                rateStatus.classList.add('ppm-rate-status--error');
            } finally { refreshRates.disabled = false; }
        }
        refreshRates.addEventListener('click', () => loadRates(true));
        loadRates();
        form.addEventListener('submit', async (event) => {
            event.preventDefault(); const button = form.querySelector('button[type="submit"]'); const status = document.getElementById('ppm-upload-status');
            let manufacturer = document.getElementById('ppm-brand').value; const file = document.getElementById('ppm-file').files[0];
            if (!manufacturer || !file) { notice('Markayı ve o markaya ait fiyat dosyasını seçin.', 'error'); return; }
            button.disabled = true; status.textContent = 'Dosya inceleniyor; markanın uygun şablonu otomatik aranıyor…';
            const counts = { manufacturer, total: null, brand: null, file: null };
            busy(status.textContent, counts, 15);
            try {
                await new Promise(resolve => setTimeout(resolve, 60));
                const { profile, rows } = await readFile(file, manufacturer); if (!rows.length) throw new Error('Dosyada işlenebilir ürün satırı bulunamadı.');
                manufacturer = profile.manufacturer;
                document.getElementById('ppm-brand').value = manufacturer;
                counts.manufacturer = manufacturer;
                counts.file = rows.length;
                status.textContent = `Dosya şablonu tanındı. ${rows.length.toLocaleString('tr-TR')} satır katalogla eşleştiriliyor…`;
                busy(status.textContent, counts, 45);
                try { Object.assign(counts, await api(`catalog-counts?manufacturer=${encodeURIComponent(manufacturer)}`)); }
                catch (error) { counts.failed = true; }
                busy(status.textContent, counts, 65);
                await new Promise(resolve => setTimeout(resolve, 0));
                const rates = {_update_mode:document.getElementById('ppm-update-mode').value};rateInputs.forEach(input=>{if(input.value)rates[input.dataset.currency]=Number(input.value);});
                let matching_mode = form.querySelector('input[name="ppm-matching-mode"]:checked').value;
                if (matching_mode === 'brand') {
                    busy('Seçili markadaki ürün kodu eşleşmeleri doğrulanıyor…', counts, 72);
                    const preflight = await api('catalog-match-count', {method:'POST', body:JSON.stringify({manufacturer, skus:rows.map(row => row.sku)})});
                    if (preflight.matched === 0) {
                        busy(null);
                        if (!await confirmExpandedSearch(manufacturer, preflight.checked)) throw new Error('Analiz iptal edildi. Taslak oluşturulmadı; seçtiğiniz dosya ve form bilgileri korundu.');
                        matching_mode = 'sku';
                        form.querySelector('input[name="ppm-matching-mode"][value="sku"]').checked = true;
                    }
                }
                busy('Karşılaştırma oturumu hazırlanıyor…', counts, 82);
                const session = await api('sessions', { method: 'POST', body: JSON.stringify({ matching_mode, manufacturer, profile_id: profile.id, filename: file.name, file_hash: await sha256(file), source_date: document.getElementById('ppm-source-date').value, exchange_rates: rates, rows }) });
                window.location.assign(`${config.comparisonUrl}&session_id=${session.id}`);
            } catch (error) { busy(null); notice(error.message, 'error'); status.textContent = ''; button.disabled = false; }
        });
    }

    const money = (value) => Number(value ?? 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));

    async function initComparison() {
        const host = document.getElementById('ppm-comparison-app'); if (!host) return;
        if (!config.sessionId) { host.innerHTML = '<div class="notice notice-info"><p>Karşılaştırmak için önce bir fiyat listesi yükleyin.</p></div>'; return; }
        busy('Oturum bilgileri alınıyor…', null, 15);
        try {
            const session = await api(`sessions/${config.sessionId}`);
            const rows = session.rows || [];
            const summary = {
                manufacturer: session.manufacturer, file: rows.length, session: true,
                matched: rows.filter(row => Number(row.product_id) && row.status !== 'live_unmatched').length,
                liveMissing: rows.filter(row => row.status === 'live_unmatched').length,
                sourceMissing: rows.filter(row => !Number(row.product_id)).length,
            };
            busy('Ürün karşılaştırmaları hazırlanıyor…', summary, 72);
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            busy('Fiyat tablosu oluşturuluyor…', summary, 92);
            renderComparison(host, session);
            busy(null);
        } catch (error) { busy(null); notice(error.message, 'error'); host.textContent = ''; }
    }

    function renderComparison(host, session) {
        priceDigits = 0;
        readOnly = Boolean(session.read_only);
        comparisonReady = true;
        const group = row => row.status === 'live_unmatched' ? 'live_unmatched' : Number(row.product_id) ? 'live_matched' : 'source_only';
        const rank = { live_matched: 0, live_unmatched: 1, source_only: 2 };
        const rows = (session.rows || []).slice().sort((a, b) => rank[group(a)] - rank[group(b)]);
        const rowData = new WeakMap();
        rows.forEach(row => { row.group = group(row); });
        host.innerHTML = `<div class="ppm-toolbar"><strong>${escapeHtml(String(session.manufacturer).toUpperCase())}</strong> · ${escapeHtml(String(session.source_filename).toUpperCase())} · ${rows.length.toLocaleString('tr-TR')} satır <label>Filtre <select id="ppm-filter"><option value="all">Tümü</option><option value="matched">Eşleşti</option><option value="unmatched">Eşleşmedi</option><option value="invalid">Geçersiz</option><option value="review">İnceleme Gerekli</option></select></label><span class="ppm-action-help"><button type="button" class="button ppm-select-matched" id="ppm-select-eligible" aria-describedby="ppm-help-matched">Tam Eşleşen Ürünleri Seç</button><span class="ppm-action-tooltip" id="ppm-help-matched" role="tooltip"><strong>Görünür tam eşleşen ürünler</strong> Etkin filtrelere uyan ve marka bilgisi seçili markayla eşleşen fiyat güncellemeye uygun ürünleri seçer. İkinci basışta bu seçimleri kaldırır. Yalnızca seçim yapar; taslak kaydetmez ve fiyatları değiştirmez.</span></span><span class="ppm-action-help"><button type="button" class="button ppm-select-all" id="ppm-select-all" aria-describedby="ppm-help-all">Tüm Ürünleri Seç</button><span class="ppm-action-tooltip" id="ppm-help-all" role="tooltip"><strong>Görünür uygulanabilir ürünler</strong> Etkin filtrelerle görünür olan, marka bilgisi farklı veya boş kayıtlar dahil fiyat güncellemeye uygun tüm ürünleri seçer. İkinci basışta seçimleri kaldırır. Riskli marka kayıtları uygulama onayında ayrıca gösterilir.</span></span><span class="ppm-action-help"><button type="button" class="button button-primary" id="ppm-open-confirm" aria-describedby="ppm-help-apply">Seçili Ürün Fiyatlarını Güncelle</button><span class="ppm-action-tooltip" id="ppm-help-apply" role="tooltip"><strong>Fiyatları siteye uygula</strong> Seçili ürünlerin önerilen normal ve indirimli fiyatları için onay penceresini açar. Onay vermeden ürün fiyatı değişmez. Onaydan sonra varsa fiyat taslağı kaydedilir ve fiyat güncellemesi başlatılır.</span></span></div><div class="ppm-table-scroll"><table class="widefat striped ppm-grid"><thead><tr><th>Seç</th><th>Görsel</th><th>SKU</th><th>Ürün</th><th>Marka</th><th>Mevcut Normal</th><th>Mevcut İndirimli</th><th>Kaynak Fiyat</th><th>Kur</th><th>Önerilen Normal</th><th>Önerilen İndirimli</th><th>Son Güncelleme</th><th>Durum</th></tr></thead><tbody>${rows.map(rowHtml).join('')}</tbody></table></div><div id="ppm-save-state" aria-live="polite"></div>`;
        const filter = host.querySelector('#ppm-filter');
        const filters = document.createElement('fieldset'); filters.className = 'ppm-filter-tags';
        filters.innerHTML = '<legend><span class="ppm-heading-help" tabindex="0" aria-describedby="ppm-help-matching">Ürün Eşleşmesi <span class="dashicons dashicons-info-outline" aria-hidden="true"></span><span class="ppm-action-tooltip" id="ppm-help-matching" role="tooltip"><strong>Ürün eşleşmesi filtresi</strong><b>Tam Eşleşme:</b> Dosya kodu sitedeki bir ürünle eşleşen satırları gösterir.<br><b>Sitedekiler Dosyada Yok:</b> Sitede bulunan ancak yüklenen listede yer almayan ürünleri gösterir.<br><b>Dosyadakiler Sitede Yok:</b> Dosyada bulunan ancak sitede eşleşmeyen satırları gösterir.<br>Bir seçeneğin işaretini kaldırmak yalnızca o satırları gizler; kayıtları, fiyatları veya daha önce yaptığınız ürün seçimlerini silmez.</span></span></legend>' + [['live_matched','Tam Eşleşme'],['live_unmatched','Sitedekiler Dosyada Yok'],['source_only','Dosyadakiler Sitede Yok']].map(([value,label],i) => `<label><input type="checkbox" value="${value}" ${i < 2 ? 'checked' : ''}> ${label} (${rows.filter(row => row.group === value).length})</label>`).join('');
        filter.closest('label').replaceWith(filters);
        host.querySelectorAll('tbody tr').forEach((element, index) => {
            rowData.set(element, rows[index]);
            const input = element.querySelector('.ppm-sale');
            saleValues.set(input, input.value);
            const regular = element.querySelector('.ppm-regular'); if (regular) regularValues.set(regular, regular.value);
            input.dataset.normalPrice = rows[index].proposed_regular ?? '';
            input.dataset.automaticSale = rows[index].automatic_sale ?? rows[index].proposed_sale ?? '';
            input.dataset.currentSale = rows[index].current_sale ?? '';
            formatSuggestedRow(element);
            updateSaleAppearance(element);
            savedRows.set(element, rowPayload(element));
            element.dataset.group = rows[index].group;
            const brand = rows[index].brand_status || 'none'; element.dataset.brandStatus = brand;
            element.cells[4].innerHTML = `${escapeHtml((rows[index].product_brand || '').toUpperCase())}<br><span class="ppm-brand-tag ppm-brand-${escapeHtml(brand)}">${escapeHtml(brandLabels[brand] || 'Marka bilinmiyor')}</span>`;
            if (rows[index].source_price === null) element.cells[7].textContent = '—';
            element.cells[8].textContent = exchangeRateLabel(rows[index], session.exchange_rates || {});
        });
        const brandFilters = document.createElement('fieldset'); brandFilters.className = 'ppm-filter-tags ppm-brand-filters';
        brandFilters.innerHTML = '<legend><span class="ppm-heading-help" tabindex="0" aria-describedby="ppm-help-brand-matching">Seçili Marka Ürün / Dosya Eşleşmesi <span class="dashicons dashicons-info-outline" aria-hidden="true"></span><span class="ppm-action-tooltip" id="ppm-help-brand-matching" role="tooltip"><strong>Marka eşleşme bilgisi</strong>Yükleme sırasında seçilen ve dosyadan doğrulanan marka ile sitede eşleşen ürünün kayıtlı marka bilgisini karşılaştırır.<br><b>Marka eşleşiyor:</b> Sitedeki ürün seçili markaya bağlıdır.<br><b>Marka farklı:</b> Ürün kodu bulunmuştur ancak sitedeki marka kaydı farklıdır.<br><b>Marka boş:</b> Ürün kodu bulunmuştur ancak sitede marka bilgisi girilmemiştir.<br>Filtrelerin işaretini kaldırmak yalnızca ilgili satırları gizler; herhangi bir fiyatı veya kaydı değiştirmez.</span></span></legend>' + ['matched','different','empty'].map(value => `<label><input type="checkbox" value="${value}" checked> ${brandLabels[value]} (${rows.filter(row => row.brand_status === value).length})</label>`).join('');
        if (session.matching_mode === 'sku') filters.after(brandFilters);
        const toolbar = host.querySelector('.ppm-toolbar');
        const filterPanel = document.createElement('section'); filterPanel.className = 'ppm-filter-panel';
        filterPanel.setAttribute('aria-label', 'Liste filtreleri');
        const priceFilter = document.createElement('div'); priceFilter.className = 'ppm-price-filter';
        priceFilter.innerHTML = '<label for="ppm-price-filter">Fiyat Durumu</label><select id="ppm-price-filter" title="Sayılar, Ürün Eşleşmesi ve marka filtreleriyle kalan ürünler üzerinden hesaplanır."><option value="all">Görünümdeki tüm ürünler</option><option value="changed">Fiyatı değişen eşleşmeler</option><option value="unchanged">Fiyatı değişmeyen eşleşmeler</option></select>';
        const currencyFilter=document.createElement('div');currencyFilter.className='ppm-price-filter';currencyFilter.innerHTML='<label for="ppm-currency-filter">Para Birimi</label><select id="ppm-currency-filter"><option value="all">Tüm para birimleri</option>'+[...new Set(rows.map(row=>row.currency).filter(Boolean))].sort().map(code=>`<option value="${escapeHtml(code)}">${escapeHtml(code)}</option>`).join('')+'</select>';
        filterPanel.append(filters);
        if (session.matching_mode === 'sku') filterPanel.append(brandFilters);
        filterPanel.append(priceFilter);filterPanel.append(currencyFilter); toolbar.before(filterPanel);
        const priceLegend = document.createElement('div'); priceLegend.className = 'ppm-price-legend';
        priceLegend.setAttribute('role','note');
        priceLegend.innerHTML = '<strong>Önerilen indirimli fiyat renkleri:</strong><span><i class="ppm-legend-swatch ppm-legend-unchanged"></i> Değişmedi</span><span><i class="ppm-legend-swatch ppm-legend-automatic"></i> Dosyadan otomatik hesaplandı</span><span><i class="ppm-legend-swatch ppm-legend-manual"></i> Elle değiştirildi</span><span class="ppm-legend-note"><span class="dashicons dashicons-image-rotate"></span> Turuncu satırdaki ikon otomatik öneriyi geri getirir.</span>';
        filterPanel.after(priceLegend);
        const resultCount = document.createElement('span'); resultCount.className = 'ppm-filter-result'; resultCount.setAttribute('aria-live','polite');
        const summary = document.createElement('div'); summary.className = 'ppm-list-summary';
        [...toolbar.childNodes].filter(node => node.nodeType === 3 || node.nodeName === 'STRONG').forEach(node => summary.appendChild(node));
        toolbar.prepend(summary); summary.appendChild(resultCount);
        const tableRows = [...host.querySelectorAll('tbody tr')];
        const applyFilters = () => {
            const selected = [...filters.querySelectorAll('input:checked')].map(input => input.value);
            const selectedBrands = [...brandFilters.querySelectorAll('input:checked')].map(input => input.value);
            const priceState = priceFilter.querySelector('select').value;
            const currencyState=currencyFilter.querySelector('select').value;
            const priceCounts = { changed: 0, unchanged: 0 };
            let scopeCount = 0;
            let visible = 0;
            tableRows.forEach(row => {
                const input = row.querySelector('.ppm-sale');
                const state = priceChangeState(rowData.get(row), saleValues.get(input));
                const inScope = selected.includes(row.dataset.group) && !(session.matching_mode === 'sku' && row.dataset.brandStatus !== 'none' && !selectedBrands.includes(row.dataset.brandStatus));
                if (inScope) {
                    scopeCount++;
                    if (state in priceCounts) priceCounts[state]++;
                }
                const priceHidden = priceState !== 'all' && state !== priceState;
                row.hidden = !inScope || priceHidden || (currencyState!=='all'&&rowData.get(row).currency!==currencyState);
                if (!row.hidden) visible++;
            });
            const priceOptions = priceFilter.querySelector('select').options;
            priceOptions[0].textContent = `Görünümdeki tüm ürünler (${scopeCount.toLocaleString('tr-TR')})`;
            priceOptions[1].textContent = `Fiyatı değişen eşleşmeler (${priceCounts.changed.toLocaleString('tr-TR')})`;
            priceOptions[2].textContent = `Fiyatı değişmeyen eşleşmeler (${priceCounts.unchanged.toLocaleString('tr-TR')})`;
            resultCount.textContent = `Gösterilen: ${visible.toLocaleString('tr-TR')} / ${rows.length.toLocaleString('tr-TR')}`;
        };
        priceFilter.querySelector('select').addEventListener('change', applyFilters);
        currencyFilter.querySelector('select').addEventListener('change',applyFilters);
        brandFilters.addEventListener('change', applyFilters);
        filters.addEventListener('change', applyFilters); applyFilters();
        const navigation = document.createElement('div'); navigation.className = 'ppm-session-actions';
        navigation.innerHTML = `<p>${readOnly ? 'Tamamlandı — bu liste salt okunurdur.' : 'Taslak otomatik kaydedilir. Dosyayı yeniden yüklemeden Taslaklar ve Oturumlar ekranından devam edebilirsiniz.'}</p><span class="ppm-action-help"><a class="button" href="${escapeHtml(config.sessionsUrl)}" aria-describedby="ppm-help-save-exit">${readOnly ? 'Oturum Listesine Dön' : 'Taslağı Kaydet ve Çık'}</a><span class="ppm-action-tooltip" id="ppm-help-save-exit" role="tooltip"><strong>${readOnly ? 'Oturum listesine dön' : 'Taslağı kaydet ve çık'}</strong>${readOnly ? 'Bu tamamlanmış listeyi değiştirmeden oturum listesine döner.' : 'Yalnızca değiştirdiğiniz önerilen fiyatların taslak kaydını tamamlar ve oturum listesine döner. Ürün fiyatlarını siteye uygulamaz; daha sonra aynı taslaktan devam edebilirsiniz.'}</span></span> ${readOnly ? '' : '<span class="ppm-action-help"><button type="button" class="button" id="ppm-complete" aria-describedby="ppm-help-complete">Oturumu Tamamla</button><span class="ppm-action-tooltip" id="ppm-help-complete" role="tooltip"><strong>Oturumu tamamla</strong>Taslağı düzenlemeye kapatıp salt okunur liste olarak saklar. Seçilmiş ürün fiyatlarını siteye uygulamaz. Tamamlanan oturum bu ekrandan yeniden düzenlenemez veya taslak olarak sürdürülemez.</span></span>'}`;
        host.prepend(navigation);
        const precision = document.createElement('div'); precision.className = 'ppm-price-precision';
        precision.innerHTML = '<label for="ppm-price-digits">Önerilen Fiyat Görünümü</label><select id="ppm-price-digits" title="Yalnızca görünümü değiştirir; saklanan ve uygulanacak fiyatı yuvarlamaz."><option value="0" selected>Kuruşları gösterme</option><option value="2">2 hane</option><option value="4">4 hane</option><option value="6">6 hane</option></select>';
        filterPanel.appendChild(precision);
        precision.querySelector('select').addEventListener('change', event => {
            priceDigits = Number(event.target.value);
            host.querySelectorAll('tbody tr').forEach(formatSuggestedRow);
        });
        const modes={preserve:'Ürünün kayıtlı para birimini koru',adopt:'Liste para birimini ürüne uygula',review:'Uyuşmazlıkları incelemeye bırak',try:'Tümünü TL olarak güncelle',source:'Uyuşmazlıkları incelemeye bırak'};const modeLabel = document.createElement('p'); modeLabel.textContent = 'Arama kapsamı: ' + (session.matching_mode === 'brand' ? 'Yalnızca seçili marka' : 'Tüm katalogda kesin SKU')+' · Fiyat modu: '+(modes[(session.exchange_rates||{})._update_mode]||modes.preserve); navigation.prepend(modeLabel);
        if (readOnly) { host.querySelector('#ppm-select-eligible').disabled = true; host.querySelector('#ppm-select-all').disabled = true; host.querySelector('#ppm-open-confirm').disabled = true; }
        else { host.querySelector('#ppm-complete').addEventListener('click', completeSession); }
        const matchedButton = host.querySelector('#ppm-select-eligible');
        const allButton = host.querySelector('#ppm-select-all');
        const selectable = () => [...host.querySelectorAll('.ppm-select:not(:disabled)')].filter(box => !box.closest('tr').hidden);
        const matched = () => selectable().filter(box => {
            const row = box.closest('tr'); const confidence = Number(row.dataset.ocrConfidence || 100);
            return row.dataset.brandStatus === 'matched' && confidence >= 65;
        });
        let bulkSelectionMode = null;
        const refreshSelectionButtons = () => {
            updateSelectionButton(matchedButton, bulkSelectionMode === 'matched', 'Tam Eşleşen Ürünleri Seç', 'Tam Eşleşen Ürünlerin Seçimini Kaldır');
            updateSelectionButton(allButton, bulkSelectionMode === 'all', 'Tüm Ürünleri Seç', 'Tüm Ürünlerin Seçimini Kaldır');
        };
        matchedButton.addEventListener('click', () => { bulkSelectionMode = applyBulkSelection(selectable(), matched(), bulkSelectionMode, 'matched'); refreshSelectionButtons(); matchedButton.blur(); });
        allButton.addEventListener('click', () => { bulkSelectionMode = applyBulkSelection(selectable(), selectable(), bulkSelectionMode, 'all'); refreshSelectionButtons(); allButton.blur(); });
        host.querySelectorAll('.ppm-select').forEach(box => box.addEventListener('change', () => { bulkSelectionMode = null; refreshSelectionButtons(); }));
        refreshSelectionButtons();
        host.querySelectorAll('.ppm-sale').forEach((input) => {
            input.addEventListener('input', () => {
                saleValues.set(input, input.value);
                const row = input.closest('tr'); clearTimeout(saveTimers.get(row));
                updateSaleAppearance(row);
                if (!saves.has(row) && !failedRows.has(row) && savedRows.get(row) === rowPayload(row)) {
                    saveTimers.delete(row);
                    document.getElementById('ppm-save-state').textContent = saves.size || saveTimers.size ? 'Taslak kaydediliyor…' : failedRows.size ? 'Kaydedilemedi — tekrar deneyin' : '';
                    return;
                }
                saveTimers.set(row, setTimeout(() => { saveTimers.delete(row); saveRow(row); }, DRAFT_SAVE_DELAY));
                document.getElementById('ppm-save-state').textContent = 'Taslak kaydediliyor…';
            });
            input.addEventListener('blur', () => { const row = input.closest('tr'); clearTimeout(saveTimers.get(row)); saveTimers.delete(row); saveRow(row); formatSuggestedRow(row); applyFilters(); });
            input.addEventListener('keydown', gridKeys);
        });
        host.querySelectorAll('.ppm-regular').forEach(input => {
            input.addEventListener('input', () => { regularValues.set(input,input.value); const row=input.closest('tr'); clearTimeout(saveTimers.get(row)); saveTimers.set(row,setTimeout(()=>{saveTimers.delete(row);saveRow(row);},DRAFT_SAVE_DELAY)); });
            input.addEventListener('blur', () => { const row=input.closest('tr'); clearTimeout(saveTimers.get(row)); saveTimers.delete(row); saveRow(row); formatSuggestedRow(row); });
            input.addEventListener('keydown',gridKeys);
        });
        host.querySelectorAll('.ppm-manual-entry').forEach(toggle => toggle.addEventListener('change', () => {
            const row=toggle.closest('tr'); const regular=row.querySelector('.ppm-regular'); const sale=row.querySelector('.ppm-sale');
            regular.disabled=!toggle.checked; sale.disabled=!toggle.checked; row.querySelector('.ppm-select').disabled=true;
            row.classList.toggle('ppm-manual-row',toggle.checked);
            if (!toggle.checked || Number(regularValues.get(regular))>0) saveRow(row);
        }));
        host.querySelectorAll('.ppm-reset-sale').forEach(button => button.addEventListener('click', () => {
            const row = button.closest('tr'); const input = row.querySelector('.ppm-sale');
            if (button.disabled || input.dataset.automaticSale === '') return;
            saleValues.set(input, input.dataset.automaticSale);
            formatSuggestedRow(row); updateSaleAppearance(row); saveRow(row); applyFilters();
        }));
        host.querySelectorAll('.ppm-product-preview-trigger').forEach((trigger) => {
            trigger.addEventListener('mouseenter', () => showProductPreview(trigger));
            trigger.addEventListener('focus', () => showProductPreview(trigger));
            trigger.addEventListener('mouseleave', schedulePreviewClose);
            trigger.addEventListener('blur', schedulePreviewClose);
        });
        host.querySelector('#ppm-open-confirm').addEventListener('click', openModal);
        if (session.can_expand && !readOnly) {
            notice('Seçili marka içinde eşleşme bulunamadı. Aynı dosyayla aramayı tüm ürünlere genişletebilirsiniz.', 'warning');
            const expand = document.createElement('button'); expand.className = 'button'; expand.textContent = 'Aramayı Genişlet';
            expand.addEventListener('click', openExpansion); navigation.appendChild(expand);
            openExpansion();
        }
    }

    function applyBulkSelection(allBoxes, targetBoxes, currentMode, requestedMode) {
        allBoxes.forEach(box => { box.checked = false; });
        if (currentMode === requestedMode) return null;
        targetBoxes.forEach(box => { box.checked = true; });
        return requestedMode;
    }

    function updateSelectionButton(button, active, selectLabel, clearLabel) {
        button.textContent = active ? clearLabel : selectLabel;
        button.setAttribute('aria-pressed', String(active));
    }

    function priceChangeState(row, sale) {
        const valid = value => value !== null && value !== undefined && String(value).trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
        if (!Number(row.product_id) || row.status === 'live_unmatched' || ![row.current_regular,row.current_sale,row.proposed_regular,sale].every(valid)) return 'unknown';
        const units = value => Math.round(Number(value) * 1000000);
        return units(row.current_regular) !== units(row.proposed_regular) || units(row.current_sale) !== units(sale) ? 'changed' : 'unchanged';
    }

    function hasZeroSaleWithPositiveNormal(row) {
        const input = row.querySelector('.ppm-sale');
        if (!input) return false;
        const sale = saleValues.has(input) ? saleValues.get(input) : input.value;
        return Number(input.dataset.normalPrice) > 0 && Number(sale) === 0;
    }

    function exchangeRateLabel(row, rates) {
        if (row.status === 'live_unmatched') return '—';
        const rate = row.currency === 'TRY' ? 1 : rates[row.currency];
        return rate !== undefined && Number.isFinite(Number(rate)) && Number(rate) > 0
            ? Number(rate).toLocaleString('tr-TR', {maximumFractionDigits:8}) : 'Kur yok';
    }

    function formatSuggestedRow(row) {
        const input = row.querySelector('.ppm-sale');
        const raw = saleValues.get(input);
        if (raw !== undefined && raw.trim() !== '' && Number.isFinite(Number(raw))) input.value = Number(raw).toFixed(priceDigits);
        input.step = priceDigits ? String(10 ** -priceDigits) : '1';
        input.title = `Kaydedilen / uygulanacak değer: ${raw ?? input.value}`;
        const regular=row.querySelector('.ppm-regular');
        if (regular) { const raw=regularValues.get(regular); if(raw!==undefined&&raw!==''&&Number.isFinite(Number(raw))) regular.value=Number(raw).toFixed(priceDigits); }
        else { const normal = input.dataset.normalPrice; row.cells[9].textContent = normal === '' ? '—' : Number(normal).toLocaleString('tr-TR', {minimumFractionDigits:priceDigits, maximumFractionDigits:priceDigits}); }
    }

    function saleAppearanceState(input) {
        const value = saleValues.has(input) ? saleValues.get(input) : input.value;
        const automatic = input.dataset.automaticSale;
        const current = input.dataset.currentSale;
        const equal = (left, right) => left !== '' && right !== '' && Number.isFinite(Number(left)) && Number.isFinite(Number(right)) && Math.round(Number(left) * 1000000) === Math.round(Number(right) * 1000000);
        if (!equal(value, automatic)) return 'manual';
        return equal(automatic, current) ? 'unchanged' : 'automatic';
    }

    function updateSaleAppearance(row) {
        const input = row.querySelector('.ppm-sale'); if (!input) return;
        const state = saleAppearanceState(input);
        row.querySelector('.ppm-sale-cell').classList.remove('ppm-sale-state-unchanged','ppm-sale-state-automatic','ppm-sale-state-manual');
        row.querySelector('.ppm-sale-cell').classList.add(`ppm-sale-state-${state}`);
        const reset = row.querySelector('.ppm-reset-sale');
        if (reset) {
            reset.disabled = state !== 'manual' || input.disabled;
            reset.title = state === 'manual' ? `Yüklenen fiyat listesine göre otomatik öneriyi geri getir: ${input.dataset.automaticSale}` : 'Bu fiyat elle değiştirilmedi.';
        }
    }

    function openExpansion() {
        const modal = document.getElementById('ppm-confirm-modal');
        document.getElementById('ppm-modal-title').textContent = 'Arama kapsamını genişletmek ister misiniz?';
        document.getElementById('ppm-modal-summary').textContent = 'Seçili marka içinde eşleşme bulunamadı. Aynı dosyayla tüm katalogda kesin SKU aranacak. Marka farklı veya boş olanlar uyarıyla gösterilecek. Mevcut taslak korunur; yeni bir taslak açılır. Fiyat uygulanmaz.';
        const button = document.getElementById('ppm-confirm-apply'); button.textContent = 'Evet, Tüm Ürünlerde Ara'; button.disabled = false;
        modal.hidden = false; modal.querySelector('[data-ppm-close]').onclick = () => { modal.hidden = true; };
        button.onclick = async () => {
            button.disabled = true; busy('Arama tüm katalogda genişletiliyor…');
            try { const session = await api(`sessions/${config.sessionId}/expand`, {method:'POST',body:JSON.stringify({confirmed:true})}); window.location.assign(`${config.comparisonUrl}&session_id=${session.id}`); }
            catch(error) { busy(null); notice(error.message,'error'); button.disabled = false; }
        };
    }

    function rowHtml(row) {
        const manualCandidate = row.status === 'live_unmatched' && Number(row.product_id) > 0;
        const manual = manualCandidate && Number(row.manual_entry) === 1;
        const eligible = Number(row.eligible) === 1 && !readOnly;
        const preview = row.preview ? escapeHtml(JSON.stringify({ ...row.preview, sku: row.sku, name: row.product_name, brand: String(row.product_brand || '').toUpperCase() })) : '';
        const attributes = row.preview ? ` class="ppm-product-preview-trigger" data-preview="${preview}" aria-label="${escapeHtml(row.sku)} ürününü ön izle"` : '';
        const sku = row.preview ? `<button type="button"${attributes}><code>${escapeHtml(row.sku)}</code></button>` : `<code>${escapeHtml(row.sku)}</code>`;
        const image = row.image ? (row.preview ? `<button type="button"${attributes}><img class="ppm-thumb" src="${escapeHtml(row.image)}" alt=""></button>` : `<img class="ppm-thumb" src="${escapeHtml(row.image)}" alt="">`) : '';
        const name = escapeHtml(row.product_name || row.source_name);
        const productName = row.preview ? `<button type="button"${attributes}><span class="ppm-product-name">${name}</span></button>` : `<div class="ppm-product-name">${name}</div>`;
        const normalCell = manualCandidate ? `<input class="ppm-regular" type="number" min="0.01" step="0.01" value="${escapeHtml(row.proposed_regular || 0)}" ${manual&&!readOnly?'':'disabled'} aria-label="${escapeHtml(row.sku)} manuel normal fiyat">` : (row.proposed_regular === null ? '—' : money(row.proposed_regular));
        const manualControl = manualCandidate ? `<label class="ppm-manual-control"><input class="ppm-manual-entry" type="checkbox" ${manual?'checked':''} ${readOnly?'disabled':''}> Manuel fiyat girişi</label>` : '';
        const confidenceMatch = String(row.validation_message || '').match(/OCR güveni: (Yüksek|Orta|Düşük) \(%([0-9.]+)\)/);
        const confidence = confidenceMatch ? `<span class="ppm-ocr-confidence ppm-ocr-confidence--${confidenceMatch[1] === 'Yüksek' ? 'high' : confidenceMatch[1] === 'Orta' ? 'medium' : 'low'}">OCR ${confidenceMatch[1]} · %${confidenceMatch[2]}</span>` : '';
        const confidenceValue = confidenceMatch ? Number(confidenceMatch[2].replace(/\./g, '')) : 100;
        return `<tr class="${manual?'ppm-manual-row':''}" data-id="${Number(row.id)}" data-status="${escapeHtml(row.status)}" data-ocr-confidence="${confidenceValue}"><td><input class="ppm-select" type="checkbox" ${eligible ? '' : 'disabled'} aria-label="${escapeHtml(row.sku)} satırını seç"></td><td>${image}</td><td>${sku}</td><td>${productName}</td><td>${escapeHtml(String(row.product_brand || '').toUpperCase())}</td><td class="num">${money(row.current_regular)}</td><td class="num">${money(row.current_sale)}</td><td class="num">${money(row.source_price)} ${escapeHtml(row.currency)}</td><td class="num">${escapeHtml(row.currency === 'TRY' ? '1' : '')}</td><td class="num">${normalCell}</td><td class="ppm-sale-cell"><input class="ppm-sale" type="number" min="0" step="0.01" value="${escapeHtml(row.proposed_sale || 0)}" ${(manual||eligible)&&!readOnly?'':'disabled'} aria-label="${escapeHtml(row.sku)} önerilen indirimli fiyat"><button type="button" class="ppm-reset-sale" disabled aria-label="${escapeHtml(row.sku)} otomatik indirimli fiyat önerisini geri getir"><span class="dashicons dashicons-image-rotate" aria-hidden="true"></span></button></td><td>${escapeHtml(row.last_updated_at || '—')}</td><td><span class="ppm-badge ppm-badge--${escapeHtml(row.status)}">${escapeHtml(statusLabels[row.status] || row.status)}</span>${confidence}${manualControl}${row.validation_message ? `<div class="ppm-validation">${escapeHtml(row.validation_message)}</div>` : ''}</td></tr>`;
    }

    function showProductPreview(trigger) {
        clearTimeout(previewTimer);
        const panel = document.getElementById('ppm-product-preview');
        let product; try { product = JSON.parse(trigger.dataset.preview); } catch (_) { return; }
        const symbol = escapeHtml(product.currency_symbol || '₺');
        const regular = product.regular_price === null ? '' : `<div><span>Normal fiyat</span><strong>${money(product.regular_price)} ${symbol}</strong></div>`;
        const sale = product.sale_price === null ? '' : `<div><span>İndirimli fiyat</span><strong>${money(product.sale_price)} ${symbol}</strong></div>`;
        const prices = regular || sale ? regular + sale : '<div>Fiyat belirtilmemiş</div>';
        panel.innerHTML = `<button type="button" class="ppm-preview-close" aria-label="Ön izlemeyi kapat">×</button>${product.image ? `<img class="ppm-preview-image" src="${escapeHtml(product.image)}" alt="">` : ''}<div class="ppm-preview-content"><div class="ppm-preview-brand">${escapeHtml(product.brand || '')}</div><h2>${escapeHtml(product.name || '')}</h2><p><code>${escapeHtml(product.sku)}</code></p><div class="ppm-preview-price">${prices}</div><div class="ppm-preview-stock">${escapeHtml(product.stock_status || '')}</div>${product.short_description ? `<p class="ppm-preview-description">${escapeHtml(product.short_description)}</p>` : ''}${product.url ? `<a class="button button-primary" href="${escapeHtml(product.url)}" target="_blank" rel="noopener">Ürün Sayfasını Aç</a>` : ''}</div>`;
        panel.hidden = false;
        panel.onmouseenter = () => clearTimeout(previewTimer);
        panel.onmouseleave = schedulePreviewClose;
        panel.querySelector('.ppm-preview-close').onclick = hideProductPreview;
    }

    function schedulePreviewClose() { clearTimeout(previewTimer); previewTimer = setTimeout(hideProductPreview, 350); }
    function hideProductPreview() { const panel = document.getElementById('ppm-product-preview'); if (panel) panel.hidden = true; }

    function saveRow(row) {
        if (!isDraftEditor() || (row.querySelector('.ppm-sale').disabled && !row.querySelector('.ppm-manual-entry'))) return Promise.resolve();
        const body = rowPayload(row);
        if (!saves.has(row) && !failedRows.has(row) && savedRows.get(row) === body) return Promise.resolve();
        const state = document.getElementById('ppm-save-state'); state.textContent = 'Taslak kaydediliyor…';
        saveBatch.add(row);
        const previous = saves.get(row) || Promise.resolve();
        const promise = previous.then(async () => {
            if (savedRows.get(row) !== body || failedRows.has(row)) {
                const saved = await withSaveSlot(() => api(`sessions/${config.sessionId}/rows/${row.dataset.id}`, { method: 'PATCH', keepalive: true, body }));
                savedRows.set(row, body);
                const selection=row.querySelector('.ppm-select'); if(selection) selection.disabled=!saved.eligible;
            }
        })
            .then(() => { failedRows.delete(row); })
            .catch(error => { failedRows.add(row); notice(error.message + ' Taslaktan çıkmadan önce tekrar kaydedin.', 'error'); })
            .finally(() => {
                if (saves.get(row) === promise) saves.delete(row);
                state.textContent = saves.size || saveTimers.size ? 'Taslak kaydediliyor…' : failedRows.size ? 'Kaydedilemedi — tekrar deneyin' : 'Taslak kaydedildi — ürün fiyatları uygulanmadı';
                scheduleSaveProgress();
            });
        saves.set(row, promise); scheduleSaveProgress(); return promise;
    }

    async function flushDraft() {
        if (!isDraftEditor()) return;
        for (const [row, timer] of saveTimers) { clearTimeout(timer); saveRow(row); }
        saveTimers.clear();
        for (const row of failedRows) saveRow(row);
        while (saves.size) await Promise.all([...saves.values()]);
        if (failedRows.size) throw new Error('Kaydedilemeyen hücreler var. Oturumdan çıkılmadı.');
    }

    async function completeSession() {
        try { await flushDraft(); closeSaveProgress(); } catch (error) { notice(error.message, 'error'); return; }
        const modal = document.getElementById('ppm-confirm-modal');
        document.getElementById('ppm-modal-title').textContent = 'Oturum tamamlanacak';
        document.getElementById('ppm-modal-summary').textContent = 'Oturum salt okunur liste olarak saklanacak. Bu işlem fiyat uygulamaz. Seçilmiş ama uygulanmamış fiyatlar da taslak değer olarak arşivlenir.';
        const button = document.getElementById('ppm-confirm-apply'); button.textContent = 'Tamamla ve Liste Olarak Sakla';
        button.disabled = false;
        modal.hidden = false;
        modal.querySelector('[data-ppm-close]').onclick = () => { modal.hidden = true; };
        button.onclick = async () => {
            button.disabled = true;
            try { await api(`sessions/${config.sessionId}/complete`, { method: 'POST', body: '{}' }); window.location.reload(); }
            catch (error) { notice(error.message, 'error'); button.disabled = false; }
        };
    }

    document.addEventListener('click', async event => {
        const link = event.target.closest('a[href]');
        if (link && ['preparing','applying'].includes(pricePhase)) { event.preventDefault(); return; }
        if (!isDraftEditor() || (!saves.size && !saveTimers.size && !failedRows.size) || !link || link.target === '_blank' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.getAttribute('href').startsWith('#')) return;
        event.preventDefault();
        try { await flushDraft(); window.location.assign(link.href); }
        catch (error) { notice(error.message, 'error'); }
    });
    window.addEventListener('beforeunload', event => {
        if (!['preparing','applying'].includes(pricePhase) && (!isDraftEditor() || (!saves.size && !saveTimers.size && !failedRows.size))) return;
        event.preventDefault(); event.returnValue = '';
    });
    window.addEventListener('pagehide', () => {
        if (!isDraftEditor()) return;
        for (const [row, timer] of saveTimers) { clearTimeout(timer); saveRow(row); }
        saveTimers.clear();
    });

    function gridKeys(event) {
        if (event.key !== 'Enter') return; event.preventDefault(); event.currentTarget.blur();
        const inputs = [...document.querySelectorAll('.ppm-sale:not(:disabled)')]; const next = inputs[inputs.indexOf(event.currentTarget) + (event.shiftKey ? -1 : 1)]; if (next) next.focus();
    }

    async function openModal() {
        if (readOnly || pricePhase !== 'idle' || applyUncertain) return;
        document.getElementById('ppm-modal-title').textContent = 'Fiyat güncellemelerini onaylayın';
        document.getElementById('ppm-confirm-apply').textContent = 'Seçili Ürün Fiyatlarını Güncelle';
        const selected = [...document.querySelectorAll('.ppm-select:checked')]; if (!selected.length) { notice('Uygulamak için en az bir uygun satır seçin.', 'warning'); return; }
        pricePhase = 'confirming'; closeSaveProgress();
        const manualCount = selected.filter(box => box.closest('tr').querySelector('.ppm-manual-entry')?.checked).length;
        const fileCount = selected.length - manualCount;
        const modal = document.getElementById('ppm-confirm-modal'); const modalSummary = document.getElementById('ppm-modal-summary'); modalSummary.textContent = `${selected.length} ürün güncellenecek: ${fileCount} dosyadan hesaplanan, ${manualCount} manuel fiyat girişi. Ürünlerin diğer alanları değiştirilmeyecek.`; modal.hidden = false;
        const zeroSaleRows = selected.map(box => box.closest('tr')).filter(hasZeroSaleWithPositiveNormal);
        if (zeroSaleRows.length) {
            const warning = document.createElement('p'); warning.className = 'ppm-brand-warning ppm-zero-sale-warning';
            warning.textContent = `Bilgi: Seçili ürünlerden ${zeroSaleRows.length} tanesinin normal fiyatı sıfırdan büyük, indirimli fiyatı ise 0. Bu ürünler indirimli fiyat olmadan kaydedilecek.`;
            modalSummary.append(warning);
        }
        const riskRows = selected.map(box => box.closest('tr')).filter(row => ['different','empty'].includes(row.dataset.brandStatus));
        const applyButton = document.getElementById('ppm-confirm-apply'); applyButton.disabled = riskRows.length > 0;
        let acknowledgement = null;
        if (riskRows.length) {
            const different = riskRows.filter(row => row.dataset.brandStatus === 'different').length;
            const warning = document.createElement('p'); warning.className = 'ppm-brand-warning';
            warning.textContent = `Dikkat: ${different} ürünün markası farklı, ${riskRows.length - different} ürünün marka bilgisi boş. SKU eşleşmesi ürünün doğruluğunu garanti etmez.`;
            const label = document.createElement('label'); acknowledgement = document.createElement('input'); acknowledgement.type = 'checkbox';
            label.append(acknowledgement, document.createTextNode(' Bu ürünleri tek tek inceledim; marka uyarısına rağmen fiyatlarını güncellemeyi onaylıyorum.'));
            modalSummary.append(warning, label);
            acknowledgement.addEventListener('change', () => { applyButton.disabled = !acknowledgement.checked; });
        }
        modal.querySelector('[data-ppm-close]').onclick = () => { modal.hidden = true; pricePhase = 'idle'; scheduleSaveProgress(); };
        document.getElementById('ppm-confirm-apply').onclick = async (event) => {
            if (pricePhase !== 'confirming') return;
            if (riskRows.length && !acknowledgement.checked) return;
            const brand_reviews = Object.fromEntries(riskRows.map(row => [row.dataset.id, row.dataset.brandStatus]));
            const confirmButton = event.currentTarget; confirmButton.disabled = true;
            modal.hidden = true; pricePhase = 'preparing'; closeSaveProgress();
            showPriceProgress('Onayınız alındı. Varsa bekleyen taslak değişiklikleri kaydediliyor; ürün fiyatları henüz değiştirilmedi.');
            try {
                await flushDraft(); closeSaveProgress();
                pricePhase = 'applying';
                showPriceProgress(`${selected.length} ürün için onayladığınız fiyatlar siteye uygulanıyor. Sonuç bekleniyor; lütfen sayfadan ayrılmayın.`);
                const result = await api(`sessions/${config.sessionId}/apply`, { method: 'POST', body: JSON.stringify({ brand_reviews, row_ids: selected.map(box => Number(box.closest('tr').dataset.id)) }) });
                notice(`Ürün fiyatlarını güncelleme tamamlandı: ${result.success} başarılı, ${result.failure} başarısız. Bu sonuç taslak kaydı değil, site fiyatlarının güncelleme sonucudur.`, result.failure ? 'warning' : 'success');
                document.getElementById('ppm-save-state').textContent = '';
            } catch (error) {
                if (pricePhase === 'applying') {
                    applyUncertain = true;
                    notice(`${error.message} Fiyat güncellemesinin sonucu doğrulanamadı. Tekrar uygulamadan önce Güncelleme Geçmişi’ni kontrol edin.`, 'error');
                } else notice('Taslak kaydı tamamlanamadı; ürün fiyatlarını güncelleme başlatılmadı. ' + error.message, 'error');
            } finally {
                priceDialog.close(); pricePhase = 'idle'; closeSaveProgress(); confirmButton.disabled = false;
                if (failedRows.size) scheduleSaveProgress();
            }
        };
    }

    function initDraftDeletion() {
        const dialog = document.getElementById('ppm-delete-dialog'); if (!dialog) return;
        const confirm = document.getElementById('ppm-delete-confirm');
        const cancel = document.getElementById('ppm-delete-cancel');
        const error = document.getElementById('ppm-delete-error');
        const checkboxes = [...document.querySelectorAll('.ppm-session-select:not(:disabled)')];
        const checkAll = document.getElementById('ppm-session-check-all');
        const selectAll = document.getElementById('ppm-select-all-sessions');
        const deleteSelected = document.getElementById('ppm-delete-selected-sessions');
        const selectedCount = document.getElementById('ppm-selected-session-count');
        let targets = []; let deleting = false;
        const updateSelection = () => {
            const selected = checkboxes.filter(box => box.checked);
            selectedCount.textContent = `${selected.length} oturum seçildi`;
            deleteSelected.disabled = !selected.length;
            checkAll.checked = !!checkboxes.length && selected.length === checkboxes.length;
            checkAll.indeterminate = selected.length > 0 && selected.length < checkboxes.length;
            selectAll.textContent = checkAll.checked ? 'Tüm Seçimi Kaldır' : 'Tümünü Seç';
        };
        const openDialog = buttons => {
            targets = buttons; error.textContent = '';
            const label = targets.length === 1
                ? `#${targets[0].dataset.sessionId} · ${targets[0].dataset.filename.toUpperCase()}`
                : `${targets.length} oturum toplu olarak silinecek.`;
            document.getElementById('ppm-delete-filename').textContent = label;
            dialog.showModal(); cancel.focus();
        };
        document.querySelectorAll('.ppm-delete-draft').forEach(button => button.addEventListener('click', () => {
            if (button.id !== 'ppm-delete-selected-sessions') openDialog([button]);
        }));
        checkboxes.forEach(box => box.addEventListener('change', updateSelection));
        checkAll.addEventListener('change', () => { checkboxes.forEach(box => { box.checked = checkAll.checked; }); updateSelection(); });
        selectAll.addEventListener('click', () => { const next = !checkboxes.length || !checkboxes.every(box => box.checked); checkboxes.forEach(box => { box.checked = next; }); updateSelection(); });
        deleteSelected.addEventListener('click', () => openDialog(checkboxes.filter(box => box.checked).map(box => ({dataset:{sessionId:box.value,filename:''}}))));
        cancel.addEventListener('click', () => dialog.close());
        dialog.addEventListener('cancel', event => { if (deleting) event.preventDefault(); });
        confirm.addEventListener('click', async () => {
            if (!targets.length || deleting) return;
            deleting = true; confirm.disabled = true; cancel.disabled = true; error.textContent = '';
            confirm.textContent = 'Siliniyor…';
            try {
                const ids = targets.map(target => Number(target.dataset.sessionId));
                const result = ids.length === 1
                    ? {deleted:[(await api(`sessions/${ids[0]}/delete`, {method:'POST', body:JSON.stringify({confirmed:true})})).id], failed:{}}
                    : await api('sessions/delete', {method:'POST', body:JSON.stringify({confirmed:true, ids})});
                dialog.close();
                result.deleted.forEach(id => document.querySelector(`[data-session-row="${id}"]`)?.remove());
                if (!document.querySelector('tbody [data-session-row]')) document.querySelector('tbody').innerHTML = '<tr><td colspan="7">Henüz kaydedilmiş oturum yok.</td></tr>';
                const failedCount = Object.keys(result.failed || {}).length;
                notice(`${result.deleted.length} oturum silindi. Ürün fiyatları ve güncelleme geçmişi korundu.${failedCount ? ` ${failedCount} oturum silinemedi.` : ''}`, failedCount ? 'warning' : 'success');
                targets = []; checkboxes.splice(0, checkboxes.length, ...document.querySelectorAll('.ppm-session-select:not(:disabled)')); updateSelection();
                document.querySelector('.ppm-delete-draft, .ppm-wrap a.button')?.focus();
            } catch (failure) { error.textContent = failure.message; }
            finally { deleting = false; confirm.disabled = false; cancel.disabled = false; confirm.textContent = 'Evet, Seçilenleri Sil'; }
        });
        updateSelection();
    }

    initUpload(); initComparison();
})();
