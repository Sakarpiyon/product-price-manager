const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../assets/dist/admin.js'), 'utf8')
    .replace('    initUpload(); initComparison();', 'window.test = { apiUrl };');
for (const base of ['http://localhost:8080/index.php?rest_route=/product-price-manager/v1/', 'http://localhost:8080/wp-json/product-price-manager/v1/']) {
    const window = { ppmConfig: {restUrl:base}, addEventListener() {} };
    vm.runInNewContext(source, { window, document: { addEventListener() {} } });
    const url = new URL(window.test.apiUrl('catalog-counts?manufacturer=Schneider%20Electric'));
    assert.equal(url.searchParams.get('manufacturer'), 'Schneider Electric');
    if (base.includes('rest_route')) assert.equal(url.searchParams.get('rest_route'), '/product-price-manager/v1/catalog-counts');
    else assert.equal(url.pathname, '/wp-json/product-price-manager/v1/catalog-counts');
    assert.equal(window.test.apiUrl('sessions/3'), base + 'sessions/3');
}
console.log('PASS: sade ve kalıcı bağlantılı REST adresleri, marka parametresi ve oturum adresi.');
