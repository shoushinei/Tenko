// Names are compared every few seconds during a call, each roster row with each participant: remember what
// was worked out for a name.
function memo(fn){
  const known=new Map();
  return s=>{
    s=String(s||'');
    if(!known.has(s)){if(known.size>20000)known.clear();known.set(s,fn(s))}
    return known.get(s);
  };
}
const clean=memo(s=>{
  return String(s||'').replace(/[\u200B-\u200F\uFEFF]/g,'').replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248))
    .trim().toLowerCase().replace(/\s+/g,' ').replace(/(?<=[一-鿿々ぁ-ヿ]) (?=[一-鿿々ぁ-ヿ])/g,'');
});
const kana=memo(s=> clean(s).normalize('NFKC').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)).replace(/\s/g,''));
const splitName=memo(s=>{
  const raw=clean(s), m=raw.match(/^(.+?)\s*\(([ぁ-ゖァ-ヺーｦ-ﾟ ]+)\)$/u);
  if(!m || /^(ゲスト|ホスト|スタッフ|サポート|オーナー|オンライン|ママ|パパ|せんせい|だいり|かり)$/i.test(m[2]))return {base:raw,reading:''};
  return {base:m[1].trim(),reading:kana(m[2])};
});
const flat=v=>clean(v).replace(/\s/g,'');
// The name with the surname at the other end (see relation).
const otherOrders=memo(v=>{
  const words=v.trim().split(/\s+/);
  return words.length>1?[[...words].reverse(),[words.at(-1),...words.slice(0,-1)],[...words.slice(1),words[0]]].map(o=>flat(o.join(' '))):[];
});
const oldForms=memo(s=>s.replace(/髙/g,'高').replace(/[邊邉]/g,'辺').replace(/﨑/g,'崎').replace(/齋/g,'斎').replace(/齊/g,'斉'));
function relation(a,b){
  const x=splitName(a.name),y=splitName(b.name);
  const reading=kana(a.kana)||x.reading;
  if(reading && y.reading && reading!==y.reading && x.base===y.base)return [1,'同じ漢字で読みが違う'];
  if(x.base===y.base)return [2,a.name===b.name?'氏名一致':'氏名一致（空白などの違い）'];
  if((a.aliases||[]).some(v=>clean(v)===clean(b.name)))return [2,'覚えた別名と一致'];
  if(reading && (reading===kana(y.base)||reading===y.reading))return [1,'読みが一致'];
  if(x.base===y.base.replace(/\s*\(.*\)$/,'') || y.base.includes(x.base) && x.base.length>=2)return [1,'名前の一部が一致'];
  // "MING HAO LIN" ⇔ "LIN MING HAO" or "LINMINGHAO" (roster written without a space).
  // Also with the surname moved from one end to the other ("WEI MING CHEN" ⇔ "CHEN WEI MING").
  const orders=otherOrders(b.name);
  if(orders.length&&orders.includes(flat(x.base)))return [1,'姓と名の順番が違う'];
  if(oldForms(x.base)===oldForms(y.base))return [1,'旧字体などの違い'];
  if(x.base.length>=3 && x.base.length===y.base.length && Array.from(x.base).filter((c,i)=>c!==y.base[i]).length===1)return [1,'1文字だけ違う'];
  return [0,''];
}
// Try the screen name first, then any other name Meet used for the same device (merge.js altNames).
function relate(a,p){
  let best=relation(a,p);
  for(const name of p.altNames||[]){
    const r=relation(a,{name});
    if(r[0]>best[0])best=[r[0],r[1]+'（別の表示名）'];
  }
  return best;
}
// A participant's key can change while the call runs (network only at first, then also seen on screen), so a
// stored key is looked up among all the keys that person has had (merge.js).
const hasKey=(p,k)=>p.key===k||!!p.keys?.includes(k);
// early: {roster row key: [participant keys]} for absences confirmed while the meeting was running, with the
// candidates known at that moment. Anyone else who fits the name later joined after it: back to 要確認.
function compare(s,group,decisions={},early={}){
  const used=new Set();
  const items=group.rows.map(a=>{
    const pick=decisions[a.key];
    const p=pick&&s.people.find(v=>hasKey(v,pick));
    if(p && !used.has(p.key)){used.add(p.key);return {a,p,state:'出席',reason:'手動照合'}}
    if(pick==='absent')return early[a.key]?{a,early:early[a.key]}:{a,state:'欠席',reason:'手動確定'};
    return {a};
  });
  const counts=new Map();
  for(const item of items.filter(z=>!z.state)){
    item.choices=s.people.filter(p=>!used.has(p.key)&&!item.early?.some(k=>hasKey(p,k))).map(p=>({p,r:relate(item.a,p)})).filter(x=>x.r[0]>0).sort((a,b)=>b.r[0]-a.r[0]);
    for(const c of item.choices.filter(c=>c.r[0]===2))counts.set(c.p.key,1+(counts.get(c.p.key)||0));
  }
  for(const item of items.filter(z=>!z.state)){
    const exact=item.choices.filter(c=>c.r[0]===2);
    if(!item.early && exact.length===1 && counts.get(exact[0].p.key)===1){
      item.p=exact[0].p;used.add(item.p.key);item.state='出席';item.reason=exact[0].r[1];
    }
  }
  for(const item of items.filter(z=>!z.state)){
    item.choices=item.choices.filter(c=>!used.has(c.p.key));
    if(item.early){
      item.late=item.choices.length>0;
      item.state=item.late?'要確認':'欠席';
      item.reason=item.late?'欠席に確定した後に参加：'+item.choices[0].r[1]:'手動確定（会議中）';
    }else if(item.choices.length){
      item.state='要確認';item.reason=item.choices.some(c=>c.r[0]===2)?'同名・重複候補':item.choices[0].r[1];
    }else{
      item.state=!s.end?'未参加':!s.people.length?'記録不足':'欠席候補';
      item.reason='参加の記録なし';
    }
  }
  return {items,extra:s.people.filter(p=>!used.has(p.key))};
}
function parseRows(text){
  const sep=text.includes('\t')?'\t':',';
  const rows=[];let row=[],v='',quoted=false;
  for(let i=0;i<=text.length;i++){
    const c=text[i]??'\n';
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){v+='"';i++}
      else quoted=!quoted;
    }else if(!quoted && (c===sep||c==='\n')){
      row.push(v.trim());v='';
      if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[]}
    }else if(c!=='\r')v+=c;
  }
  if(quoted)throw Error('引用符が閉じていない行があります');
  return rows;
}
const nameHead=/^(氏名|名前|お名前|姓名|name|full name|参加者名|氏名[（(]漢字[)）])$/;
const nameColumn=heads=>{const h=heads.map(clean);return h.some(v=>nameHead.test(v))||h.some(v=>/^(姓|名字)$/.test(v))&&h.includes('名')};
// skip: leave out rows without a name instead of refusing the file (tables in documents often have some).
function rosterRows(rows,skip=false){
  const heads=rows[0]?.map(clean)||[];
  const col=re=>heads.findIndex(v=>re.test(v));
  const n=col(nameHead),last=col(/^(姓|名字)$/),first=col(/^名$/);
  const header=n>=0 || last>=0&&first>=0;
  const k=header?col(/^(よみ|読み|ふりがな|よみがな|読み仮名|フリガナ|かな|カナ|ひらがな|カタカナ|kana)$/):1;
  const num=header?col(/^(id|番号|学籍番号|社員番号|名簿id)$/):3;
  const a=header?col(/^(別名|ニックネーム|alias|aliases|meet表示名)$/):2;
  const dept=header?col(/^(所属|組|クラス|部署)$/):4;
  const result=rows.slice(header?1:0).filter(r=>r.some(Boolean)).map((r,i)=>{
    const name=String(n>=0?r[n]||'':header?[r[last],r[first]].filter(Boolean).join(' '):r[0]||'').trim();
    if(!name&&skip)return null;
    if(!name || /\uFFFD/.test(name))throw Error('氏名が空欄または文字化けしています（データ '+(i+1)+' 行目）');
    return {name,key:crypto.randomUUID(),kana:r[k]||'',num:r[num]||'',dept:r[dept]||'',aliases:(r[a]||'').split(/[|｜、]/).map(v=>v.trim()).filter(Boolean)};
  }).filter(Boolean);
  if(!result.length)throw Error('名簿を入力してください');
  return result;
}
