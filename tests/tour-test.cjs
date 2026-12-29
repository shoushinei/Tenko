// The clips on the first screen and in 使い方: play by themselves only on the first screen, in order, from the
// extension's own files; people who know Tenko go straight to the roster.
const {chromium}=require('playwright-core'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {closeGuide,dir,exe,out,pasteRoster}=require('./env.cjs');
const clips=new Function(fs.readFileSync(path.join(dir,'tour-data.js'),'utf8')+';return tourClips')();
assert.equal(clips.length,4);
for(const c of clips){
  assert(fs.statSync(path.join(dir,c.file)).size<2e6,c.file+' is small');
  assert(c.cues.length>1&&c.cues[0][0]===0&&c.cues.every((q,i)=>q[1]&&q[0]<c.sec&&(!i||q[0]>c.cues[i-1][0])),c.file+' captions');
}
assert.deepEqual(fs.readdirSync(dir).filter(f=>f.endsWith('.webm')).sort(),clips.map(c=>c.file).sort());
const state=p=>p.evaluate(()=>{const v=document.querySelector('.tour video');return {file:v.getAttribute('src'),playing:!v.paused,at:v.currentTime,length:v.duration,now:[...document.querySelectorAll('.tourClip')].findIndex(b=>b.getAttribute('aria-current')==='true'),say:document.querySelector('.tourSay p').textContent,wide:document.documentElement.scrollWidth-innerWidth}});
const wait=(p,f,arg)=>p.waitForFunction(f,arg,{timeout:9000});
const open=async reducedMotion=>{
  const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1280,height:900},locale:'ja-JP',reducedMotion,args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  c.setDefaultTimeout(8000);c.errs=[];c.on('page',p=>p.on('pageerror',e=>c.errs.push(e.message)));
  const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');await closeGuide(c);return {c,w,url:f=>w.url().replace('worker.js',f)};
};
const clear=async p=>{
  await p.evaluate(()=>{document.querySelector('.tour video').pause();document.querySelector('.tourScreen').scrollIntoView({block:'nearest'})});await p.mouse.move(1,1);await p.waitForTimeout(250);
  const b=await p.locator('.tour video').boundingBox(),clip={x:b.x+10,y:b.y+10,width:b.width-20,height:b.height-20},before=await p.screenshot({clip});
  await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.waitForTimeout(250);assert(before.equals(await p.screenshot({clip})),'the picture must not change under the pointer');
};
(async()=>{
  const {c,w,url}=await open('no-preference');
  try{
    const p=await c.newPage();await p.goto(url('index.html'));
    await wait(p,()=>document.querySelector('.tour video').currentTime>.3);
    let s=await state(p);assert(s.playing);assert.equal(s.now,0);assert.equal(s.say,clips[0].cues[0][1]);assert(Math.abs(s.length-clips[0].sec)<.3);
    // The caption follows the clip, and the next clip starts by itself; after the last one, the first.
    await p.evaluate(t=>{document.querySelector('.tour video').currentTime=t},clips[0].cues[1][0]+.2);await wait(p,t=>document.querySelector('.tourSay p').textContent===t,clips[0].cues[1][1]);
    const end=()=>p.evaluate(()=>{const v=document.querySelector('.tour video');v.currentTime=v.duration-.1});
    await end();await wait(p,()=>document.querySelectorAll('.tourClip')[1].getAttribute('aria-current')==='true'&&!document.querySelector('.tour video').paused);
    await p.locator('.tourClip').nth(3).click();await wait(p,()=>document.querySelector('.tour video').readyState>2);assert.equal((await state(p)).file,clips[3].file);
    await end();await wait(p,()=>document.querySelectorAll('.tourClip')[0].getAttribute('aria-current')==='true'&&!document.querySelector('.tour video').paused);
    await p.click('.tourSay button');assert.equal((await state(p)).playing,false);const names=()=>p.$$eval('.tourSay button',b=>b.map(x=>x.getAttribute('aria-label')));await wait(p,()=>document.querySelector('.tourSay button').getAttribute('aria-label')!=='一時停止');assert.deepEqual(await names(),['再生','全画面で見る']);
    await p.click('.tourSay button');assert((await state(p)).playing);await wait(p,()=>document.querySelector('.tourSay button').getAttribute('aria-label')==='一時停止');assert.equal(await p.innerText('.tourSay button'),'','signs, not words');
    await p.screenshot({path:path.join(out,'tour.png')});
    for(const width of [800,390]){await p.setViewportSize({width,height:900});assert((await state(p)).wide<=0,'no sideways scroll at '+width)}
    await p.setViewportSize({width:1280,height:900});
    console.log('PASS plays in order, captions, stop');
    // A wide screen: the page stays in the middle, the header lines up with it.
    const size=p.viewportSize();await p.setViewportSize({width:2560,height:1310});
    const gap=await p.evaluate(()=>{const r=document.querySelector('.shell').getBoundingClientRect(),b=document.querySelector('.brand').getBoundingClientRect();return {left:r.left,right:document.documentElement.clientWidth-r.right,brand:b.left-r.left}});
    assert(gap.left>300&&Math.abs(gap.left-gap.right)<2&&gap.brand>=0&&gap.brand<40,JSON.stringify(gap));await p.setViewportSize(size);
    // The pointer over the picture leaves the picture as it is.
    await clear(p);
    // A dialog stops the clip behind it, closing it lets the clip go on. Playing and stopping often keeps one drawing loop.
    await p.click('.tourSay button');await wait(p,()=>!document.querySelector('.tour video').paused);await p.click('#prefs');await wait(p,()=>document.querySelector('.tour video').paused);
    await p.keyboard.press('Escape');await wait(p,()=>!document.querySelector('.tour video').paused);
    const drawn=await p.evaluate(async()=>{const v=document.querySelector('.tour video'),o=requestAnimationFrame;let n=0;for(let i=0;i<8;i++){v.pause();await v.play()}window.requestAnimationFrame=f=>{n++;return o(f)};await new Promise(r=>setTimeout(r,1000));window.requestAnimationFrame=o;return n});assert(drawn<130,'one drawing loop: '+drawn);
    // Straight to the roster; the clip stops behind the dialog.
    await p.click('#startRoster');assert(await p.locator('#editor').evaluate(d=>d.open));assert.equal((await state(p)).playing,false);
    await pasteRoster(p,'青木 真央\n石井 健太');await p.click('#rosterForm button[type=submit]');await wait(p,()=>document.querySelector('#startRoster').textContent==='登録した名簿を見る');
    assert.match(await p.innerText('#startNote'),/準備はできています/);
    // With a meeting on screen nothing is loaded.
    await w.evaluate(()=>chrome.storage.local.set({'meet:a':{id:'a',title:'朝礼',code:'abc-defg-hij',start:1,last:60001,end:60001,reason:'退出',peak:1,full:true,gap:false,people:[{key:'k',name:'青木真央',ids:['id:1'],visible:false,spans:[{start:1,end:60001,closed:true}]}]}}));
    const q=await c.newPage();await q.goto(url('index.html')+'#a');await q.waitForSelector('#report:not([hidden])');await q.waitForTimeout(600);assert.equal((await state(q)).file,null,'not loaded beside a meeting');
    // 使い方: only after a click.
    const g=await c.newPage();await g.goto(url('使い方.html'));await g.locator('.tour').scrollIntoViewIfNeeded();await g.waitForTimeout(800);
    s=await state(g);assert.equal(s.file,clips[0].file);assert.equal(s.playing,false);
    // Before it is played: the clip's result as the picture, its name as the caption, and a large play button.
    for(const x of [p,g])assert.equal(await x.$eval('.tourSay p',e=>getComputedStyle(e).color),'rgb(255, 255, 255)','caption readable on the dark strip');
    assert.equal(await g.innerText('.tourSay p'),clips[0].name);await g.waitForFunction(()=>document.querySelector('.tour video').currentTime>1);
    assert(await g.locator('.tourBig.on').count());await g.click('.tourBig');await wait(g,()=>!document.querySelector('.tourBig.on'));assert((await state(g)).at<1.5,'starts from the beginning');await wait(g,()=>document.querySelector('.tour video').currentTime>.2);await g.screenshot({path:path.join(out,'tour-guide.png')});
    // The bar: dragging shows that moment and its caption and plays on; while stopped it stays there, also with the arrow keys.
    await clear(g);await g.click('.tourSay button');await wait(g,()=>!document.querySelector('.tour video').paused);
    const r=await g.locator('.tourBar').boundingBox(),last=clips[0].cues.at(-1);
    await g.mouse.move(r.x+20,r.y+r.height/2);await g.mouse.down();await g.mouse.move(r.x+r.width*.7,r.y+r.height/2,{steps:6});s=await state(g);
    assert.equal(s.playing,false,'waits while the bar is held');assert(Math.abs(s.at-clips[0].sec*.7)<.6,'follows the bar: '+s.at);assert.equal(s.say,last[1]);
    await g.mouse.up();await wait(g,t=>{const v=document.querySelector('.tour video');return !v.paused&&v.currentTime>t+.2},s.at);
    await g.click('.tourBig');assert.equal((await state(g)).playing,false,'a click on the picture stops it');assert.equal(await g.locator('.tourBig.on').count(),0,'the picture stays clear');
    await g.mouse.click(r.x+r.width*.3,r.y+r.height/2);await g.waitForTimeout(300);s=await state(g);assert(!s.playing&&Math.abs(s.at-clips[0].sec*.3)<.6,'stopped: '+s.at);
    await g.keyboard.press('ArrowRight');await g.waitForTimeout(200);assert(Math.abs((await state(g)).at-s.at-1)<.1);assert.match(await g.innerText('.tourSay span'),/^0:0[34] \/ 0:11$/);
    // 「▶ 動画で見る」 beside an explanation goes to the videos and plays its own clip.
    for(const [id,n] of [['check',2],['copy',3],['roster',0]]){
      await g.click('#'+id+' .toClip');await wait(g,n=>{const v=document.querySelector('.tour video'),r=v.getBoundingClientRect();return document.querySelectorAll('.tourClip')[n].getAttribute('aria-current')==='true'&&!v.paused&&v.currentTime>.1&&r.top>=0&&document.querySelector('.tourSay').getBoundingClientRect().bottom<=innerHeight},n);
    }
    await g.click('nav a[href="#movie"]');assert.equal(await g.locator('nav a').first().innerText(),'動画で見る');
    await g.setViewportSize({width:390,height:844});assert((await state(g)).wide<=0);
    assert.deepEqual(c.errs,[]);console.log('PASS roster button, meeting on screen, 使い方');
    // A double click on a clip that has not started: full screen, and playing.
    const d=await c.newPage();await d.goto(url('使い方.html'));await d.locator('.tour').scrollIntoViewIfNeeded();await d.waitForSelector('.tourBig.on');await d.dblclick('.tourBig');
    await wait(d,()=>document.fullscreenElement&&!document.querySelector('.tour video').paused&&document.querySelector('.tour video').currentTime>.3);
  }finally{await c.close()}
  const r=await open('reduce');
  try{
    const p=await r.c.newPage();await p.goto(r.url('index.html'));await p.waitForSelector('.tourClip');await p.waitForTimeout(800);
    assert.equal((await state(p)).playing,false,'reduced motion: does not start by itself');await p.locator('.tourClip').first().click();await wait(p,()=>document.querySelector('.tour video').currentTime>.2);
    assert.deepEqual(r.c.errs,[]);console.log('PASS reduced motion');
  }finally{await r.c.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
