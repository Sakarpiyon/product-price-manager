const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../assets/dist/admin.js'),'utf8')
    .replace('    initUpload(); initComparison();', 'window.test = {saveRow,rowPayload,savedRows,saves,saveTimers,failedRows,setReady(value){comparisonReady=value;},setReadonly(value){readOnly=value;}};');

async function run() {
    const handlers = {}; let editor = false; let requests = 0; let navigations = 0;
    const state = {textContent:''};
    const overlay = {hidden:true,querySelector(){return state;}};
    const document = {
        addEventListener(name, handler){handlers[name]=handler;},
        getElementById(id){if(id==='ppm-comparison-app')return editor ? {} : null; if(id==='ppm-save-state')return state; if(id==='ppm-busy')return overlay; return null;}
    };
    const window = {ppmConfig:{sessionId:3,restUrl:'local/',nonce:'test'},addEventListener(){},location:{assign(){navigations++;}}};
    const context = {window,document,console,setTimeout,clearTimeout,fetch:async()=>{requests++;return {ok:true,json:async()=>({success:true,data:{}})};}};
    vm.runInNewContext(source,context);
    const api = window.test;
    let prevented = false;
    const link = {target:'',href:'local/sessions',getAttribute:()=> 'local/sessions'};
    const event = {target:{closest:()=>link},preventDefault(){prevented=true;}};
    api.setReady(true);
    await handlers.click(event);
    assert.equal(prevented,false,'Başka sayfada geçiş engellendi.');
    assert.equal(overlay.hidden,true);
    editor=true;
    await handlers.click(event);
    assert.equal(prevented,false,'Değişmemiş taslakta geçiş engellendi.');
    const sale={value:'75.000000',disabled:false}; const selected={checked:false};
    const row={dataset:{id:'81'},querySelector:s=>s==='.ppm-sale'?sale:selected};
    api.savedRows.set(row,api.rowPayload(row));
    selected.checked=true;
    await api.saveRow(row);
    assert.equal(requests,0,'Yalnızca satır seçildiğinde taslak kaydı yapıldı.');
    assert.equal(api.savedRows.get(row),api.rowPayload(row),'Geçici seçim taslak içeriğini değiştirdi.');
    selected.checked=false;
    sale.value='75';
    await api.saveRow(row);
    assert.equal(requests,0,'Değişmeyen fiyat için kayıt yapıldı.');
    sale.value='76';
    api.saveTimers.set(row,setTimeout(()=>{},10000));
    await handlers.click(event);
    assert.equal(prevented,true);
    assert.equal(requests,1,'Bekleyen değişiklik kaydedilmedi.');
    assert.equal(navigations,1,'Kayıttan sonra geçiş yapılmadı.');
    assert.equal(api.saves.size,0);
    assert.equal(api.saveTimers.size,0);
    prevented=false; overlay.hidden=true;
    await handlers.click(event);
    assert.equal(prevented,false,'Kaydedilmiş taslakta yeniden kayıt bildirimi çıktı.');
    api.setReadonly(true);
    sale.value='77'; await api.saveRow(row);
    assert.equal(requests,1,'Salt okunur listede kayıt yapıldı.');
    api.setReady(false); api.setReadonly(false);
    await handlers.click(event);
    assert.equal(prevented,false,'Yüklenmemiş oturumda geçiş engellendi.');
    console.log('PASS: diğer sayfalar, değişmemiş taslak, sayısal eşdeğer fiyat, bekleyen kayıt, kayıt sonrası geçiş, salt okunur ve yüklenmemiş oturum.');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
