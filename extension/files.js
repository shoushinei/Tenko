'use strict';
// Files in and out: text in the usual Japanese encodings, tables from CSV/TSV and Excel, and downloads.

function decodeText(bytes){
  const text=new TextDecoder().decode(bytes);
  return text.includes('\ufffd')?new TextDecoder('shift_jis').decode(bytes):text;
}
// Rows and cells of CSV or, when there is a tab in it, TSV (as copied from Excel).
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
// The table in a file: [[cell, …], …].
async function loadFile(file){
  const bytes=new Uint8Array(await file.arrayBuffer());
  return /\.xlsx$/i.test(file.name)?readBook(bytes):parseRows(decodeText(bytes));
}
function readBook(bytes){
  let size=0;
  const bag={},open=names=>Object.assign(bag,fflate.unzipSync(bytes,{filter:e=>{
    if(!names.includes(e.name))return false;
    size+=e.originalSize;
    if(size>16000000)throw Error('シートが大きすぎます');
    return true;
  }}));
  const readXML=key=>{
    if(!bag[key])return null;
    const d=new DOMParser().parseFromString(fflate.strFromU8(bag[key]),'application/xml');
    if(d.querySelector('parsererror'))throw Error('XMLを読み取れません');
    return d;
  };
  // The first visible sheet as Excel shows them: its file is not always sheet1.xml (sheets moved or deleted).
  open(['xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/sharedStrings.xml']);
  const tab=Array.from(readXML('xl/workbook.xml')?.getElementsByTagNameNS('*','sheet')||[]).find(x=>!x.getAttribute('state')||x.getAttribute('state')==='visible');
  const link=Array.from(tab?.attributes||[]).find(x=>x.localName==='id'&&x.prefix)?.value;
  const target=link&&Array.from(readXML('xl/_rels/workbook.xml.rels')?.getElementsByTagNameNS('*','Relationship')||[]).find(x=>x.getAttribute('Id')===link)?.getAttribute('Target');
  const file1=target?(target.startsWith('/')?target.slice(1):'xl/'+target):'xl/worksheets/sheet1.xml';
  open([file1]);
  // Names typed in Japanese Excel carry their furigana in <rPh>; only the text itself counts.
  const plain=x=>x&&Array.from(x.querySelectorAll('t')).filter(t=>!t.closest('rPh')).map(t=>t.textContent).join('');
  const strings=Array.from(readXML('xl/sharedStrings.xml')?.querySelectorAll('si')||[],plain);
  const sheet=readXML(file1);
  if(!sheet)throw Error('先頭シートを読み取れません。表を貼り付けてください');
  return Array.from(sheet.querySelectorAll('sheetData row'),r=>{
    const cells=[];
    for(const c of r.querySelectorAll('c')){
      const index=Array.from((c.getAttribute('r')||'').replace(/\d/g,'')).reduce((a,b)=>a*26+b.charCodeAt(0)-64,0)-1;
      const v=c.querySelector('v')?.textContent||'';
      if(index>=0&&index<100)cells[index]=c.getAttribute('t')==='s'?strings[+v]:plain(c.querySelector('is'))||v;
    }
    return cells;
  }).filter(r=>r.some(Boolean));
}

function saveFile(content,type,name){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([content],{type}));link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),20000);
}
// A file name made from a title: without the characters Windows refuses.
const fileName=(title,fallback,max=200)=>String(title).replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/[. ]+$/,'').slice(0,max)||fallback;
// A cell that begins like a formula gets a ' in front, so Excel shows it instead of running it.
function csv(rows){
  const cell=v=>{const s=String(v??'');return '"'+(/^\s*[=+@-]/.test(s)?"'"+s:s).replaceAll('"','""')+'"'};
  return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
function download(rows,format,base){
  if(format==='xlsx')saveFile(book(rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',base+'.xlsx');
  else saveFile(csv(rows),'text/csv;charset=utf-8',base+'.csv');
}
// The smallest .xlsx Excel opens: one sheet, all cells as text, the first row fixed.
const xml=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function book(rows){
  const files={},ns='http://schemas.openxmlformats.org/',rel=ns+'officeDocument/2006/relationships';
  const add=(path,str)=>files[path]=fflate.strToU8('<?xml version="1.0" encoding="UTF-8"?>'+str);
  const link=(path,type,target)=>add(path,'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/'+type+'" Target="'+target+'"/></Relationships>');
  add('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  link('_rels/.rels','officeDocument','xl/workbook.xml');
  link('xl/_rels/workbook.xml.rels','worksheet','worksheets/sheet1.xml');
  const sheetNS=ns+'spreadsheetml/2006/main';
  add('xl/workbook.xml','<workbook xmlns="'+sheetNS+'" xmlns:r="'+rel+'"><sheets><sheet name="出欠記録" sheetId="1" r:id="rId1"/></sheets></workbook>');
  const data=rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>').join('')+'</row>').join('');
  add('xl/worksheets/sheet1.xml','<worksheet xmlns="'+sheetNS+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="22" width="23" customWidth="1"/></cols><sheetData>'+data+'</sheetData></worksheet>');
  return fflate.zipSync(files);
}
