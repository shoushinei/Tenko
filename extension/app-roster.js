'use strict';
// 予定名簿: the roster editor and the choice of roster. The editor is a table of 氏名 and 別名 (Meet names
// remembered for that person). It works on a copy (draftRows); nothing is stored until 「保存して使用」. Rows keep
// their keys, so past decisions stay attached.
let draftRows=[],addedKeys=new Set();
let loading=0;  // counts imports and changes of roster: a file that was read too late is ignored

// ── Lists of rosters ──
const groupLabel=r=>r.name+'　'+r.rows.length+'名';
function rosterOptions(list,blank,selected){
  // Unchanged: leave it, an open list would close (this runs every few seconds during a call).
  const all=groups(),labels=[blank,...all.map(groupLabel)].join('\n');
  if(list.dataset.labels!==labels||list.options.length!==all.length+1||!all.every((r,i)=>list.options[i+1].value===r.id)){
    list.dataset.labels=labels;
    list.replaceChildren(new Option(blank,''),...all.map(r=>new Option(groupLabel(r),r.id)));
  }
  list.value=selected||'';
}
$('which').onchange=async e=>{
  const id=e.target.value;
  if(Object.keys(decisions()).length && !confirm('名簿を変更すると今回の手動判定が解除されます。変更しますか？'))return render();
  filter=null;await save({[settingKey()]:{group:id}});
};
// Default name of a new roster: 「予定名簿 2026-12-22」 (today, local time), so the name tells when it was made.
function datedName(){
  const d=new Date(),two=n=>String(n).padStart(2,'0');
  return '予定名簿 '+d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());
}
// A roster name not used yet: base, base (2), base (3) …; except = the roster being edited.
function freeName(base,except){
  const taken=new Set(groups().filter(r=>r.id!==except).map(r=>r.name));
  let name=base;
  for(let i=2;taken.has(name);i++){const suffix=' ('+i+')';name=base.slice(0,80-suffix.length)+suffix}
  return name;
}

// ── Opening and saving ──
function editor(fresh){
  rosterOptions($('editGroup'),'＋ 新規作成',fresh?'':roster?.id||cache.defaultRoster||groups()[0]?.id);
  fill();$('editor').showModal();
}
function fill(){
  ++loading;
  const r=cache.groups?.[$('editGroup').value];
  $('groupName').value=r?.name||freeName(datedName());$('upload').value='';askTable(false);
  $('default').checked=!r||r.id===cache.defaultRoster;$('delGroup').hidden=!r;
  showNames(r?.rows||[]);
  say();
}
$('editGroup').onchange=fill;
// The line under the file box: what a file or a paste did.
function say(msg='',invalid=false){
  $('importLine').hidden=!msg;$('importUndo').hidden=true;
  $('importStatus').classList.toggle('invalid',invalid);
  text('importStatus',msg);
}
const named=()=>draftRows.filter(r=>r.name.trim());
// The roster as it would be saved.
function draft(){
  const name=checkName($('groupName').value.trim()||freeName(datedName(),$('editGroup').value));
  if(!$('tablePick').hidden)throw Error('取り込む表を選んで「この表を取り込む」を押すか、「やめる」を押してください。');
  addRows(pastedRows($('rosterPaste')?.value||''));
  const rows=named().map(r=>({...r,name:checkName(r.name),aliases:[...new Set(r.aliases.map(v=>v.trim()).filter(Boolean))]}));
  if(!rows.length)throw Error('氏名を入力してください。');
  return {name,rows};
}
$('rosterForm').onsubmit=async e=>{
  e.preventDefault();
  try{
    const {name,rows}=draft(),id=$('editGroup').value||crypto.randomUUID();
    if(cache.groups?.[id] && !confirm('この名簿を使用する過去の会議も再照合されます。更新しますか？'))return;
    const updates={groups:{...cache.groups,[id]:{id,name,rows}}};
    if($('default').checked)updates.defaultRoster=id;else if(cache.defaultRoster===id)updates.defaultRoster='';
    const own=rosterId()===id;
    if(meeting&&(own||!roster||confirmSwitch(name))){
      updates[settingKey()]=own?{...settings(),group:id}:{group:id};mode='cmp';filter=null;
    }
    await save(updates);$('editor').close();note(rows.length+'名の名簿を保存しました');
  }catch(err){note(err.message)}
};
// The meeting on screen uses the saved roster, unless it already has another one: then ask, because switching
// drops what was decided by hand in it.
function confirmSwitch(name){
  const fixed=Object.keys(decisions()).length;
  return confirm('表示中の会議「'+meeting.title+'」の照合も、名簿「'+roster.name+'」から「'+name+'」に切り替えますか？'+
    (fixed?'\nこの会議で手動で確定した '+fixed+'名の判定は解除されます。':'')+'\n\n「キャンセル」を選ぶと、名簿の保存だけ行います。');
}
click('delGroup',async()=>{
  const id=$('editGroup').value;if(!id||!confirm('この名簿と別名を削除しますか？ この名簿を使用した照合結果も参照できなくなります。'))return;
  const rest={...cache.groups};delete rest[id];
  await save({groups:rest,defaultRoster:cache.defaultRoster===id?'':cache.defaultRoster||''});$('editor').close();
});
function exportDraft(format){
  $('exportMenu').open=false;
  try{
    const {name,rows}=draft();
    downloadRoster(name,rows,format);
    say(rows.length+'名のダウンロードを開始しました。');
  }catch(err){say(err.message,true)}
}
click('exportRoster',()=>exportDraft('json'));click('exportNames',()=>exportDraft('txt'));

