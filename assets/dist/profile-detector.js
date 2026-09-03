(function (root) {
    'use strict';
    const normalize = value => String(value ?? '').trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');

    function column(headers, exact, contains) {
        const matches = headers.map((value, index) => ({ value: normalize(value), index }))
            .filter(item => exact ? item.value === normalize(exact) : contains && item.value.includes(normalize(contains)));
        return matches.length === 1 ? matches[0].index : -1;
    }

    // Sheet names and filenames are not sufficient evidence: require the complete column contract.
    function findMatches(sheets, profiles, manufacturer, extension) {
        const candidates = profiles.filter(profile => (!manufacturer || profile.manufacturer === manufacturer) && !profile.parser &&
            (profile.file_types.includes(extension) || (extension === 'csv' && profile.file_types.includes('xlsx'))));
        const matches = [];
        for (const profile of candidates) {
            for (const sheet of sheets) {
                for (let index = 0; index < Math.min(sheet.rows.length, 80); index++) {
                    const headers = sheet.rows[index] || [];
                    const columns = {};
                    for (const field of ['sku', 'name', 'price', 'currency']) {
                        const exact = profile.columns[field]; const contains = profile.columns[field + '_contains'];
                        columns[field] = column(headers, exact, contains);
                    }
                    const required = ['sku', 'price', ...['name', 'currency'].filter(field => profile.columns[field] || profile.columns[field + '_contains'])];
                    if (required.some(field => columns[field] < 0)) continue;
                    if (new Set(required.map(field => columns[field])).size !== required.length) continue;
                    const labels = headers.map(normalize);
                    if (!(profile.header_terms || []).every(term => labels.some(label => label.includes(normalize(term))))) continue;
                    const hasData = sheet.rows.slice(index + 1).some(row => String(row[columns.sku] ?? '').trim() && String(row[columns.price] ?? '').trim());
                    if (!hasData) continue;
                    matches.push({ profile, sheet, headerIndex: index, columns });
                    break; // A repeated header within the same table is not another template.
                }
            }
        }
        return matches;
    }

    function detect(sheets, profiles, manufacturer, extension) {
        const matches = findMatches(sheets, profiles, manufacturer, extension);
        if (!matches.length) throw new Error('Dosyanın yapısı seçilen markanın desteklenen şablonlarıyla eşleşmedi. Markayı ve dosyayı kontrol edin.');
        if (matches.length !== 1) throw new Error('Dosyada birden fazla uyumlu tablo veya şablon bulundu. Güvenli seçim yapılamadığı için analiz durduruldu. Tek fiyat tablosu içeren dosya yükleyin.');
        return matches[0];
    }

    const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i');
    const aliases = { 'Schneider Electric': ['schneider electric', 'schneider'], 'Telemecanique Sensors': ['telemecanique sensors', 'telemecanique'], 'FAMEL&ELCAB': ['famel', 'elcab'] };

    function textBrands(match, manufacturers) {
        // Filename, worksheet name and incidental product descriptions are not brand proof.
        const headers = match.sheet.rows[match.headerIndex];
        const brandColumns = headers.map((cell, i) => /^(marka|uretici|brand|manufacturer)$/.test(fold(cell).trim()) ? i : -1).filter(i => i >= 0);
        const texts = match.sheet.rows.slice(0, match.headerIndex).flat().map(fold);
        for (const row of match.sheet.rows.slice(match.headerIndex + 1)) {
            for (const column of brandColumns) texts.push(fold(row[column]));
        }
        return manufacturers.filter(brand => (aliases[brand] || [fold(brand)]).some(alias => {
            const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const pattern = new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`);
            return texts.some(text => pattern.test(text));
        }));
    }

    function sampleSkus(rows, limit = 200) {
        const unique = [...new Set(rows.map(row => String(row.sku).trim()).filter(Boolean))];
        if (unique.length <= limit) return unique;
        return Array.from({length:limit}, (_, i) => unique[Math.floor(i * (unique.length - 1) / (limit - 1))]);
    }

    function assess(manufacturer, declared, evidence) {
        const foreign = Object.entries(evidence.brands).filter(([brand, count]) => brand !== manufacturer && count > 0);
        if (declared.some(brand => brand !== manufacturer) || foreign.length || evidence.conflicting > 0) {
            return { blocked:true, reason:'Dosyadaki marka bilgisi veya kontrol edilen ürün kodları şablonun markasıyla çelişiyor. Karışık ya da yanlış marka dosyası olabilir; analiz durduruldu.' };
        }
        const count = evidence.brands[manufacturer] || 0;
        return { blocked:false, strong:declared.includes(manufacturer) || count >= 3, count };
    }

    const detector = { detect, findMatches, textBrands, sampleSkus, assess };
    if (typeof module !== 'undefined' && module.exports) module.exports = detector;
    else root.PPMProfileDetector = detector;
})(typeof window !== 'undefined' ? window : this);
