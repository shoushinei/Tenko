(()=>{
'use strict';
const all=(q,root=document)=>Array.from(root.querySelectorAll(q));
const visible=e=>!!e?.getClientRects().length && !e.closest('[hidden],[aria-hidden="true"]') && getComputedStyle(e).visibility!=='hidden';
const label=e=>['aria-label','data-tooltip','title','data-tooltip-text'].map(k=>e.getAttribute(k)||'').join(' ').trim();
const endControl=/(?:leave (?:the )?(?:call|meeting)|hang up|end call|(?:通話|会議|ミーティング)(?:から|を)?(?:退出|退場|終了|切断|抜ける)|^退出(?:\s|$)|通話を切る)/i;
const peopleControl=/^(?:show (?:everyone|people|all participants|participants)|people|participants|everyone|全員を表示|参加者を表示|ユーザーを表示|参加者|ユーザー|全員)(?:$|[\s（(,:、\d]|を表示)/i;
// Newer Meet layouts put an avatar stack with a count (e.g. "12") at the top right; its label varies.
const peopleLoose=/(?:参加者|ユーザー|全員|people|participants|everyone)/i;
const notPeople=/(?:追加|招待|削除|ミュート|固定|共有|add |invite|remove|mute|pin |share)/i;
// Material icon ligatures (keep_outline, frame_person, mic_off …) render as text inside tiles.
const iconSel='i,svg,[class*="material-icons"],[class*="material-symbols"],[class*="google-symbols"],[class*="google-material"],[data-icon-name]';
const iconWord=/^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;
const endedLabel=/^rejoin\b|^return to home screen|^もう一度参加|^再参加|^ホーム画面に戻る|^再度参加/i;
const idSel='[data-participant-id],[data-requested-participant-id]';
// Texts that describe a control instead of a person: tooltips (Meet puts them next to the button, not inside
// it, e.g. 「新しいウィンドウで開く」 on a shared screen) and the labels of the tile's own icon buttons.
const tipSel='[role="tooltip"],[popover]';
function controlLabels(el){
  const out=new Set();
  for(const b of el.querySelectorAll('button,[role="button"]')){
    if(!b.querySelector(iconSel))continue;
    for(const k of ['aria-label','data-tooltip','title','data-tooltip-text']){const v=trimName(b.getAttribute(k));if(v)out.add(v)}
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
  return v && v.length<=110 && !/[\r\n]/.test(v) && !iconWord.test(v) &&
    !/^(?:他\s*[0-9０-９]+\s*人|and [0-9]+ (?:more|others?)|[0-9]+ (?:more|others?)|\+[0-9]+)$/i.test(v) &&
    !/^(?:ズームイン|ズームアウト|拡大|縮小|全画面(?:表示)?(?:を終了)?|フルスクリーン|画面に合わせる|元のサイズ|固定を解除|固定する|ピン留め|レイアウトを変更|表示を切り替え|字幕|発表中|プレゼンテーション(?:中)?|zoom in|zoom out|reset zoom|full ?screen|exit full ?screen|fit to (?:screen|frame)|change layout|presenting|captions|(?:新しい|別の)(?:ウィンドウ|ウインドウ|タブ)(?:で|に)(?:開く|表示)|ピクチャー?[\s・-]*イン[\s・-]*ピクチャー?(?:で開く)?|open (?:in )?(?:a )?new (?:window|tab)|pop ?out|picture[- ]in[- ]picture)$/i.test(v) &&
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
  const figures=[button?.innerText,labelSafe(button),button?.parentElement?.querySelector('.uGOf1d,.rua5Nb')?.textContent,
    document.querySelector('.uGOf1d,.rua5Nb')?.textContent];
  for(const text of figures){
    const n=Number(text?.match(/(?:^|[^\d])(\d{1,4})(?!\d)/)?.[1]);
    if(n>0){expected=n;break}
  }
  const full=!!rowCount && rowCount===list.length && rows.length<=rowCount && (!expected||rowCount===expected)
    && !all('input[type="search"],input[aria-label*="検索"],input[aria-label*="search" i]').some(e=>visible(e)&&e.value);
  return {rows:list,expected,panel,full};
}
function labelSafe(e){return e?label(e):''}
let host,bar,chip,closer,menu,active=false,started=0,last=0,lost=0,attempted=false,code='',pending=false,lastStamp='',checking=false,leaving=0;
// After the extension is reloaded or updated, this copy of the script stays in open Meet tabs but can no
// longer reach the extension: chrome.runtime.sendMessage then throws ("Extension context invalidated")
// instead of returning a rejected promise. Every call goes through send(), which retires this copy.
let dead=false;
function send(m){
  if(!dead){
    try{if(chrome.runtime?.id)return chrome.runtime.sendMessage(m)}catch{}
    retire();
  }
  return Promise.reject(Error('Tenko was reloaded'));
}
// Small status chip: top centre by default (Meet's header band is empty there). Always folded and faint
// ("● 19/20名"); the details show only while the mouse is on it. Can be dragged anywhere (position is kept).
// It can be closed with × : for this meeting, from now on (chipHidden, also in the notebook's 設定), or together
// with the recording. hidden is null until the saved choice is known, so a hidden chip never flashes up.
let place=null,detail='',short='',hidden=null,closed=false,forced=false,okNow=true,quit='',farewell=0;
const CHIP='button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:6px;max-width:min(560px,80vw);'+
  'height:28px;padding:0 12px;border-radius:14px;font:600 12px/28px system-ui,sans-serif;color:#fff;cursor:pointer;'+
  'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 1px 6px #0004;border:1px solid #ffffff40;'+
  'touch-action:none;user-select:none;opacity:.95;transition:opacity .2s}'+
  '.bar{position:relative;display:flex;align-items:center}'+
  '.bar.fold .chip{opacity:.45;padding:0 10px;box-shadow:none}.bar.fold.warn .chip{opacity:.8}.bar.drag .chip{cursor:grabbing}'+
  'button:focus-visible{outline:2px solid #fff;outline-offset:-3px}'+
  '.close{width:28px;padding:0;justify-content:center;margin-left:4px;font-size:15px;flex:none;background:#3c4043}.bar.fold .close{display:none}'+
  '.menu{position:absolute;top:34px;right:0;width:270px;padding:6px;border-radius:12px;background:#fff;box-shadow:0 4px 18px #0006;font:13px/1.5 system-ui,sans-serif}'+
  '.menu[hidden]{display:none}.menu.up{top:auto;bottom:34px}.menu.left{right:auto;left:0}'+
  '.menu button{display:block;width:100%;height:auto;max-width:none;padding:8px 10px;border:0;border-radius:8px;box-shadow:none;color:#1f2a27;font:600 13px/1.5 system-ui,sans-serif;white-space:normal}'+
  '.menu button:hover{background:#eef3f1}.menu button:focus-visible{outline-color:#086553}.menu button.stop{color:#a4321f}'+
  '.menu small{display:block;font-weight:400;font-size:11.5px;color:#5c6b66}';
function applyPlace(){
  if(!host)return;
  if(place){
    const w=host.offsetWidth||80,h=host.offsetHeight||28;
    const x=Math.min(Math.max(0,place.x*innerWidth),innerWidth-w),y=Math.min(Math.max(0,place.y*innerHeight),innerHeight-h);
    Object.assign(host.style,{left:x+'px',top:y+'px',transform:'none'});
  }else Object.assign(host.style,{left:'50%',top:'14px',transform:'translateX(-50%)'});
}
function paint(){
  if(!chip)return;
  const open=bar.matches(':hover')||bar.classList.contains('drag')||!menu.hidden;
  bar.classList.toggle('fold',!open);
  const v=open?detail:short;
  if(chip.textContent!==v)chip.textContent=v;
  applyPlace();
}
function makeChip(){
  host=document.createElement('div');
  host.id='tenko-status';
  host.style.cssText='position:fixed;z-index:2147483600;width:max-content';
  const shadow=host.attachShadow({mode:'closed'});
  const css=document.createElement('style');css.textContent=CHIP;
  bar=document.createElement('div');bar.className='bar';
  chip=document.createElement('button');chip.className='chip';
  chip.title='Tenko：クリックで記録中の一覧を開く ・ ドラッグで移動 ・ ダブルクリックで既定の位置に戻す';
  let down=null,moved=false;
  chip.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    const r=host.getBoundingClientRect();
    down={x:e.clientX,y:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top};moved=false;
    chip.setPointerCapture(e.pointerId);
  });
  chip.addEventListener('pointermove',e=>{
    if(!down)return;
    if(!moved && Math.hypot(e.clientX-down.x,e.clientY-down.y)<5)return;
    moved=true;bar.classList.add('drag');menu.hidden=true;
    place={x:(e.clientX-down.dx)/innerWidth,y:(e.clientY-down.dy)/innerHeight};applyPlace();
  });
  chip.addEventListener('pointerup',()=>{
    if(!down)return;
    down=null;bar.classList.remove('drag');
    if(moved){
      // Store where the chip actually ended up (already clamped to the window), not the raw pointer offset.
      const r=host.getBoundingClientRect();
      place={x:Math.min(1,Math.max(0,r.left/innerWidth)),y:Math.min(1,Math.max(0,r.top/innerHeight))};
      send({type:'pos',place}).catch(()=>{});
    }
    else send({type:'open'}).catch(()=>{});
  });
  chip.addEventListener('dblclick',()=>{place=null;applyPlace();send({type:'pos',place:null}).catch(()=>{})});
  bar.addEventListener('mouseenter',paint);bar.addEventListener('mouseleave',paint);
  closer=document.createElement('button');closer.className='close';closer.textContent='×';
  closer.title='閉じる';closer.setAttribute('aria-label','Tenko の表示を閉じる');
  menu=document.createElement('div');menu.className='menu';menu.hidden=true;
  closer.addEventListener('click',()=>{
    // Nothing to choose from once this copy has stopped: just take the message away.
    if(dead||!active)return hideChip();
    if(menu.hidden)fillMenu();else menu.hidden=true;
    paint();
  });
  bar.append(chip,closer,menu);
  shadow.append(css,bar);document.documentElement.append(host);
  applyPlace();
}
function hideChip(){forced=false;closed=true;clearTimeout(farewell);host?.remove()}
function fillMenu(){
  const item=(title,sub,fn,cls)=>{
    const b=document.createElement('button'),s=document.createElement('small');
    b.textContent=title;s.textContent=sub;b.append(s);if(cls)b.className=cls;
    b.addEventListener('click',()=>fn(b,s));return b;
  };
  let sure=false;
  menu.replaceChildren(
    item('この会議では表示しない','記録は続けます。次の会議ではまた表示します',hideChip),
    item('今後も表示しない','記録は続けます。出欠ノートの「設定」で戻せます',()=>{hidden=true;hideChip();send({type:'chip',hidden:true}).catch(()=>{})}),
    item('この会議の記録を終了する','ここまでの記録は保存します',(b,s)=>{
      if(sure)return quitCall();
      sure=true;b.firstChild.data='もう一度押すと、記録を終了します';s.textContent='この会議では再開できません（入り直すと新しく記録します）';
    },'stop'));
  const r=host.getBoundingClientRect();
  menu.classList.toggle('up',r.top>innerHeight/2);menu.classList.toggle('left',r.left+r.width/2<innerWidth/2);
  menu.hidden=false;
}
document.addEventListener('pointerdown',e=>{if(menu&&!menu.hidden&&e.target!==host){menu.hidden=true;paint()}},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu&&!menu.hidden){menu.hidden=true;paint()}},true);
// The user ended the recording of this call. Nothing more is recorded until the call is left (see scan).
function quitCall(){
  if(!active)return;
  quit=code;active=false;lost=0;last=0;attempted=false;leaving=0;lastStamp='';menu.hidden=true;
  send({type:'quit',code:quit}).catch(()=>{});
  forced=true;status('■ 記録を終了しました ・ ここまでの記録は出欠ノートにあります',true,'■ 記録を終了しました');
  farewell=setTimeout(()=>{if(!active&&!dead)hideChip()},5000);
}
addEventListener('resize',applyPlace);
function status(str,ok,brief=str){
  detail=str;short=brief;okNow=ok;
  showChip();
}
function showChip(){
  if(!forced&&(hidden!==false||closed)){host?.remove();return}
  if(!detail)return;
  if(!host?.isConnected)makeChip();
  bar.classList.toggle('warn',!okNow);
  chip.style.background=okNow?'#086553':'#9a4a0a';
  paint();
}
// The saved choice comes with every answer to a sample, so a change in the notebook's 設定 shows within
// seconds. Switching it on again also brings back a chip closed for this meeting.
function setHidden(v){
  v=!!v;if(v===hidden)return;
  if(hidden&&!v)closed=false;
  hidden=v;showChip();
}
function stop(type){
  if(!active)return;
  const now=Date.now();
  const at=leaving && now-leaving<3500?leaving:lost||now;
  active=false;lost=0;last=0;attempted=false;leaving=0;lastStamp='';
  host?.remove();closed=false;detail='';
  send({type,at}).catch(()=>{});
}
// Stop everything in this old copy and say why; Chrome does not put the new version into open tabs.
function retire(){
  if(dead)return;
  dead=true;active=false;
  clearInterval(ticker);clearTimeout(schedule.wait);watcher.disconnect();clearTimeout(farewell);
  // Recording has stopped, so this is shown even when the chip is hidden (× takes it away).
  if(quit)return;
  forced=true;
  status('⚠ Tenko が更新されました ・ このタブを再読み込みすると記録を再開します',false,'⚠ 要再読み込み');
}
function getCode(){return location.pathname.match(/[a-z]{3}-[a-z]{4}-[a-z]{3}/i)?.[0]||location.pathname.slice(1)||'Meet'}
function scan(){
  if(dead || !document.body)return;
  if(!chrome.runtime?.id)return retire();
  const now=Date.now();
  const buttons=all('button,[role="button"]').filter(b=>b.hasAttribute('aria-label')||b.hasAttribute('data-tooltip')||b.hasAttribute('title')||b.hasAttribute('data-tooltip-text'));
  const find=re=>buttons.find(b=>re.test(label(b))&&visible(b));
  const hang=find(endControl)||all('button i, [role="button"] i').find(e=>e.textContent.trim()==='call_end'&&visible(e))?.closest('button,[role="button"]');
  const outside=b=>!b.closest('[role="listitem"],[role="dialog"],[data-participant-id]') && visible(b);
  const people=buttons.find(b=>peopleControl.test(label(b)) && outside(b)) ||
    buttons.find(b=>{const l=label(b);return peopleLoose.test(l) && !notPeople.test(l) && /\d/.test(l+' '+(b.innerText||'')) && outside(b)});
  const ended=find(endedLabel)||all('h1,h2,[role="heading"]').some(h=>visible(h)&&/退出しました|通話が終了しました|会議が終了しました|you('ve| have)? left|meeting (?:has )?ended|通話から退出しました/i.test(h.innerText));
  const inCall=hang || (people && find(/(?:turn (?:on|off) (?:your )?microphone|マイクを|マイクのオン)/i) && document.querySelector(idSel));
  if(active && getCode()!==code)stop('leave');
  const moved=quit && getCode()!==quit;
  if(ended || !inCall || moved){
    if(active||quit){
      lost||=now;
      if(ended || moved || (leaving && now-leaving<7000 && now-lost>=850) || now-lost>14000){
        if(quit){quit='';lost=0;leaving=0;send({type:'resume'}).catch(()=>{})}
        else stop('leave');
      }
    }
    return;
  }
  lost=0;
  if(quit)return;
  if(!active){
    active=true;started=now;code=getCode();
    closed=false;forced=false;clearTimeout(farewell);
    send({type:'pos'}).then(r=>{if(r?.place)place=r.place;setHidden(r?.hidden);applyPlace()}).catch(()=>setHidden(false));
    status('● Tenko　参加者を確認中…',true,'● Tenko');
  }
  if(now-last<550||pending)return;
  last=now;
  const data=readPeople(people);
  if(data.panel)attempted=true;
  if(!attempted && now-started>900 && people && !people.disabled && !all('[role="dialog"]').some(visible)){
    attempted=true;
    if(!['aria-pressed','aria-expanded','aria-selected'].some(a=>people.getAttribute(a)==='true'))people.click();
  }
  const stamp=JSON.stringify(data);
  if(stamp===lastStamp && now-checking<3000)return;
  checking=now;lastStamp=stamp;
  const title=document.title.replace(/^Meet\s*[-–]\s*|\s*[-–]\s*Google Meet$/gi,'').trim()||code;
  pending=true;
  send({...data,type:'sample',code,title,started}).then(r=>{
    if(!active)return;
    if(!r?.id)throw Error();
    setHidden(r.hidden);
    // The dashboard counts screen ∪ network, so the chip is fine when either side sees everyone.
    const n=data.rows.length,net=r.net??0,best=Math.max(n,net);
    const ok=data.full||(net>0&&(!data.expected||net>=data.expected));
    const count=best+(data.expected?'/'+data.expected:'')+'名';
    const detail='通信 '+(r.net==null?'未受信':net+'名')+' ・ 画面 '+n+'名';
    status(best?'● 記録中　'+count+'（'+detail+'）'+(ok?'':' ・ 参加者欄を開くと全員を確認できます'):
      '⚠ 取得 0名 ・ 参加者欄を開いてください（'+detail+'）',ok,(ok?'● ':'⚠ ')+count);
  }).catch(()=>{if(active&&!dead)status('⚠ 保存エラー ・ 履歴を確認',false,'⚠ エラー')}).finally(()=>pending=false);
}
function schedule(){
  if(schedule.wait||dead)return;
  schedule.wait=setTimeout(()=>{schedule.wait=0;scan()},350);
}
document.addEventListener('click',e=>{
  const b=e.target.closest?.('button,[role="button"]');
  if(active && b && (endControl.test(label(b)) || b.innerText?.trim()==='call_end'))leaving=Date.now();
  schedule();
},true);
window.addEventListener('pagehide',()=>stop('hide'));
window.addEventListener('pageshow',schedule);
const watcher=new MutationObserver(schedule);
watcher.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-label','data-participant-id']});
const ticker=setInterval(scan,1050);scan();
})();
