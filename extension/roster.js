'use strict';
// Rosters: names from text, tables and files, how a new list changes an old one, and the files of 書き出す.
const rosterMaxBytes=8*1024*1024;

function checkName(value){
  if(typeof value!=='string' || !value.trim() || /[\u0000-\u001f\ufffd]/.test(value))
    throw Error('氏名を一人一行で入力してください。空欄や文字化けも確認してください。');
  return value.trim();
}
function newMember(name,aliases=[]){
  return {key:crypto.randomUUID(),name:checkName(name),kana:'',num:'',dept:'',aliases};
}
const splitAliases=v=>String(v||'').split(/[|｜、]/).map(v=>v.trim()).filter(Boolean);
const rosterLines=value=>value.split(/\r\n?|\n/).map(v=>v.trim()).filter(Boolean);

// ── Tables ──
// Column headings, compared after clean() (match.js).
const nameHead=/^(氏名|名前|お名前|姓名|name|full name|参加者名|氏名[（(]漢字[)）])$/;
// Whether a heading row has a name column (or 姓 and 名).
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
    return {name,key:crypto.randomUUID(),kana:r[k]||'',num:r[num]||'',dept:r[dept]||'',aliases:splitAliases(r[a])};
  }).filter(Boolean);
  if(!result.length)throw Error('名簿を入力してください');
  return result;
}
// Pasted lines, or Excel/TSV: with a header (氏名, 別名 …), or two columns 氏名 and 別名 without one.
function pastedRows(value){
  if(!value.trim())return [];
  const isHead=v=>nameHead.test(clean(v));
  if(value.includes('\t')||isHead(value.match(/^([^,\n]*),/)?.[1])){
    const table=parseRows(value).filter(r=>r.some(v=>String(v).trim()));
    const headed=isHead(table[0]?.[0])||clean(table[0]?.[0])==='姓';
    if(!headed&&table.every(r=>r.length<=2))return table.map(r=>newMember(String(r[0]).trim(),splitAliases(r[1])));
    return rosterRows(table).map(r=>({...r,name:checkName(r.name)}));
  }
  const names=rosterLines(value);
  if(names.length>1&&isHead(names[0]))names.shift();
  return names.map(v=>newMember(v));
}

// ── Files ──
function parseRosterBackup(text){
  let data;
  try{data=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('JSON ファイルを読み取れません。元の名簿を確認してください。')}
  if(!['Tenko.roster','MeetRoll.roster'].includes(data?.type)||data.version!==1||!Array.isArray(data.rows)||!data.rows.length)
    throw Error('Tenko（旧 MeetRoll）の移行用ファイルを選んでください。');
  const name=checkName(data.name);
  if(name.length>80)throw Error('名簿名は80文字以内にしてください。');
  const rows=data.rows.map(row=>{
    const aliases=row?.aliases??[];
    if(!Array.isArray(aliases))throw Error('移行用ファイルの形式が正しくありません。');
    return newMember(row?.name,aliases.map(checkName));
  });
  return {name,rows};
}
// {name, rows}, or {name, tables} for a Markdown document with several rosters: the editor asks which.
async function readRoster(file){
  if(file.size>rosterMaxBytes)throw Error('8 MB 以内の名簿を選んでください。');
  const is=re=>re.test(file.name),text=async()=>decodeText(await file.arrayBuffer());
  if(is(/\.json$/i))return parseRosterBackup(await file.text());
  const name=file.name.replace(/\.[^.]+$/,'').trim().slice(0,80),checked=rows=>rows.map(r=>({...r,name:checkName(r.name)}));
  if(is(/\.(md|markdown)$/i)){
    const tables=markdownRosters(await text()).map(t=>({title:t.title.slice(0,80),rows:checked(t.rows)}));
    return tables.length>1?{name,tables}:{name:tables[0].title||name,rows:tables[0].rows};
  }
  let rows;
  if(is(/\.txt$/i)){
    const value=await text();
    rows=value.includes('\t')?rosterRows(parseRows(value)):rosterLines(value).map(v=>newMember(v));
  }else rows=rosterRows(await loadFile(file));
  if(!rows.length)throw Error('名簿に氏名がありません。');
  return {name,rows:checked(rows)};
}
// Only names and 別名 leave the PC: no meeting history, local keys or settings.
function downloadRoster(name,rows,format){
  const plain=format==='txt';
  const content=plain?'\uFEFF'+rows.map(r=>r.name).join('\r\n')+'\r\n':
    JSON.stringify({type:'Tenko.roster',version:1,name,
      rows:rows.map(r=>r.aliases?.length?{name:r.name,aliases:r.aliases}:{name:r.name})},null,2);
  if(new Blob([content]).size>rosterMaxBytes)throw Error('8 MB を超えています。名簿を分けて保存してください。');
  saveFile(content,plain?'text/plain;charset=utf-8':'application/json',fileName(name,'名簿')+(plain?'.txt':'.tenko.json'));
}

// ── A file into a roster that exists ──
// Same names keep their row (key, 別名; the file's 別名 are added), new names are added, names missing from the
// file are removed. Exact names first, then names that differ only in spaces or full-width letters.
function mergeRows(current,incoming){
  const left=[...current],kept=new Map();
  for(const same of [(o,r)=>o.name.trim()===r.name,(o,r)=>squashName(o.name)===squashName(r.name)])for(const r of incoming){
    if(kept.has(r))continue;
    const i=left.findIndex(o=>same(o,r));
    if(i>=0)kept.set(r,left.splice(i,1)[0]);
  }
  const rows=incoming.map(r=>{
    const o=kept.get(r);
    return o?{...o,name:r.name,kana:r.kana||o.kana,aliases:[...new Set([...o.aliases,...(r.aliases||[])])]}:r;
  });
  return {rows,added:incoming.filter(r=>!kept.has(r)),removed:left.filter(o=>o.name.trim())};
}
