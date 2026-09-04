// Read-only real-file preflight; no sessions or product updates are created.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const detector = require('../assets/dist/profile-detector.js');
const XLSX = require('../assets/vendor/xlsx.full.min.js');
const php = process.argv[2]; const sourceDir = process.argv[3]; const wpRoot = process.argv[4];
const profiles = JSON.parse(execFileSync(php, ['-r', "require 'tests/bootstrap.php'; echo json_encode(array_map(fn($p) => $p->browser_config(), (new ProductPriceManager\\SourceProfiles\\Registry())->all()));"], {cwd:path.join(__dirname,'..'),encoding:'utf8'}));
let accepted = false; const prompts = []; const calls = []; let resolutionCalls = 0;
const source = fs.readFileSync(path.join(__dirname,'../assets/dist/admin.js'),'utf8')
    .replace('    initUpload(); initComparison();','window.test = {readFile};')
    .replace('function confirmFileBrand(', 'function realConfirmFileBrand(');
const state = {removeAttribute(){},setAttribute(){},textContent:'',innerHTML:'',hidden:false,value:0};
const window = {ppmConfig:{profiles,restUrl:'http://localhost/index.php?rest_route=/product-price-manager/v1/'},addEventListener(){}};
const document = {addEventListener(){},getElementById(id){return id==='ppm-busy' ? {querySelector(){return state;}} : null;}};
vm.runInNewContext(source,{window,document,XLSX,PPMProfileDetector:detector,console,
    confirmFileBrand:async(...args)=>{prompts.push(args);return accepted;},
    fetch:async(url,options)=>{
        if (/catalog-resolve-skus$/.test(url)) {
            resolutionCalls++;
            const {skus} = JSON.parse(options.body);
            const data = Object.fromEntries(skus.map(sku => [sku, {sku, method:'exact'}]));
            return {ok:true,json:async()=>({success:true,data})};
        }
        assert.match(url,/brand-evidence$/); calls.push(url);
        const {skus} = JSON.parse(options.body);
        const code = "require $argv[1].'/wp-load.php'; echo 'PPM_RESULT:'.json_encode((new ProductPriceManager\\WooCommerce\\BrandEvidence())->inspect(json_decode($argv[2],true)));";
        const output = execFileSync(php,['-r',code,wpRoot,JSON.stringify(skus)],{encoding:'utf8'});
        const data = JSON.parse(output.split('PPM_RESULT:').pop());
        return {ok:true,json:async()=>({success:true,data})};
    }});
async function run(){
    const buffer = fs.readFileSync(path.join(sourceDir,'EMAS 2026  EXCEL GÜNCEL FİYAT LİSTE.xlsx'));
    // Deliberately wrong filename too: it must not override content evidence.
    const file = {name:'SIEMENS.xlsx',size:buffer.length,arrayBuffer:async()=>buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength)};
    await assert.rejects(window.test.readFile(file,'Siemens'), /iptal edildi/);
    assert.equal(prompts.length,1); assert.equal(prompts[0][2],'EMAS');
    accepted = true;
    const result = await window.test.readFile(file,'Siemens');
    assert.equal(result.profile.manufacturer,'EMAS'); assert.ok(result.rows.length>5000);
    assert.equal(calls.length,2);
    console.log('PASS: gerçek EMAS dosyası + SIEMENS seçimi/adı → EMAS onayı; iptal ve kabul; yalnızca salt okunur kanıt isteği.');
    console.log(prompts[1][1]);
    const schneiderBuffer = fs.readFileSync(path.join(sourceDir,'SCHNEIDER YENİ LİSTE.xlsx'));
    const schneiderFile = {name:'SCHNEIDER YENİ LİSTE.xlsx',size:schneiderBuffer.length,arrayBuffer:async()=>schneiderBuffer.buffer.slice(schneiderBuffer.byteOffset,schneiderBuffer.byteOffset+schneiderBuffer.byteLength)};
    accepted = false;
    await assert.rejects(window.test.readFile(schneiderFile,'EMAS'), /iptal edildi/);
    assert.equal(prompts.at(-1)[2], 'Schneider Electric');
    assert.equal(prompts.at(-1)[3], true, 'Zayıf kanıtta açık doğrulama istenmeli.');
    assert.match(prompts.at(-1)[0], /kesin marka tespiti değildir/);
    accepted = true;
    const schneider = await window.test.readFile(schneiderFile,'EMAS');
    assert.equal(schneider.profile.manufacturer,'Schneider Electric');
    assert.ok(schneider.rows.length>30000);
    console.log('PASS: gerçek SCHNEIDER dosyası + EMAS seçimi → yetersiz kanıt uyarısıyla marka doğrulama, iptal ve kabul.');
    console.log(prompts.at(-1)[1]);
    const promptCount = prompts.length;
    accepted = false;
    const sameBrand = await window.test.readFile(schneiderFile,'Schneider Electric');
    assert.equal(sameBrand.profile.manufacturer,'Schneider Electric');
    assert.equal(prompts.length,promptCount,'Aynı marka ve şablonda gereksiz onay istendi.');
    assert.equal(resolutionCalls,5,'Her dosya türünde SKU katalog doğrulaması çalışmalı.');
    console.log('PASS: SCHNEIDER seçimi + SCHNEIDER dosyası, zayıf katalog kanıtına rağmen onaysız devam.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
