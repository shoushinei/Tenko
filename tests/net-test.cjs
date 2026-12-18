// Meet's "collections" DataChannel and SyncMeetingSpaceCollections are read and kept
// next to the screen record. Uses a real loopback RTCPeerConnection inside the mock Meet page.
const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict');
const {dir,exe,out}=require('./env.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fake='https://meet.google.com/net-test-abc';
const syncURL='https://meet.google.com/$rpcs/google.rtc.meetings.v1.MeetingSpaceService/SyncMeetingSpaceCollections';
const pbLib=`const vi=n=>{const o=[];while(n>127){o.push((n&127)|128);n=Math.floor(n/128)}o.push(n);return o};
const fld=(no,b)=>[...vi(no*8+2),...vi(b.length),...b],fv=(no,v)=>[...vi(no*8),...vi(v)],str=t=>[...new TextEncoder().encode(t)];
const dev=(id,name,o={})=>[...fld(1,str(id)),...fld(2,str(name)),...fld(3,str('https://lh3/a.png')),...(o.self?fld(7,str('ms-1')):[]),...(o.left?fv(9,1):[]),...(o.primary?fld(21,str(o.primary)):[])];
const rt=d=>new Uint8Array(fld(1,fld(2,fld(13,fld(1,fld(2,d))))));
const media=()=>new Uint8Array(fld(1,fld(2,fld(3,[...fv(1,5)]))));
const sync=ds=>new Uint8Array([...fld(1,fld(1,[8,1])),...fld(2,fld(2,ds.flatMap(d=>fld(2,d))))]);`;
const scene=`<!doctype html><html lang="ja"><title>Meet - 通信テスト</title><body>
<button id="start">今すぐ参加</button>
<div id="call" hidden><button aria-label="通話から退出">退出</button><button aria-label="マイクをオフにする">mic</button>
<div data-participant-id="spaces/s1/devices/1"><i class="google-symbols notranslate">keep_outline</i><span class="notranslate">山田 太郎</span></div>
<div data-participant-id="spaces/s1/devices/2"><span class="notranslate">Sato Hanako</span></div></div>
<script>${pbLib}
const b64=u=>btoa(String.fromCharCode(...u));
window.syncBody=b64(sync([dev('spaces/s1/devices/1','山田 太郎',{self:1}),dev('spaces/s1/devices/2','Sato Hanako'),
  dev('spaces/s1/devices/3','鈴木 一郎'),dev('spaces/s1/devices/4','会議室 A',{primary:'spaces/s1/devices/9'})]));
fetch('${syncURL}',{method:'POST'}).then(r=>r.text()).then(t=>window.syncSeen=t.length);
document.querySelector('#start').onclick=()=>{document.querySelector('#call').hidden=false;document.querySelector('#start').hidden=true};
document.querySelector('[aria-label=通話から退出]').onclick=()=>document.body.innerHTML='<h1>通話から退出しました</h1>';
window.got=0;
window.connect=async()=>{
  const a=new RTCPeerConnection(),b=new RTCPeerConnection();
  a.onicecandidate=e=>e.candidate&&b.addIceCandidate(e.candidate);
  b.onicecandidate=e=>e.candidate&&a.addIceCandidate(e.candidate);
  const ch=a.createDataChannel('collections');a.createDataChannel('other');
  b.ondatachannel=e=>{e.channel.binaryType='arraybuffer';e.channel.onmessage=()=>window.got++};
  await a.setLocalDescription(await a.createOffer());await b.setRemoteDescription(a.localDescription);
  await b.setLocalDescription(await b.createAnswer());await a.setRemoteDescription(b.localDescription);
  await new Promise(r=>ch.readyState==='open'?r():ch.onopen=r);window.ch=ch;
};
window.gz=async u=>new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
</script></body></html>`;
(async()=>{
const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1200,height:800},locale:'ja-JP',
  args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run','--disable-features=WebRtcHideLocalIpsWithMdns']});
try{
  c.setDefaultTimeout(10000);const errs=[];
  c.on('page',p=>p.on('pageerror',e=>errs.push(e.message)));
  let syncBody='';
  await c.route(/^https?:/,async r=>{
    const u=r.request().url();
    if(u===fake)return r.fulfill({body:scene,contentType:'text/html; charset=utf-8'});
    if(u===syncURL)return r.fulfill({body:syncBody,contentType:'application/x-protobuf'});
    return r.abort();
  });
  const sw=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
  const get=async()=>(await sw.evaluate(async()=>Object.entries(await chrome.storage.local.get(null)).filter(([k])=>k.startsWith('meet:')).map(([,s])=>s)))[0];
  // The page builds the sync body itself; serve it on the next load.
  const p=await c.newPage();await p.goto(fake);syncBody=await p.evaluate(()=>window.syncBody);
  await p.reload();await p.waitForFunction(()=>window.syncSeen>0);
  assert(await p.evaluate(()=>typeof RTCPeerConnection==='function'&&new RTCPeerConnection() instanceof RTCPeerConnection),'RTCPeerConnection still works');
  await sleep(1500);
  assert.equal(await get(),undefined,'nothing recorded before joining');
  await p.click('#start');await sleep(1500);
  let s=await get();
  assert(s?.net,'sync buffered before joining is attached to the record');
  assert.deepEqual(Object.values(s.net.devices).map(d=>d.name).sort(),['Sato Hanako','会議室 A','山田 太郎','鈴木 一郎'].sort());
  console.log('PASS sync list (buffered before join)',s.net.stats);
  await p.evaluate(()=>window.connect());
  await p.evaluate(async()=>{
    ch.send(rt(dev('spaces/s1/devices/3','鈴木 一郎',{left:1})));
    ch.send(media());
    ch.send(rt(dev('spaces/s1/devices/5','田中 優')));
    ch.send(await gz(rt(dev('spaces/s1/devices/2','佐藤 花子'))));
    ch.send(new Uint8Array([0x0a,0xff,0xff]));
  });
  await sleep(2500);
  assert.equal(await p.evaluate(()=>window.got),5,'Meet still receives every message');
  s=await get();const d=s.net.devices,by=k=>d['spaces/s1/devices/'+k];
  assert.equal(s.net.stats.msgs,5,'each message counted once');
  assert.equal(by(3).state,'left');assert.equal(by(5).state,'joined');assert.equal(by(5).name,'田中 優');
  assert(by(1).self);assert.equal(by(4).primary,'spaces/s1/devices/9');
  assert.equal(by(2).name,'佐藤 花子');assert.deepEqual(by(2).names,['Sato Hanako']);
  assert.equal(s.net.stats.failed,1);assert(Object.keys(s.net.stats.outlines).some(k=>k.startsWith('rt:1>2>3')),JSON.stringify(s.net.stats.outlines));
  assert.equal(s.net.stats.channels.collections>=1,true);assert(s.net.stats.channels.other>=1);
  assert(!JSON.stringify(s.net).includes('lh3'),'avatar URLs are not stored');
  console.log('PASS realtime: leave, join, gzip, rename, malformed, self, companion',s.net.stats);
  const report=c.waitForEvent('page');await p.click('[aria-label=通話から退出]');
  const a=await report;await a.waitForSelector('#detail');
  // 取得元 and the 通信の記録 tab are for checking how a record was made: hidden until 詳細を表示.
  assert(await a.locator('#netTab').isHidden());assert(!(await a.locator('#table').innerText()).includes('通信のみ'));
  await a.click('#detail');await a.waitForSelector('#netTab:not([hidden])');
  // Network first: everyone the network saw is listed; the renamed one is linked to its screen entry by device ID.
  await a.waitForSelector('#table tbody tr:nth-child(4)');
  let att=await a.locator('#table').innerText();
  assert.equal(await a.locator('#table tbody tr').count(),4,att);
  assert((att.match(/通信のみ/g)||[]).length===2,att);assert((att.match(/画面＋通信/g)||[]).length===2,att);
  assert(att.includes('鈴木 一郎')&&att.includes('田中 優')&&att.includes('佐藤 花子')&&att.includes('別の表示名 Sato Hanako'),att);
  assert(!att.includes('発言推定'),'speaking estimate removed');
  assert.equal(await a.locator('#useNet').count(),0,'network toggle removed (0.9.4)');
  console.log('PASS merged attendance\n'+att);
  await a.click('#netTab');
await a.waitForSelector('#table tbody tr:nth-child(5)');
  const table=await a.locator('#table').innerText(),foot=await a.locator('#foot').innerText();
  assert((table.match(/ID 一致/g)||[]).length===2,table);assert(table.includes('画面記録なし'));assert(table.includes('従属端末'));
  assert(foot.includes('端末 ID が画面の ID と一致 2件'),foot);
  await a.setViewportSize({width:1280,height:1000});await a.screenshot({path:path.join(out,'net-v07.png'),fullPage:true});
  const dl=a.waitForEvent('download');await a.click('#csv');const f=await dl;assert(f.suggestedFilename().includes('通信'));
  console.log('PASS dashboard tab\n'+table+'\n'+foot);
  assert.deepEqual(errs,[]);
}finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
