const assert = require('node:assert/strict');
const parser = require('../assets/dist/ocr-parser.js');
const pdfParser = require('../assets/dist/pdf-parser.js');
const metopAdapter = require('../assets/dist/parsers/ocr/metop.js');
const kondasAdapter = require('../assets/dist/parsers/ocr/kondas.js');
const kondasPdfAdapter = require('../assets/dist/parsers/pdf/kondas.js');
const famelAdapter = require('../assets/dist/parsers/ocr/famel-elcab.js');
const word = (text,left,top,width=35,height=12) => ({text,left,top,width,height,confidence:90,block:1,paragraph:1,line:1});
assert.deepEqual(metopAdapter.regions[0], {left:0.058,width:0.06,pageSegMode:6,charWhitelist:'MTXC0123456789-'}, 'METOP ürün kodu sütunu tek sütun modu ve güvenli karakter listesiyle okunmalı.');

const metop = metopAdapter.parse([{width:1000,height:1400,words:[
  word('MT015',60,100,50), word('Bir Fazlı Şalter',130,100,150), word('334',333,100), word('401',424,100), word('864',651,100)
]}]);
assert.deepEqual(metop.map(row => [row.sku,row.price]), [['MT015-010',334],['MT015-016',401],['MT015-050',864]]);
const metopSkewedTopRow = metopAdapter.parse([{width:1000,height:1400,words:[
  word('MTO19',35,100,50), word('Üç Fazlı Şalter',120,104,150), word('472',333,108), word('577',424,108), word('1480',651,108)
]}]);
assert.deepEqual(metopSkewedTopRow.map(row => [row.sku,row.price]), [['MT019-010',472],['MT019-016',577],['MT019-050',1480]]);

const kondas = kondasAdapter.parse([{width:1000,height:1400,words:[
  word('YG12D01X0',400,100,80), word('100',500,100), word('1.735,00',600,100,60), word('6',700,100)
]}]);
assert.equal(kondas[0].sku,'YG12D01X0'); assert.equal(kondas[0].price,1735);
assert.equal(kondasAdapter.detect('NISAN 2026 FIYAT LISTESI EKONJAS URUN KODU BIRIM FIYAT TL'),true);
assert.equal(kondasAdapter.detect('URUN KODU Y412M01X0 KAPASITE BIRIM FIYAT TL'),true);
assert.equal(kondasAdapter.detect('GENEL URUN KODU VE BIRIM FIYAT LISTESI'),false);
const kondasPdf = kondasPdfAdapter.parse([
  {page:1,line:0,text:'10 30 Y412M01X0 602 3850,00 4'},
  {page:2,line:1,text:'0,5 1,5 Z412M01B0 30 630,00 12'},
  {page:3,line:2,text:'100 121,2 X41512DI00 18850,00 3'}
]);
assert.deepEqual(kondasPdf.map(row=>[row.sku,row.price]),[
  ['Y412M01X0',3850],['Z412M01B0',630],['X41512DI00',18850]
]);

const famel = famelAdapter.parse([{width:1000,height:1400,words:[
  word('SİAF GL',20,100,90), word('(SİLİKON + CAM İPLİK)',115,100,180),
  word('Anma Kesiti',30,125,100),
  word('95 mm.',30,150,70), word('4.915.00₺',170,150,80), word('5.340.00₺',260,150,80)
]}]);
assert.equal(famel[0].sku,'95 mm2 SIAF GL'); assert.equal(famel[0].price,4915);

const famelSiafGlSequence = famelAdapter.parse([{width:1000,height:1400,words:[
  word('SİAF GL',20,100,90), word('(SİLİKON + CAM İPLİK)',115,100,180),
  word('16 mm.',30,150,70), word('797.206',170,150,75), word('835.006',260,150,75),
  word('26 mm.',30,170,70), word('1.171.006',170,170,75), word('1.230.006',260,170,75),
  word('50 mm.',30,190,70), word('2.285.006',170,190,75), word('2.460.006',260,190,75)
]}]);
assert.deepEqual(famelSiafGlSequence.map(row => [row.sku,row.price]), [
  ['16 mm2 SIAF GL',797.2],['25 mm2 SIAF GL',1171],['50 mm2 SIAF GL',2285]
]);

