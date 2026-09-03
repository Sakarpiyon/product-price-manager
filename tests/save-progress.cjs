const assert=require('node:assert/strict');
const fs=require('node:fs'); const vm=require('node:vm'); const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../assets/dist/admin.js'),'utf8').replace('    initUpload(); initComparison();','window.test={withSaveSlot};');
const window={addEventListener(){}};
vm.runInNewContext(source,{window,document:{addEventListener(){}},setTimeout,clearTimeout});
let active=0,max=0,finished=0;
Promise.all(Array.from({length:17},()=>window.test.withSaveSlot(async()=>{
    active++; max=Math.max(max,active); await new Promise(resolve=>setTimeout(resolve,5)); active--; finished++;
}))).then(()=>{
    assert.equal(finished,17); assert.equal(max,4,'Eşzamanlı kayıt sınırı korunmadı.');
    console.log('PASS: 17 kayıt tamamlandı; en fazla 4 kayıt eşzamanlı çalıştı.');
}).catch(error=>{console.error(error);process.exitCode=1;});
