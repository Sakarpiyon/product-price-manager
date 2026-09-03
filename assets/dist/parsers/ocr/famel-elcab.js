(function (root, factory) {
    const core = typeof module !== 'undefined' && module.exports ? require('../../ocr-parser.js') : root.PPMOcrParser;
    const adapter = factory(core);
    core.register(adapter);
    if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
})(typeof window !== 'undefined' ? window : this, core => {
    const SIAF_GL_SIZES = [0.35,0.5,0.75,1,1.5,2.5,4,6,10,16,25,35,50,70,95];
    const NMH_SIZES = ['2x0,75','2x1','2x1,5','2x2,5','3x0,75','3x1','3x1,5','3x2,5','4x0,75','4x1','4x1,5','4x2,5','4x4','5x1,5','5x2,5'];
    function formatSection(raw) {
        const value = core.numeric(raw);
        if (value === null) return '';
        return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
    }

    function formatCableSection(raw) {
        const compact = String(raw || '').replace(/\s+/g, '').replace(',', '.');
        const ocrDecimals = {'050':0.5, '50':0.5, '075':0.75, '75':0.75, '15':1.5, '25':2.5};
        return formatSection(Object.prototype.hasOwnProperty.call(ocrDecimals, compact) ? ocrDecimals[compact] : compact);
    }

    function parsePrice(raw) {
        let text = String(raw || '').replace(/[^0-9.,]/g, '');
        let match = /^(\d{1,3}(?:\.\d{3})+)[.,]?00[06]?$/.exec(text);
        if (match) return Number(match[1].replace(/\./g, ''));
        match = /^(\d+)[.,]?00[06]$/.exec(text);
        if (match) return Number(match[1]);
        match = /^(\d{1,3}(?:\.\d{3})+)\.(\d{2})[06]$/.exec(text);
        if (match) return Number(`${match[1].replace(/\./g, '')}.${match[2]}`);
        match = /^(\d+)\.(\d{2})[06]$/.exec(text);
        if (match) return Number(`${match[1]}.${match[2]}`);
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
        if (token === '26' && previous >= 16 && previous < 25) value = 25;
        if (!token.includes('.') && /^0\d{2}$/.test(token)) value /= 100;
        else if (!token.includes('.') && (token === '15' || token === '25') && value <= previous) value /= 10;
        else if (!token.includes('.') && token === '15' && previous < 1.5) value = 1.5;
        else if (!token.includes('.') && token === '25' && previous < 2.5) value = 2.5;
        return value > previous ? value : null;
    }

    function pageColumns(page) {
        const regionIndexes = [...new Set(page.words.map(word => word.regionIndex).filter(value => value !== undefined))];
        if (!regionIndexes.length) return [page];
        const headingWords = [];
        core.linesFromWords(page.fullWords || []).forEach(line => {
            let cluster = [];
            const flush = () => {
                if (!cluster.length) return;
                const text = core.fold(cluster.map(word => word.text).join(' '));
                if (/SIAF|SIMH|(?:KAUCUK.*NMH|NMH.*KAUCUK)|BUJI|KAYNAK|MAKARON/.test(text)) headingWords.push(...cluster);
                cluster = [];
            };
            line.words.forEach(word => {
                const prior = cluster[cluster.length - 1];
                if (prior && word.left - (prior.left + prior.width) > Math.max(70, page.width * 0.035)) flush();
                cluster.push(word);
            });
            flush();
        });
        return regionIndexes.map(regionIndex => {
            const source = page.words.filter(word => word.regionIndex === regionIndex);
            const left = source[0].regionLeft;
            const right = left + source[0].regionWidth;
            const injected = headingWords.filter(word => word.left + word.width / 2 >= left && word.left + word.width / 2 <= right);
            return {
                width: source[0].regionWidth,
                height: page.height,
                regionIndex,
                words: source.map(word => ({...word, left:word.left - left})).concat(injected.map(word => ({...word, left:word.left - left})))
            };
        });
    }

    function parseColumn(column, pageIndex, output, seen) {
        const lines = core.linesFromWords(column.words);
        const headings = [];
        lines.forEach(line => {
            const text = core.fold(line.text);
            let group = '';
            if (/SIAF\s*GL/.test(text)) group = 'SIAF GL';
            else if (/SIAF/.test(text) && !/GL/.test(text)) group = 'SIAF';
            else if (/(?:KAUCUK.*NMH|NMH.*KAUCUK)/.test(text)) group = 'NMH';
            else if (/SIMH/.test(text)) group = 'SIMH';
            else if (/BUJI|KAYNAK|KAUCUK|MAKARON/.test(text)) group = 'OTHER';
            if (group && !/ANMA\s*KESITI/.test(text)) headings.push({group, top:line.top, left:line.left});
        });

        const headers = lines.filter(line => /A[NM]+A\s*KESITI/.test(core.fold(line.text).replace(/\s+/g, '')));
        headings.forEach(heading => {
            if (!headers.some(header => header.top > heading.top && header.top - heading.top < 220)) {
                headers.push({top:heading.top + 1, left:heading.left, synthetic:true});
            }
        });
        headers.sort((a,b) => a.top - b.top);
        const sections = headers.map((header, index) => {
            const heading = headings.filter(item => item.top < header.top && header.top - item.top < 220).sort((a,b) => b.top - a.top)[0];
            return heading ? {group:heading.group, start:header.top, end:headers[index + 1]?.top ?? Infinity} : null;
        }).filter(Boolean);

        const previous = {'SIAF':-1, 'SIAF GL':-1};
        const previousPrice = {'SIAF':0, 'SIAF GL':0};
        const previousCore = new Map();
        const previousNmhIndex = new Map();
        lines.forEach((line, lineIndex) => {
            const section = sections.find(item => item.start < line.top && line.top < item.end);
            if (!section || section.group === 'OTHER') return;
            const heading = {group:section.group};
            const text = line.text.replace(/\s+/g, ' ');
            let sku = ''; let amount = null; let priceWord = null;

            if (heading.group === 'SIAF GL' || heading.group === 'SIAF') {
                const numericWords = line.words.filter(word => /\d/.test(word.text)).sort((a,b) => a.left - b.left);
                let sizeValue = parseSection(text, previous[heading.group]);
                const inferred = sizeValue === null && heading.group === 'SIAF GL' && numericWords.length >= 2;
                if (inferred) sizeValue = SIAF_GL_SIZES.find(value => value > previous[heading.group]) ?? null;
                if (sizeValue === null) return;
                priceWord = numericWords[inferred ? 0 : 1];
                if (inferred && priceWord && priceWord.left < column.width * 0.42) return;
                if (!priceWord) return;
                amount = parsePrice(priceWord.text);
                const size = formatSection(sizeValue);
                if (amount === null || amount <= previousPrice[heading.group]) return;
                if (previousPrice[heading.group] && amount > previousPrice[heading.group] * Math.max(4, sizeValue / Math.max(previous[heading.group], 0.01) * 3)) return;
                previous[heading.group] = sizeValue; previousPrice[heading.group] = amount;
                sku = heading.group === 'SIAF GL' ? `${size} mm2 SIAF GL` : `${size} SIAF`;
            } else if (heading.group === 'SIMH' || heading.group === 'NMH') {
                const cable = /([—-]?\s*\d{1,2})\s*[xX×]\s*(\d+(?:[.,]\d+)?)[iIlL]?\s*mm/i.exec(text);
                const numericWords = line.words.filter(word => /\d/.test(word.text)).sort((a,b) => a.left - b.left);
                priceWord = numericWords[numericWords.length - 1];
                if (!priceWord) return;
                if (!cable && priceWord.left < column.width * 0.42) return;
                amount = parsePrice(priceWord.text);
                if (amount === null) return;
                if (heading.group === 'NMH') {
                    const parsedKey = cable ? `${Number(cable[1].replace(/[^0-9]/g, ''))}x${formatCableSection(cable[2])}` : '';
                    let index = NMH_SIZES.indexOf(parsedKey);
                    const priorIndex = previousNmhIndex.get(section) ?? -1;
                    if (index < 0 && numericWords.length) index = priorIndex + 1;
                    if (index <= priorIndex || index >= NMH_SIZES.length) return;
                    previousNmhIndex.set(section, index);
                    sku = `${NMH_SIZES[index]}mm2 NMH`;
                } else {
                    if (!cable) return;
                    const priorCore = previousCore.get(section) || 0;
                    const damagedPrefix = /^[—-]/.test(cable[1].trim());
                    let cores = Number(cable[1].replace(/[^0-9]/g, ''));
                    if (damagedPrefix && priorCore >= 10 && cores < priorCore) cores += 20;
                    if (!cores || cores < priorCore) return;
                    previousCore.set(section, cores);
                    sku = `${cores}x${formatCableSection(cable[2])}mm2 SIMH`;
                }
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
        regions:[
            {left:0.01,width:0.34,top:0.40,height:0.42},
            {left:0.69,width:0.27,top:0.48,height:0.34},
            {left:0,width:0.36},{left:0.32,width:0.36},{left:0.64,width:0.36}
        ],
        detect:text => text.includes('FAMEL'),
        parse(pages) {
            const output = []; const seen = new Set();
            pages.forEach((page, pageIndex) => pageColumns(page).forEach(column => parseColumn(column, pageIndex, output, seen)));
            return output;
        }
    };
});
