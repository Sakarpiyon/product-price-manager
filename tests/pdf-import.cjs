const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');const {execFileSync}=require('node:child_process');
const php=process.argv[2];const sourceDir=process.argv[3];const pdfJsRoot=process.argv[4];
const profiles=JSON.parse(execFileSync(php,['-r',"require 'tests/bootstrap.php'; echo json_encode(array_map(fn($p) => $p->browser_config(), (new ProductPriceManager\\SourceProfiles\\Registry())->all()));"],{cwd:path.join(__dirname,'..'),encoding:'utf8'}));
global.window={ppmConfig:{pdfWorkerUrl:pathToFileURL(path.join(pdfJsRoot,'legacy/build/pdf.worker.min.mjs')).href,pdfStandardFontsUrl:pathToFileURL(path.join(pdfJsRoot,'standard_fonts')).href+'/'}};
const parser=require('../assets/dist/pdf-parser.js');
for(const adapter of ['telemecanique','mutlusan','entes','siemens','emas']) require(`../assets/dist/parsers/pdf/${adapter}.js`);
const fixtures=[
 ['TELEMECANIQUE-SENSORS_FIYAT_LISTESI_Temmuz2025-1.pdf','Telemecanique Sensors',100,'XCKJ161',95.2,'EUR'],
 ['ENTES  2026_07_01.pdf','ENTES',20,'EPC-12',14520,'TRY'],
 ['SİEMENS 2026 SS_FL_2026_04_06.pdf','Siemens',500,'5SL3106-6YA',444,'TRY'],
 ['MUTLUSAN 2026 _fiyat_listesi.pdf','Mutlusan',500,'MTH10-1080B',23.85,'USD'],
 ['EMAS 2026 FIYAT LISTESI_OCAK.pdf','EMAS',100,'B102K20KY',562,'TRY'],
];
(async()=>{
 const pdfjs=await import(pathToFileURL(path.join(pdfJsRoot,'legacy/build/pdf.min.mjs')).href);
 for(const [name,manufacturer,minimum,knownSku,knownPrice,knownCurrency] of fixtures){
  const buffer=fs.readFileSync(path.join(sourceDir,name));
  const file={arrayBuffer:async()=>buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength)};
  const result=await parser.parse(file,pdfjs,profiles);
  assert.equal(result.profile.manufacturer,manufacturer,name);
  assert.ok(result.rows.length>=minimum,`${name}: yalnızca ${result.rows.length} satır`);
  assert.ok(result.rows.every(row=>row.sku&&Number.isFinite(row.price)&&row.price>=0&&['TRY','EUR','USD'].includes(row.currency)));
  assert.equal(new Set(result.rows.map(row=>row.source_row)).size,result.rows.length,`${name}: kaynak satırı kimlikleri benzersiz değil`);
  const knownMatches=result.rows.filter(row=>row.sku.includes(knownSku.slice(0,6))).slice(0,10);
  assert.ok(result.rows.some(row=>row.sku===knownSku&&row.price===knownPrice&&row.currency===knownCurrency),`${name}: bilinen ${knownSku} satırı doğru okunmadı; adaylar=${JSON.stringify(knownMatches)}`);
  if(manufacturer==='Telemecanique Sensors'){
   const accessoryPrices={ZCKJ1:53,ZCKJ5:50.6,ZCKM1:50.3,ZCKM5:38.6,ZCKD02:27.9,ZCKD05:21.7,ZCKD06:27.9,ZCKD08:18.3,XUK5APANL2:114.6};
   for(const [sku,price] of Object.entries(accessoryPrices)) assert.ok(result.rows.some(row=>row.sku===sku&&row.price===price&&row.currency==='EUR'),`${name}: aksesuar ${sku} doğru okunmadı`);
  }
  if(manufacturer==='ENTES') {
   const modelPrices={'RG-12T':[15770,'TRY'],'RG3-12e':[12330,'TRY'],'ENT.CF-400-1,67':[23,'EUR'],'ENT.CF-230-10':[195,'EUR'],'ENT.CMD-400-1':[40,'EUR'],'ENT.CXD-400-40':[250,'EUR'],'ENT.CXD-400-50':[332,'EUR'],'ENT.CXD.H-400-10':[83.8,'EUR'],'MKC-03P':[2050,'TRY'],'AKC-01A':[2470,'TRY'],'DTR-10':[4910,'TRY'],'MCB-50t':[3830,'TRY'],'LLS-01':[490,'TRY'],'LLS-02':[930,'TRY'],'FG-GÖZ':[960,'TRY']};
   for(const [sku,[price,currency]] of Object.entries(modelPrices)) assert.ok(result.rows.some(row=>row.sku===sku&&row.price===price&&row.currency===currency),`${name}: model SKU ${sku}, fiyatı veya para birimi doğru okunmadı`);
   const euroModels=['ENT.CF-400-2,5','ENT.CF-400-4,17','ENT.CM-400-8,33','ENT.CF-230-5','ENT.CMD-400-0,5','ENT.CMD-400-1,5','ENT.CMD-400-2,5','ENT.CMD-400-5','ENT.CMD-400-7,5','ENT.CXD.H-400-12,5','ENT.CXD.H-400-20','ENT.CXD.H-400-25','ENT.CXD.H-400-30','ENT.CXD.H-450-10','ENT.CXD.H-450-12,5','ENT.CXD.H-450-25'];
   for(const sku of euroModels) assert.ok(result.rows.some(row=>row.sku===sku&&row.currency==='EUR'),`${name}: ${sku} EUR tablosundan okunmadı`);
  }
  if(manufacturer==='Mutlusan') {
   const numericPrices={'015 094 170001':59.52,'014 094 030010':86.57,'123 037 500010':27.41};
   for(const [sku,price] of Object.entries(numericPrices)) assert.ok(result.rows.some(row=>row.sku===sku&&row.price===price&&row.currency==='TRY'),`${name}: sayısal SKU ${sku} doğru okunmadı`);
  }
  if(manufacturer==='Siemens') {
   const siemensPrices={'3RU2146-4KB1':13709,'3RU2146-4LB1':14022,'3RU2146-4MB1':16967,'3UA5900-0E':4132,'3UA5900-1C':4391};
   for(const [sku,price] of Object.entries(siemensPrices)) assert.ok(result.rows.some(row=>row.sku===sku&&row.price===price&&row.currency==='TRY'),`${name}: Siemens ${sku} doğru fiyatla okunmadı`);
  }
  if(manufacturer==='EMAS') {
   const emasPrices={L51K13REM121:1599,L51K13MEP125:1712,L51K13ROP101:1433,L51K13MEM121:1670,L51K13MEM123:1703,L51K13MEP123:1680,L51K13REF121:1599,L61K13SOM101:2330,L5K13MUM331R:895,L5K13MEL122:1170,L5K13MEP122:938,'SKF2-0.5N':2730,'SKF1E-0.5':1260,'SKF2-10N':4770,B1:148,B2:148,B3:148,PSA063AK331S:2872,'MKS1TMK-2.5':3100,'MKS1TMK-16':3100,'TSP-0.55':4300,'TSP-13.0':4300,MN3MIM1:1148};
   for(const [sku,price] of Object.entries(emasPrices)) assert.ok(result.rows.some(row=>row.sku===sku&&row.price===price&&row.currency==='TRY'),`${name}: ${sku} temiz SKU ve doğru fiyatla okunmadı`);
  }
  console.log(`PASS: ${name} -> ${manufacturer}, ${result.rows.length} satır, ${result.pages} sayfa.`);
 }
 const imageBuffer=fs.readFileSync(path.join(sourceDir,'famel 2026_2.pdf'));
 await assert.rejects(parser.parse({arrayBuffer:async()=>imageBuffer.buffer.slice(imageBuffer.byteOffset,imageBuffer.byteOffset+imageBuffer.byteLength)},pdfjs,profiles),/OCR okuyucu yüklenemedi/);
 console.log('PASS: görüntü tabanlı PDF, OCR motoru bulunmadığında güvenli biçimde durduruldu.');
})().catch(error=>{console.error(error);process.exitCode=1;});
