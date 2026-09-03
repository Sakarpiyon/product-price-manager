(function (root, factory) {
    const core = typeof module !== 'undefined' && module.exports ? require('../../ocr-parser.js') : root.PPMOcrParser;
    const adapter = factory(core);
    core.register(adapter);
    if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
})(typeof window !== 'undefined' ? window : this, core => {
    function formatSection(raw) {
        const value = core.numeric(raw);
        if (value === null) return '';
        return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
    }

    function parsePrice(raw) {
        let text = String(raw || '').replace(/[^0-9.,]/g, '');
        const grouped = /^(\d{1,3}(?:\.\d{3})+)\.(\d{2})\d?$/.exec(text);
        if (grouped) text = `${grouped[1].replace(/\./g, '')},${grouped[2]}`;
        const noisy = /^(\d+(?:\.\d{3})*)[.,](\d{2})\d$/.exec(text);
        if (noisy) text = `${noisy[1]},${noisy[2]}`;
        return core.numeric(text);
    }

    function parseSection(text, previous) {
        const match = /([0-9]+(?:[.,][0-9]+)?)\s*mm/i.exec(text);
        if (!match) return null;
        const token = match[1].replace(',', '.');
        let value = Number(token);
        if (!token.includes('.') && /^0\d{2}$/.test(token)) value /= 100;
        else if (!token.includes('.') && (token === '15' || token === '25') && value <= previous) value /= 10;
        else if (!token.includes('.') && token === '15' && previous < 1.5) value = 1.5;
        else if (!token.includes('.') && token === '25' && previous < 2.5) value = 2.5;
        return value > previous ? value : null;
    }

    function pageColumns(page) {
        const regionIndexes = [...new Set(page.words.map(word => word.regionIndex).filter(value => value !== undefined))];
        if (!regionIndexes.length) return [page];
        return regionIndexes.map(regionIndex => {
            const source = page.words.filter(word => word.regionIndex === regionIndex);
            const left = source[0].regionLeft;
            return {
                width: source[0].regionWidth,
                height: page.height,
                regionIndex,
                words: source.map(word => ({...word, left:word.left - left}))
            };
        });
    }

    function alignedPriceWord(column, line) {
        const lineCenter = line.words.reduce((sum, word) => sum + word.top + word.height / 2, 0) / line.words.length;
        const rowHeight = Math.max(...line.words.map(word => word.height), 8);
        const candidates = column.words.filter(word => {
            const centerX = word.left + word.width / 2;
            const centerY = word.top + word.height / 2;
            return centerX > column.width * 0.48 && /\d/.test(word.text) && Math.abs(centerY - lineCenter) <= rowHeight * 0.75;
        }).sort((a,b) => {
            const deltaA = Math.abs(a.top + a.height / 2 - lineCenter);
            const deltaB = Math.abs(b.top + b.height / 2 - lineCenter);
            return deltaA - deltaB || b.confidence - a.confidence;
        });
        return candidates[0] || null;
    }

    function parseColumn(column, pageIndex, output, seen) {
        const lines = core.linesFromWords(column.words);
        const headings = [];
        lines.forEach(line => {
            const text = core.fold(line.text);
            let group = '';
            if (/SIAF\s*GL/.test(text)) group = 'SIAF GL';
            else if (/SIAF/.test(text) && !/GL/.test(text)) group = 'SIAF';
            else if (/SIMH|SILIKON\s*KABLO/.test(text)) group = 'SIMH';
            else if (/BUJI|KAYNAK|KAUCUK|MAKARON/.test(text)) group = 'OTHER';
            if (group && !/ANMA\s*KESITI/.test(text)) headings.push({group, top:line.top, left:line.left});
        });

        const previous = {'SIAF':-1, 'SIAF GL':-1};
        const previousPrice = {'SIAF':0, 'SIAF GL':0};
        lines.forEach((line, lineIndex) => {
            const heading = headings.filter(item => item.top < line.top && Math.abs(item.left - line.left) < column.width * 0.30).sort((a,b) => b.top - a.top)[0];
            if (!heading || heading.group === 'OTHER') return;
            const text = line.text.replace(/\s+/g, ' ');
            let sku = ''; let amount = null; let priceWord = null;

            if (heading.group === 'SIAF GL' || heading.group === 'SIAF') {
                const sizeValue = parseSection(text, previous[heading.group]);
                if (sizeValue === null) return;
                const numericWords = line.words.filter(word => /\d/.test(word.text)).sort((a,b) => a.left - b.left);
                priceWord = numericWords[1];
                if (!priceWord) return;
                amount = parsePrice(priceWord.text);
                const size = formatSection(sizeValue);
                if (amount === null || amount <= previousPrice[heading.group]) return;
                if (previousPrice[heading.group] && amount > previousPrice[heading.group] * Math.max(4, sizeValue / Math.max(previous[heading.group], 0.01) * 3)) return;
                previous[heading.group] = sizeValue; previousPrice[heading.group] = amount;
                sku = heading.group === 'SIAF GL' ? `${size} mm2 SIAF GL` : `${size} SIAF`;
            } else if (heading.group === 'SIMH') {
                const cable = /(\d{1,2})\s*[xX×]\s*(\d+(?:[.,]\d+)?)\s*mm/i.exec(text);
                if (!cable) return;
                priceWord = alignedPriceWord(column, line);
                if (!priceWord) return;
                amount = parsePrice(priceWord.text);
                if (amount === null) return;
                sku = `${Number(cable[1])}x${formatSection(cable[2])}mm2 SIMH`;
            }

            if (!sku || amount === null || amount < 1 || seen.has(sku)) return;
            seen.add(sku);
            output.push({
                source_row:(pageIndex + 1) * 10000 + (column.regionIndex || 0) * 1000 + lineIndex + 1,
                sku, name:`FAMEL ${heading.group}`, price:amount, currency:'TRY',
                ocr_confidence:Math.max(0, Math.min(100, priceWord ? priceWord.confidence : 0))
            });
        });
    }

    return {
        id:'famel-elcab-ocr-pdf',
        regions:[{left:0,width:0.36},{left:0.32,width:0.36},{left:0.64,width:0.36}],
        detect:text => text.includes('FAMEL'),
        parse(pages) {
            const output = []; const seen = new Set();
            pages.forEach((page, pageIndex) => pageColumns(page).forEach(column => parseColumn(column, pageIndex, output, seen)));
            return output;
        }
    };
});
