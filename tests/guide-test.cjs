const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {dir,exe,out}=require('./env.cjs');
const errors=[];
(async()=>{
 const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1280,height:940},locale:'ja-JP',args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--disable-background-networking','--no-first-run']});
 try{
   c.setDefaultTimeout(6000);
   c.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
   c.on('console',m=>{if(m.type()==='error')console.log('console error',m.text())});
   await c.route(/^https?:/,r=>r.abort());
   const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
   let guide;
   for(let i=0;i<40;i++){
     guide=c.pages().find(p=>decodeURI(p.url()).endsWith('使い方.html'));
     if(guide)break;
     await new Promise(r=>setTimeout(r,100));
   }
   assert(guide,'install help did not open, tabs = '+c.pages().map(p=>p.url()).join(', '));
   await guide.waitForSelector('#mode');assert(/^Tenko [\d.]+ を導入済み$/.test(await guide.innerText('#mode')));
   console.log('PASS first-time auto open and installed version');
   await guide.screenshot({path:path.join(out,'first-guide.png')});
   await guide.click('nav a[href="#methods"]');
   const fits=p=>p.$eval('.route',e=>e.scrollWidth<=e.clientWidth);assert(await fits(guide),'no scroll bar under the diagram');
   await guide.screenshot({path:path.join(out,'methods-guide.png')});
   assert.equal(await guide.locator('nav a[aria-current]').innerText(),'記録の仕組み');
   const bad=await guide.evaluate(()=>[...document.querySelectorAll('a[href^="#"]')].filter(a=>!document.getElementById(a.hash.slice(1))).map(x=>x.href));assert.deepEqual(bad,[]);
   await guide.click('nav a[href="#issues"]');await guide.click('#issues details:nth-of-type(2) summary');assert(await guide.isVisible('#issues details:nth-of-type(2) p'));
   // User sections come first, the technical notes last; a way to report problems without names.
   assert.deepEqual(await guide.$$eval('nav h2',h=>h.map(x=>x.textContent)),['使う','管理する','技術資料']);
   assert.equal(await guide.$eval('main section:last-of-type',s=>s.id),'methods');
   assert(await guide.locator('#contact a[href*="github.com/shoushinei/Tenko/issues"]').count());
   await c.grantPermissions(['clipboard-read','clipboard-write']);await guide.click('#copyEnv');
   const env=await guide.evaluate(()=>navigator.clipboard.readText());assert.match(env,/^Tenko: [\d.]+\r?\nChrome: /,env);
   console.log('PASS table of contents and FAQ');
   await guide.click('nav a[href="#roster"]');await guide.click('#roster a.action');await guide.waitForSelector('#editor');
   const [rh]=await Promise.all([c.waitForEvent('page'),guide.click('#editor a.helpLink')]);await rh.waitForSelector('#mode');
   assert(rh.url().endsWith('#roster'));assert.equal(await rh.locator('#api').count(),0);
   const ah=rh;await ah.click('header a.action');await ah.waitForSelector('#welcome');
   assert.equal(await ah.locator('#connect,#startAPI,#linkDialog').count(),0);
   const [h]=await Promise.all([c.waitForEvent('page'),ah.click('#help')]);await h.waitForSelector('#mode');
   console.log('PASS dashboard and roster links, no API controls');
   await h.setViewportSize({width:375,height:800});
   assert(await fits(h),'no scroll bar under the diagram on a phone');
   await h.click('nav a[href="#methods"]');await h.screenshot({path:path.join(out,'phone-guide.png')});
   for(const p of [h,ah]){
     await p.setViewportSize({width:375,height:800});
     assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),p.url()+' overflow');
   }
   const offline=await c.newPage();await offline.goto(pathToFileURL(path.join(dir,'使い方.html')).href);
   await offline.waitForSelector('#preinstall');assert(!await offline.isVisible('#mode'));
   await offline.click('header a.action.local');assert(offline.url().endsWith('#install'));
   console.log('PASS narrow layout, offline file and pre-install guide');
   assert.deepEqual(errors,[]);
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