const famelSimh = famelAdapter.parse([{width:1000,height:1400,words:[
  word('SİMH',20,100,65), word('(Çok Telli Çok Damarlı)',90,100,190),
  word('Anma Kesiti',30,125,100),
  word('7 x 0.75 mm.',30,150,100), word('301.50₺',170,150,75)
]}]);
assert.equal(famelSimh[0].sku,'7x0,75mm2 SIMH'); assert.equal(famelSimh[0].price,301.5);

const famelSimhFallbackHeading = famelAdapter.parse([{width:1000,height:1400,words:[
  word('SİLİKON KABLO',20,100,140), word('Anma Kesiti',30,125,100),
  word('4 x 0.75 mm.',30,150,110), word('192.00₺',170,150,75),
  word('4 x 1 mm.',30,170,100), word('243.00₺',170,170,75),
  word('4 x 1.5 mm.',30,190,100), word('318.50₺',170,190,75),
  word('4 x 2.5 mm.',30,210,100), word('479.50₺',170,210,75)
]}]);
assert.deepEqual(famelSimhFallbackHeading.map(row => [row.sku,row.price]), [
  ['4x0,75mm2 SIMH',192],['4x1mm2 SIMH',243],['4x1,5mm2 SIMH',318.5],['4x2,5mm2 SIMH',479.5]
]);

const fixedSimhPage = (series, rows) => ({width:1000,height:1400,words:rows.flatMap(([size,price], index) => {
  const top = 150 + index * 20;
  const meta = {regionIndex:0,regionLeft:0,regionTop:100,regionWidth:350,regionHeight:400,regionGroup:'SIMH',regionSeries:series};
  return [{...word(`${size} mm.`,30,top,110),...meta},{...word(`${price}₺`,170,top,80),...meta}];
})});
const famelSimh5 = famelAdapter.parse([fixedSimhPage(5,[
  ['5 x 0.50','175.00'],['5 x 0.75','229.50'],['5 x 1','288.00'],['5 x 1.5','387.00'],
  ['5 x 2.5','589.50'],['5 x 4','925.00'],['5 x 6','1.343.00'],['5 x 10','2.460.00'],['5 x 16','4.050.00']
])]);
assert.deepEqual(famelSimh5.map(row => [row.sku,row.price]), [
  ['5x0,5mm2 SIMH',175],['5x0,75mm2 SIMH',229.5],['5x1mm2 SIMH',288],['5x1,5mm2 SIMH',387],
  ['5x2,5mm2 SIMH',589.5],['5x4mm2 SIMH',925],['5x6mm2 SIMH',1343],['5x10mm2 SIMH',2460],['5x16mm2 SIMH',4050]
]);
const famelSimh2And3 = famelAdapter.parse([
  fixedSimhPage(2,[['2 x 0.50','89.00'],['2 x 0.75','113.00'],['2 x 1','137.00'],['2 x 1.5','178.00'],['2 x 2.5','267.00'],['2 x 4','424.50'],['2 x 6','592.50']]),
  fixedSimhPage(3,[['3 x 0.50','116.50'],['3 x 0.75','150.60'],['3 x 1','185.00'],['3 x 1.5','240.00'],['3 x 2.5','370.00'],['3 x 4','565.00'],['3 x 6','815.00']])
]);
assert.deepEqual(famelSimh2And3.map(row => [row.sku,row.price]), [
  ['2x0,5mm2 SIMH',89],['2x0,75mm2 SIMH',113],['2x1mm2 SIMH',137],['2x1,5mm2 SIMH',178],
  ['2x2,5mm2 SIMH',267],['2x4mm2 SIMH',424.5],['2x6mm2 SIMH',592.5],
  ['3x0,5mm2 SIMH',116.5],['3x0,75mm2 SIMH',150.6],['3x1mm2 SIMH',185],['3x1,5mm2 SIMH',240],
  ['3x2,5mm2 SIMH',370],['3x4mm2 SIMH',565],['3x6mm2 SIMH',815]
]);
const famelSimh7 = famelAdapter.parse([fixedSimhPage(7,[
  ['7 x 0.75','301.50'],['7 x 1','377.00'],['7 x 1.5','511.00'],['7 x 2.5','802.00'],['7 x 4','1.265.00'],['7 x 6','1.820.00']
])]);
assert.deepEqual(famelSimh7.map(row => [row.sku,row.price]), [
  ['7x0,75mm2 SIMH',301.5],['7x1mm2 SIMH',377],['7x1,5mm2 SIMH',511],
  ['7x2,5mm2 SIMH',802],['7x4mm2 SIMH',1265],['7x6mm2 SIMH',1820]
]);

