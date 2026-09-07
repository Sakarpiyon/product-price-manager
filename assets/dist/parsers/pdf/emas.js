(function (root) {
    'use strict';
    const core = typeof module !== 'undefined' && module.exports ? require('../../pdf-parser.js') : root.PPMPdfParser;
    const cleanSku = value => String(value || '').replace(/\*+$/, '');
    const numeric = /^\d{1,3}(?:\.\d{3})*(?:,\d+)?$|^\d+(?:[.,]\d+)?$/;

    function visibleCodeItem(row, profile) {
        if (!row.items) return null;
        const skuRegex = new RegExp(profile.sku_pattern, 'g');
        return row.items.find(item => item.x >= 130 && item.x <= 190 && [...item.text.matchAll(skuRegex)].length) || null;
    }

    function tabularRows(lines, profile) {
        const output = [];
        for (const row of lines) {
            const price = core.priceMatch(row.text);
            if (!price || price.value === null) continue;
            // EMAS price tables keep the visible product-code column around
            // x=150. Some pages also expose hidden index/reference columns at
            // x=28 and x=93; those must never replace the visible SKU.
            const codeItem = visibleCodeItem(row, profile);
            if (!codeItem) continue;
            const skuRegex = new RegExp(profile.sku_pattern, 'g');
            const match = [...codeItem.text.matchAll(skuRegex)][0];
            output.push({source_row:0, sku:cleanSku(match[0]), name:'', price:price.value, currency:'TRY'});
        }
        return output;
    }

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
            // Once a row has a SKU in the real visible code column, do not let
            // the generic parser emit hidden left-side reference/index codes.
            const genericLines = lines.filter(row => !visibleCodeItem(row, profile));
            const combined = [...core.rowsForProfile(genericLines, profile), ...tabularRows(lines, profile), ...matrixRows(lines, profile)];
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
