// 「出席者をコピー」: roster attendees in roster order + "計N+M名 …さん" for people not on the roster.
const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict');
const {dir,exe,out,pasteRoster}=require('./env.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fake='https://meet.google.com/pre-sent-abc';
const meet=['王小明（オウ ショウメイ）','石井健太郎','CHEN WEI MING (チェン ウェイミン)','水野 花蓮（ミズノ カレン）','野村美咲（ノムラ ミサキ）','青木りこ','スタッフ'];
const rows=meet.map((n,i)=>`<div data-participant-id="p${i}" role="listitem"><span class="zWGUib">${n}</span></div>`).join('');
const scene=`<!doctype html><html lang="ja"><title>Meet - 金曜研修</title><body><div id="call"><button aria-label="通話から退出">退出</button>
<button aria-label="全員を表示">${meet.length}</button><div role="list" aria-label="通話中">${rows}</div></div>
<script>document.querySelector('[aria-label=通話から退出]').onclick=()=>document.body.innerHTML='<h1>会議から退出しました</h1>'</script></body></html>`;
(async()=>{
const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1300,height:900},locale:'ja-JP',args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run']});
try{
  c.setDefaultTimeout(8000);const errs=[];
  c.on('page',p=>p.on('pageerror',e=>errs.push(e.message)));
  await c.route(/^https?:/,r=>r.request().url()===fake?r.fulfill({body:scene,contentType:'text/html; charset=utf-8'}):r.abort());
  await (c.serviceWorkers()[0]||c.waitForEvent('serviceworker'));
  const p=await c.newPage();await p.goto(fake);await sleep(2000);
  const report=c.waitForEvent('page');await p.click('[aria-label=通話から退出]');
  const a=await report;await a.waitForSelector('#table tbody tr:nth-child(7)');
  await a.click('#manage');await a.fill('#groupName','金曜研修');
  await pasteRoster(a,'氏名\t別名\n王 小明\t\n石井 健太郎\t\nWEI MING CHEN\tCHEN WEI MING (チェン ウェイミン)\n水野花蓮\t\n欠席 太郎\t');
  await a.click('#rosterForm button[type=submit]');await a.waitForSelector('#filters button');
  await a.waitForSelector('#toast',{state:'hidden'});
  await a.click('#copyPresent');await a.waitForSelector('#presentDialog[open]');
  const first=await a.inputValue('#presentText');
  assert.equal(first,'王小明、石井健太郎、WEI MING CHEN、水野花蓮　計4+3名 野村美咲さん、青木りこさん、スタッフさん');
  console.log('PASS format',first);
  await a.locator('#extraList label').filter({hasText:'スタッフ'}).locator('input').uncheck();
  await a.waitForFunction(()=>document.querySelector('#presentText').value.includes('計4+2名'));
  const second=await a.inputValue('#presentText');
  assert.equal(second,'王小明、石井健太郎、WEI MING CHEN、水野花蓮　計4+2名 野村美咲さん、青木りこさん');
  console.log('PASS exclude extra',second);
  await a.screenshot({path:path.join(out,'present-v06.png')});
  await a.click('#presentDialog [data-close]');await a.click('#copyPresent');
  assert.equal(await a.inputValue('#presentText'),second,'exclusion remembered');
  // Link 青木りこ to the roster's 欠席 太郎 slot → moves from "+" to "計".
  await a.click('#presentDialog [data-close]');
  await a.locator('#table tr').filter({hasText:'欠席 太郎'}).getByRole('button',{name:'判定を修正'}).click();
  const v=await a.evaluate(()=>[...document.querySelectorAll('#pick option')].find(o=>o.text.startsWith('青木りこ')).value);await a.selectOption('#pick',v);await a.click('#matchForm button[type=submit]');
  await a.waitForSelector('#toast',{state:'hidden'});
  await a.click('#copyPresent');
  assert.equal(await a.inputValue('#presentText'),'王小明、石井健太郎、WEI MING CHEN、水野花蓮、欠席太郎　計5+1名 野村美咲さん');
  await a.click('#doCopyPresent');await a.waitForSelector('#presentDialog:not([open])',{state:'attached'});
  console.log('PASS linked person counted; copy closes dialog');
  assert.deepEqual(errs,[]);
}finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
