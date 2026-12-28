const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict'),fs=require('fs');
const {closeGuide,dir,exe,out,pasteRoster}=require('./env.cjs');
const errs=[],names=['山本 真央','佐々木　健','MAYA CHEN','高橋 玲','田中 翔','佐藤 結衣','伊藤 明','鈴木 葵'];
const flat=names.join('\n'),title='プロジェクト定例会';
async function profile(run){
  const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1180,height:880},locale:'ja-JP',args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--disable-background-networking','--no-first-run']});
  try{
    c.setDefaultTimeout(6000);
    await c.route(/^https?:/,r=>r.abort());
    const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');await closeGuide(c);
    const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
    await p.goto(w.url().replace('worker.js','index.html'));await p.waitForSelector('#welcome');
    await run(p);
  }finally{await c.close()}
}
const saveGroup=async p=>{await p.click('#rosterForm button[type=submit]');await p.waitForSelector('#editor',{state:'hidden'})};
const exportFile=async(p,kind)=>{
  await p.click('#exportMenu summary');
  const [obj]=await Promise.all([p.waitForEvent('download'),p.click(kind==='json'?'#exportRoster':'#exportNames')]);
  const file=path.join(out,obj.suggestedFilename());await obj.saveAs(file);return file;
};
async function importFile(p,file){
  const [picker]=await Promise.all([p.waitForEvent('filechooser'),p.click('#importRoster')]);
  await picker.setFiles(file);
}
const tableNames=p=>p.$$eval('#rosterTable tr:not(.blank) input.name',els=>els.map(e=>e.value));
const rowOf=async(p,name)=>{const i=(await tableNames(p)).indexOf(name);assert(i>=0,name);return p.locator('#rosterTable tbody tr').nth(i)};
const stored=p=>p.evaluate(async()=>Object.values((await chrome.storage.local.get('groups')).groups));
(async()=>{
  let jsonFile,txtFile;
  await profile(async p=>{
    // New roster: one big box, no search, no count; pasting Excel columns 氏名・別名 (others hidden on screen,
    // kept in data) turns it into the list.
    await p.click('#manage');assert(await p.isVisible('#rosterPaste'));
    assert(!(await p.isVisible('#rosterBar')),'nothing to search or count yet');assert(!(await p.isVisible('#aliasHint')));
    await p.fill('#rosterPaste','山田 太郎\n佐藤 花子');assert.equal(await p.innerText('#rosterCount'),'2名','count while typing');
    await p.fill('#rosterPaste','');
    await p.locator('#editor').screenshot({path:path.join(out,'roster-new.png')});
    await p.fill('#groupName',title);
    await pasteRoster(p,'氏名\tふりがな\t別名\tID\t所属\n'+names.map((n,i)=>[n,i===0?'やまもとまお':'',i===0?'Mao Y.':'','id-'+i,'東京'].join('\t')).join('\n'));
    assert.deepEqual(await tableNames(p),names);assert.equal(await p.innerText('#rosterCount'),'8名');
    assert.equal(await (await rowOf(p,names[0])).locator('.alias span').innerText(),'Mao Y.');
    assert.equal(await p.locator('#rosterTable th').count(),0,'no column headings');
    assert(!(await p.isVisible('#rosterFind')),'search only from 10 names');assert(await p.isVisible('#aliasHint'));
    assert.equal(await p.getAttribute('#rosterTable tr.blank input.name','placeholder'),'氏名を追加…');
    await saveGroup(p);await p.reload();await p.waitForSelector('#welcome');
    await p.click('#manage');assert.deepEqual(await tableNames(p),names);assert.equal(await p.locator('#rosterTable tr.blank').count(),1);
    assert.equal(await p.innerText('#rosterCount'),'8名');
    await p.locator('#editor').screenshot({path:path.join(out,'roster.png')});
    jsonFile=await exportFile(p,'json');txtFile=await exportFile(p,'txt');
    const blob=JSON.parse(fs.readFileSync(jsonFile,'utf8'));
    assert.deepEqual(blob.rows[0],{name:names[0],aliases:['Mao Y.']});
    assert.deepEqual(blob.rows.map(r=>r.name),names);
    assert.equal(fs.readFileSync(txtFile,'utf8').trim().replaceAll('\r',''),flat);
    console.log('PASS table view, paste with columns, aliases, transfer data, TXT');
    // Edit in place: search, add a person, add and remove 別名, remove a person.
    const key0=(await stored(p))[0].rows[0].key;
    // The search box shows from 10 names; this roster has 8, so set it directly.
    const find=v=>p.evaluate(v=>{const f=document.querySelector('#rosterFind');f.value=v;f.dispatchEvent(new Event('input'))},v);
    await find('佐々');assert.deepEqual(await tableNames(p),['佐々木　健'],'no blank row while searching');
    await (await rowOf(p,'佐々木　健')).hover();await (await rowOf(p,'佐々木　健')).getByRole('button',{name:'＋ 別名'}).click();
    await p.keyboard.type('Ken S.');await p.keyboard.press('Enter');
    await find('');
    await (await rowOf(p,'MAYA CHEN')).hover();await (await rowOf(p,'MAYA CHEN')).locator('button.del').click();
    // Typing in the blank row makes a person and a new blank row; the field keeps focus while typing.
    await p.click('#rosterTable tr.blank input.name');await p.keyboard.type('Doe, Alex');
    assert.equal(await p.evaluate(()=>document.activeElement.value),'Doe, Alex');
    assert.equal(await p.locator('#rosterTable tr.blank').count(),1);
    await p.keyboard.press('Enter');assert(await p.evaluate(()=>document.activeElement.closest('tr').classList.contains('blank')),'Enter goes to the next row');
    await (await rowOf(p,names[0])).locator('.alias button').click();
    await (await rowOf(p,names[0])).hover();await (await rowOf(p,names[0])).getByRole('button',{name:'＋ 別名'}).click();
    await p.keyboard.type('まお');await p.keyboard.press('Enter');
    assert.equal(await p.innerText('#rosterCount'),'8名');
    p.once('dialog',d=>d.accept());await saveGroup(p);
    const [g]=await stored(p);
    assert.deepEqual(g.rows.map(r=>r.name),[...names.filter(n=>n!=='MAYA CHEN'),'Doe, Alex']);
    const first=g.rows[0];
    assert.equal(first.key,key0);assert.equal(first.num,'id-0');assert.equal(first.dept,'東京');assert.deepEqual(first.aliases,['まお']);
    assert.deepEqual(g.rows[1].aliases,['Ken S.']);
    console.log('PASS edit in place keeps keys and hidden data');
    // Two Excel columns without a header: 氏名 and 別名.
    await p.click('#manage');await p.selectOption('#editGroup','');
    await pasteRoster(p,'森川 拓\tTaku M.\n水野 花蓮\t\n');
    assert.deepEqual(await tableNames(p),['森川 拓','水野 花蓮']);assert.equal(await p.innerText('#rosterCount'),'2名');
    assert.equal(await (await rowOf(p,'森川 拓')).locator('.alias span').innerText(),'Taku M.');
    await p.click('#editor [data-close]');
    console.log('PASS paste two columns without a header');
  });
  await profile(async p=>{
    await p.click('#manage');assert.deepEqual(await tableNames(p),[]);
    await importFile(p,jsonFile);await p.waitForSelector('#importLine:not([hidden])');
    assert.equal(await p.inputValue('#groupName'),title);assert.deepEqual(await tableNames(p),names);
    await saveGroup(p);await p.reload();await p.waitForSelector('#welcome');
    const match=await p.evaluate(async()=>{
      const obj=await chrome.storage.local.get(null);
      return compare({end:1,people:[{key:'a',name:'Mao Y.'}]},obj.groups[obj.defaultRoster]).items[0].state;
    });assert.equal(match,'出席');console.log('PASS second profile fresh import and alias recognition');
    // Update the open roster from an edited file: shows the difference, keeps 別名.
    const edited=path.join(out,'roster-edited.txt');
    fs.writeFileSync(edited,names.filter(n=>n!=='田中 翔').concat('森川 拓').join('\n'));
    await p.click('#manage');
    await importFile(p,edited);await p.waitForSelector('#importLine:not([hidden])');
    assert.match(await p.innerText('#importStatus'),/追加 1名（森川 拓）・削除 1名（田中 翔）・そのまま 7名/);
    assert.equal(await p.inputValue('#groupName'),title);
    assert.equal(await (await rowOf(p,'森川 拓')).getAttribute('class'),'added');
    p.once('dialog',d=>d.accept());await saveGroup(p);
    let gs=await stored(p);assert.equal(gs.length,1);
    assert.deepEqual(gs[0].rows.map(r=>r.name),names.filter(n=>n!=='田中 翔').concat('森川 拓'));
    assert.deepEqual(gs[0].rows[0].aliases,['Mao Y.']);
    console.log('PASS update from file with difference, aliases kept');
    await p.click('#manage');await p.selectOption('#editGroup','');
    await importFile(p,txtFile);await p.waitForFunction(()=>document.querySelector('#groupName').value.endsWith('(2)'));
    assert.deepEqual(await tableNames(p),names);
    await saveGroup(p);await p.click('#manage');
    const before=await tableNames(p);
    await importFile(p,{name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"rows": [{}]}')});
    await p.waitForSelector('#importStatus.invalid');
    assert.deepEqual(await tableNames(p),before);
    assert.equal((await stored(p)).length,2);
    console.log('PASS TXT import as new roster, name collision and malformed backup');
    await p.click('#editor [data-close]');
  });
  // Markdown (1.1.0): several tables → choose one, see what changes, keep 別名; numbers are not stored.
  await profile(async p=>{
    const md=(list,more='')=>({name:'一覧.md',mimeType:'text/markdown',buffer:Buffer.from('# ■メンバー一覧\n\n| No | **名前** {.cell} | カタカナ | 社員番号 |\n|---|---|---|---|\n'+list.map((n,i)=>`| ${i+1} | ${n} | ヨミ ${i} | 90${i} |`).join('\n')+more)});
    const move='\n\n## 異動予定\n\n| 名前 | いつ |\n|---|---|\n| 青木 真央 | 1月 |\n';
    await p.click('#manage');
    await importFile(p,md(['青木 真央','石井 健太','CHEN WEI MING'],move));await p.waitForSelector('#tablePick:not([hidden])');
    assert.match(await p.innerText('#tableTitle'),/2つ見つかりました/);assert.match(await p.innerText('#tablePick label:has(:checked)'),/メンバー一覧\s+3名/);
    await p.locator('#editor').screenshot({path:path.join(out,'roster-tables-v110.png')});
    await p.click('#rosterForm button[type=submit]');assert(await p.isVisible('#editor'),'an open question is not skipped');
    await p.click('#tableTake');assert.deepEqual(await tableNames(p),['青木 真央','石井 健太','CHEN WEI MING']);assert.equal(await p.inputValue('#groupName'),'メンバー一覧');
    await (await rowOf(p,'石井 健太')).hover();await (await rowOf(p,'石井 健太')).getByRole('button',{name:'＋ 別名'}).click();await p.keyboard.type('Ken');await p.keyboard.press('Enter');
    await saveGroup(p);const [g]=await stored(p);assert.equal(g.rows[1].kana,'ヨミ 1');assert.equal(g.rows[1].num,'');
    // Next month's file, dropped on the window: one table, a name written without the space.
    await p.click('#manage');
    await p.evaluate(text=>{const d=new DataTransfer();d.items.add(new File([text],'一覧.md'));document.querySelector('#rosterTable').dispatchEvent(new DragEvent('drop',{dataTransfer:d,bubbles:true,cancelable:true}))},md(['石井健太','CHEN WEI MING','内田 蒼']).buffer.toString());
    await p.waitForSelector('#importLine:not([hidden])');
    assert.match(await p.innerText('#importStatus'),/追加 1名（内田 蒼）・削除 1名（青木 真央）・そのまま 2名/);
    await p.click('#importUndo');assert.deepEqual(await tableNames(p),['青木 真央','石井 健太','CHEN WEI MING']);
    await importFile(p,md(['石井健太','CHEN WEI MING','内田 蒼']));await p.waitForSelector('#importLine:not([hidden])');
    p.once('dialog',d=>d.accept());await saveGroup(p);const [now]=await stored(p);
    assert.equal(now.rows[0].key,g.rows[1].key);assert.deepEqual(now.rows.map(r=>[r.name,r.aliases]),[['石井健太',['Ken']],['CHEN WEI MING',[]],['内田 蒼',[]]]);
    await p.click('#manage');await importFile(p,{name:'memo.md',mimeType:'text/markdown',buffer:Buffer.from('# メモ')});
    await p.waitForSelector('#importStatus.invalid');assert.match(await p.innerText('#importStatus'),/見出しがある表/);
    console.log('PASS Markdown: choose a table, difference, undo, drop, aliases kept');
  });
  assert.deepEqual(errs,[]);
})().catch(e=>{console.error(e);process.exitCode=1})
