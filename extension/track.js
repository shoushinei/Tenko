'use strict';
// How a meeting record grows: ingest() takes a sample of the screen, ingestNet() what arrived over the network,
// finish() closes the record. Nothing is stored here (worker.js does that).

// Each participant has a sequence of observed intervals, never a single wall-clock span.
function ingest(s, m, t) {
  const delta = t - s.last;
  if (delta > 20000) s.gap = true;
  if(m.title) s.title=m.title;
  const used = new Set(), seen = new Map();
  for (const row of m.rows) seen.set(row.name, (seen.get(row.name)||0)+1);
  const known=new Map(s.people.flatMap(p=>p.ids.map(id=>[id,p])));
  const linked=new Set(m.rows.map(r=>known.get(r.id)).filter(Boolean));
  for (const r of m.rows) {
    let p=known.get(r.id);
    if (!p && seen.get(r.name)===1) {
      const peers=s.people.filter(q=>q.name===r.name && !used.has(q) && !linked.has(q));
      // Name-only rows can gain a tile ID when Meet switches layouts.
      if (peers.length===1 && (r.id.startsWith('name:') || peers[0].ids.every(k=>k.startsWith('name:'))))
        p=peers[0];
    }
    if (!p) {
      p={key:crypto.randomUUID(),ids:[],name:r.name,spans:[]};
      s.people.push(p);
    }
    if (used.has(p)) continue;
    if(!p.ids.includes(r.id)) p.ids.push(r.id);
    // A known ID under another name: rename only after the same new name is read 4 times in a row, so one
    // misread tile (someone else's label) cannot rename a person.
    if(!/^(あなた|自分|you)$/i.test(r.name) && r.name!==p.name){
      if(p.renameTo===r.name)p.renameSeen=(p.renameSeen||0)+1;else{p.renameTo=r.name;p.renameSeen=1}
      if(p.renameSeen>=4||p.ids.every(k=>k.startsWith('name:'))){p.name=r.name;delete p.renameTo;delete p.renameSeen}
    }else{delete p.renameTo;delete p.renameSeen}
    used.add(p);
    let span=p.spans.at(-1);
    if (!span || span.closed) {span={start:t,end:t};p.spans.push(span)}
    span.end=t;
    delete p.missing;
    p.visible=true;
  }
  for(const p of s.people) if(!used.has(p)) {
    p.visible=false;
    const span=p.spans.at(-1);
    if(span.closed) continue;
    if(m.full) {
      if(!p.missing)span.end=Math.min(t,span.end+3200);
      p.missing??=t;
      if(t-p.missing>=5000) span.closed=true;
    } else {
      delete p.missing;
      if(t-span.end>=15000) s.gap=true;
    }
  }
  s.last=t;
  s.count=m.rows.length;
  s.expected=m.expected;
  s.panel=m.panel;
  s.full=m.full;
  s.everFull ||= m.full;
  s.peak=Math.max(s.peak||0,m.expected||0);
  if(!m.full) {
    s.partialSince??=t;
    if(t-s.partialSince>12000) s.gap=true;
  } else delete s.partialSince;
}
function finish(s,t,reason) {
  s.end=Math.max(s.last,t);
  s.reason=reason;
  for(const p of s.people){
    const span=p.spans.at(-1);
    if(!span.closed && p.visible) span.end=Math.min(s.end,span.end+4000);
    span.closed=true;
    p.visible=false;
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
// How many people the network says are in the call now (a second device of the same person is not counted).
const netPresent=n=>Object.values(n.devices).filter(d=>d.state==='joined'&&!d.primary).length;
