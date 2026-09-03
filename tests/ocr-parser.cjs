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

const famel = famelAdapter.parse([{width:340,height:1400,words:[
  word('SİAF GL',20,100,90), word('(SİLİKON + CAM İPLİK)',115,100,180),
  word('95 mm.',30,150,70), word('4.915.00₺',170,150,80), word('5.340.00₺',260,150,80)
]}]);
assert.equal(famel[0].sku,'95 mm2 SIAF GL'); assert.equal(famel[0].price,4915);

const famelSimh = famelAdapter.parse([{width:340,height:1400,words:[
  word('SİMH',20,100,65), word('(Çok Telli Çok Damarlı)',90,100,190),
  word('7 x 0.75 mm.',30,150,100), word('301.50₺',170,150,75)
]}]);
assert.equal(famelSimh[0].sku,'7x0,75mm2 SIMH'); assert.equal(famelSimh[0].price,301.5);

const simhFamily = famelAdapter.parse([{width:340,height:1400,words:[
  word('SİMH',20,100,65), word('(Çok Telli Çok Damarlı)',90,100,190),
  word('SİLİKON KABLO',35,120,130),
  word('8 x 1.50 mm.',30,150,100), word('634.00₺',170,150,75),
  word('8 x 2.50 mm.',30,170,100), word('980.00₺',170,170,75),
  word('10 x 1 mm.',30,190,100), word('614.00₺',170,190,75),
  word('10 x 1.5 mm.',30,210,100), word('840.00₺',170,210,75),
  word('10 x 2.5 mm.',30,230,100), word('1.21',180,230,35), word('4.00₺',216,230,45),
  word('12 x 1.5 mm.',30,250,100), word('983.00₺',170,250,75),
  word('16 x 1 mm.',30,270,100), word('932.00₺',170,270,75),
  word('16 x 1.5 mm.',30,290,100), word('1.254.00₺',170,290,75),
  word('25 x 1.5 mm.',30,310,100), word('2.100.00₺',170,310,75)
]}]);
assert.deepEqual(simhFamily.map(row => [row.sku,row.price]), [
  ['8x1,5mm2 SIMH',634],['8x2,5mm2 SIMH',980],['10x1mm2 SIMH',614],
  ['10x1,5mm2 SIMH',840],['10x2,5mm2 SIMH',1214],['12x1,5mm2 SIMH',983],
  ['16x1mm2 SIMH',932],['16x1,5mm2 SIMH',1254],['25x1,5mm2 SIMH',2100]
]);

const alignedRow = famelAdapter.parse([{width:340,height:1400,words:[
  word('SİMH SİLİKON KABLO',20,100,190),
  word('2 x 0.75 mm.',30,140,100), word('89.00₺',190,125,75),
  word('2 x 1 mm.',30,160,100), word('137.00₺',190,160,75),
  word('86.00₺',190,178,75)
]}]);
assert.deepEqual(alignedRow.map(row => [row.sku,row.price]), [['2x1mm2 SIMH',137]], 'Fiyat komşu satırdan değil aynı yatay hizadan alınmalı.');
console.log('PASS: METOP sütun SKU üretimi, KONDAŞ doğrudan kod ve FAMEL&ELCAB SİAF/SİMH OCR ayrıştırması.');
