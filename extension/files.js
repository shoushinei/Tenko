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
async function loadFile(file){
  if(file.size>8*1024*1024) throw Error('8 MB 以内のファイルを選択してください');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(!/\.xlsx$/i.test(file.name)){
    let text=new TextDecoder().decode(bytes);
    if(text.includes('\uFFFD'))text=new TextDecoder('shift_jis').decode(bytes);
    return parseRows(text);
  }
  let sum=0;
  const bag={},open=names=>Object.assign(bag,fflate.unzipSync(bytes,{filter:e=>{
    if(!names.includes(e.name))return false;
    sum+=e.originalSize;
    if(sum>16000000)throw Error('シートが大きすぎます');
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
function download(rows,format,base){
  const csv=()=>'\ufeff'+rows.map(row=>row.map(v=>{
    let s=String(v??'');if(/^\s*[=+@-]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  const file=new Blob([format==='xlsx'?book(rows):csv()],{type:format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=base+'.'+format;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
