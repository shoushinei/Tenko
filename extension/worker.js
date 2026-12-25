importScripts('track.js');
const db=chrome.storage.local, transient=chrome.storage.session;
db.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
const read=async (key,area=db)=>(await area.get(key))[key];
const rec=id=>'meet:'+id, live=tab=>'live:'+tab;
let tail=Promise.resolve();
function serial(fn){
  const op=tail.then(fn);
  tail=op.catch(e=>console.error('Tenko',e.message));
  return op;
}
async function show(id) {
  const url=chrome.runtime.getURL('index.html')+(id?'#'+id:'');
  const view=(await chrome.tabs.query({})).find(t=>t.url===url);
  if(view){
    // It may be in another window, behind this one.
    await chrome.windows.update(view.windowId,{focused:true}).catch(()=>{});
    return chrome.tabs.update(view.id,{active:true});
  }
  return chrome.tabs.create({url});
}
async function badge(tabId,text,color='#087860'){
  try{
    await chrome.action.setBadgeBackgroundColor({tabId,color});
    await chrome.action.setBadgeText({tabId,text});
  }catch{}
}
async function current(tab){
  const key=await read(live(tab),transient);
  return key && read(rec(key));
}
async function closeCall(tab,s,at,why,open=true) {
  if(!s || s.end) return;
  finish(s,at,why);
  await db.set({[rec(s.id)]:s});
  await transient.remove(live(tab));
  await chrome.alarms.clear(live(tab));
  await badge(tab,'');
  if(open) await show(s.id);
}
async function receive(m,sender){
  if(!sender.tab || sender.frameId!==0) return;
  const tab=sender.tab.id, now=Date.now();
  if (sender.url.startsWith(chrome.runtime.getURL('index.html'))) {
    if(m.type==='snapshot') {
      const s=await read(rec(m.id));
      if(!s || s.end) return;
      s.id=crypto.randomUUID();
      finish(s,now,'手動保存');
      await db.set({[rec(s.id)]:s});
      return s.id;
    }
    if(m.type==='deleteRecord'){
      const s=await read(rec(m.id));
      if(!s?.end)return;
      await db.remove([rec(s.id),'settings:'+s.id]);
    }
    return;
  }
  if(!sender.url.startsWith('https://meet.google.com/'))return;
  if(m.type==='net'){
    // Meet's own participant updates. Buffer until the DOM side has opened the meeting record.
    // The user ended the recording of this call (same page): keep nothing more of it.
    const off=await read('quit:'+tab,transient);
    if(off && off===sender.documentId)return;
    const s=await current(tab);
    if(s && !s.end && s.code===m.code){ingestNet(s,m);await db.set({[rec(s.id)]:s});return}
    const key='netbuf:'+tab,buf=await read(key,transient);
    const list=(buf?.code===m.code?buf.list:[]).concat([m]).slice(-300);
    await transient.set({[key]:{code:m.code,list}});
    return;
  }
  if(m.type==='pos'){
    if(!('place' in m))return {place:await read('chipPlace')||null,hidden:!!await read('chipHidden')};
    const p=m.place;
    if(p && [p.x,p.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))await db.set({chipPlace:{x:p.x,y:p.y}});
    else await db.remove('chipPlace');
    return;
  }
  if(m.type==='chip'){await db.set({chipHidden:!!m.hidden});return}
  if(m.type==='resume')return void await transient.remove('quit:'+tab);
  let s=await current(tab);
  if(m.type==='quit'){
    await transient.set({['quit:'+tab]:sender.documentId});
    await transient.remove('netbuf:'+tab);
    if(s && s.doc===sender.documentId)await closeCall(tab,s,now,'途中で終了',false);
    return;
  }
  if(m.type==='open') return void await show(s?.id);
  if(m.type==='sample'){
    if(s && (s.code!==m.code || (s.suspend && now-s.suspend>20000))){
      await closeCall(tab,s,s.suspend||s.last,'ページ移動');
      s=null;
    }
    if(!s) {
      const start=Number.isFinite(m.started)&&m.started<=now&&now-m.started<5000?m.started:now;
      s={id:crypto.randomUUID(),code:m.code,title:m.title,start,last:now,people:[],
        roster:await read('defaultRoster')||'',tab};
      const buf=await read('netbuf:'+tab,transient);
      if(buf?.code===m.code)for(const x of buf.list)ingestNet(s,x);
      await transient.remove('netbuf:'+tab);
    }
    if(s.suspend){
      await chrome.alarms.clear(live(tab));
      delete s.suspend;
      s.gap=true;
    }
    s.doc=sender.documentId;
    ingest(s,m,now);
    await db.set({[rec(s.id)]:s});
    await transient.set({[live(tab)]:s.id});
    // The toolbar badge counts like the display in Meet (the larger of screen and network), so it can stand in
    // for it when that display is hidden.
    const net=s.net?netPresent(s.net):null,best=Math.max(m.rows.length,net??0);
    await badge(tab,best?String(best):'!',m.full||(net>0&&(!m.expected||net>=m.expected))?'#087860':'#a76411');
    return {id:s.id,total:s.people.length,net,hidden:!!await read('chipHidden')};
  }
  if(!s || s.doc!==sender.documentId) return;
  if(m.type==='leave') await closeCall(tab,s,m.at>=s.last&&m.at<=now?m.at:now,'退出');
  if(m.type==='hide'){
    s.suspend=now;
    await db.set({[rec(s.id)]:s});
    await chrome.alarms.create(live(tab),{when:now+20000});
  }
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  serial(()=>receive(m,s)).then(x=>reply(x??{}),e=>reply({error:e.message}));
  return true;
});
chrome.action.onClicked.addListener(t=>serial(async()=>show((await current(t.id))?.id)));
chrome.tabs.onRemoved.addListener((id,info)=>serial(async()=>{
  const s=await current(id);
  await closeCall(id,s,s?.suspend||Date.now(),'タブ終了',!info.isWindowClosing);
  await transient.remove(['quit:'+id,'netbuf:'+id]);
}));
chrome.tabs.onUpdated.addListener((id,change)=>{
  if(change.status!=='complete')return;
  serial(async()=>{
    const s=await current(id);
    if(!s?.suspend)return;
    const t=await chrome.tabs.get(id).catch(()=>null);
    if(t?.url && !t.url.startsWith('https://meet.google.com/'))
      await closeCall(id,s,s.suspend,'ページ移動');
  });
});
chrome.alarms.onAlarm.addListener(a=>serial(async()=>{
  if(!a.name.startsWith('live:'))return;
  const id=Number(a.name.slice(5)), s=await current(id);
  if(s?.suspend) await closeCall(id,s,s.suspend,'ページ移動');
}));
// Once per browser start, and after the extension was reloaded, updated or switched off and on (each clears the
// session storage): records still open then belong to calls nobody is recording any more.
async function recover(){
  if(await read('recovered',transient))return;
  await transient.set({recovered:true});
  const records=Object.values(await db.get(null)).filter(s=>s?.people && !s.end);
  for(const s of records) if(await read(live(s.tab),transient)!==s.id) {
    finish(s,s.last,'前回のブラウザ終了');s.gap=true;
    await db.set({[rec(s.id)]:s});
  }
}
// Meet's own participant updates, stored apart from s.people; the dashboard merges both (merge.js).
function ingestNet(s,m){
  const n=s.net??={devices:{},stats:{msgs:0,bytes:0,decoded:0,failed:0,syncs:0,syncDevices:0,channels:{},outlines:{}},first:Date.now()};
  const st=m.stats||{};
  for(const k of ['msgs','bytes','decoded','failed','syncs','syncDevices'])n.stats[k]+=Number(st[k])||0;
  for(const k of ['channels','outlines'])for(const [key,v] of Object.entries(st[k]||{}))
    if(key in n.stats[k]||Object.keys(n.stats[k]).length<30)n.stats[k][key]=(n.stats[k][key]||0)+(Number(v)||0);
  for(const e of Array.isArray(m.events)?m.events.slice(0,500):[]){
    if(typeof e?.id!=='string'||!e.id||e.id.length>200)continue;
    const t=Number.isFinite(e.t)?e.t:Date.now();
    const d=n.devices[e.id]??={id:e.id,name:'',names:[],first:t,last:t,state:'',events:[],self:false,primary:'',src:[]};
    const name=String(e.name||'').slice(0,110);
    if(name&&name!==d.name){if(d.name&&!d.names.includes(d.name))d.names.push(d.name);d.name=name}
    d.self||=!!e.self;
    if(e.primary)d.primary=String(e.primary).slice(0,200);
    if(!d.src.includes(e.src))d.src.push(e.src);
    const state=e.left?'left':'joined';
    if(state!==d.state){d.state=state;if(d.events.length<200)d.events.push([state,t])}
    d.first=Math.min(d.first,t);d.last=Math.max(d.last,t);
  }
}
const netPresent=n=>Object.values(n.devices).filter(d=>d.state==='joined'&&!d.primary).length;
// 0.4.x read Material icon ligatures (keep_outline, frame_person …) from video tiles as names.
// Drop those rows from saved records; a real name seen later for the same tile replaced them already.
async function cleanIconNames(){
  const iconWord=/^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;
  for(const [key,s] of Object.entries(await db.get(null))){
    if(!key.startsWith('meet:')||!Array.isArray(s?.people))continue;
    const people=s.people.filter(p=>!iconWord.test(p.name||''));
    if(people.length===s.people.length)continue;
    s.people=people;
    await db.set({[key]:s});
  }
}
async function dropAPI(){
  // The Google Meet REST API option was removed in 0.5.0.
  await db.remove('apiClient');
  for(const a of await chrome.alarms.getAll())if(a.name.startsWith('sync:'))await chrome.alarms.clear(a.name);
}
serial(recover);
chrome.runtime.onStartup.addListener(()=>{});  // wakes this worker when the browser starts
chrome.runtime.onInstalled.addListener(({reason})=>{
  if(reason==='update')serial(async()=>{await cleanIconNames();await dropAPI()});
  if(reason==='install')chrome.tabs.create({url:chrome.runtime.getURL('使い方.html')});
});
