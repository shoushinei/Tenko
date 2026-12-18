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
