// 0.5.0: names from video tiles whose icons render as ligature text (keep_outline …),
// people button without a known label, data-sort-key panel rows, compact draggable chip.
const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict');
const {closeGuide,dir,exe,out}=require('./env.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fake='https://meet.google.com/tst-tile-abc';
const tile=(id,name,icon)=>`<div class="tile" data-participant-id="${id}"><div class="top"><i class="google-symbols notranslate" aria-hidden="true">${icon}</i></div><div class="name"><span class="notranslate">${name}</span></div></div>`;
const row=(id,name)=>`<div role="listitem" data-participant-id="${id}" data-sort-key="${name} ${id}"><img alt=""><div><span>${name}</span><div>参加者</div></div><i class="google-symbols notranslate">more_vert</i></div>`;
const names=['森川拓（モリカワ タク）','CHEN WEI MING (チェン ウェイミン)','水野花蓮（ミズノ カレン）'];
const scene=`<!doctype html><html lang="ja"><title>Meet - tst-tile-abc</title><body style="margin:0;background:#202124;color:#fff">
<div id="call"><button aria-label="通話から退出"><i class="google-symbols notranslate">call_end</i></button>
<button aria-label="マイクをオフにする">mic</button>
<div id="grid">${tile('d1',names[0],'keep_outline')}${tile('d2',names[1],'frame_person')}${tile('d3',names[2],'keep_outline')}
<div class="tile" data-participant-id="d7"><div class="share"><button aria-label="ズームイン"><span>ズームイン</span></button><span dir="auto">ズームイン</span></div></div>
<div class="tile" data-participant-id="d8"><div class="share"><button aria-label="新しいウィンドウで開く"><i class="google-symbols notranslate">open_in_new</i></button><div role="tooltip"><span dir="auto">新しいウィンドウで開く</span></div></div></div>
<div class="tile" data-participant-id="d6"><div class="share"><button aria-label="未知の操作"><i class="google-symbols notranslate">tune</i></button><span dir="auto">未知の操作</span></div></div>
<div class="tile" data-participant-id="d5"><div class="share"><div role="tooltip"><span dir="auto">別の説明文</span></div></div></div>
<div class="tile" data-participant-id="d9"><div class="name" style="display:none"><span class="notranslate">${names[2]}</span></div><div class="notranslate">他 4 人</div></div></div>
<aside id="panel" hidden data-panel-id="1" aria-label="ユーザー一覧"><div role="list">${row('d1',names[0])}${row('d2',names[1])}${row('d3',names[2])}${row('d4','小川ひなた')}</div></aside></div>
<script>
document.querySelector('[aria-label=通話から退出]').onclick=()=>document.body.innerHTML='<h1>通話から退出しました</h1><button>再参加</button>';
window.addPeople=()=>{const b=document.createElement('button');b.setAttribute('aria-label','通話中のユーザーを表示');b.innerHTML='<span>美咲</span><span>L</span><span>4</span>';
b.onclick=()=>document.querySelector('#panel').hidden=false;document.body.prepend(b)};
</script></body></html>`;
(async()=>{
const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1200,height:800},locale:'ja-JP',args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run']});
try{
  c.setDefaultTimeout(8000);const errs=[];
  c.on('page',p=>p.on('pageerror',e=>errs.push(e.message)));
  await c.route(/^https?:/,r=>r.request().url()===fake?r.fulfill({body:scene,contentType:'text/html; charset=utf-8'}):r.abort());
  const sw=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');await closeGuide(c);
  const get=()=>sw.evaluate(async()=>Object.entries(await chrome.storage.local.get(null)).filter(([k])=>k.startsWith('meet:')).map(([,s])=>s));
  const p=await c.newPage();await p.goto(fake);await sleep(2200);
  // 1. Panel closed: names come from tiles only, icon text and the "他 4 人" tile are ignored, even when that
  //    tile still holds a hidden label of someone else (seen in a real meeting: one name under two IDs).
  let rec=(await get())[0];
  assert.deepEqual(rec.people.map(x=>x.name),names);assert(!rec.full);
  console.log('PASS tile names without panel',rec.people.map(x=>x.name));
  // 2. Chip sits in the top centre, small and faint; the details (通信 first) show only on hover (0.9.9).
  const box=()=>p.locator('#tenko-status').boundingBox();
  let b=await box();
  assert(Math.abs(b.x+b.width/2-600)<2 && b.y<20,'chip at top centre '+JSON.stringify(b));
  assert(b.width<110,'folded from the start '+b.width);
  const chipText=()=>p.evaluate(()=>document.querySelector('#tenko-status').getBoundingClientRect().width);
  await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await sleep(300);
  const wide=await chipText();assert(wide>b.width+60,'hover opens '+b.width+' -> '+wide);
  await p.mouse.move(600,600);await sleep(300);b=await box();
  assert(b.width<110,'folds again when the mouse leaves '+b.width);
  console.log('PASS chip top centre, details on hover only, folded width',Math.round(b.width));
  // 3. Drag to the lower left; position persists in storage.
  await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.mouse.down();
  await p.mouse.move(200,500,{steps:8});await p.mouse.up();await sleep(400);
  const place=await sw.evaluate(async()=>(await chrome.storage.local.get('chipPlace')).chipPlace);
  assert(place && place.y>0.5 && place.x>=0 && place.x<0.2,'saved place '+JSON.stringify(place));
  assert(!c.pages().some(x=>x.url().includes('index.html')),'drag must not open the dashboard');
  console.log('PASS drag saved',place);
  // 4. People button with an unfamiliar label is found and opened; sort-key rows give all 4 names.
  await p.evaluate(()=>window.addPeople());await sleep(2600);
  rec=(await get())[0];
  assert.equal(await p.locator('#panel').isVisible(),true,'panel auto-opened');
  assert.deepEqual(rec.people.map(x=>x.name).sort(),[...names,'小川ひなた'].sort());
  assert.equal(rec.people.length,4);assert(rec.full);assert.equal(rec.expected,4);
  console.log('PASS panel rows',rec.people.map(x=>x.name));
  // 5. Saved 0.4.x records are cleaned of icon names.
  await sw.evaluate(async()=>{await chrome.storage.local.set({'meet:old':{id:'old',people:[{name:'keep_outline',spans:[]},{name:'山田 太郎',spans:[]},{name:'frame_person',spans:[]}]}});await cleanIconNames()});
  const old=await sw.evaluate(async()=>(await chrome.storage.local.get('meet:old'))['meet:old'].people.map(x=>x.name));
  assert.deepEqual(old,['山田 太郎']);console.log('PASS icon-name cleanup');
  // 6. Leaving opens the report; dashboard has no API controls.
  const report=c.waitForEvent('page');await p.click('[aria-label=通話から退出]');
  const a=await report;await a.waitForSelector('#table tbody tr:nth-child(4)');
  assert.equal(await a.locator('#connect,#syncPanel,#linkDialog').count(),0);
  await a.setViewportSize({width:1200,height:900});await a.screenshot({path:path.join(out,'record-v05.png')});
  console.log('PASS report',(await a.locator('#table').innerText()).split('\n').filter(Boolean).length,'lines');
  assert.deepEqual(errs,[]);
}finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
