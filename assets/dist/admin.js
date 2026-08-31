(function () {
    'use strict';

    const config = window.ppmConfig || {};
    const profileMap = new Map((config.profiles || []).map((profile) => [profile.id, profile]));
    const statusLabels = {
        matched: 'Eşleşti', unmatched: 'Eşleşmedi', invalid: 'Geçersiz', duplicate: 'Yinelenen SKU',
        review: 'İnceleme Gerekli', unsupported: 'Desteklenmiyor', changed: 'Değişti', unchanged: 'Değişmedi', live_unmatched: 'Dosyada Yok',
    };
    let previewTimer;
    let readOnly = false;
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

    function findColumn(headers, exact, contains) {
        const normalized = headers.map(normalizeLabel);
        if (exact) {
            const index = normalized.indexOf(normalizeLabel(exact));
            if (index >= 0) return index;
        }
        if (contains) return normalized.findIndex((label) => label.includes(normalizeLabel(contains)));
        return -1;
    }

    function extractTabularRows(rawSheets, profile) {
        const pattern = new RegExp(profile.sheet_pattern || '.*', 'i');
        const sheet = rawSheets.find((candidate) => pattern.test(candidate.name)) || rawSheets[0];
        if (!sheet) throw new Error('Dosyada okunabilir çalışma sayfası bulunamadı.');
        let headerIndex = -1;
        for (let index = 0; index < Math.min(sheet.rows.length, 80); index++) {
            const labels = sheet.rows[index].map(normalizeLabel);
            const matches = (profile.header_terms || []).filter((term) => labels.some((label) => label.includes(normalizeLabel(term))));
            if (matches.length >= Math.min(2, (profile.header_terms || []).length)) { headerIndex = index; break; }
        }
        if (headerIndex < 0) throw new Error('Seçilen kaynak profiline ait sütun başlıkları bulunamadı.');
        const headers = sheet.rows[headerIndex]; const columns = profile.columns || {};
        const skuIndex = findColumn(headers, columns.sku); const nameIndex = findColumn(headers, columns.name);
        const priceIndex = findColumn(headers, columns.price, columns.price_contains); const currencyIndex = findColumn(headers, columns.currency);
        if (skuIndex < 0 || priceIndex < 0) throw new Error('SKU veya fiyat sütunu güvenilir biçimde belirlenemedi.');
        const output = [];
        for (let index = headerIndex + 1; index < sheet.rows.length; index++) {
            const source = sheet.rows[index]; const sku = String(source[skuIndex] ?? '').trim();
            if (!sku) continue;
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

    async function readFile(file, profile) {
        const extension = file.name.split('.').pop().toLowerCase();
        if (!(profile.file_types || []).includes(extension)) throw new Error('Dosya türü seçilen kaynak profiliyle uyuşmuyor.');
        if (file.size > 75 * 1024 * 1024) throw new Error('Dosya 75 MB sınırını aşıyor.');
        if (extension === 'pdf') {
            if (profile.parser === 'ocr-required') throw new Error('Bu dosya görüntü tabanlıdır. OCR desteği ikinci sürümde eklenecek.');
            throw new Error('Metin PDF ayrıştırıcısı bu geliştirme diliminde henüz etkin değil; dosya değiştirilmedi ve fiyat güncellenmedi.');
        }
        let sheets;
        if (extension === 'csv') sheets = [{ name: 'CSV', rows: parseCsv(await file.text()) }];
        else {
            const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
            sheets = workbook.SheetNames.map((name) => ({ name, rows: XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, raw: true, defval: '' }) }));
        }
        return extractTabularRows(sheets, profile);
    }

    async function sha256(file) {
        const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    }

    function initUpload() {
        const form = document.getElementById('ppm-upload-form'); if (!form) return;
        form.addEventListener('submit', async (event) => {
            event.preventDefault(); const button = form.querySelector('button[type="submit"]'); const status = document.getElementById('ppm-upload-status');
            const profile = profileMap.get(document.getElementById('ppm-profile').value); const file = document.getElementById('ppm-file').files[0];
            if (!profile || !file) { notice('Kaynak profili ve fiyat listesi seçilmelidir.', 'error'); return; }
            button.disabled = true; status.textContent = 'Dosya yerel olarak ayrıştırılıyor…';
            busy(status.textContent);
            try {
                await new Promise(resolve => setTimeout(resolve, 60));
                const rows = await readFile(file, profile); if (!rows.length) throw new Error('Dosyada işlenebilir ürün satırı bulunamadı.');
                status.textContent = `${rows.length.toLocaleString('tr-TR')} satır doğrulanıyor ve katalogla eşleştiriliyor…`;
                busy(status.textContent);
                const rates = {}; const eur = document.getElementById('ppm-eur').value; const usd = document.getElementById('ppm-usd').value;
                if (eur) rates.EUR = Number(eur); if (usd) rates.USD = Number(usd);
                const session = await api('sessions', { method: 'POST', body: JSON.stringify({ profile_id: profile.id, filename: file.name, file_hash: await sha256(file), source_date: document.getElementById('ppm-source-date').value, exchange_rates: rates, rows }) });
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
            if (rows[index].source_price === null) element.cells[7].textContent = '—';
        });
        const applyFilters = () => {
            const selected = [...filters.querySelectorAll('input:checked')].map(input => input.value);
            host.querySelectorAll('tbody tr').forEach(row => { row.hidden = !selected.includes(row.dataset.group); });
        };
        filters.addEventListener('change', applyFilters); applyFilters();
        const navigation = document.createElement('div'); navigation.className = 'ppm-session-actions';
        navigation.innerHTML = `<p>${readOnly ? 'Tamamlandı — bu liste salt okunurdur.' : 'Taslak otomatik kaydedilir. Dosyayı yeniden yüklemeden Taslaklar ve Oturumlar ekranından devam edebilirsiniz.'}</p><a class="button" href="${escapeHtml(config.sessionsUrl)}">${readOnly ? 'Oturum Listesine Dön' : 'Taslağı Kaydet ve Çık'}</a> ${readOnly ? '' : '<button type="button" class="button" id="ppm-complete">Oturumu Tamamla</button>'}`;
        host.prepend(navigation);
        if (readOnly) { host.querySelector('#ppm-select-eligible').disabled = true; host.querySelector('#ppm-open-confirm').disabled = true; }
        else { host.querySelector('#ppm-complete').addEventListener('click', completeSession); }
        host.querySelector('#ppm-select-eligible').addEventListener('click', () => host.querySelectorAll('.ppm-select:not(:disabled)').forEach((box) => { box.checked = true; saveRow(box.closest('tr')); }));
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
        modal.querySelector('[data-ppm-close]').onclick = () => { modal.hidden = true; };
        document.getElementById('ppm-confirm-apply').onclick = async (event) => {
            event.currentTarget.disabled = true;
            try { const result = await api(`sessions/${config.sessionId}/apply`, { method: 'POST', body: JSON.stringify({ row_ids: selected.map((box) => Number(box.closest('tr').dataset.id)) }) }); modal.hidden = true; notice(`${result.success} ürün güncellendi, ${result.failure} ürün başarısız oldu.`, result.failure ? 'warning' : 'success'); }
            catch (error) { notice(error.message, 'error'); } finally { event.currentTarget.disabled = false; }
        };
    }

    initUpload(); initComparison();
})();
