const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../assets/dist/admin.js'),'utf8')
    .replace('    initUpload(); initComparison();','window.test = {rowPayload,saleValues,formatSuggestedRow,setDigits(value){priceDigits=value;}};');
const window = {addEventListener(){}};
vm.runInNewContext(source,{window,document:{addEventListener(){}}});
const api = window.test;
const input = {value:'1234.567891',dataset:{normalPrice:'2345.678912'}};
const checkbox = {checked:false};
const row = {dataset:{status:'matched'},cells:Array.from({length:10},()=>({})),querySelector(selector){if(selector==='.ppm-sale')return input;if(selector==='input[type="checkbox"]')return checkbox;return null;}};
api.saleValues.set(input,input.value);
const original = api.rowPayload(row);
for (const digits of [0,2,4,6,0]) {
    api.setDigits(digits); api.formatSuggestedRow(row);
    assert.equal(input.value,Number('1234.567891').toFixed(digits));
    assert.equal(row.cells[9].textContent,Number('2345.678912').toLocaleString('tr-TR',{minimumFractionDigits:digits,maximumFractionDigits:digits}));
    assert.equal(api.rowPayload(row),original,'Görünüm değişikliği fiyatı değiştirdi.');
}
checkbox.checked=true;
assert.equal(JSON.parse(api.rowPayload(row)).proposed_sale,1234.567891,'Seçim fiyatı yuvarladı.');
input.value='2000'; api.saleValues.set(input,input.value);
api.setDigits(6); api.formatSuggestedRow(row);
assert.equal(input.value,'2000.000000');
assert.equal(JSON.parse(api.rowPayload(row)).proposed_sale,2000);
input.dataset.normalPrice=''; api.formatSuggestedRow(row);
assert.equal(row.cells[9].textContent,'—');
console.log('PASS: 0/2/4/6 hane, görünümde değer koruma, seçimde değer koruma, düzenleme, boş önerilen fiyat.');
