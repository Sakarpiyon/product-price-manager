(function () {
    'use strict';

    const config = window.ppmConfig || {};
    const statusLabels = {
        matched: 'Eşleşti', unmatched: 'Eşleşmedi', invalid: 'Geçersiz', duplicate: 'Yinelenen SKU',
        review: 'İnceleme Gerekli', unsupported: 'Desteklenmiyor', changed: 'Değişti', unchanged: 'Değişmedi', live_unmatched: 'Dosyada Yok',
    };
    let previewTimer;
    let readOnly = false;
    const brandLabels = { matched: 'Marka eşleşiyor', different: 'Marka farklı', empty: 'Marka boş', none: 'Ürün bulunamadı' };
    const saves = new Map();
    const saveTimers = new Map();
    const failedRows = new Set();

    function busy(message) {
        let overlay = document.getElementById('ppm-busy');
        if (!overlay) {
            overlay = document.createElement('div'); overlay.id = 'ppm-busy'; overlay.className = 'ppm-modal';
            overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-label', 'İşlem devam ediyor');
            overlay.innerHTML = '<div class="ppm-modal__panel" role="status"><span class="spinner is-active"></span><p></p><small>Lütfen işlem tamamlanana kadar bekleyin.</small></div>';
            document.body.appendChild(overlay);
        }
        overlay.hidden = !message;
        overlay.querySelector('p').textContent = message || '';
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

    async function api(path, options = {}) {
        const response = await fetch(config.restUrl + path, {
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
        if (extension === 'pdf') {
            throw new Error('Metin PDF ayrıştırıcısı bu geliştirme diliminde henüz etkin değil; dosya değiştirilmedi ve fiyat güncellenmedi.');
        }
        let sheets;
        if (extension === 'csv') sheets = [{ name: 'CSV', rows: parseCsv(await file.text()) }];
        else {
            const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
            sheets = workbook.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, raw: true, defval: '' }) }));
        }
        const detected = PPMProfileDetector.detect(sheets, config.profiles || [], manufacturer, extension);
        return { profile: detected.profile, rows: extractTabularRows(detected) };
    }

    async function sha256(file) {
        const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    }

    function initUpload() {
        const form = document.getElementById('ppm-upload-form'); if (!form) return;
        form.addEventListener('submit', async (event) => {
            event.preventDefault(); const button = form.querySelector('button[type="submit"]'); const status = document.getElementById('ppm-upload-status');
            const manufacturer = document.getElementById('ppm-brand').value; const file = document.getElementById('ppm-file').files[0];
            if (!manufacturer || !file) { notice('Markayı ve o markaya ait fiyat dosyasını seçin.', 'error'); return; }
            button.disabled = true; status.textContent = 'Dosya inceleniyor; markanın uygun şablonu otomatik aranıyor…';
            busy(status.textContent);
            try {
                await new Promise(resolve => setTimeout(resolve, 60));
                const { profile, rows } = await readFile(file, manufacturer); if (!rows.length) throw new Error('Dosyada işlenebilir ürün satırı bulunamadı.');
                status.textContent = `Dosya şablonu tanındı. ${rows.length.toLocaleString('tr-TR')} satır katalogla eşleştiriliyor…`;
                busy(status.textContent);
                const rates = {}; const eur = document.getElementById('ppm-eur').value; const usd = document.getElementById('ppm-usd').value;
                if (eur) rates.EUR = Number(eur); if (usd) rates.USD = Number(usd);
                const matching_mode = form.querySelector('input[name="ppm-matching-mode"]:checked').value;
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
        try { renderComparison(host, await api(`sessions/${config.sessionId}`)); } catch (error) { notice(error.message, 'error'); host.textContent = ''; }
    }

    function renderComparison(host, session) {
        readOnly = Boolean(session.read_only);
        const group = row => row.status === 'live_unmatched' ? 'live_unmatched' : Number(row.product_id) ? 'live_matched' : 'source_only';
        const rank = { live_matched: 0, live_unmatched: 1, source_only: 2 };
        const rows = (session.rows || []).slice().sort((a, b) => rank[group(a)] - rank[group(b)]);
        rows.forEach(row => { row.group = group(row); });
        host.innerHTML = `<div class="ppm-toolbar"><strong>${escapeHtml(session.manufacturer)}</strong> · ${escapeHtml(session.source_filename)} · ${rows.length.toLocaleString('tr-TR')} satır <label>Filtre <select id="ppm-filter"><option value="all">Tümü</option><option value="matched">Eşleşti</option><option value="unmatched">Eşleşmedi</option><option value="invalid">Geçersiz</option><option value="review">İnceleme Gerekli</option></select></label><button type="button" class="button" id="ppm-select-eligible">Uygunların Tümünü Seç</button><button type="button" class="button button-primary" id="ppm-open-confirm">Seçilenleri Uygula</button></div><div class="ppm-table-scroll"><table class="widefat striped ppm-grid"><thead><tr><th>Seç</th><th>Görsel</th><th>SKU</th><th>Ürün</th><th>Marka</th><th>Mevcut Normal</th><th>Mevcut İndirimli</th><th>Kaynak Fiyat</th><th>Kur</th><th>Önerilen Normal</th><th>Önerilen İndirimli</th><th>Son Güncelleme</th><th>Durum</th></tr></thead><tbody>${rows.map(rowHtml).join('')}</tbody></table></div><div id="ppm-save-state" aria-live="polite"></div>`;
        const filter = host.querySelector('#ppm-filter');
        const filters = document.createElement('fieldset'); filters.className = 'ppm-filter-tags';
        filters.innerHTML = '<legend>Gösterilecek ürünler</legend>' + [['live_matched','Canlıda · Eşleşti'],['live_unmatched','Canlıda · Dosyada Yok'],['source_only','Dosyada · Canlıda Yok']].map(([value,label],i) => `<label><input type="checkbox" value="${value}" ${i < 2 ? 'checked' : ''}> ${label} (${rows.filter(row => row.group === value).length})</label>`).join('');
        filter.closest('label').replaceWith(filters);
        host.querySelectorAll('tbody tr').forEach((element, index) => {
            element.dataset.group = rows[index].group;
            const brand = rows[index].brand_status || 'none'; element.dataset.brandStatus = brand;
            element.cells[4].innerHTML = `${escapeHtml(rows[index].product_brand || '')}<br><span class="ppm-brand-tag ppm-brand-${escapeHtml(brand)}">${escapeHtml(brandLabels[brand] || 'Marka bilinmiyor')}</span>`;
            if (rows[index].source_price === null) element.cells[7].textContent = '—';
        });
        const brandFilters = document.createElement('fieldset'); brandFilters.className = 'ppm-filter-tags ppm-brand-filters';
        brandFilters.innerHTML = '<legend>Marka bilgisi</legend>' + ['matched','different','empty'].map(value => `<label><input type="checkbox" value="${value}" checked> ${brandLabels[value]} (${rows.filter(row => row.brand_status === value).length})</label>`).join('');
        if (session.matching_mode === 'sku') filters.after(brandFilters);
        const applyFilters = () => {
            const selected = [...filters.querySelectorAll('input:checked')].map(input => input.value);
            const selectedBrands = [...brandFilters.querySelectorAll('input:checked')].map(input => input.value);
            host.querySelectorAll('tbody tr').forEach(row => { row.hidden = !selected.includes(row.dataset.group) || (session.matching_mode === 'sku' && row.dataset.brandStatus !== 'none' && !selectedBrands.includes(row.dataset.brandStatus)); });
        };
        brandFilters.addEventListener('change', applyFilters);
        filters.addEventListener('change', applyFilters); applyFilters();
        const navigation = document.createElement('div'); navigation.className = 'ppm-session-actions';
        navigation.innerHTML = `<p>${readOnly ? 'Tamamlandı — bu liste salt okunurdur.' : 'Taslak otomatik kaydedilir. Dosyayı yeniden yüklemeden Taslaklar ve Oturumlar ekranından devam edebilirsiniz.'}</p><a class="button" href="${escapeHtml(config.sessionsUrl)}">${readOnly ? 'Oturum Listesine Dön' : 'Taslağı Kaydet ve Çık'}</a> ${readOnly ? '' : '<button type="button" class="button" id="ppm-complete">Oturumu Tamamla</button>'}`;
        host.prepend(navigation);
        const modeLabel = document.createElement('p'); modeLabel.textContent = 'Arama kapsamı: ' + (session.matching_mode === 'brand' ? 'Yalnızca seçili marka' : 'Tüm katalogda kesin SKU'); navigation.prepend(modeLabel);
        if (readOnly) { host.querySelector('#ppm-select-eligible').disabled = true; host.querySelector('#ppm-open-confirm').disabled = true; }
        else { host.querySelector('#ppm-complete').addEventListener('click', completeSession); }
        host.querySelector('#ppm-select-eligible').textContent = 'Görünür Güvenli Satırları Seç';
        host.querySelector('#ppm-select-eligible').addEventListener('click', () => host.querySelectorAll('.ppm-select:not(:disabled)').forEach((box) => {
            const row = box.closest('tr');
            if (!row.hidden && row.dataset.brandStatus === 'matched') { box.checked = true; saveRow(row); }
        }));
        host.querySelectorAll('.ppm-sale:not(:disabled)').forEach((input) => {
            input.addEventListener('input', () => {
                const row = input.closest('tr'); clearTimeout(saveTimers.get(row));
                saveTimers.set(row, setTimeout(() => { saveTimers.delete(row); saveRow(row); }, 350));
                document.getElementById('ppm-save-state').textContent = 'Kaydediliyor…';
            });
            input.addEventListener('blur', () => { const row = input.closest('tr'); clearTimeout(saveTimers.get(row)); saveTimers.delete(row); saveRow(row); });
            input.addEventListener('keydown', gridKeys);
        });
        host.querySelectorAll('.ppm-select').forEach((input) => input.addEventListener('change', () => saveRow(input.closest('tr'))));
        host.querySelectorAll('.ppm-sku-preview').forEach((trigger) => {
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
        const eligible = Number(row.eligible) === 1 && !readOnly;
        const preview = row.preview ? escapeHtml(JSON.stringify({ ...row.preview, sku: row.sku, name: row.product_name, brand: row.product_brand })) : '';
        const sku = row.preview ? `<button type="button" class="ppm-sku-preview" data-preview="${preview}" aria-label="${escapeHtml(row.sku)} ürününü ön izle"><code>${escapeHtml(row.sku)}</code></button>` : `<code>${escapeHtml(row.sku)}</code>`;
        return `<tr data-id="${Number(row.id)}" data-status="${escapeHtml(row.status)}"><td><input class="ppm-select" type="checkbox" ${Number(row.selected) ? 'checked' : ''} ${eligible ? '' : 'disabled'} aria-label="${escapeHtml(row.sku)} satırını seç"></td><td>${row.image ? `<img class="ppm-thumb" src="${escapeHtml(row.image)}" alt="">` : ''}</td><td>${sku}</td><td><div class="ppm-product-name">${escapeHtml(row.product_name || row.source_name)}</div></td><td>${escapeHtml(row.product_brand)}</td><td class="num">${money(row.current_regular)}</td><td class="num">${money(row.current_sale)}</td><td class="num">${money(row.source_price)} ${escapeHtml(row.currency)}</td><td class="num">${escapeHtml(row.currency === 'TRY' ? '1' : '')}</td><td class="num">${row.proposed_regular === null ? '—' : money(row.proposed_regular)}</td><td class="ppm-sale-cell"><input class="ppm-sale" type="number" min="0" step="0.01" value="${escapeHtml(row.proposed_sale || 0)}" ${eligible ? '' : 'disabled'} aria-label="${escapeHtml(row.sku)} önerilen indirimli fiyat"></td><td>${escapeHtml(row.last_updated_at || '—')}</td><td><span class="ppm-badge ppm-badge--${escapeHtml(row.status)}">${escapeHtml(statusLabels[row.status] || row.status)}</span>${row.validation_message ? `<div class="ppm-validation">${escapeHtml(row.validation_message)}</div>` : ''}</td></tr>`;
    }

    function showProductPreview(trigger) {
        clearTimeout(previewTimer);
        const panel = document.getElementById('ppm-product-preview');
        let product; try { product = JSON.parse(trigger.dataset.preview); } catch (_) { return; }
        panel.innerHTML = `<button type="button" class="ppm-preview-close" aria-label="Ön izlemeyi kapat">×</button>${product.image ? `<img class="ppm-preview-image" src="${escapeHtml(product.image)}" alt="">` : ''}<div class="ppm-preview-content"><div class="ppm-preview-brand">${escapeHtml(product.brand || '')}</div><h2>${escapeHtml(product.name || '')}</h2><p><code>${escapeHtml(product.sku)}</code></p><div class="ppm-preview-price">${escapeHtml(product.price_html || 'Fiyat belirtilmemiş')}</div><div class="ppm-preview-stock">${escapeHtml(product.stock_status || '')}</div>${product.short_description ? `<p class="ppm-preview-description">${escapeHtml(product.short_description)}</p>` : ''}${product.url ? `<a class="button button-primary" href="${escapeHtml(product.url)}" target="_blank" rel="noopener">Ürün Sayfasını Aç</a>` : ''}</div>`;
        panel.hidden = false;
        panel.onmouseenter = () => clearTimeout(previewTimer);
        panel.onmouseleave = schedulePreviewClose;
        panel.querySelector('.ppm-preview-close').onclick = hideProductPreview;
    }

    function schedulePreviewClose() { clearTimeout(previewTimer); previewTimer = setTimeout(hideProductPreview, 350); }
    function hideProductPreview() { const panel = document.getElementById('ppm-product-preview'); if (panel) panel.hidden = true; }

    function saveRow(row) {
        if (readOnly || row.querySelector('.ppm-sale').disabled) return Promise.resolve();
        const state = document.getElementById('ppm-save-state'); state.textContent = 'Kaydediliyor…';
        const body = JSON.stringify({ proposed_sale: row.querySelector('.ppm-sale').value, selected: row.querySelector('.ppm-select').checked });
        const previous = saves.get(row) || Promise.resolve();
        const promise = previous.then(() => api(`sessions/${config.sessionId}/rows/${row.dataset.id}`, { method: 'PATCH', keepalive: true, body }))
            .then(() => { failedRows.delete(row); })
            .catch(error => { failedRows.add(row); notice(error.message + ' Taslaktan çıkmadan önce tekrar kaydedin.', 'error'); })
            .finally(() => {
                if (saves.get(row) === promise) saves.delete(row);
                state.textContent = saves.size || saveTimers.size ? 'Kaydediliyor…' : failedRows.size ? 'Kaydedilemedi — tekrar deneyin' : 'Kaydedildi';
            });
        saves.set(row, promise); return promise;
    }

    async function flushDraft() {
        for (const [row, timer] of saveTimers) { clearTimeout(timer); saveRow(row); }
        saveTimers.clear();
        for (const row of failedRows) saveRow(row);
        while (saves.size) await Promise.all([...saves.values()]);
        if (failedRows.size) throw new Error('Kaydedilemeyen hücreler var. Oturumdan çıkılmadı.');
    }

    async function completeSession() {
        try { await flushDraft(); } catch (error) { notice(error.message, 'error'); return; }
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
        if (!config.sessionId || readOnly || !link || link.target === '_blank' || event.ctrlKey || event.metaKey || event.shiftKey || link.getAttribute('href').startsWith('#')) return;
        event.preventDefault(); busy('Taslak kaydediliyor…');
        try { await flushDraft(); window.location.assign(link.href); }
        catch (error) { busy(null); notice(error.message, 'error'); }
    });
    window.addEventListener('pagehide', () => {
        for (const [row, timer] of saveTimers) { clearTimeout(timer); saveRow(row); }
        saveTimers.clear();
    });

    function gridKeys(event) {
        if (event.key !== 'Enter') return; event.preventDefault(); event.currentTarget.blur();
        const inputs = [...document.querySelectorAll('.ppm-sale:not(:disabled)')]; const next = inputs[inputs.indexOf(event.currentTarget) + (event.shiftKey ? -1 : 1)]; if (next) next.focus();
    }

    async function openModal() {
        if (readOnly) return;
        try { await flushDraft(); } catch (error) { notice(error.message, 'error'); return; }
        document.getElementById('ppm-modal-title').textContent = 'Fiyat güncellemelerini onaylayın';
        document.getElementById('ppm-confirm-apply').textContent = 'Seçilen Fiyatları Güncelle';
        const selected = [...document.querySelectorAll('.ppm-select:checked')]; if (!selected.length) { notice('Uygulamak için en az bir uygun satır seçin.', 'warning'); return; }
        const modal = document.getElementById('ppm-confirm-modal'); document.getElementById('ppm-modal-summary').textContent = `${selected.length} ürünün normal ve indirimli fiyatı güncellenecek. Ürünlerin diğer alanları değiştirilmeyecek.`; modal.hidden = false;
        const riskRows = selected.map(box => box.closest('tr')).filter(row => ['different','empty'].includes(row.dataset.brandStatus));
        const applyButton = document.getElementById('ppm-confirm-apply'); applyButton.disabled = riskRows.length > 0;
        let acknowledgement = null;
        if (riskRows.length) {
            const different = riskRows.filter(row => row.dataset.brandStatus === 'different').length;
            const warning = document.createElement('p'); warning.className = 'ppm-brand-warning';
            warning.textContent = `Dikkat: ${different} ürünün markası farklı, ${riskRows.length - different} ürünün marka bilgisi boş. SKU eşleşmesi ürünün doğruluğunu garanti etmez.`;
            const label = document.createElement('label'); acknowledgement = document.createElement('input'); acknowledgement.type = 'checkbox';
            label.append(acknowledgement, document.createTextNode(' Bu ürünleri tek tek inceledim; marka uyarısına rağmen fiyatlarını güncellemeyi onaylıyorum.'));
            document.getElementById('ppm-modal-summary').append(warning, label);
            acknowledgement.addEventListener('change', () => { applyButton.disabled = !acknowledgement.checked; });
        }
        modal.querySelector('[data-ppm-close]').onclick = () => { modal.hidden = true; };
        document.getElementById('ppm-confirm-apply').onclick = async (event) => {
            if (riskRows.length && !acknowledgement.checked) return;
            const brand_reviews = Object.fromEntries(riskRows.map(row => [row.dataset.id, row.dataset.brandStatus]));
            event.currentTarget.disabled = true;
            try { const result = await api(`sessions/${config.sessionId}/apply`, { method: 'POST', body: JSON.stringify({ brand_reviews, row_ids: selected.map((box) => Number(box.closest('tr').dataset.id)) }) }); modal.hidden = true; notice(`${result.success} ürün güncellendi, ${result.failure} ürün başarısız oldu.`, result.failure ? 'warning' : 'success'); }
            catch (error) { notice(error.message, 'error'); } finally { event.currentTarget.disabled = false; }
        };
    }

    initUpload(); initComparison();
})();
