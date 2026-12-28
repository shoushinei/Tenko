'use strict';
function rosterLines(value){
  return value.split(/\r\n?|\n/).map(v=>v.trim()).filter(Boolean);
}
function checkName(value){
  if(typeof value!=='string' || !value.trim() || /[\u0000-\u001f\ufffd]/.test(value))
    throw Error('氏名を一人一行で入力してください。空欄や文字化けも確認してください。');
  return value.trim();
}
function newMember(name,aliases=[]){
  return {key:crypto.randomUUID(),name:checkName(name),kana:'',num:'',dept:'',aliases};
}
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
const rosterMaxBytes=8*1024*1024;
async function readRoster(file){
  if(file.size>rosterMaxBytes)throw Error('8 MB 以内の名簿を選んでください。');
  if(/\.json$/i.test(file.name))return parseRosterBackup(await file.text());
  const name=file.name.replace(/\.[^.]+$/,'').trim().slice(0,80);
  const plain=async()=>{
    const bytes=await file.arrayBuffer(),value=new TextDecoder().decode(bytes);
    return value.includes('\ufffd')?new TextDecoder('shift_jis').decode(bytes):value;
  };
  let rows;
  // Markdown: one table is the roster; with several, the editor asks which ({tables}).
  if(/\.(md|markdown)$/i.test(file.name)){
    const tables=markdownRosters(await plain()).map(t=>({title:t.title.slice(0,80),rows:t.rows.map(r=>({...r,name:checkName(r.name)}))}));
    return tables.length>1?{name,tables}:{name:tables[0].title||name,rows:tables[0].rows};
  }
  if(/\.txt$/i.test(file.name)){
    const value=await plain();
    rows=value.includes('\t')?rosterRows(parseRows(value)):rosterLines(value).map(v=>newMember(v));
  }else rows=rosterRows(await loadFile(file));
  if(!rows.length)throw Error('名簿に氏名がありません。');
  for(const r of rows)r.name=checkName(r.name);
  return {name,rows};
}
function downloadRoster(name,rows,format){
  const plain=format==='txt';
  // Whitelist portable data. Do not include meeting history, local keys or account settings.
  const content=plain?'\uFEFF'+rows.map(r=>r.name).join('\r\n')+'\r\n':
    JSON.stringify({type:'Tenko.roster',version:1,name,
      rows:rows.map(r=>r.aliases?.length?{name:r.name,aliases:r.aliases}:{name:r.name})},null,2);
  const blob=new Blob([content],{type:plain?'text/plain;charset=utf-8':'application/json'});
  if(blob.size>rosterMaxBytes)throw Error('8 MB を超えています。名簿を分けて保存してください。');
  const link=document.createElement('a');
  const safe=name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/[. ]+$/,'')||'名簿';
  link.download=safe+(plain?'.txt':'.tenko.json');
  link.href=URL.createObjectURL(blob);link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),20000);
}
