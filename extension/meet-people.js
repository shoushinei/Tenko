// Who is on the Meet screen: reads names from the participant list and the video tiles.
const MeetPeople=(()=>{
'use strict';
const all=(q,root=document)=>Array.from(root.querySelectorAll(q));
const visible=e=>!!e?.getClientRects().length && !e.closest('[hidden],[aria-hidden="true"]') && getComputedStyle(e).visibility!=='hidden';
// Where Meet writes what a button does.
const labelKeys=['aria-label','data-tooltip','title','data-tooltip-text'];
const label=e=>labelKeys.map(k=>e.getAttribute(k)||'').join(' ').trim();
// Icons inside tiles: their ligatures (see iconWord) must not be read as text.
const iconSel='i,svg,[class*="material-icons"],[class*="material-symbols"],[class*="google-symbols"],[class*="google-material"],[data-icon-name]';
const idSel='[data-participant-id],[data-requested-participant-id]';
// Texts that describe a control instead of a person: tooltips (Meet puts them next to the button, not inside
// it, e.g. 「新しいウィンドウで開く」 on a shared screen) and the labels of the tile's own icon buttons.
const tipSel='[role="tooltip"],[popover]';
function controlLabels(el){
  const out=new Set();
  for(const b of el.querySelectorAll('button,[role="button"]')){
    if(!b.querySelector(iconSel))continue;
    for(const k of labelKeys){const v=trimName(b.getAttribute(k));if(v)out.add(v)}
  }
  return out;
}
const overflowTile=/(?:^|\n)\s*(?:他\s*[0-9０-９]+\s*人|(?:and\s+)?[0-9]+\s+(?:more|others?))\s*(?:\n|$)/i;
const panelSel='[role="listitem"],[role="treeitem"],[data-participant-id][role="button"]';
const userPanel='[aria-label*="Participants" i],[aria-label="People" i],[aria-label*="参加者"],[aria-label*="ユーザー"],[aria-label*="In call" i],[aria-label*="通話中"],[aria-label*="Contributors" i],.GvcuGe';
const displaySel=['[data-participant-name]','[data-self-name]','[data-display-name]','.zWGUib','.dwSJ2e','.XEazBc','[jsname="xvfV4b"]','.KcIKyf','.notranslate','[dir="auto"]'];
const trimName=v=>String(v||'').replace(/[\u200b\u200e\u200f\ufeff]/g,'').trim()
  .replace(/\s*[（(](?:you|自分|あなた|主催者|meeting host)[）)]\s*$/i,'').trim();
function valid(v){
  return v && v.length<=110 && !/[\r\n]/.test(v) && !iconWord.test(v) && !uiText.test(v) &&
    !/^(?:他\s*[0-9０-９]+\s*人|and [0-9]+ (?:more|others?)|[0-9]+ (?:more|others?)|\+[0-9]+)$/i.test(v) &&
    !/^(?:true|false|null|undefined|参加者|ユーザー|会議の主催者|主催者|ゲスト|ミュート|あなたの画面|画面共有|その他のオプション|会議の詳細|会議ツール|everyone|more_vert|people|mic_off|mic|person|guest|host|meeting host|in call|more options|presentation|presentation screen|pin|unpin|videocam_off|音声|[0-9]+ 人|[0-9]+)$/i.test(v);
}
// A tile's own text without its buttons (a shared screen's tile has 「ズームイン」 etc.).
function textWithoutButtons(el,isRow){
  const text=el.innerText||'';
  const cut='button,[role="button"],'+tipSel;
  if(isRow||!el.querySelector(cut))return text;
  // Cut each button's text out (it may share a line with other inline text) and break the line there.
  const parts=Array.from(el.querySelectorAll(cut)).flatMap(b=>(b.innerText||'').split('\n').map(v=>v.trim())).filter(Boolean);
  return parts.reduce((t,v)=>t.split(v).join('\n'),text);
}
// Text of an element without the icon glyphs nested in it.
function textOf(x){
  if(x.matches(iconSel))return '';
  if(!x.querySelector(iconSel))return x.innerText||x.textContent||'';
  const copy=x.cloneNode(true);
  for(const icon of copy.querySelectorAll(iconSel))icon.remove();
  return copy.textContent||'';
}
function nameOf(el,isRow){
  // Panel rows carry "<name> <participant id>" in data-sort-key.
  const keyed=el.matches('[data-sort-key]')?el:el.querySelector('[data-sort-key]');
  if(keyed){
    const pid=keyed.dataset.participantId||el.dataset.participantId||'';
    const v=trimName((pid?keyed.dataset.sortKey.replace(pid,''):keyed.dataset.sortKey).replace(/\s+/g,' '));
    if(valid(v))return v;
  }
  const controls=isRow?new Set():controlLabels(el);
  for(const q of displaySel){
    const found=el.matches(q)?[el]:Array.from(el.querySelectorAll(q));
    for(const x of found){
      if(x.closest(iconSel))continue;
      // Tiles: only a name that is on screen. A reused tile can keep a hidden label of someone else.
      if(!isRow&&x!==el&&!visible(x))continue;
      // Tiles: a label inside one of the tile's own buttons (ズームイン, pin, more options …) is not a name.
      const control=x.closest('button,[role="button"]');
      if(!isRow&&control&&control!==el&&el.contains(control))continue;
      const tip=x.closest(tipSel);
      if(!isRow&&tip&&tip!==el&&el.contains(tip))continue;
      const v=trimName(x.dataset.participantName||x.dataset.selfName||x.dataset.displayName||textOf(x));
      if(valid(v)&&!controls.has(v))return v;
    }
  }
  const pic=el.querySelector('img[alt]');
  const alt=trimName(pic?.alt.replace(/(?:'s profile (?:picture|photo)|さんのプロフィール写真|のプロフィール写真)$/i,''));
  if(valid(alt)&& !/profile|avatar|プロフィール|アバター|^photo$/i.test(alt))return alt;
  const aria=trimName(el.getAttribute('aria-label'));
  if(valid(aria) && !/(?:ミュート|固定|mute|options|pin |participants|参加者|動画|video|その他|操作)/i.test(aria))
    return trimName(aria.split(/[,、]\s*(?:microphone|カメラ|マイク|meeting host|主催者|you|あなた)/i)[0]);
  if (isRow || el.matches(idSel)) {
    const lines=textWithoutButtons(el,isRow).split('\n').map(trimName);
    return lines.find(x=>valid(x)&&!controls.has(x)&& !/(?:Google Meet|を固定|その他の操作|_off$|^more_|^keyboard_|^keep_|^push_pin|^radio_button|^volume_|^present_to_all|^映像を|ミュート解除)/i.test(x))||'';
  }
  return '';
}
function readPeople(button) {
  const byId=new Map(), byName=new Map();
  const rows=all(panelSel).filter(el=>visible(el) &&
    (el.matches(idSel)||el.querySelector(idSel)||el.closest(userPanel)||el.querySelector('.zWGUib,[data-participant-name]')) &&
    !el.closest('[role="dialog"],[aria-label*="招待済み"],[aria-label*="まだ参加"],[aria-label*="waiting" i],[aria-label*="not in" i],[aria-label*="invited" i],[aria-label*="チャット"],[aria-label*="messages" i]'));
  const panel=rows.length>0||!!document.querySelector('.GvcuGe .zWGUib');
  let rowCount=0;
  const add=(el,isRow)=>{
    if(!visible(el)||el.closest('[data-is-presentation="true"],[data-presentation-id]'))return;
    // The "他 16 人 / 16 others" tile carries one hidden participant's ID but shows nobody's name.
    if(!isRow&&overflowTile.test(el.innerText||''))return;
    const ident=el.matches(idSel)?el:el.querySelector(idSel)||el.closest(idSel);
    const id=ident?.dataset.participantId||ident?.dataset.requestedParticipantId;
    const name=nameOf(el,isRow);
    if(!name || /(?:\(presentation\)|（画面共有）|さんのプレゼンテーション|^your presentation$)/i.test(name))return;
    const names=byName.get(name)||[];
    let row=id && byId.get('id:'+id);
    if(!row && !isRow && names.length===1 && (names[0].panel||!id))row=names[0];
    if(row){
      if(id && row.id.startsWith('name:')){
        byId.delete(row.id);row.id='id:'+id;byId.set(row.id,row);
      }
      return;
    }
    row={name,id:id?'id:'+id:'name:'+name+':'+names.length,panel:isRow};
    if(isRow)rowCount++;
    names.push(row);byName.set(name,names);byId.set(row.id,row);
  };
  for(const r of rows)add(r,true);
  for(const el of all(idSel+', [data-self-name], .GvcuGe .zWGUib')){
    if(rows.some(r=>r.contains(el)) || el.parentElement?.closest(idSel))continue;
    if(el.matches(idSel)&&el.querySelector('[role="listitem"]'))continue;
    add(el,el.matches('.GvcuGe .zWGUib'));
  }
  const list=[...byId.values()];
  let expected=null;
  const figures=[button?.innerText,button?label(button):'',button?.parentElement?.querySelector('.uGOf1d,.rua5Nb')?.textContent,
    document.querySelector('.uGOf1d,.rua5Nb')?.textContent];
  for(const text of figures){
    const n=Number(text?.match(/(?:^|[^\d])(\d{1,4})(?!\d)/)?.[1]);
    if(n>0){expected=n;break}
  }
  const full=!!rowCount && rowCount===list.length && rows.length<=rowCount && (!expected||rowCount===expected)
    && !all('input[type="search"],input[aria-label*="検索"],input[aria-label*="search" i]').some(e=>visible(e)&&e.value);
  return {rows:list,expected,panel,full};
}
return {read:readPeople,all,visible,label,labelKeys,idSel};
})();
