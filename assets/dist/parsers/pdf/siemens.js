(function (root) {
    'use strict';
    const core = typeof module !== 'undefined' && module.exports ? require('../../pdf-parser.js') : root.PPMPdfParser;
    const money = /^\d{1,3}(?:\.\d{3})*,\d{2}$/;

    function positionedPrices(lines, profile) {
        const output = [];
        const skuRegex = new RegExp(`^(?:${profile.sku_pattern})$`, 'i');
        for (const row of lines) {
            if (!row.items) continue;
            for (let index = 0; index < row.items.length - 1; index++) {
                const code = row.items[index];
                const price = row.items[index + 1];
                if (!skuRegex.test(code.text) || !money.test(price.text)) continue;
                if (price.x <= code.x || price.x - code.x > 100) continue;
                output.push({source_row:0, sku:code.text.trim(), name:'', price:core.parseNumber(price.text), currency:'TRY'});
            }
        }
        return output;
    }

    function replacementRows(lines, profile, pricedRows) {
        const priceBySku = new Map(pricedRows.map(row => [row.sku.toUpperCase(), row.price]));
        const output = [];
        const skuRegex = new RegExp(profile.sku_pattern, 'g');
        for (const row of lines) {
            if (!row.items || core.priceMatch(row.text)) continue;
            const codes = [...row.text.matchAll(skuRegex)].map(match => match[0].trim());
            if (codes.length !== 2 || !/^3UA/i.test(codes[0]) || !/^3RU/i.test(codes[1])) continue;
            const replacementPrice = priceBySku.get(codes[1].toUpperCase());
            if (replacementPrice === undefined) continue;
            output.push({source_row:0, sku:codes[0], name:`Yerine geçen ürün: ${codes[1]}`, price:replacementPrice, currency:'TRY'});
        }
        return output;
    }

    const adapter = {
        id:'siemens-pdf',
        parse(lines, profile) {
            const generic = core.rowsForProfile(lines, profile);
            const positioned = positionedPrices(lines, profile);
            const combined = [...generic, ...positioned, ...replacementRows(lines, profile, [...generic, ...positioned])];
            const seen = new Set();
            return combined.filter(row => {
                if (row.price === null) return false;
                const key = `${row.sku.toUpperCase()}\u0000${row.price}`;
                if (seen.has(key)) return false;
                seen.add(key); return true;
            }).map((row,index) => ({...row, source_row:index + 1}));
        }
    };
    core.register(adapter);
    if (typeof module !== 'undefined' && module.exports) module.exports=adapter;
})(typeof window !== 'undefined' ? window : this);
