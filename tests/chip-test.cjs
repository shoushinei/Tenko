// 0.9.14: closing the display in Meet: for this meeting, from now on (設定), or together with the recording.
const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict');
const {closeGuide,dir,exe,out}=require('./env.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fake='https://meet.google.com/tst-chip-abc';
const tile=(id,name)=>`<div class="tile" data-participant-id="${id}"><div class="name"><span class="notranslate">${name}</span></div></div>`;
const scene=`<!doctype html><html lang="ja"><meta charset="utf-8"><title>Meet - tst-chip-abc</title><body style="margin:0;background:#202124;color:#fff">
<div id="root"></div><script>
window.join=()=>{document.querySelector('#root').innerHTML='<button aria-label="通話から退出">call_end</button><button aria-label="マイクをオフにする">mic</button><div id="grid">${tile('d1','森川拓')}${tile('d2','水野花蓮')}</div>';
document.querySelector('[aria-label=通話から退出]').onclick=()=>document.querySelector('#root').innerHTML='<h1>通話から退出しました</h1><button onclick="join()">再参加</button>'};
window.addTile=(id,n)=>document.querySelector('#grid').insertAdjacentHTML('beforeend','<div class="tile" data-participant-id="'+id+'"><div class="name"><span class="notranslate">'+n+'</span></div></div>');
join();</script></body></html>`;
(async()=>{
const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1200,height:800},locale:'ja-JP',args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run']});
try{
  c.setDefaultTimeout(8000);const errs=[];
  c.on('page',p=>p.on('pageerror',e=>errs.push(e.message)));
  await c.route(/^https?:/,r=>r.request().url()===fake?r.fulfill({body:scene,contentType:'text/html; charset=utf-8'}):r.abort());
  const sw=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');await closeGuide(c);
  const recs=()=>sw.evaluate(async()=>Object.entries(await chrome.storage.local.get(null)).filter(([k])=>k.startsWith('meet:')).map(([,s])=>s).sort((a,b)=>a.start-b.start));
  const stored=k=>sw.evaluate(async k=>(await chrome.storage.local.get(k))[k],k);
  const p=await c.newPage(),cdp=await c.newCDPSession(p);
  // The chip lives in a closed shadow root: find its texts and click points through CDP.
  const find=async want=>{
    const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});let hit=null;
    (function walk(n){
      if(n.nodeName==='BUTTON'){const t=(function text(x){return x.nodeType===3?x.nodeValue:(x.children||[]).map(text).join('')})(n);if(!hit&&t.includes(want))hit=n}
      for(const k of [...(n.children||[]),...(n.shadowRoots||[])])walk(k);
    })(root);
    if(!hit)return null;
    try{const {model}=await cdp.send('DOM.getBoxModel',{nodeId:hit.nodeId});const q=model.content;return {x:(q[0]+q[4])/2,y:(q[1]+q[5])/2}}catch{return null}
  };
  const press=async want=>{const at=await find(want);assert(at,'button '+want);await p.mouse.move(at.x,at.y);await sleep(150);const b=await find(want);await p.mouse.click(b.x,b.y);await sleep(250)};
  const shown=()=>p.locator('#tenko-status').count();
  const openMenu=async()=>{await p.hover('#tenko-status');await sleep(200);await press('×')};
  const books=()=>c.pages().filter(x=>x.url().includes('index.html')).length;
  await p.goto(fake);await sleep(2000);
  assert.equal(await shown(),1);
  // Folded: no ×. With the mouse on it: × and, once pressed, the three choices; Esc closes them.
  assert.equal(await find('×'),null,'no × while folded');
  await openMenu();assert(await find('この会議では表示しない'));assert(await find('今後も表示しない'));assert(await find('この会議の記録を終了する'));
  await p.screenshot({path:path.join(out,'chip-menu.png'),clip:{x:350,y:0,width:500,height:260}});
  await p.keyboard.press('Escape');await sleep(200);assert.equal(await find('今後も表示しない'),null);
  await openMenu();await p.mouse.click(600,700);await sleep(200);assert.equal(await find('今後も表示しない'),null,'a click elsewhere closes the menu');
  assert.equal(books(),0,'the menu does not open the notebook');
  console.log('PASS × and menu');
  // 1. This meeting only: gone, still recording, nothing saved as a preference; back at the next meeting.
  await openMenu();await press('この会議では表示しない');assert.equal(await shown(),0);
  await p.evaluate(()=>addTile('d3','小川ひなた'));await sleep(2500);
  assert.equal(await shown(),0);assert.equal((await recs())[0].people.length,3,'recording goes on');assert.equal(await stored('chipHidden'),undefined);
  await p.click('[aria-label=通話から退出]');await sleep(1200);await p.bringToFront();
  await p.click('text=再参加');await sleep(2500);assert.equal(await shown(),1,'shown again in the next meeting');
  console.log('PASS hidden for this meeting');
  // 2. From now on: saved; the toolbar badge has the count; 設定 in the notebook brings it back at once.
  await openMenu();await press('今後も表示しない');assert.equal(await shown(),0);assert.equal(await stored('chipHidden'),true);
  await p.reload();let flashed=false;for(let i=0;i<25;i++){flashed||=!!await shown();await sleep(100)}
  assert(!flashed,'a hidden chip never flashes up');
  const badge=await sw.evaluate(async()=>{const all=await chrome.storage.session.get(null),id=Number(Object.keys(all).find(k=>k.startsWith('live:')).slice(5));return chrome.action.getBadgeText({tabId:id})});
  assert.equal(badge,'2','badge shows the count');
  const a=await c.newPage();await a.goto(sw.url().replace('worker.js','index.html'));
  await a.click('#prefs');assert.equal(await a.isChecked('#showChip'),false);await a.screenshot({path:path.join(out,'prefs.png')});
  await a.check('#showChip');await sleep(200);assert.equal(await stored('chipHidden'),false);
  await p.bringToFront();await sleep(4500);assert.equal(await shown(),1,'back within seconds');
  await a.uncheck('#showChip');await sleep(4500);assert.equal(await shown(),0,'and off again');
  await a.check('#showChip');await sleep(4500);await a.close();
  console.log('PASS hidden from now on, settings');
  // 3. End the recording: asks once more, saves, records nothing more of this call, and starts anew on rejoining.
  const before=(await recs()).length,open=books();
  await openMenu();await press('この会議の記録を終了する');assert.equal((await recs()).filter(r=>!r.end).length,1,'first press only asks');
  await press('もう一度押すと');await sleep(300);
  let last=(await recs()).at(-1);assert(last.end);assert.equal(last.reason,'途中で終了');assert.equal(last.people.length,2);
  assert.equal(books(),open,'no notebook tab opens during the meeting');
  await p.evaluate(()=>{addTile('d5','石井健太');dispatchEvent(new CustomEvent('tenko-net',{detail:{kind:'channel',label:'collections',data:''}}))});
  await sleep(6000);assert.equal(await shown(),0,'the farewell message goes away');
  last=(await recs()).at(-1);assert.equal((await recs()).length,before);assert.equal(last.people.length,2,'nobody added after the end');
  assert.equal(await sw.evaluate(async()=>Object.keys(await chrome.storage.session.get(null)).some(k=>k.startsWith('netbuf:'))),false,'network updates are not kept either');
  await p.click('[aria-label=通話から退出]');await sleep(800);await p.click('text=再参加');await sleep(2500);
  assert.equal((await recs()).length,before+1);assert.equal((await recs()).filter(r=>!r.end).length,1);assert.equal(await shown(),1);
  console.log('PASS recording ended and started anew');
  assert.deepEqual(errs,[]);
}finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
