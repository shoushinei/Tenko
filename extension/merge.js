'use strict';
// Attendance list = screen record (DOM) ∪ Meet's own participant updates (network).
// Attendance only asks "was this person ever in the call", so adding both sources is safe: if one source
// breaks, the other still proves presence. The risk is counting one person twice, so a network device is
// joined to a screen person only when that is certain (same device ID, or the same name exactly once on
// both sides). Anything else is added separately and the roster match flags duplicates as 要確認.
const squashName=v=>String(v||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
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
// Returns {people, info}; people keeps the screen entries (same keys, so manual decisions still apply)
// and appends network-only entries keyed "net:<device id>".
function mergePeople(s,useNet=true){
  const people=s.people.map(p=>({...p,src:'画面'}));
  const devices=Object.values(s.net?.devices||{});
  const main=devices.filter(d=>!d.primary&&d.name);
  const info={net:!!s.net,devices:main.length,companions:devices.length-main.length,byId:0,byName:0,added:0,sameName:0,used:useNet&&!!s.net,
    failed:s.net?.stats?.failed||0,decoded:s.net?.stats?.decoded||0};
  if(!info.used)return {people,info};
  const link=(p,d,how)=>{
    p.src='画面＋通信';p.netId=d.id;p.link=how;p.self||=!!d.self;
    p.altNames=[d.name,...(d.names||[])].filter((v,i,a)=>v&&v!==p.name&&a.indexOf(v)===i);
  };
  let rest=[];
  for(const d of main){
    const p=people.find(x=>x.src==='画面'&&(x.ids||[]).includes('id:'+d.id));
    if(p){link(p,d,'ID');info.byId++}else rest.push(d);
  }
  // By name: link only when the name is unique on both sides. When it isn't (two people with the same
  // name), add only as many network devices as the screen is missing, so nobody is counted twice.
  const groups=new Map();
  for(const d of rest){const n=squashName(d.name);groups.set(n,[...(groups.get(n)||[]),d])}
  rest=[];
  for(const [n,list] of groups){
    const screen=people.filter(x=>x.src==='画面'&&squashName(x.name)===n);
    if(screen.length===1&&list.length===1){link(screen[0],list[0],'名前');info.byName++;continue}
    const surplus=list.length-screen.length;
    if(surplus>0)rest.push(...list.slice(-surplus));
    if(screen.length&&list.length)info.sameName++;
  }
  for(const d of rest){
    const spans=netSpans(d,s);
    people.push({key:'net:'+d.id,ids:['net:'+d.id],name:d.name,spans,talk:null,src:'通信のみ',self:!!d.self,
      visible:!s.end&&d.state==='joined',altNames:(d.names||[]).filter(v=>v!==d.name)});
  }
  info.added=rest.length;
  return {people,info};
}
if(typeof module!=='undefined')module.exports={mergePeople,squashName,netSpans};