// ── The table ──
function showNames(rows,added=[]){
  draftRows=rows.map(r=>({...r,aliases:[...(r.aliases||[])]}));addedKeys=new Set(added);
  $('rosterFind').value='';
  drawRows();
}
function addRows(rows){for(const r of rows){draftRows.push(r);addedKeys.add(r.key)}}
function countNames(extra=0){
  const n=named().length+extra;
  text('rosterCount',n+'名');
  $('rosterBar').hidden=!n;$('exportMenu').hidden=!n;$('rosterFind').hidden=named().length<10;$('aliasHint').hidden=!draftRows.length;
}
// Empty roster: one large box to paste or type the names into (one per line). A paste turns it into the list;
// typed names stay in the box (counted as you type) until 保存. Not on blur: the layout would jump under the
// click. Otherwise a plain list: the last row is always empty for one more person, and 別名 (optional) shows as
// small tags, with 「＋ 別名」 and 「×」 only on the row being pointed at.
function drawRows(focusNew=false){
  const box=$('rosterTable');
  countNames();
  box.className=draftRows.length?'':'pasteMode';
  if(!draftRows.length){
    const area=pasteBox();box.replaceChildren(area);
    if(focusNew)area.focus();
    return;
  }
  const q=squashName($('rosterFind').value),t=el('table'),body=t.createTBody();
  draftRows.forEach((r,i)=>{if(!q||[r.name,...r.aliases].some(v=>squashName(v).includes(q)))fillRow(body.insertRow(),r,i)});
  if(!q)blankRow(body);
  else if(!body.rows.length){const c=body.insertRow().insertCell();c.colSpan=3;c.className='none';c.textContent='該当する人はいません'}
  box.replaceChildren(t);
  if(focusNew)body.querySelector('tr.blank input')?.focus();
}
$('rosterFind').oninput=()=>drawRows();
const pastedText=e=>e.clipboardData?.getData('text/plain')||'';
function takePasted(value){
  try{
    const rows=pastedRows(value);
    addRows(rows);drawRows(true);
    if(rows.length)say(rows.length+'名を入れました。確認して「保存して使用」を押してください。');
  }catch(err){say(err.message,true)}
}
function pasteBox(){
  const area=el('textarea');area.id='rosterPaste';area.rows=6;area.spellcheck=false;
  area.placeholder='ここに氏名を貼り付けるか、入力してください（一人一行）\n山田 太郎\n佐藤 花子\nExcel の「氏名」「別名」の列もそのまま貼り付けられます';
  area.setAttribute('aria-label','名簿の氏名（一人一行）');
  area.oninput=()=>countNames(rosterLines(area.value).length);
  area.onpaste=e=>{
    const v=pastedText(e);if(!v.trim())return;
    e.preventDefault();takePasted(area.value+(area.value.trim()?'\n':'')+v);
  };
  return area;
}
function nameInput(){
  const name=el('input','','name');name.maxLength=110;name.setAttribute('aria-label','氏名');
  const fit=()=>name.size=Math.max(10,Math.min(40,[...name.value].length+3));
  name.addEventListener('input',fit);setTimeout(fit);
  name.onkeydown=e=>{
    if(e.key!=='Enter'||e.isComposing)return;
    e.preventDefault();
    name.closest('tr').nextElementSibling?.querySelector('input.name')?.focus();
  };
  // One name is pasted as usual; several become rows.
  name.onpaste=e=>{
    const v=pastedText(e);if(!/[\n\t]/.test(v.trim()))return;
    e.preventDefault();takePasted(v);
  };
  return name;
}
function bindName(name,r){name.placeholder='';name.oninput=()=>{r.name=name.value;countNames()}}
const nameLine=name=>{const line=el('div','','who');line.append(name);return line};
function fillRow(tr,r,i){
  const name=nameInput(),line=nameLine(name);
  tr.className=addedKeys.has(r.key)?'added':'';
  name.value=r.name;bindName(name,r);
  tr.insertCell().textContent=i+1;tr.cells[0].className='no';
  tr.insertCell().append(line);
  finishRow(tr,r,line);
}
// What a row gets once it stands for a person: 別名 behind the name, buttons at the end.
function finishRow(tr,r,line){
  tr.dataset.key=r.key;line.append(aliasTags(r));
  tr.insertCell().append(rowButtons(r,line));tr.cells[2].className='act';
}
function blankRow(body){
  const tr=body.insertRow(),name=nameInput(),line=nameLine(name);tr.className='blank';
  name.placeholder='氏名を追加…';
  tr.insertCell().className='no';
  const cell=tr.insertCell();cell.colSpan=2;cell.append(line);
  // First keystroke: this row becomes the person. Only cells around the input change, so it keeps focus
  // (and an IME composition in progress).
  name.oninput=()=>{
    if(!name.value.trim())return;
    const r={key:crypto.randomUUID(),name:name.value,kana:'',num:'',dept:'',aliases:[]};
    addRows([r]);
    tr.className='added';tr.cells[0].textContent=draftRows.length;cell.colSpan=1;
    bindName(name,r);finishRow(tr,r,line);
    blankRow(body);countNames();
  };
}
function aliasTags(r){
  const tags=el('span','','aliases');
  for(const a of r.aliases){
    const chip=el('span','','alias'),x=plainButton('×',()=>{r.aliases=r.aliases.filter(v=>v!==a);drawRows()});
    chip.title='別名：'+a;x.setAttribute('aria-label','別名 '+a+' を外す');
    chip.append(el('span',a),x);tags.append(chip);
  }
  return tags;
}
// 「＋ 別名」 opens a small field in place; Enter adds, Esc or leaving it empty closes it.
function rowButtons(r,line){
  const box=el('span','','rowTools');
  const add=plainButton('＋ 別名',()=>{
    const open=line.querySelector('input.addAlias');if(open)return open.focus();
    const more=el('input','','addAlias');more.placeholder='Meet の表示名';more.setAttribute('aria-label',r.name+' の別名');
    const done=()=>{const v=more.value.trim();if(v&&!r.aliases.includes(v))r.aliases.push(v);drawRows()};
    more.onkeydown=e=>{
      if(e.isComposing||!['Enter','Escape'].includes(e.key))return;
      e.preventDefault();
      if(e.key==='Escape'){e.stopPropagation();more.value=''}  // the dialog stays open
      done();
    };
    more.onblur=done;line.append(more);more.focus();
  },'plain addAliasBtn');
  const del=plainButton('×',()=>{draftRows.splice(draftRows.indexOf(r),1);drawRows()},'del');
  del.title='この人を名簿から外す';del.setAttribute('aria-label',r.name+' を名簿から外す');
  box.append(add,del);return box;
}

