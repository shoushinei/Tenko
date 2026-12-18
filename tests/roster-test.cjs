const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict'),fs=require('fs');
const {dir,exe,out}=require('./env.cjs');
const errs=[],names=['山本 真央','佐々木　健','MAYA CHEN','高橋 玲','田中 翔','佐藤 結衣','伊藤 明','鈴木 葵'];
const flat=names.join('\n'),title='プロジェクト定例会';
async function profile(run){
  const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1180,height:880},locale:'ja-JP',args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--disable-background-networking','--no-first-run']});
  try{
    c.setDefaultTimeout(6000);
    await c.route(/^https?:/,r=>r.abort());
    const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
    const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
    await p.goto(w.url().replace('worker.js','index.html'));await p.waitForSelector('#welcome');
    await run(p);
  }finally{await c.close()}
}
const saveGroup=async p=>{await p.click('#rosterForm button[type=submit]');await p.waitForSelector('#editor',{state:'hidden'})};
const exportFile=async(p,kind)=>{
  await p.selectOption('#rosterFormat',kind);
  const [obj]=await Promise.all([p.waitForEvent('download'),p.click('#exportRoster')]);
  const file=path.join(out,obj.suggestedFilename());await obj.saveAs(file);return file;
};
async function importFile(p,file){
  const [picker]=await Promise.all([p.waitForEvent('filechooser'),p.click('#importRoster')]);
  await picker.setFiles(file);
}
(async()=>{
  let jsonFile,txtFile;
  await profile(async p=>{
    await p.click('#manage');
    await p.fill('#groupName',title);
    await p.fill('#rosterText','氏名\tふりがな\t別名\tID\t所属\n'+names.map((n,i)=>[n,i===0?'やまもとまお':'',i===0?'Mao Y.':'','id-'+i,'東京'].join('\t')).join('\n'));
    await p.locator('#rosterText').blur();
    assert.equal(await p.inputValue('#rosterText'),flat);
    await saveGroup(p);await p.reload();await p.waitForSelector('#welcome');
    await p.click('#manage');assert.equal(await p.inputValue('#rosterText'),flat);
    assert.equal(await p.innerText('#rosterCount'),'8名');
    await p.locator('#editor').screenshot({path:path.join(out,'roster.png')});
    jsonFile=await exportFile(p,'json');txtFile=await exportFile(p,'txt');
    const blob=JSON.parse(fs.readFileSync(jsonFile,'utf8'));
    assert.deepEqual(blob.rows[0],{name:names[0],aliases:['Mao Y.']});
    assert.deepEqual(blob.rows.map(r=>r.name),names);
    assert.equal(fs.readFileSync(txtFile,'utf8').trim().replaceAll('\r',''),flat);
    console.log('PASS plain view, saved aliases and transfer data, TXT');
    await p.fill('#rosterText',flat+'\nDoe, Alex\n齋藤 昌');
    p.once('dialog',d=>d.accept());await saveGroup(p);
    const first=await p.evaluate(async()=>Object.values((await chrome.storage.local.get('groups')).groups)[0].rows[0]);
    assert.equal(first.num,'id-0');assert.equal(first.dept,'東京');assert.equal(first.aliases[0],'Mao Y.');
    console.log('PASS previous data preserved');
  });
  await profile(async p=>{
    await p.click('#manage');assert.equal(await p.inputValue('#rosterText'),'');
    await importFile(p,jsonFile);await p.waitForSelector('#importStatus');
    assert.equal(await p.inputValue('#groupName'),title);assert.equal(await p.inputValue('#rosterText'),flat);
    await saveGroup(p);await p.reload();await p.waitForSelector('#welcome');
    const match=await p.evaluate(async()=>{
      const obj=await chrome.storage.local.get(null);
      return compare({end:1,people:[{key:'a',name:'Mao Y.'}]},obj.groups[obj.defaultRoster]).items[0].state;
    });assert.equal(match,'出席');console.log('PASS second profile fresh import and alias recognition');
    await p.click('#manage');
    await importFile(p,txtFile);await p.waitForFunction(()=>document.querySelector('#groupName').value.endsWith('(2)'));
    assert.equal(await p.inputValue('#rosterText'),flat);
    await saveGroup(p);await p.click('#manage');
    await importFile(p,{name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"rows": [{}]}')});
    await p.waitForSelector('#importStatus.invalid');
    assert.equal(await p.inputValue('#rosterText'),flat);
    assert.equal(await p.evaluate(async()=>Object.keys((await chrome.storage.local.get('groups')).groups).length),2);
    console.log('PASS TXT import, name collision and malformed backup');
  });
  assert.deepEqual(errs,[]);
})().catch(e=>{console.error(e);process.exitCode=1})
