// The clips on the first screen and in 使い方: play by themselves only on the first screen, in order; people who know
// Tenko go straight to the roster. Every step of every clip is carried out in the real notebook, without touching
// what is stored, the clipboard or the keyboard of the reader.
const {chromium}=require('playwright-core'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {closeGuide,dir,exe,out,pasteRoster}=require('./env.cjs');
const clips=new Function(fs.readFileSync(path.join(dir,'tour-data.js'),'utf8')+';return tourClips')();
assert.equal(clips.length,4);
for(const c of clips)assert(c.cues.length>1&&c.cues[0][0]===0&&c.cues.every((q,i)=>q[1]&&q[0]<c.sec&&(!i||q[0]>c.cues[i-1][0])),c.name+' captions');
assert.deepEqual(fs.readdirSync(dir).filter(f=>/\.(webm|mp4|gif)$/.test(f)),[],'no video files');
// What the player shows. seen: clip and moment the frame has drawn; wrong: steps it could not carry out.
const read=()=>{
  const q=s=>document.querySelector('.tour '+s),v=q('.tourView'),[clip,ms]=(v.dataset.shown||'').split(':');
  return {loaded:!!q('iframe'),playing:q('.tourSay button').dataset.sign==='pause',at:+q('.tourBar').value,length:+q('.tourBar').max,
    seen:clip?{clip:+clip,at:ms/1000}:null,wrong:v.dataset.wrong||'',
    now:[...document.querySelectorAll('.tourClip')].findIndex(b=>b.getAttribute('aria-current')==='true'),say:q('.tourSay p').textContent,wide:document.documentElement.scrollWidth-innerWidth};
};
const state=p=>p.evaluate(read);
// Waits until the player is as asked: {now, playing, after: a moment it has passed, say, seen: drawn up to now}
const until=async(p,want)=>{
  const ok=(s,k,v)=>k==='after'?s.at>v:k==='seen'?s.seen?.clip===s.now&&Math.abs(s.seen.at-s.at)<.2:s[k]===v;
  for(const end=Date.now()+9000;;){
    const s=await state(p);if(Object.entries(want).every(([k,v])=>ok(s,k,v)))return;
    if(Date.now()>end)throw Error('waited for '+JSON.stringify(want)+', got '+JSON.stringify(s));
    await new Promise(r=>setTimeout(r,20));
  }
};
const seek=(p,s)=>p.evaluate(s=>{const b=document.querySelector('.tourBar');b.value=s;for(const e of ['input','change'])b.dispatchEvent(new Event(e))},s);
const inside=p=>p.frames().find(f=>f.url().includes('?demo'));
const wait=(p,f,arg)=>p.waitForFunction(f,arg,{timeout:9000});
const open=async reducedMotion=>{
  const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1280,height:900},locale:'ja-JP',reducedMotion,args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  c.setDefaultTimeout(8000);c.errs=[];c.on('page',p=>p.on('pageerror',e=>c.errs.push(e.message)));
  const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');await closeGuide(c);return {c,w,url:f=>w.url().replace('worker.js',f)};
};
const clear=async p=>{
  if((await state(p)).playing)await p.click('.tourSay button');
  await p.evaluate(()=>document.querySelector('.tourScreen').scrollIntoView({block:'nearest'}));await p.mouse.move(1,1);await until(p,{playing:false,seen:1});await p.waitForTimeout(400);
  const b=await p.locator('.tourView').boundingBox(),clip={x:b.x+10,y:b.y+10,width:b.width-20,height:b.height-20},before=await p.screenshot({clip});
  await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.waitForTimeout(250);const after=await p.screenshot({clip});
  // Part of the picture that differs (a line at the edge of the frame can be drawn a shade lighter).
  const blank=await p.context().newPage(),part=await blank.evaluate(async two=>{
    const [a,b]=await Promise.all(two.map(async s=>{
      const m=await createImageBitmap(new Blob([Uint8Array.from(atob(s),c=>c.charCodeAt(0))])),c=new OffscreenCanvas(m.width,m.height).getContext('2d');
      c.drawImage(m,0,0);return c.getImageData(0,0,m.width,m.height).data;
    }));
    let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30)n++;
    return n/(a.length/4);
  },[before,after].map(x=>x.toString('base64')));
  await blank.close();assert(part<.001,'the picture must not change under the pointer: '+part);
};
// Every step of every clip, at each moment something is pressed: nothing missing, disabled or outside the picture.
const every=async()=>{
  const {c,w,url}=await open('no-preference');
  try{
    const kept=()=>w.evaluate(async()=>JSON.stringify(await chrome.storage.local.get(null)));
    await w.evaluate(()=>chrome.storage.local.set({groups:{x:{id:'x',name:'本物の名簿',rows:[{key:'a',name:'本田 実',aliases:[]}]}},defaultRoster:'x'}));
    const before=await kept(),g=await c.newPage();
    await g.addInitScript(()=>{if(self===top)navigator.clipboard.writeText=async()=>{window.copied=true}});
    await g.goto(url('使い方.html'));await g.locator('.tour').scrollIntoViewIfNeeded();await g.waitForFunction(()=>document.querySelector('.tourView').dataset.shown);
    const f=inside(g);assert.equal(await f.evaluate(()=>self.origin),'null','the frame has no rights of the extension');
    const list=()=>f.evaluate(()=>({roster:Object.values(cache.groups||{})[0]?.rows.length,meeting:!!record,todo:document.querySelector('#barTitle').textContent,dialog:document.querySelector('dialog[open]')?.id,toast:toast.hidden?'':toast.textContent,call:!!document.getElementById('tenko-status')}));
    const at=async(i,s)=>{await seek(g,s);await until(g,{now:i,seen:1});return list()};
    const ends=[];
    for(const [i,c] of clips.entries()){
      await g.locator('.tourClip').nth(i).click();await g.locator('.tourSay button').first().click();
      const presses=c.plan.filter(x=>x.step[0]==='press').map(x=>x.at/1000);assert(presses.length);
      for(const s of presses){const [a,b]=[await at(i,s-.05),await at(i,s+.2)];assert.notDeepEqual(a,b,c.name+' '+s+': the click changes something')}
      ends[i]=await at(i,c.sec);
      // Back to the middle and on again: the same end. Straight to the end from another clip: the same end.
      await g.locator('.tourBar').focus();
      await at(i,presses[0]-.05);assert.deepEqual(await at(i,c.sec),ends[i],c.name+' after going back');
      assert.equal((await state(g)).wrong,'',c.name);
      assert.equal(await g.evaluate(()=>document.activeElement.className),'tourBar','the keyboard stays with the reader');
    }
    // Going back does the steps again from the start: none of that is drawn, only the moment before and the one asked for.
    await f.evaluate(()=>{
      window.look=()=>[document.querySelector('dialog[open]')?.id,document.querySelector('#welcome').hidden,document.querySelector('#barTitle').textContent,toast.hidden?'':toast.textContent].join('|');
      window.drawn=[];(function each(){drawn.push(look());requestAnimationFrame(each)})();
    });
    for(let s=clips[3].sec-.5;s>0;s-=1.1){
      const was=await f.evaluate(()=>{drawn.length=0;return look()});await at(3,+s.toFixed(2));await g.waitForTimeout(40);
      const {is,seen}=await f.evaluate(()=>({is:look(),seen:[...new Set(drawn)]}));assert.deepEqual(seen.filter(x=>x!==was&&x!==is),[],'no flicker on the way back to '+s);
    }
    assert.equal(ends[0].roster,21);assert(!ends[0].meeting&&!ends[0].dialog);
    assert(ends[1].meeting&&!ends[1].call);assert.equal(ends[2].todo,'確認が終わりました');assert.match(ends[3].toast,/欠席者をコピーしました/);
    // The display of the call unfolds under the pointer.
    await g.locator('.tourClip').nth(1).click();await g.locator('.tourSay button').first().click();await at(1,6);
    const wide=()=>f.evaluate(()=>document.getElementById('tenko-status').offsetWidth),open=await wide();await at(1,1);assert(open>await wide()+100,'unfolded: '+open);
    // The message at the bottom goes by the time of the clip, and stays while the clip is stopped.
    await g.locator('.tourClip').nth(2).click();await g.locator('.tourSay button').first().click();
    assert.match((await at(2,5)).toast,/出席にしました/);await g.waitForTimeout(300);assert.match((await list()).toast,/出席にしました/);
    assert.equal(await g.evaluate(()=>window.copied),undefined,'the clipboard stays');assert.equal(await kept(),before,'what is stored stays');
    assert.deepEqual(c.errs,[]);console.log('PASS every step, stored data untouched');
  }finally{await c.close()}
};
// 使い方.html opened from the folder, before Tenko is installed.
const fromDisk=async()=>{
  const b=await chromium.launch({executablePath:exe,headless:true});
  try{
    const p=await b.newPage({viewport:{width:1280,height:900}}),errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.goto(require('url').pathToFileURL(path.join(dir,'使い方.html')).href);await p.locator('.tour').scrollIntoViewIfNeeded();await p.waitForFunction(()=>document.querySelector('.tourView').dataset.shown);
    for(const i of [0,1,2,3]){await p.locator('.tourClip').nth(i).click();await until(p,{now:i,playing:true,after:.2,seen:1});await seek(p,clips[i].sec-.5);await until(p,{seen:1});assert.equal((await state(p)).wrong,'')}
    assert.deepEqual(errs,[]);console.log('PASS from the folder');
  }finally{await b.close()}
};
const player=async()=>{
  const {c,w,url}=await open('no-preference');
  try{
    const p=await c.newPage();await p.goto(url('index.html'));
    await until(p,{now:0,playing:true,after:.3,seen:1});
    let s=await state(p);assert.equal(s.say,clips[0].cues[0][1]);assert(Math.abs(s.length-clips[0].sec)<.01);
    // The caption follows the clip, and the next clip starts by itself; after the last one, the first.
    await seek(p,clips[0].cues[1][0]+.2);await until(p,{say:clips[0].cues[1][1],playing:true});
    await seek(p,clips[0].sec-.1);await until(p,{now:1,playing:true,seen:1});
    await p.locator('.tourClip').nth(3).click();await until(p,{now:3,playing:true,seen:1});
    await seek(p,clips[3].sec-.1);await until(p,{now:0,playing:true,seen:1});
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
    await p.click('.tourSay button');await until(p,{playing:true});await p.click('#prefs');await until(p,{playing:false});
    await p.keyboard.press('Escape');await until(p,{playing:true});
    const drawn=await p.evaluate(async()=>{const b=document.querySelector('.tourSay button'),o=requestAnimationFrame;let n=0;for(let i=0;i<8;i++)b.click();window.requestAnimationFrame=f=>{n++;return o(f)};await new Promise(r=>setTimeout(r,1000));window.requestAnimationFrame=o;return n});assert(drawn>5&&drawn<190,'one loop each for the clock and the bar: '+drawn);
    // Straight to the roster; the clip stops behind the dialog.
    await p.click('#startRoster');assert(await p.locator('#editor').evaluate(d=>d.open));assert.equal((await state(p)).playing,false);
    await pasteRoster(p,'青木 真央\n石井 健太');await p.click('#rosterForm button[type=submit]');await wait(p,()=>document.querySelector('#startRoster').textContent==='登録した名簿を見る');
    assert.match(await p.innerText('#startNote'),/準備はできています/);
    // With a meeting on screen nothing is loaded.
    await w.evaluate(()=>chrome.storage.local.set({'meet:a':{id:'a',title:'朝礼',code:'abc-defg-hij',start:1,last:60001,end:60001,reason:'退出',peak:1,full:true,gap:false,people:[{key:'k',name:'青木真央',ids:['id:1'],visible:false,spans:[{start:1,end:60001,closed:true}]}]}}));
    const q=await c.newPage();await q.goto(url('index.html')+'#a');await q.waitForSelector('#report:not([hidden])');await q.waitForTimeout(600);assert.equal((await state(q)).loaded,false,'not loaded beside a meeting');
    // 使い方: only after a click.
    const g=await c.newPage();await g.goto(url('使い方.html'));await g.locator('.tour').scrollIntoViewIfNeeded();await until(g,{now:0});await g.waitForFunction(()=>document.querySelector('.tourView').dataset.shown);
    s=await state(g);assert.equal(s.playing,false);assert(Math.abs(s.seen.at-clips[0].sec)<.1,'its result as the picture');
    // Before it is played: the clip's result as the picture, its name as the caption, and a large play button.
    for(const x of [p,g])assert.equal(await x.$eval('.tourSay p',e=>getComputedStyle(e).color),'rgb(255, 255, 255)','caption readable on the dark strip');
    assert.equal(await g.innerText('.tourSay p'),clips[0].name);
    assert(await g.locator('.tourBig.on').count());await g.click('.tourBig');await wait(g,()=>!document.querySelector('.tourBig.on'));assert((await state(g)).at<1.5,'starts from the beginning');await until(g,{after:.2,seen:1});await g.screenshot({path:path.join(out,'tour-guide.png')});
    // The bar: dragging shows that moment and its caption and plays on; while stopped it stays there, also with the arrow keys.
    await clear(g);await g.click('.tourSay button');await until(g,{playing:true});
    const r=await g.locator('.tourBar').boundingBox(),last=clips[0].cues.at(-1);
    await g.mouse.move(r.x+20,r.y+r.height/2);await g.mouse.down();await g.mouse.move(r.x+r.width*.7,r.y+r.height/2,{steps:6});s=await state(g);
    await g.waitForTimeout(250);assert.equal((await state(g)).at,s.at,'waits while the bar is held');assert(Math.abs(s.at-clips[0].sec*.7)<.6,'follows the bar: '+s.at);assert.equal(s.say,last[1]);
    await g.mouse.up();await until(g,{playing:true,after:s.at+.2});
    await g.click('.tourBig');assert.equal((await state(g)).playing,false,'a click on the picture stops it');assert.equal(await g.locator('.tourBig.on').count(),0,'the picture stays clear');
    await g.mouse.click(r.x+r.width*.3,r.y+r.height/2);await g.waitForTimeout(300);s=await state(g);assert(!s.playing&&Math.abs(s.at-clips[0].sec*.3)<.6,'stopped: '+s.at);
    await g.keyboard.press('ArrowRight');await g.waitForTimeout(200);assert(Math.abs((await state(g)).at-s.at-1)<.1);assert.match(await g.innerText('.tourSay span'),/^0:0[34] \/ 0:11$/);
    // 「▶ 動画で見る」 beside an explanation goes to the videos and plays its own clip.
    for(const [id,n] of [['check',2],['copy',3],['roster',0]]){
      await g.click('#'+id+' .toClip');await until(g,{now:n,playing:true,after:.1});
      assert(await g.evaluate(()=>document.querySelector('.tourView').getBoundingClientRect().top>=0&&document.querySelector('.tourSay').getBoundingClientRect().bottom<=innerHeight),id+': the whole clip in view');
    }
    await g.click('nav a[href="#movie"]');assert.equal(await g.locator('nav a').first().innerText(),'動画で見る');
    await g.setViewportSize({width:390,height:844});assert((await state(g)).wide<=0);
    assert.deepEqual(c.errs,[]);console.log('PASS roster button, meeting on screen, 使い方');
    // A double click on a clip that has not started: full screen, and playing.
    const d=await c.newPage();await d.goto(url('使い方.html'));await d.locator('.tour').scrollIntoViewIfNeeded();await d.waitForSelector('.tourBig.on');await d.dblclick('.tourBig');
    await until(d,{playing:true,after:.3,seen:1});
    assert(await d.evaluate(()=>{const v=document.querySelector('.tourView').getBoundingClientRect(),w=document.querySelector('.tourWorld').getBoundingClientRect();return !!document.fullscreenElement&&w.width<=v.width+1&&w.height<=v.height+1&&Math.max(w.width/v.width,w.height/v.height)>.99}),'as large as the screen allows');
  }finally{await c.close()}
};
const reduced=async()=>{
  const r=await open('reduce');
  try{
    const p=await r.c.newPage();await p.goto(r.url('index.html'));await until(p,{now:0});await p.waitForTimeout(500);
    assert.equal((await state(p)).playing,false,'reduced motion: does not start by itself');await p.locator('.tourClip').first().click();await until(p,{after:.2,seen:1});
    assert.deepEqual(r.c.errs,[]);console.log('PASS reduced motion');
  }finally{await r.c.close()}
};
Promise.all([every(),fromDisk(),player(),reduced()]).catch(e=>{console.error(e);process.exit(1)});
