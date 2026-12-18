// Tenko 0.7.0: isolated world. Decodes what net-tap.main.js copied and sends only
// device ID, display name and join/leave state to the service worker. Raw bytes never leave the page.
(()=>{
'use strict';
const code=()=>location.pathname.match(/[a-z]{3}-[a-z]{4}-[a-z]{3}/i)?.[0]||location.pathname.slice(1)||'Meet';
let events=[],stats=fresh(),timer=0;
function fresh(){return {msgs:0,bytes:0,decoded:0,failed:0,syncs:0,syncDevices:0,channels:{},outlines:{}}}
function bump(map,key){
  if(key in map||Object.keys(map).length<20)map[key]=(map[key]||0)+1;
}
function flush(){
  timer=0;
  if(!chrome.runtime?.id)return;
  if(!events.length&&!stats.msgs&&!stats.syncs&&!Object.keys(stats.channels).length)return;
  const m={type:'net',code:code(),events,stats};
  events=[];stats=fresh();
  // Throws instead of rejecting once the extension was reloaded (this tab then keeps an old copy).
  try{chrome.runtime.sendMessage(m).catch(()=>{})}catch{}
}
const later=()=>{if(!timer)timer=setTimeout(flush,1000)};
function bytesOf(s){
  try{return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}catch{return null}
}
window.addEventListener('tenko-net',async e=>{
  const d=e.detail;
  if(!d||typeof d!=='object'||typeof d.kind!=='string'||typeof d.data!=='string'||d.data.length>8e6)return;
  if(d.kind==='channel'){bump(stats.channels,String(d.label).slice(0,40));return later()}
  if(d.kind!=='rt'&&d.kind!=='sync')return;
  let b=bytesOf(d.data);
  if(!b)return;
  const t=Date.now();
  if(d.kind==='rt'){stats.msgs++;stats.bytes+=b.length}else stats.syncs++;
  try{
    b=await MeetPB.unwrap(b,d.kind==='sync');
    const found=d.kind==='rt'?MeetPB.realtime(b):MeetPB.sync(b);
    if(d.kind==='sync')stats.syncDevices+=found.length;
    if(found.length)stats.decoded+=found.length;
    else bump(stats.outlines,d.kind+':'+MeetPB.outline(b));
    for(const x of found)events.push({...x,t,src:d.kind});
  }catch{
    stats.failed++;
    bump(stats.outlines,d.kind+':malformed');
  }
  later();
});
addEventListener('pagehide',flush);
})();
