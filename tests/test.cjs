const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict'),fs=require('fs');
const {dir,exe,out,pasteRoster}=require('./env.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fake='https://meet.google.com/abc-defg-hij';
const scene='<!doctype html><html lang="ja"><title>Meet - 週次研修</title><body><button id="start">今すぐ参加</button><div id="call" hidden><button aria-label="通話から退出">退出</button><button aria-label="全員を表示" id="panel">3</button><div id="list" hidden role="list" aria-label="通話中"><div data-participant-id="a" role="listitem"><span class="zWGUib">山田　太郎（やまだ たろう）</span></div><div data-participant-id="b" role="listitem"><span class="zWGUib">佐藤 花子</span></div><div data-participant-id="c" role="listitem"><span class="zWGUib">髙橋一郎</span></div></div><div data-participant-id="a" data-is-speaking="true"><span class="dwSJ2e">山田　太郎（やまだ たろう）</span></div></div><script>document.querySelector("#start").onclick=()=>{document.querySelector("#call").hidden=false;document.querySelector("#start").hidden=true};document.querySelector("#panel").onclick=()=>document.querySelector("#list").hidden=false;document.querySelector("[aria-label=通話から退出]").onclick=()=>document.body.innerHTML="<h1>会議から退出しました</h1><button>再参加</button>"</script></body></html>';
(async()=>{
const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1340,height:840},locale:'ja-JP',args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--disable-background-networking','--no-first-run']});
try{
  c.setDefaultTimeout(8000);const errs=[];
  c.on('page',p=>p.on('pageerror',e=>{console.log('ERR',e);errs.push(e.message)}));
  c.on('console',m=>{if(m.type()==='error')console.log('console',m.text())});
  await c.route(/^https?:/,r=>r.request().url()===fake?r.fulfill({body:scene,contentType:'text/html; charset=utf-8'}):r.abort());
  const sw=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
  const url=sw.url().replace('worker.js','index.html');
  console.log('loaded',url);
  const get=()=>sw.evaluate(async()=>Object.entries(await chrome.storage.local.get(null)).filter(([k])=>k.startsWith('meet:')).map(([,s])=>s));
  const p=await c.newPage();await p.goto(fake);await sleep(1200);
  assert.equal((await get()).length,0);console.log('PASS waiting room');
  await p.click('#start');await p.waitForSelector('#list');await sleep(1800);
  const state=(await get())[0];console.log('Initial',state);assert.equal(state.people.length,3);assert(state.full);
  await p.evaluate(()=>{document.querySelector('[data-participant-id=b]').hidden=true;document.querySelector('#panel').textContent='2'});
  await sleep(10100);const left=(await get())[0].people.find(p=>p.name==='佐藤 花子');
  assert(left.spans[0].closed);
  await p.evaluate(()=>{document.querySelector('[data-participant-id=b]').hidden=false;document.querySelector('#panel').textContent='3'});
  await sleep(1550);
  assert.equal((await get())[0].people.find(p=>p.name==='佐藤 花子').spans.length,2);
  console.log('PASS rejoin');
  const dash=await c.newPage();await dash.goto(url);await dash.click('#save');
  await dash.waitForSelector('.history:nth-child(2)');await dash.close();
  await p.addStyleTag({content:'body{padding-top:100px}'});
  await p.click('[aria-label=通話から退出]');
  const report=c.waitForEvent('page');
  const a=await report;await a.waitForSelector('#table tbody tr:nth-child(3)');
  assert(a.url().includes(state.id));console.log('PASS auto summary',await a.locator('#table').innerText());
  await a.screenshot({path:path.join(out,'record.png')});
  await a.click('#manage');await a.fill('#groupName','12月 研修メンバー');
  await pasteRoster(a,'氏名\tふりがな\t別名\tID\t所属\n山田太郎\tやまだたろう\t\t001\t東京\n佐藤花子\t\t\t002\t神戸\n高橋一郎\t\t\t003\t横浜\n伊藤結衣\t\t\t004\t東京');
  await a.click('#rosterForm button[type=submit]');
  await a.waitForSelector('#filters button');
  // 0.9.4: the first category still to check opens first; look at the whole roster here.
  assert.match(await a.locator('#filters button.active').innerText(),/^(欠席候補|未参加|要確認|未照合) /);
  await a.locator('#filters button',{hasText:/^名簿全員/}).click();await a.waitForSelector('#filters button.active:text-matches("^名簿全員")');
  const result=await a.locator('#table').innerText();console.log(result);
  assert(result.includes('要確認'));assert(result.includes('欠席候補'));assert.equal(await a.locator('#table .pill',{hasText:/^出席$/}).count(),2);
  await a.setViewportSize({width:1360,height:1080});
  await a.waitForSelector('#toast',{state:'hidden'});
  await a.screenshot({path:path.join(out,'compare.png')});
  await a.locator('#table tr').filter({hasText:'高橋一郎'}).getByRole('button',{name:'判定を修正'}).click();
  await a.selectOption('#pick',{index:2});await a.check('#remember');await a.click('#matchForm button[type=submit]');
  await a.locator('#table tr').filter({hasText:'伊藤結衣'}).getByRole('button',{name:'判定を修正'}).click();
  await a.selectOption('#pick','absent');await a.click('#matchForm button[type=submit]');
  // 欠席者をコピー: a dialog to check and edit the text first (one name per line), like 出席者をコピー.
  await c.grantPermissions(['clipboard-read','clipboard-write']);
  await a.waitForSelector('#copy:enabled');await a.click('#copy');await a.waitForSelector('#absentDialog[open]');
  assert.equal(await a.inputValue('#absentText'),'伊藤結衣');
  await a.fill('#absentText','欠席：伊藤結衣（連絡あり）');await a.click('#doCopyAbsent');
  await a.waitForSelector('#absentDialog:not([open])',{state:'attached'});
  assert.equal(await a.evaluate(()=>navigator.clipboard.readText()),'欠席：伊藤結衣（連絡あり）');
  console.log('PASS manual',await a.locator('#table').innerText());
  for(const id of ['csv','excel']){
    const d=a.waitForEvent('download');await a.click('#'+id);const file=await d;await file.saveAs(path.join(out,file.suggestedFilename()));
  }
  const data=await a.evaluate(async()=>await loadFile(new File([book([['氏名','別名'],['山田　翼','つばさ']])],'test.xlsx')));
  assert.equal(data[1][1],'つばさ');
  // As Japanese Excel saves it: furigana next to the names, and the first visible sheet is not sheet1.xml.
  const excel=await a.evaluate(async()=>{
    const x=(name,body)=>[name,fflate.strToU8('<?xml version="1.0" encoding="UTF-8"?>'+body)],ns='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const sheet=n=>`<worksheet ${ns}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" t="s"><v>${n}</v></c></row></sheetData></worksheet>`;
    const zip=fflate.zipSync(Object.fromEntries([
      x('xl/workbook.xml',`<workbook ${ns} xmlns:r="${rel}"><sheets><sheet name="控え" sheetId="1" state="hidden" r:id="rId1"/><sheet name="名簿" sheetId="3" r:id="rId3"/></sheets></workbook>`),
      x('xl/_rels/workbook.xml.rels',`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId3" Type="${rel}/worksheet" Target="worksheets/sheet3.xml"/></Relationships>`),
      x('xl/sharedStrings.xml',`<sst ${ns}><si><t>氏名</t><rPh sb="0" eb="2"><t>シメイ</t></rPh></si><si><t>違うシート</t></si><si><r><t>山田　</t></r><r><t>翼</t></r><rPh sb="0" eb="2"><t>ヤマダ</t></rPh><phoneticPr fontId="1"/></si></sst>`),
      x('xl/worksheets/sheet1.xml',sheet(1)),x('xl/worksheets/sheet3.xml',sheet(2))]));
    return (await readRoster(new File([zip],'名簿.xlsx'))).rows.map(r=>r.name);
  });
  assert.deepEqual(excel,['山田　翼']);console.log('PASS Excel roster with furigana');
await a.pdf({path:path.join(out,'report.pdf')});console.log('PASS outputs');
  await p.goto(fake);await p.click('#start');await p.waitForSelector('#list');await sleep(1550);
  const next=c.waitForEvent('page');await p.close();const b=await next;
  await b.waitForSelector('#table tr');assert.notEqual(b.url(),a.url());
  await b.click('#cmp');await b.locator('#filters button',{hasText:/^名簿全員/}).click();
  await b.waitForSelector('#filters button.active:text-matches("^名簿全員")');
  console.log('PASS tab closed + alias',await b.locator('#table').innerText());
  assert((await b.locator('#table').innerText()).includes('覚えた別名と一致'));
  assert.equal((await get()).length,3);
  assert.deepEqual(errs,[]);
}finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
