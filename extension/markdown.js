'use strict';
// Rosters from Markdown: every table that has a name column (氏名, 名前, Name …). Nothing here depends on one
// site or company; marks such as **bold**, links and {attributes} added by wiki and document tools are dropped.
const mdEntities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',emsp:' ',ensp:' '};
function mdText(value){
  return value
    .replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/<br\s*\/?>/gi,' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\[([^\]]*)\](?=\s*\{)/g,'$1').replace(/\{[^{}]*\}/g,'')
    .replace(/<[^<>]+>/g,'').replace(/\*\*|__|~~|`/g,'').replace(/(?<!\\)\*([^*]+)\*/g,'$1')
    .replace(/\\([\\|*_`~[\]{}()#+.!<>-])/g,'$1')
    .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi,(all,dec,hex,word)=>{
      if(word)return mdEntities[word.toLowerCase()]??all;
      const n=dec?+dec:parseInt(hex,16);
      return n>31&&n<=0x10ffff?String.fromCodePoint(n):all;
    })
    .replace(/[\s\u3000]+/g,' ').trim();
}
const mdCells=line=>line.trim().replace(/^\|/,'').replace(/(?<!\\)\|$/,'').split(/(?<!\\)\|/).map(mdText);
// [{title, rows}]; title = the heading above the table, rows[0] = its column headings.
function markdownTables(text){
  const lines=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/),found=[];
  let title='',fence='';
  for(let i=0;i<lines.length;i++){
    const mark=lines[i].match(/^\s*(```|~~~)/)?.[1];
    if(mark&&(!fence||fence===mark)){fence=fence?'':mark;continue}
    if(fence)continue;
    const head=lines[i].match(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if(head){title=mdText(head[1]).replace(/^[■□●○◆◇▼▶★☆・\s]+/,'');continue}
    if(!lines[i].includes('|')||!/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i+1]||'')||!lines[i+1].includes('|'))continue;
    const rows=[mdCells(lines[i])];
    for(i+=2;i<lines.length&&lines[i].includes('|');i++)rows.push(mdCells(lines[i]));
    i--;found.push({title,rows});
  }
  return found;
}
// Only names, readings and 別名 are taken: other columns (employee numbers, dates …) are not needed for attendance.
function markdownRosters(text){
  const found=markdownTables(text).filter(t=>nameColumn(t.rows[0])&&t.rows.length>1).map(t=>{
    try{return {title:t.title,rows:rosterRows(t.rows,true).map(r=>({...r,num:'',dept:''}))}}catch{return null}
  }).filter(Boolean);
  if(!found.length)throw Error('名簿に使える表が見つかりません。「氏名」か「名前」の見出しがある表を入れてください。');
  return found;
}
