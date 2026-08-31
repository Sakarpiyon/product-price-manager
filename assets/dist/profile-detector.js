(function (root) {
    'use strict';
    const normalize = value => String(value ?? '').trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');

    function column(headers, exact, contains) {
        const matches = headers.map((value, index) => ({ value: normalize(value), index }))
            .filter(item => exact ? item.value === normalize(exact) : contains && item.value.includes(normalize(contains)));
        return matches.length === 1 ? matches[0].index : -1;
    }

    // Sheet names and filenames are not sufficient evidence: require the complete column contract.
    function detect(sheets, profiles, manufacturer, extension) {
        const candidates = profiles.filter(profile => profile.manufacturer === manufacturer && !profile.parser &&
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
        if (!matches.length) throw new Error('Dosyanın yapısı seçilen markanın desteklenen şablonlarıyla eşleşmedi. Markayı ve dosyayı kontrol edin.');
        if (matches.length !== 1) throw new Error('Dosyada birden fazla uyumlu tablo veya şablon bulundu. Güvenli seçim yapılamadığı için analiz durduruldu. Tek fiyat tablosu içeren dosya yükleyin.');
        return matches[0];
    }

    const detector = { detect };
    if (typeof module !== 'undefined' && module.exports) module.exports = detector;
    else root.PPMProfileDetector = detector;
})(typeof window !== 'undefined' ? window : this);
