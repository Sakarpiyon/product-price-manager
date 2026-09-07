(function (root) {
    'use strict';
    const core = typeof module !== 'undefined' && module.exports ? require('../../pdf-parser.js') : root.PPMPdfParser;
    const cleanSku = value => String(value || '').replace(/\*+$/, '');
    const numeric = /^\d{1,3}(?:\.\d{3})*(?:,\d+)?$|^\d+(?:[.,]\d+)?$/;

    function matrixRows(lines, profile) {
        const output = [];
        const skuRegex = new RegExp(profile.sku_pattern, 'g');
        for (let index = 0; index < lines.length; index++) {
            const codeRow = lines[index];
            if (!/Ürün\s+Kodu/i.test(codeRow.text) || !codeRow.items) continue;
            const priceRow = lines.slice(index + 1, index + 5).find(row => row.page === codeRow.page && /Birim\s+Fiyat/i.test(row.text) && row.items);
            if (!priceRow) continue;
            const prices = priceRow.items
                .filter(item => numeric.test(item.text))
                .map(item => ({x:item.x, value:core.parseNumber(item.text)}))
                .filter(item => item.value !== null);
            const codes = [];
            codeRow.items.forEach(item => {
                for (const match of item.text.matchAll(skuRegex)) codes.push({x:item.x, sku:cleanSku(match[0])});
            });
            for (const code of codes) {
                const candidates = prices.slice().sort((a,b) => Math.abs(a.x-code.x)-Math.abs(b.x-code.x));
                if (!candidates.length || Math.abs(candidates[0].x-code.x) > 35) continue;
                output.push({source_row:0, sku:code.sku, name:'', price:candidates[0].value, currency:'TRY'});
            }
        }
        return output;
    }

    const adapter = {
        id: 'emas-pdf',
        parse(lines, profile) {
            const combined = [...core.rowsForProfile(lines, profile), ...matrixRows(lines, profile)];
            const seen = new Set();
            return combined.filter(row => {
                const key = `${row.sku}\u0000${row.price}`;
                if (seen.has(key)) return false;
                seen.add(key); return true;
            }).map((row,index) => ({...row, source_row:index + 1}));
        }
    };
    core.register(adapter);
    if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
})(typeof window !== 'undefined' ? window : this);