const simhFamily = famelAdapter.parse([{width:1000,height:1400,words:[
  word('SİMH',20,100,65), word('(Çok Telli Çok Damarlı)',90,100,190),
  word('SİLİKON KABLO',35,120,130),
  word('Anma Kesiti',30,135,100),
  word('8 x 1.50 mm.',30,150,100), word('634.006',170,150,75),
  word('8 x 2.50 mm.',30,170,100), word('980.00₺',170,170,75),
  word('10x1imm.',30,190,100), word('614006',170,190,75),
  word('10 x 1.5 mm.',30,210,100), word('840.00₺',170,210,75),
  word('10 x 2.5 mm.',30,230,100), word('1.214000',170,230,75),
  word('12 x 1.5 mm.',30,250,100), word('983.00₺',170,250,75),
  word('16 x 1 mm.',30,270,100), word('932.00₺',170,270,75),
  word('16 x 1.5 mm.',30,290,100), word('1.254.006',170,290,75),
  word('—5x1.5mm.',30,310,100), word('2100006',170,310,75),
  word('Anma Kesiti',30,340,100),
  word('2 x 1 mm.',30,365,100), word('86.006',170,365,75)
]}]);
assert.deepEqual(simhFamily.map(row => [row.sku,row.price]), [
  ['8x1,5mm2 SIMH',634],['8x2,5mm2 SIMH',980],['10x1mm2 SIMH',614],
  ['10x1,5mm2 SIMH',840],['10x2,5mm2 SIMH',1214],['12x1,5mm2 SIMH',983],
  ['16x1mm2 SIMH',932],['16x1,5mm2 SIMH',1254],['25x1,5mm2 SIMH',2100]
]);

const nmhFamily = famelAdapter.parse([{width:1000,height:1400,words:[
  word('KAUÇUK KABLOLAR NMH',20,100,190),
  word('Anma Kesiti',30,125,100),
  word('2x0.75 mm.',30,150,100), word('72.00₺',170,150,75),
  word('2x1 mm.',30,170,100), word('86.00₺',170,170,75),
  word('2x1.5 mm.',30,190,100), word('116.00₺',170,190,75),
  word('2x2.5 mm.',30,210,100), word('189.00₺',170,210,75),
  word('3x075 mm.',30,230,100), word('93.00₺',170,230,75),
  word('3x1 mm.',30,250,100), word('116.00₺',170,250,75),
  word('3x1.5 mm.',30,270,100), word('170.00₺',170,270,75),
  word('3x2.5 mm.',30,290,100), word('287.00₺',170,290,75),
  word('4x0.75 mm.',30,310,100), word('119.00₺',170,310,75),
  word('4x1 mm.',30,330,100), word('151.00₺',170,330,75),
  word('4x15 mm.',30,350,100), word('217.00₺',170,350,75),
  word('4x25 mm.',30,370,100), word('364.00₺',170,370,75),
  word('4x4 mm.',30,390,100), word('785.00₺',170,390,75),
  word('5x1.5 mm.',30,410,100), word('287.00₺',170,410,75),
  word('5x2.5 mm.',30,430,100), word('442.00₺',170,430,75)
]}]);
assert.deepEqual(nmhFamily.map(row => [row.sku,row.price]), [
  ['2x0,75mm2 NMH',72],['2x1mm2 NMH',86],['2x1,5mm2 NMH',116],['2x2,5mm2 NMH',189],
  ['3x0,75mm2 NMH',93],['3x1mm2 NMH',116],['3x1,5mm2 NMH',170],['3x2,5mm2 NMH',287],
  ['4x0,75mm2 NMH',119],['4x1mm2 NMH',151],['4x1,5mm2 NMH',217],['4x2,5mm2 NMH',364],
  ['4x4mm2 NMH',785],['5x1,5mm2 NMH',287],['5x2,5mm2 NMH',442]
]);
console.log('PASS: METOP sütun SKU üretimi, KONDAŞ doğrudan kod ve FAMEL&ELCAB SİAF/SİMH/NMH OCR ayrıştırması.');
