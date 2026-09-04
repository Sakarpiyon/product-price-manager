const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pdfAdapters = ['telemecanique','mutlusan','entes','siemens','emas'];
const ocrAdapters = ['metop','kondas','famel-elcab'];
for (const name of pdfAdapters) assert.ok(fs.existsSync(path.join(root, 'assets/dist/parsers/pdf', `${name}.js`)), `PDF modülü eksik: ${name}`);
for (const name of ocrAdapters) assert.ok(fs.existsSync(path.join(root, 'assets/dist/parsers/ocr', `${name}.js`)), `OCR modülü eksik: ${name}`);

const registry = fs.readFileSync(path.join(root, 'includes/SourceProfiles/Registry.php'), 'utf8');
assert.ok(!registry.includes("'sku_pattern'"), 'Markaya özel PDF kuralı Registry içinde kalmış.');
assert.ok(!registry.includes("'header_terms'"), 'Markaya özel Excel kuralı Registry içinde kalmış.');
const admin = fs.readFileSync(path.join(root, 'assets/dist/admin.js'), 'utf8');
assert.ok(admin.includes("busy('Ürün kodları seçili marka kataloğunda doğrulanıyor…');\n        const resolved = await api('catalog-resolve-skus'"), 'SKU katalog doğrulaması yalnızca OCR dosyalarına bağlı olmamalı.');
console.log('PASS: Marka ve dosya türü ayrıştırıcıları bağımsız modüllerde, merkezi kayıt defteri yalnızca kayıt yapıyor.');
