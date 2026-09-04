(function (root, factory) {
    const core = typeof module !== 'undefined' && module.exports ? require('../../ocr-parser.js') : root.PPMOcrParser;
    const adapter = factory(core);
    core.register(adapter);
    if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
})(typeof window !== 'undefined' ? window : this, core => {
    const cleanCode = raw => {
        let code = core.fold(raw).replace(/[^A-Z0-9-]/g, '').replace(/^M[1I](?=\d)/, 'MT').replace(/^MTO(?=\d)/, 'MT0');
        const match = /^(MT(?:X|C|S)?)([A-Z0-9-]+)$/.exec(code);
        return match ? match[1] + match[2].replace(/[OQ]/g, '0').replace(/[IL]/g, '1') : '';
    };
    const validBase = value => /^MT(?:X|C|S)?\d{2,4}(?:-\d)?$/.test(value);

    return {
        id: 'metop-ocr-pdf',
        regions: [{left: 0, width: 0.327}, {left: 0.327, width: 0.673}],
        detect: text => text.includes('METOP'),
        parse(pages) {
            const output = [];
            const seen = new Set();
            const amps = [10, null, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200];
            pages.forEach((page, pageIndex) => {
                const tableLeft = page.width * 0.327;
                const tableRight = page.width * 0.964;
                const step = (tableRight - tableLeft) / amps.length;
                const codeWords = page.words
                    .filter(word => word.left < tableLeft && validBase(cleanCode(word.text)))
                    .sort((a, b) => a.top - b.top);
                codeWords.forEach((codeWord, codeIndex) => {
                    const base = cleanCode(codeWord.text);
                    const codeCenter = codeWord.top + codeWord.height / 2;
                    // The scanned table is slightly skewed: cells on the right can
                    // sit below the code cell and be split into another OCR line.
                    // Reconstruct the row by vertical proximity with a limit well
                    // below the distance to the next printed row.
                    const tolerance = Math.max(8, codeWord.height * 0.75);
                    const rowWords = page.words.filter(word => Math.abs((word.top + word.height / 2) - codeCenter) <= tolerance);
                    const name = rowWords
                        .filter(word => word.left > codeWord.left + codeWord.width && word.left < tableLeft)
                        .map(word => word.text).join(' ').replace(/[|\[\]]/g, '').trim();
                    rowWords.forEach(word => {
                        const center = word.left + word.width / 2;
                        if (center < tableLeft || center > tableRight || !/[0-9]/.test(word.text)) return;
                        const column = Math.max(0, Math.min(amps.length - 1, Math.floor((center - tableLeft) / step)));
                        const amp = amps[column];
                        const price = core.numeric(word.text);
                        if (!amp || price === null || price < 1) return;
                        const sku = `${base}-${String(amp).padStart(3, '0')}`;
                        const key = `${sku}:${price}`;
                        if (seen.has(key)) return;
                        seen.add(key);
                        output.push({
                            source_row: (pageIndex + 1) * 10000 + codeIndex + 1,
                            sku, name, price, currency: 'TRY',
                            ocr_confidence: Math.max(0, Math.min(100, (codeWord.confidence + word.confidence) / 2))
                        });
                    });
                });
            });
            return output;
        }
    };
});
