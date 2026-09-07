(function (root) {
    'use strict';
    const adapters = {};

    const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
    const hasTerm = (text, term) => {
        const normalized = fold(term).trim();
        const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`,'i').test(text);
    };

    function pageRows(items) {
        const rows = [];
        for (const item of items) {
            const text = String(item.str || '').trim();
            if (!text) continue;
            const x = Number(item.transform?.[4] || 0); const y = Number(item.transform?.[5] || 0);
            let row = rows.find(candidate => Math.abs(candidate.y - y) <= 2.5);
            if (!row) { row = {y, items:[]}; rows.push(row); }
            row.items.push({x,text});
        }
        return rows.sort((a,b) => b.y - a.y).map(row => {
            row.items.sort((a,b) => a.x - b.x);
            return {y:row.y, items:row.items, text:row.items.map(item => item.text).join(' ').replace(/\s+/g,' ').trim()};
        });
    }

    function pageLines(items) { return pageRows(items).map(row => row.text); }

    function parseNumber(value) {
        let normalized = String(value).replace(/\s/g,'');
        if (normalized.includes(',')) normalized = normalized.replace(/\./g,'').replace(',','.');
        else if (/^\d{1,3}(?:\.\d{3})+$/.test(normalized)) normalized = normalized.replace(/\./g,'');
        const number = Number(normalized);
        return Number.isFinite(number) && number >= 0 ? number : null;
    }

    function currency(line, fallback) {
        if (/\$|\bUSD\b/i.test(line)) return 'USD';
        if (/€|\bEUR\b/i.test(line)) return 'EUR';
        if (/₺|\bTRY\b|\bTL\b/i.test(line)) return 'TRY';
        return fallback;
    }

    function priceMatch(line) {
        const symbol = /(\d{1,3}(?:\.\d{3})*(?:,\d{1,6})?|\d+(?:[.,]\d{1,6})?)\s*(?:₺|€|\$|TRY|TL|EUR|USD)\s*$/i.exec(line);
        if (symbol) return {index:symbol.index, raw:symbol[1], value:parseNumber(symbol[1])};
        const pattern = /\d{1,3}(?:\.\d{3})+(?:,\d{1,6})?|\d+,\d{1,6}/g;
        const matches = [...line.matchAll(pattern)];
        if (!matches.length) return null;
        const match = matches[matches.length - 1];
        return {index:match.index, raw:match[0], value:parseNumber(match[0])};
    }

    function rowsForProfile(lines, profile) {
        const output = []; const seen = new Set(); const skuRegex = new RegExp(profile.sku_pattern, 'g');
        for (const item of lines) {
            const line = item.text; const price = priceMatch(line);
            if (!price || price.value === null) continue;
            const beforePrice = line.slice(0, price.index).trim();
            const matches = [...beforePrice.matchAll(skuRegex)].filter(match => !(profile.reject_wildcards && beforePrice.slice(match.index + match[0].length).startsWith('*')));
            if (!matches.length) continue;
            const selected = profile.sku_mode === 'all' ? matches : [profile.sku_mode === 'first' ? matches[0] : matches[matches.length - 1]];
            for (const match of selected) {
                const sku = match[0].replace(/\s+/g,' ').trim();
                const key = `${sku}\u0000${price.value}`;
                if (seen.has(key)) continue;
                seen.add(key);
                const name = beforePrice.replace(match[0], ' ').replace(/\s+/g,' ').trim();
                // One physical PDF line may contain several product codes (notably Mutlusan
                // catalogue rows). The database requires source_row to be unique per session,
                // so number the parsed products instead of reusing the physical line number.
                output.push({source_row:output.length + 1, sku, name, price:price.value, currency:currency(line, profile.default_currency)});
            }
        }
        return output;
    }

    function register(adapter) {
        if (!adapter || !adapter.id || typeof adapter.parse !== 'function') throw new Error('Geçersiz PDF ayrıştırıcı modülü.');
        if (adapters[adapter.id]) throw new Error(`PDF ayrıştırıcısı iki kez kaydedildi: ${adapter.id}`);
        adapters[adapter.id] = adapter;
    }

    async function parse(file, pdfjsLib, profiles, onProgress = () => {}) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = root.ppmConfig?.pdfWorkerUrl || '';
        const task = pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer()), standardFontDataUrl:root.ppmConfig?.pdfStandardFontsUrl || undefined});
        const document = await task.promise;
        if (document.numPages < 1 || document.numPages > 400) throw new Error('PDF sayfa sayısı desteklenen aralıkta değil.');
        const lines = [];
        for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
            const page = await document.getPage(pageNumber);
            const content = await page.getTextContent();
            pageRows(content.items).forEach((row,line) => lines.push({page:pageNumber,line,...row}));
            if (pageNumber === 1 || pageNumber % 5 === 0 || pageNumber === document.numPages) onProgress(pageNumber, document.numPages);
            page.cleanup();
        }
        const documentText = fold(lines.map(line => line.text).join('\n'));
        if (documentText.replace(/\s/g,'').length < 200) {
            if (!root.PPMOcrParser) { await document.destroy(); throw new Error('OCR okuyucu yüklenemedi. Sayfayı yenileyip tekrar deneyin.'); }
            try { return await root.PPMOcrParser.parse(document, profiles, onProgress); }
            finally { await document.destroy(); }
        }
        const candidates = profiles.filter(profile => profile.parser === 'pdf-lines' && profile.file_types.includes('pdf') && adapters[profile.id]).map(profile => {
            const terms = (profile.pdf_terms || []).filter(term => hasTerm(documentText, term)).length;
            const rows = adapters[profile.id].parse(lines, profile);
            return {profile,rows,terms};
        }).filter(candidate => candidate.terms === (candidate.profile.pdf_terms || []).length && candidate.rows.length >= 3)
          .sort((a,b) => (b.terms * 100000 + b.rows.length) - (a.terms * 100000 + a.rows.length));
        if (!candidates.length) {
            if (root.PPMOcrParser && profiles.some(profile => profile.parser === 'pdf-ocr')) {
                try { return await root.PPMOcrParser.parse(document, profiles, onProgress); }
                finally { await document.destroy(); }
            }
            await document.destroy(); throw new Error('PDF metni okundu ancak güvenli bir marka/fiyat tablosu yapısı belirlenemedi.');
        }
        if (candidates.length > 1 && candidates[0].terms === candidates[1].terms && candidates[1].rows.length >= candidates[0].rows.length * 0.8) {
            await document.destroy(); throw new Error('PDF birden fazla marka şablonuna benziyor. Güvenli seçim yapılamadığı için analiz başlatılmadı.');
        }
        const result = {profile:candidates[0].profile, rows:candidates[0].rows, pages:document.numPages};
        await document.destroy(); return result;
    }

    const parser = {pageRows,pageLines,parseNumber,priceMatch,rowsForProfile,register,parse};
    if (typeof module !== 'undefined' && module.exports) module.exports = parser;
    else root.PPMPdfParser = parser;
})(typeof window !== 'undefined' ? window : this);
