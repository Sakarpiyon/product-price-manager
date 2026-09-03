const assert = require('node:assert/strict');
const parser = require('../assets/dist/ocr-parser.js');
const metopAdapter = require('../assets/dist/parsers/ocr/metop.js');
const kondasAdapter = require('../assets/dist/parsers/ocr/kondas.js');
const famelAdapter = require('../assets/dist/parsers/ocr/famel-elcab.js');
const word = (text,left,top,width=35,height=12) => ({text,left,top,width,height,confidence:90,block:1,paragraph:1,line:1});

const metop = metopAdapter.parse([{width:1000,height:1400,words:[
  word('MT015',60,100,50), word('Bir Fazlı Şalter',130,100,150), word('334',333,100), word('401',424,100), word('864',651,100)
]}]);
assert.deepEqual(metop.map(row => [row.sku,row.price]), [['MT015-010',334],['MT015-016',401],['MT015-050',864]]);

const kondas = kondasAdapter.parse([{width:1000,height:1400,words:[
  word('YG12D01X0',400,100,80), word('100',500,100), word('1.735,00',600,100,60), word('6',700,100)
]}]);
assert.equal(kondas[0].sku,'YG12D01X0'); assert.equal(kondas[0].price,1735);

const famel = famelAdapter.parse([{width:1000,height:1400,words:[
  word('SİAF GL',20,100,90), word('(SİLİKON + CAM İPLİK)',115,100,180),
  word('95 mm.',30,150,70), word('4.915.00₺',170,150,80), word('5.340.00₺',260,150,80)
]}]);
assert.equal(famel[0].sku,'95 mm2 SIAF GL'); assert.equal(famel[0].price,4915);

const famelSimh = famelAdapter.parse([{width:1000,height:1400,words:[
  word('SİMH',20,100,65), word('(Çok Telli Çok Damarlı)',90,100,190),
  word('7 x 0.75 mm.',30,150,100), word('301.50₺',170,150,75)
]}]);
assert.equal(famelSimh[0].sku,'7x0,75mm2 SIMH'); assert.equal(famelSimh[0].price,301.5);
console.log('PASS: METOP sütun SKU üretimi, KONDAŞ doğrudan kod ve FAMEL&ELCAB SİAF/SİMH OCR ayrıştırması.');
