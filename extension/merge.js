'use strict';
// Attendance list, network first (0.9.0).
// Meet's own participant updates (network) reach every participant whether or not the participant list is
// open, so they decide who attended and when. The screen record (DOM) only fills in what the network missed,
// e.g. after a change in Meet's internal format. A person's time in the call is the union of both, so a gap
// in one source is covered by the other. Without network data the screen record is used as before.
const squashName=v=>String(v||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const JOIN_GAP=8000;
// Same person by name: equal after removing spaces/width differences, or one contains the other (a
// reading in brackets, a "(you)" suffix). Used to check that a screen name fits the network name of the
// device whose ID it carries.
const stripSelf=v=>String(v||'').replace(/\s*[（(](?:you|自分|あなた)[）)]\s*$/i,'');
function sameName(a,b){
  const x=squashName(stripSelf(a)),y=squashName(stripSelf(b));
  return !!x&&!!y&&(x===y||(x.length>=2&&y.includes(x))||(y.length>=2&&x.includes(y)));
}
function netSpans(d,s){
  const spans=[];let open=null;
  for(const [state,t] of d.events||[]){
    if(state==='joined'){if(!open)open={start:t,end:t}}
    else if(open){open.end=Math.max(open.start,t);open.closed=true;spans.push(open);open=null}
  }
  if(open){open.end=Math.max(open.start,s.end||s.last||d.last);open.closed=!!s.end;spans.push(open)}
  if(!spans.length)spans.push({start:d.first,end:d.last,closed:true});
  return spans;
}
// Overlapping or nearly touching intervals become one. The merged end keeps the open/closed state of
// whichever source saw the person last.
function unionSpans(list){
  const out=[];
  for(const x of list.filter(z=>z&&Number.isFinite(z.start)&&Number.isFinite(z.end)).map(z=>({start:z.start,end:z.end,closed:!!z.closed})).sort((a,b)=>a.start-b.start)){
    const last=out.at(-1);
    if(last&&x.start<=last.end+JOIN_GAP){
      if(x.end>last.end){last.end=x.end;last.closed=x.closed}
      else if(x.end===last.end)last.closed=last.closed&&x.closed;
    }else out.push(x);
  }
  return out;
}
// Meet gives a new device ID for every join, so one name with devices that never overlap in time is one
// person rejoining. Overlapping devices with the same name are different people (a second device of the
// same person is marked as a companion by Meet and left out before this).
function netPersons(devices,s){
  const groups=new Map();
  for(const d of devices){
    const n=squashName(d.name);
    groups.set(n,[...(groups.get(n)||[]),{d,spans:netSpans(d,s)}]);
  }
  const persons=[];
  for(const list of groups.values()){
    list.sort((a,b)=>a.spans[0].start-b.spans[0].start);
    const slots=[];
    for(const x of list){
      const slot=slots.find(o=>o.closed&&x.spans[0].start>=o.end-2000);
      if(slot){slot.devices.push(x.d);slot.spans.push(...x.spans)}
      else slots.push({devices:[x.d],spans:[...x.spans]});
      const o=slot||slots.at(-1),tail=x.spans.at(-1);
      o.end=tail.end;o.closed=tail.closed;
    }
    persons.push(...slots);
  }
  return persons;
}
// Returns {people, info}. A person seen on screen keeps the screen key, so earlier manual decisions still
// apply; a person only the network saw is keyed "net:<first device id>".
// Words of Meet's own controls that the screen reading once took for names (0.9.8: 「ズームイン」, the zoom
// button of a shared screen; 0.9.13: 「新しいウィンドウで開く」, its tooltip). Dropped from screen-only entries, also in records saved before the fix.
const uiText=/^(?:ズームイン|ズームアウト|拡大|縮小|全画面(?:表示)?(?:を終了)?|フルスクリーン|画面に合わせる|元のサイズ|固定を解除|固定する|ピン留め|レイアウトを変更|表示を切り替え|字幕|発表中|プレゼンテーション(?:中)?|zoom in|zoom out|reset zoom|full ?screen|exit full ?screen|fit to (?:screen|frame)|change layout|presenting|captions|(?:新しい|別の)(?:ウィンドウ|ウインドウ|タブ)(?:で|に)(?:開く|表示)|ピクチャー?[\s・-]*イン[\s・-]*ピクチャー?(?:で開く)?|open (?:in )?(?:a )?new (?:window|tab)|pop ?out|picture[- ]in[- ]picture)$/i;
function mergePeople(s,useNet=true){
  const screen=s.people||[];
  const devices=Object.values(s.net?.devices||{});
  const main=devices.filter(d=>!d.primary&&d.name);
  const info={net:!!s.net,devices:main.length,companions:devices.length-main.length,byId:0,byName:0,netOnly:0,screenOnly:0,
    sameName:0,rejoins:0,misread:0,used:useNet&&!!s.net&&main.length>0,failed:s.net?.stats?.failed||0,decoded:s.net?.stats?.decoded||0};
  if(!info.used)return {people:screen.filter(p=>!uiText.test(String(p.name||'').trim())).map(p=>({...p,src:'画面'})),info};
  const persons=netPersons(main,s),claimed=new Map();
  info.rejoins=persons.reduce((n,o)=>n+o.devices.length-1,0);
  // By device ID, but only when the names fit. The screen reader can attach one person's name to another
  // person's tile (a reused tile, the "他 N 人" tile); the network name is authoritative, so a screen entry
  // whose ID belongs to someone with a different name is a misreading and is left out entirely.
  const misread=new Set();
  for(const o of persons)for(const d of o.devices)for(const p of screen){
    if(claimed.has(p)||misread.has(p)||!(p.ids||[]).includes('id:'+d.id))continue;
    const names=o.devices.flatMap(x=>[x.name,...(x.names||[])]);
    if(names.some(v=>sameName(v,p.name))){claimed.set(p,o);info.byId++}
    else misread.add(p);
  }
  info.misread=misread.size;
  // By name only when exactly one network person carries that name. With several, the screen entries are
  // assumed to be among them, and only a surplus (more on screen than on the network) is added.
  const ambiguous=new Map();
  for(const p of screen){
    if(claimed.has(p)||misread.has(p))continue;
    const n=squashName(p.name);
    const hits=persons.filter(o=>o.devices.some(d=>squashName(d.name)===n||(d.names||[]).some(v=>squashName(v)===n)));
    if(hits.length===1){claimed.set(p,hits[0]);info.byName++}
    else if(hits.length>1)ambiguous.set(n,{hits,list:[...(ambiguous.get(n)?.list||[]),p]});
  }
  const ui=screen.filter(p=>!claimed.has(p)&&uiText.test(String(p.name||'').trim()));info.ui=ui.length;
  const extra=screen.filter(p=>!claimed.has(p)&&!misread.has(p)&&!ui.includes(p)&&!ambiguous.has(squashName(p.name)));
  for(const {hits,list} of ambiguous.values()){
    info.sameName++;
    const taken=new Set(claimed.values()),free=hits.filter(o=>!taken.has(o)).length;
    if(list.length>free)extra.push(...list.slice(free));
  }
  const people=[];
  for(const o of persons){
    const mine=screen.filter(p=>claimed.get(p)===o);
    const names=[...o.devices].reverse().flatMap(d=>[d.name,...(d.names||[]).slice().reverse()]);
    const name=names[0]||mine[0]?.name||'';
    const all=[...names,...mine.map(p=>p.name)].filter((v,i,a)=>v&&a.indexOf(v)===i);
    people.push({key:mine[0]?.key||'net:'+o.devices[0].id,keys:[...mine.map(p=>p.key),...o.devices.map(d=>'net:'+d.id)],ids:[...new Set([...mine.flatMap(p=>p.ids||[]),...o.devices.map(d=>'net:'+d.id)])],
      name,altNames:all.filter(v=>v!==name),spans:unionSpans([...o.spans,...mine.flatMap(p=>p.spans)]),
      src:mine.length?'画面＋通信':'通信のみ',self:o.devices.some(d=>d.self)||mine.some(p=>p.self),
      visible:!s.end&&(o.devices.some(d=>d.state==='joined')||mine.some(p=>p.visible)),devices:o.devices.length});
    if(!mine.length)info.netOnly++;
  }
  for(const p of extra)people.push({...p,src:'画面のみ'});
  info.screenOnly=extra.length;
  people.sort((a,b)=>a.spans[0].start-b.spans[0].start);
  return {people,info};
}
if(typeof module!=='undefined')module.exports={uiText,mergePeople,squashName,sameName,netSpans,unionSpans,netPersons};
