// 0.9.2: after the extension is reloaded, the copy of the content scripts left in an open Meet tab must not
// throw "Extension context invalidated"; it stops and asks for the tab to be reloaded.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const {dir,exe}=require('./env.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fake='https://meet.google.com/tst-relo-abc';
const tile=(id,name)=>`<div class="tile" data-participant-id="${id}"><div class="name"><span class="notranslate">${name}</span></div></div>`;
const scene=`<!doctype html><html lang="ja"><title>Meet - tst-relo-abc</title><body style="margin:0;background:#202124;color:#fff">
<button aria-label="通話から退出">call_end</button><button aria-label="マイクをオフにする">mic</button>
<div id="grid">${tile('d1','森川拓')}${tile('d2','水野花蓮')}</div>
<script>setInterval(()=>{const g=document.querySelector('#grid');g.dataset.t=Date.now()},300)</script></body></html>`;
(async()=>{
const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1200,height:800},locale:'ja-JP',args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run']});
try{
  c.setDefaultTimeout(8000);
  await c.route(/^https?:/,r=>r.request().url()===fake?r.fulfill({body:scene,contentType:'text/html; charset=utf-8'}):r.abort());
  const sw=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
  const p=await c.newPage();
  // Exceptions from every script context of the tab, the extension's isolated world included.
  const cdp=await c.newCDPSession(p),errs=[];
  cdp.on('Runtime.exceptionThrown',e=>errs.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
  await cdp.send('Runtime.enable');
  await p.goto(fake);await sleep(2500);
  const texts=async()=>{
    const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});const found=[];
    (function walk(n){if(n.nodeType===3&&n.nodeValue.trim())found.push(n.nodeValue);for(const k of [...(n.children||[]),...(n.shadowRoots||[])])walk(k)})(root);
    return found.join('\n');
  };
  assert.match(await texts(),/[●⚠] \d+/,'folded chip');await p.hover('#tenko-status');await sleep(200);assert.match(await texts(),/記録中/);
  console.log('PASS recording before reload');
  // Reload the extension (what 「再読み込み」 in chrome://extensions does). The tab keeps the old copy.
  await sw.evaluate(()=>chrome.runtime.reload()).catch(()=>{});await sleep(2500);
  await p.click('#tenko-status');await sleep(300);              // chip click → send({type:'open'})
  await p.dispatchEvent('#grid','click');await sleep(1500);      // DOM changes → scan()
  const bad=errs.filter(e=>/context invalidated/i.test(e));
  assert.deepEqual(bad,[],'no "Extension context invalidated"');
  assert.match(await texts(),/再読み込み/);
  console.log('PASS old copy retired quietly, chip asks to reload the tab');
  await p.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide')));await sleep(300);
  assert.deepEqual(errs.filter(e=>/context invalidated/i.test(e)),[]);
  console.log('PASS pagehide after reload');
  // Not checked here: that reloading the tab resumes recording. In the test browser an extension loaded with
  // --load-extension does not come back after chrome.runtime.reload(); in real Chrome it does.
}finally{await c.close()}
})().catch(e=>{console.error(e);process.exit(1)});
