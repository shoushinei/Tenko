'use strict';
// Service worker: keeps the meeting records. It takes the samples of the Meet tabs, decides when a meeting ends,
// and opens the notebook.
importScripts('shared.js','track.js');
const db=chrome.storage.local,session=chrome.storage.session;
db.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
const notebook=chrome.runtime.getURL('index.html'),meet='https://meet.google.com/';
const read=async(key,area=db)=>(await area.get(key))[key];
// Keys. Stored: a meeting. Until the browser closes, per tab: the meeting being recorded, network updates that
// came before it was opened, and the page in which the user ended the recording.
const recKey=id=>'meet:'+id,liveKey=tab=>'live:'+tab,bufferKey=tab=>'netbuf:'+tab,quitKey=tab=>'quit:'+tab;
const store=s=>db.set({[recKey(s.id)]:s});
const GRACE=20000;  // how long a page may be gone (a reload) before its meeting ends
const FINE='#087860',INCOMPLETE='#a76411';

// One thing at a time, in the order it came: every step reads a record, changes it and stores it.
let tail=Promise.resolve();
function serial(fn){
  const op=tail.then(fn);
  tail=op.catch(e=>console.error('Tenko',e.message));
  return op;
}
async function show(id){
  const url=notebook+(id?'#'+id:'');
  const view=(await chrome.tabs.query({})).find(t=>t.url===url);
  if(!view)return chrome.tabs.create({url});
  // It may be in another window, behind this one.
  await chrome.windows.update(view.windowId,{focused:true}).catch(()=>{});
  return chrome.tabs.update(view.id,{active:true});
}
async function badge(tabId,text,color=FINE){
  try{
    await chrome.action.setBadgeBackgroundColor({tabId,color});
    await chrome.action.setBadgeText({tabId,text});
  }catch{}
}
async function current(tab){
  const id=await read(liveKey(tab),session);
  return id && read(recKey(id));
}
async function closeCall(tab,s,at,why,open=true){
  if(!s || s.end)return;
  finish(s,at,why);
  await store(s);
  await session.remove(liveKey(tab));
  await chrome.alarms.clear(liveKey(tab));
  await badge(tab,'');
  if(open)await show(s.id);
}

// Messages from the notebook.
const fromNotebook={
  __proto__:null,
  // 今の状態を履歴に保存: a finished copy; the recording goes on.
  async snapshot({id}){
    const s=await read(recKey(id));
    if(!s || s.end)return;
    s.id=crypto.randomUUID();
    finish(s,Date.now(),'手動保存');
    await store(s);
    return s.id;
  },
  async deleteRecord({id}){
    const s=await read(recKey(id));
    if(s?.end)await db.remove([recKey(s.id),'settings:'+s.id]);
  },
};
// Messages from a Meet tab. from: {tab, doc (the page in it), now}.
const fromMeet={
  __proto__:null,
  // Meet's own participant updates. Buffered until the screen side has opened the meeting record.
  async net(m,{tab,doc}){
    // The user ended the recording of this call (same page): keep nothing more of it.
    const off=await read(quitKey(tab),session);
    if(off && off===doc)return;
    const s=await current(tab);
    if(s && !s.end && s.code===m.code){ingestNet(s,m);return store(s)}
    const buffer=await read(bufferKey(tab),session);
    const list=(buffer?.code===m.code?buffer.list:[]).concat([m]).slice(-300);
    await session.set({[bufferKey(tab)]:{code:m.code,list}});
  },
  // The display on the Meet screen: asks where it was, or (with place) says where it was put.
  async pos(m){
    if(!('place' in m))return {place:await read('chipPlace')||null,hidden:!!await read('chipHidden')};
    const p=m.place;
    if(p && [p.x,p.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))await db.set({chipPlace:{x:p.x,y:p.y}});
    else await db.remove('chipPlace');
  },
  async chip(m){await db.set({chipHidden:!!m.hidden})},
  async open(m,{tab}){await show((await current(tab))?.id)},
  async sample(m,{tab,doc,now}){
    let s=await current(tab);
    if(s && (s.code!==m.code || (s.suspend && now-s.suspend>GRACE))){
      await closeCall(tab,s,s.suspend||s.last,'ページ移動');
      s=null;
    }
    s||=await openCall(m,tab,now);
    if(s.suspend){
      await chrome.alarms.clear(liveKey(tab));
      delete s.suspend;
      s.gap=true;
    }
    s.doc=doc;
    ingest(s,m,now);
    await store(s);
    await session.set({[liveKey(tab)]:s.id});
    // The toolbar badge counts like the display in Meet (the larger of screen and network), so it can stand in
    // for it when that display is hidden.
    const net=s.net?netPresent(s.net):null,best=Math.max(m.rows.length,net??0);
    await badge(tab,best?String(best):'!',everyoneSeen(m,net)?FINE:INCOMPLETE);
    return {id:s.id,total:s.people.length,net,hidden:!!await read('chipHidden')};
  },
  // The user ended the recording; resume: that call was left, the next one is recorded again.
  async quit(m,{tab,doc,now}){
    const s=await current(tab);
    await session.set({[quitKey(tab)]:doc});
    await session.remove(bufferKey(tab));
    if(s?.doc===doc)await closeCall(tab,s,now,'途中で終了',false);
  },
  async resume(m,{tab}){await session.remove(quitKey(tab))},
  async leave(m,{tab,doc,now}){
    const s=await current(tab);
    if(s?.doc===doc)await closeCall(tab,s,m.at>=s.last&&m.at<=now?m.at:now,'退出');
  },
  // The page went away: a reload, or the end. The alarm closes the meeting if it does not come back.
  async hide(m,{tab,doc,now}){
    const s=await current(tab);
    if(s?.doc!==doc)return;
    s.suspend=now;
    await store(s);
    await chrome.alarms.create(liveKey(tab),{when:now+GRACE});
  },
};
async function openCall(m,tab,now){
  const start=Number.isFinite(m.started)&&m.started<=now&&now-m.started<5000?m.started:now;
  const s={id:crypto.randomUUID(),code:m.code,title:m.title,start,last:now,people:[],
    roster:await read('defaultRoster')||'',tab};
  const buffer=await read(bufferKey(tab),session);
  if(buffer?.code===m.code)for(const x of buffer.list)ingestNet(s,x);
  await session.remove(bufferKey(tab));
  return s;
}
async function receive(m,sender){
  if(!sender.tab || sender.frameId!==0)return;
  if(sender.url.startsWith(notebook))return fromNotebook[m.type]?.(m);
  if(sender.url.startsWith(meet))return fromMeet[m.type]?.(m,{tab:sender.tab.id,doc:sender.documentId,now:Date.now()});
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  serial(()=>receive(m,sender)).then(x=>reply(x??{}),e=>reply({error:e.message}));
  return true;
});

