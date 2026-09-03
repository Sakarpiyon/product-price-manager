const assert=require('node:assert/strict');
const fs=require('node:fs'); const vm=require('node:vm'); const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../assets/dist/admin.js'),'utf8')
 .replace('    initUpload(); initComparison();','window.test={openModal,setDialog(value){priceDialog=value;}};')
 .replace('async function flushDraft()', 'async function originalFlushDraft()')
 .replace('function showPriceProgress(message)', 'function originalShowPriceProgress(message)')
 .replace('function notice(', 'function originalNotice(');
async function scenario(failDraft=false,failApply=false){
 const events=[]; const nodes={}; let release;
 const saved=new Promise(resolve=>{release=resolve;});
 const node=id=>nodes[id] ||= {textContent:'',hidden:true,disabled:false,querySelector:()=>node('cancel')};
 const row={dataset:{id:'7',brandStatus:'matched'},querySelector(){return null;}};
 const window={ppmConfig:{restUrl:'local/',sessionId:2},addEventListener(){}};
 const document={addEventListener(){},getElementById:node,querySelectorAll:()=>[{closest:()=>row}]};
 const context={window,document,setTimeout,clearTimeout,
  notice:message=>{window.lastNotice=message;},
  flushDraft:async()=>{events.push('draft'); await saved; if(failDraft)throw Error('draft failure');},
  showPriceProgress:message=>{events.push(message); window.test.setDialog({close(){}});},
  fetch:async()=>{events.push('apply'); return {ok:!failApply,json:async()=>({success:!failApply,data:{success:1,failure:0}})};}
 };
 vm.createContext(context); vm.runInContext(source,context);
 // Test seam for notices avoids unnecessary DOM scaffolding.
 vm.runInContext('notice = (message) => window.lastNotice = message;',context);
 await window.test.openModal();
 assert.equal(node('ppm-confirm-modal').hidden,false);
 assert.equal(events.length,0,'Onay öncesinde kayıt/uygulama beklenmemeli.');
 const action=node('ppm-confirm-apply').onclick({currentTarget:node('ppm-confirm-apply')});
 assert.ok(events.includes('draft')); assert.ok(!events.includes('apply'));
 release(); await action;
 assert.equal(events.includes('apply'),!failDraft);
 if(failDraft)assert.match(window.lastNotice,/başlatılmadı/);
 else if(failApply)assert.match(window.lastNotice,/Geçmişi/);
 else assert.match(window.lastNotice,/1 başarılı/);
}
(async()=>{await scenario();await scenario(true);await scenario(false,true);console.log('PASS: önce onay, ardından taslak bekleme, ardından fiyat uygulama; taslak hatasında uygulamama ve belirsiz sonuç uyarısı.');})().catch(error=>{console.error(error);process.exitCode=1;});
