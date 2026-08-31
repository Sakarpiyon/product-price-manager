const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { detect } = require('../assets/dist/profile-detector.js');
const root = path.resolve(__dirname, '..');
const profiles = JSON.parse(execFileSync(process.argv[2] || 'php', ['-r', `require 'tests/bootstrap.php'; echo json_encode(array_map(fn($p) => $p->browser_config(), (new ProductPriceManager\\SourceProfiles\\Registry())->all()));`], {cwd: root, encoding:'utf8'}));
const excel = profiles.filter(p => !p.parser);
function fixture(profile) {
    const headers = ['sku','name','price','currency'].map(field => profile.columns[field] || profile.columns[field+'_contains']).filter(Boolean);
    return {name:'Yeniden adlandırılan sayfa',rows:[headers,['TEST-SKU-01','Test ürün',12.50,'TRY'].slice(0,headers.length)]};
}
for (const profile of excel) {
    assert.equal(detect([fixture(profile)], profiles, profile.manufacturer, 'xlsx').profile.id, profile.id);
    assert.equal(detect([fixture(profile)], profiles, profile.manufacturer, 'csv').profile.id, profile.id);
}
const schneider = excel.filter(p => p.manufacturer === 'Schneider Electric');
assert.throws(() => detect(schneider.map(fixture), profiles, 'Schneider Electric', 'xlsx'), /birden fazla/);
const sample = fixture(schneider[0]);
assert.throws(() => detect([sample], profiles, 'EMAS', 'xlsx'), /eşleşmedi/);
assert.throws(() => detect([{name:'Boş',rows:[]}], profiles, 'Schneider Electric','xlsx'), /eşleşmedi/);
assert.throws(() => detect([sample,sample], profiles,'Schneider Electric','xlsx'), /birden fazla/);
const missingCurrency = structuredClone(sample); missingCurrency.rows[0].pop();
assert.throws(() => detect([missingCurrency], profiles,'Schneider Electric','xlsx'), /eşleşmedi/);
const duplicateHeader = structuredClone(sample); duplicateHeader.rows[0].push('Ref');
assert.throws(() => detect([duplicateHeader], profiles,'Schneider Electric','xlsx'), /eşleşmedi/);
console.log('PASS: 6 Excel/CSV profili, yeniden adlandırılan sayfa, yanlış marka, boş dosya, belirsiz tablo, eksik ve yinelenen sütunlar.');

if (process.argv[3]) {
    const XLSX = require('../assets/vendor/xlsx.full.min.js');
    const files = [
        ['20 Nisan 2026 Alçak Gerilim Fiyat Listesi.xlsx','schneider-low-voltage-xlsx'],
        ['20 Nisan 2026 Endüstriyel Otomasyon Fiyat Listesi.xlsx','schneider-industrial-xlsx'],
        ['SCHNEIDER YENİ LİSTE.xlsx','schneider-main-xlsx'],
        ['EMAS 2026  EXCEL GÜNCEL FİYAT LİSTE.xlsx','emas-xlsx'],
        ['ENTES  2026_07_01.xlsx','entes-xlsx'],
        ['SİEMENS 2026  SS_FL_2026_04_06.xlsx','siemens-xlsx'],
    ];
    for (const [file,id] of files) {
        const workbook = XLSX.read(fs.readFileSync(path.join(process.argv[3],file)), {type:'buffer'});
        const sheets = workbook.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,raw:true,defval:''})}));
        const profile = profiles.find(p=>p.id===id);
        assert.equal(detect(sheets,profiles,profile.manufacturer,'xlsx').profile.id,id);
        console.log('PASS örnek: '+id);
    }
}
