// 1.0.0: confirming attendance while the meeting is still running, and what must survive it.
const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict');
const {closeGuide,dir,exe,out,pickIn}=require('./env.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fake='https://meet.google.com/liv-eabs-abc';
const scene=`<!doctype html><html lang="ja"><title>Meet - 朝礼</title><body><div id="call"><button aria-label="通話から退出">退出</button>
<button id="n" aria-label="全員を表示">0</button><div role="list" aria-label="通話中" id="l"></div></div>
<script>let k=0;window.join=name=>{l.insertAdjacentHTML('beforeend','<div data-participant-id="p'+k+++'" role="listitem"><span class="zWGUib"></span></div>');l.lastChild.firstChild.textContent=name;n.textContent=k};
join('王小明');join('石井健太郎');
document.querySelector('[aria-label=通話から退出]').onclick=()=>document.body.innerHTML='<h1>会議から退出しました</h1>'</script></body></html>`;
const member=(key,name)=>({key,name,kana:'',num:'',dept:'',aliases:[]});
const groups={g1:{id:'g1',name:'朝礼',rows:[member('a','王小明'),member('b','石井 健太'),member('c','水野花蓮'),member('d','野村美咲'),member('e','森川拓')]},
  g2:{id:'g2',name:'別の名簿',rows:[member('z','青木りこ')]}};
const counts=async a=>Object.fromEntries((await a.locator('#filters button').allInnerTexts()).map(t=>t.match(/^(.+?) (\d+)$/)).filter(Boolean).map(m=>[m[1],+m[2]]));
const filter=(a,k)=>a.locator('#filters button',{hasText:new RegExp('^'+k+' \\d')}).click();
const row=(a,name)=>a.locator('#table tbody tr').filter({has:a.locator('td:nth-child(-n+2)',{hasText:name})});
const until=(a,k,n)=>a.waitForFunction(([k,n])=>[...document.querySelectorAll('#filters button')].some(b=>b.textContent===k+' '+n),[k,n]);
(async()=>{
  const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1300,height:900},locale:'ja-JP',
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run']});
  const errs=[];
  try{
    c.setDefaultTimeout(8000);c.on('page',p=>p.on('pageerror',e=>errs.push(e.message)));
    await c.route(/^https?:/,r=>r.request().url()===fake?r.fulfill({body:scene,contentType:'text/html; charset=utf-8'}):r.abort());
    const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');await closeGuide(c);
    await w.evaluate(g=>chrome.storage.local.set({groups:g,defaultRoster:'g1'}),groups);
    const p=await c.newPage();await p.goto(fake);await sleep(2500);
    const a=await c.newPage();await a.goto(w.url().replace('worker.js','index.html'));
    await until(a,'未参加',3);
    assert.deepEqual(await counts(a),{'名簿全員':5,'未参加':3,'要確認':1,'未照合':0,'出席':1,'欠席':0});
    assert(await a.locator('#copy').isDisabled());assert.match(await a.locator('#copyWhy').innerText(),/会議中でも確定できます/);
    // One person: asks first; 「キャンセル」 changes nothing.
    await filter(a,'未参加');
    const answer=v=>a.locator('#barActions button',{hasText:v}).click(),title=()=>a.innerText('#barTitle');
    await row(a,'水野花蓮').getByRole('button',{name:'欠席にする'}).click();
    let asked=await title();assert.match(asked,/^まだ会議中です。/);assert(asked.includes('水野花蓮')&&!asked.includes('森川拓'),asked);
    assert.equal(await a.evaluate(()=>document.activeElement.textContent),'やめる');await a.screenshot({path:path.join(out,'live-ask-v110.png')});
    await a.evaluate(()=>{refresh();refresh()});assert.equal(await a.evaluate(()=>document.activeElement.textContent),'やめる','focus stays when the list is redrawn');
    await answer('やめる');assert.equal(await title(),'まだ参加していません');assert.equal((await counts(a))['未参加'],3);
    await row(a,'水野花蓮').getByRole('button',{name:'欠席にする'}).click();await answer('確定する');
    await until(a,'欠席',1);assert.match(await a.locator('#filters .active').innerText(),/^未参加/,'stays while people are left');
    // The rest at once.
    await a.locator('#barActions button',{hasText:'2名をまとめて欠席にする'}).click();asked=await title();await answer('確定する');
    await until(a,'欠席',3);assert(asked.includes('野村美咲、森川拓'),asked);
    assert.equal((await a.locator('#stats .stat').nth(3).innerText()).replace(/\s+/g,' '),'欠席（確定） 3名 未参加なし');
    await a.click('#copy');assert.equal(await a.inputValue('#absentText'),'水野花蓮\n野村美咲\n森川拓');
    assert.match(await a.locator('#absentWarn').innerText(),/まだ記録中/);await a.keyboard.press('Escape');
    await a.screenshot({path:path.join(out,'live-absent-v100.png')});
    console.log('PASS absences confirmed during the meeting, after asking');
    // Someone confirmed absent joins later: back to 要確認, never silently absent.
    await p.evaluate(()=>{join('水野花蓮');join('野村美咲（ノムラ ミサキ）')});
    await until(a,'要確認',3);assert.equal((await counts(a))['欠席'],1);
    await filter(a,'要確認');assert.match(await row(a,'水野花蓮').innerText(),/欠席に確定した後に参加/);
    await a.screenshot({path:path.join(out,'live-late-v100.png')});
    await row(a,'水野花蓮').getByRole('button',{name:'出席にする'}).click();await until(a,'出席',2);
    await row(a,'野村美咲').getByRole('button',{name:'欠席のまま'}).click();await until(a,'欠席',2);
    console.log('PASS a late arrival is asked about');
    // The candidate that was already there when the absence was confirmed does not bring it back.
    await filter(a,'要確認');await pickIn(row(a,'石井 健太'),'欠席にする');await answer('確定する');await until(a,'欠席',3);
    await sleep(3500);assert.equal((await counts(a))['要確認'],0);
    // Undo during the meeting.
    await filter(a,'欠席');await row(a,'森川拓').getByRole('button',{name:'欠席を取り消す'}).click();await until(a,'未参加',1);
    console.log('PASS known candidates stay settled; undo');
    // The list is redrawn every few seconds during a call: not under a pressed mouse button, and focus stays.
    await filter(a,'未参加');
    const b=row(a,'森川拓').getByRole('button',{name:'欠席にする'}),box=await b.boundingBox();
    await a.mouse.move(box.x+8,box.y+8);await a.mouse.down();
    await p.evaluate(()=>join('小川 陸'));await sleep(2500);
    await a.mouse.up();assert.match(await title(),/^まだ会議中です。森川拓/,'click survives an update');
    await answer('やめる');await until(a,'未照合',3);
    await b.focus();await p.evaluate(()=>join('原田 芽衣'));await until(a,'未照合',4);
    assert.equal(await a.evaluate(()=>document.activeElement.textContent),'欠席にする');
    // An open list in a row stays open while people join, and catches up when it is left.
    const list=row(a,'森川拓').locator('select');await list.focus();await a.keyboard.press('ArrowLeft');
    await list.evaluate(e=>e.dataset.kept='1');await p.evaluate(()=>join('内田 蒼'));await sleep(2500);
    assert.equal(await list.getAttribute('data-kept'),'1');await list.evaluate(e=>e.blur());await until(a,'未照合',5);
    // Also when the redraw comes from the app's own save, finished while the next button is already pressed.
    await a.evaluate(()=>{const set=db.set.bind(db);db.set=async v=>{await set(v);await new Promise(r=>setTimeout(r,700))}});
    await row(a,'森川拓').getByRole('button',{name:'欠席にする'}).click();await answer('確定する');await until(a,'欠席',3);
    await filter(a,'欠席');const c1=await row(a,'森川拓').getByRole('button',{name:'欠席を取り消す'}).boundingBox();
    await a.mouse.move(c1.x+8,c1.y+8);await a.mouse.down();await sleep(1200);await a.mouse.up();
    // click survives a save that finishes late
    await until(a,'未参加',1);await sleep(900);
    console.log('PASS clicks and focus survive live updates');
    // Saving another roster while this meeting is shown must not throw away its decisions unasked.
    await a.click('#manage');await a.selectOption('#editGroup','g2');
    const seen=[];const h=d=>{seen.push(d.message());/切り替え/.test(d.message())?d.dismiss():d.accept()};a.on('dialog',h);
    await a.click('#rosterForm button[type=submit]');await a.waitForSelector('#editor',{state:'hidden'});a.off('dialog',h);
    assert(seen.some(v=>/切り替え/.test(v)&&/解除/.test(v)),seen.join('|'));
    assert.equal((await counts(a))['欠席'],2);
    console.log('PASS another roster is saved without replacing this one');
    // After the meeting: confirmed absences stay, the rest become 欠席候補.
    await p.bringToFront();await p.click('[aria-label=通話から退出]');await a.bringToFront();
    await until(a,'欠席候補',1);const end=await counts(a);assert.deepEqual([end['欠席'],end['要確認'],end['出席']],[2,0,2]);
    console.log('PASS decisions kept after the meeting');
    assert.deepEqual(errs,[]);
  }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