chrome.action.onClicked.addListener(t=>serial(async()=>show((await current(t.id))?.id)));
chrome.tabs.onRemoved.addListener((id,info)=>serial(async()=>{
  const s=await current(id);
  await closeCall(id,s,s?.suspend||Date.now(),'タブ終了',!info.isWindowClosing);
  await session.remove([quitKey(id),bufferKey(id)]);
}));
chrome.tabs.onUpdated.addListener((id,change)=>{
  if(change.status!=='complete')return;
  serial(async()=>{
    const s=await current(id);
    if(!s?.suspend)return;
    const t=await chrome.tabs.get(id).catch(()=>null);
    if(t?.url && !t.url.startsWith(meet))await closeCall(id,s,s.suspend,'ページ移動');
  });
});
chrome.alarms.onAlarm.addListener(a=>serial(async()=>{
  if(!a.name.startsWith('live:'))return;
  const id=Number(a.name.slice(5)),s=await current(id);
  if(s?.suspend)await closeCall(id,s,s.suspend,'ページ移動');
}));

// Once per browser start, and after the extension was reloaded, updated or switched off and on (each clears the
// session storage): records still open then belong to calls nobody is recording any more.
async function recover(){
  if(await read('recovered',session))return;
  await session.set({recovered:true});
  const open=Object.values(await db.get(null)).filter(s=>s?.people && !s.end);
  for(const s of open)if(await read(liveKey(s.tab),session)!==s.id){
    finish(s,s.last,'前回のブラウザ終了');s.gap=true;
    await store(s);
  }
}
// After an update: what earlier versions left behind.
// 0.4.x read Material icon ligatures (keep_outline, frame_person …) from video tiles as names. Drop those rows
// from saved records; a real name seen later for the same tile replaced them already.
async function cleanIconNames(){
  for(const [key,s] of Object.entries(await db.get(null))){
    if(!key.startsWith('meet:')||!Array.isArray(s?.people))continue;
    const people=s.people.filter(p=>!iconWord.test(p.name||''));
    if(people.length===s.people.length)continue;
    s.people=people;
    await db.set({[key]:s});
  }
}
// The Google Meet REST API option was removed in 0.5.0.
async function dropAPI(){
  await db.remove('apiClient');
  for(const a of await chrome.alarms.getAll())if(a.name.startsWith('sync:'))await chrome.alarms.clear(a.name);
}
serial(recover);
chrome.runtime.onStartup.addListener(()=>{});  // wakes this worker when the browser starts
chrome.runtime.onInstalled.addListener(({reason})=>{
  if(reason==='update')serial(async()=>{await cleanIconNames();await dropAPI()});
  if(reason==='install')chrome.tabs.create({url:chrome.runtime.getURL('使い方.html')});
});