// ── Files ──
async function importRoster(f){
  if(!f)return;
  const ticket=++loading;
  try{
    const result=await readRoster(f);
    if(ticket!==loading||!$('editor').open)return;
    if(result.tables)chooseTable(result.tables);else takeRoster(result);
  }catch(err){if(ticket===loading)say(err.message,true)}
}
click('importRoster',()=>$('upload').click());
$('upload').onchange=e=>{const f=e.target.files[0];e.target.value='';importRoster(f)};
// A file dropped anywhere on the editor (elsewhere the browser would open it in place of this page).
$('editor').ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('drop').classList.add('over')}};
$('editor').ondragleave=e=>{if(!$('editor').contains(e.relatedTarget))$('drop').classList.remove('over')};
$('editor').ondrop=e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();$('drop').classList.remove('over');importRoster(e.dataTransfer.files[0])};
// "追加 2名（…）・削除 1名（…）"
function changesText(added,removed){
  const part=(word,people)=>word+' '+people.length+'名'+(people.length?'（'+someNames(people)+'）':'');
  return part('追加',added)+'・'+part('削除',removed);
}
// Into an existing roster (mergeRows in roster.js), or into 「＋ 新規作成」 as a new one.
function takeRoster(result){
  const before=draftRows.map(r=>({...r})),name=$('groupName').value;
  if($('editGroup').value){
    const {rows,added,removed}=mergeRows(draftRows,result.rows);
    showNames(rows,added.map(r=>r.key));
    say('ファイルと比べて：'+changesText(added,removed)+'・そのまま '+(rows.length-added.length)+'名。別名は残しています。「保存して使用」で反映します（閉じれば取り消し）。');
  }else{
    $('groupName').value=freeName(result.name||datedName());
    $('default').checked=!cache.defaultRoster;
    $('delGroup').hidden=true;
    showNames(result.rows);
    say(result.rows.length+'名を読み込みました。「保存して使用」で新しい名簿として登録します。');
  }
  $('importUndo').hidden=false;
  $('importUndo').onclick=()=>{$('groupName').value=name;showNames(before);say()};
}
// A document with several rosters: choose one, seeing what it would change. The largest is chosen at first.
function chooseTable(tables){
  const best=tables.reduce((a,t)=>t.rows.length>a.rows.length?t:a);
  text('tableTitle','名簿に使える表が '+tables.length+'つ見つかりました');
  $('tableList').replaceChildren(...tables.map((t,i)=>{
    const label=el('label'),box=el('input'),words=el('span'),{added,removed}=mergeRows(draftRows,t.rows);
    box.type='radio';box.name='rosterTable';box.value=i;box.checked=t===best;
    words.append(el('b',(t.title||(i+1)+'つ目の表')+'　'+t.rows.length+'名'),
      el('small',$('editGroup').value?'今の名簿と比べて：'+changesText(added,removed):someNames(t.rows)));
    label.append(box,words);return label;
  }));
  $('tableCancel').onclick=()=>askTable(false);
  $('tableTake').onclick=()=>{
    const t=tables[document.querySelector('[name=rosterTable]:checked').value];
    askTable(false);takeRoster({name:t.title,rows:t.rows});
  };
  say();askTable(true);$('tableTake').focus();
}
function askTable(on){$('tablePick').hidden=!on;$('drop').hidden=on}
