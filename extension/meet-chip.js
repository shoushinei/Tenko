'use strict';
// The small status display on the Meet screen: top centre by default (Meet's header band is empty there). Always
// folded and faint ("● 19/20名"); the details show only while the mouse is on it. Can be dragged anywhere (position
// is kept). It can be closed with × : for this meeting, from now on (chipHidden, also in the notebook's 設定), or
// together with the recording.
// send: a message to the worker. recording(): whether a call is being recorded. quit(): the user ends the recording.
const MeetChip=({send,recording,quit})=>{
let host,bar,chip,menu;
let place=null;                          // {x,y} as parts of the window, or null for the usual place
let detail='',short='',fine=true;        // what it says, open and folded
let hidden=null;                         // the saved choice; null until it is known, so a hidden chip never flashes up
let closed=false,forced=false;           // closed for this meeting; shown even when hidden (the recording stopped)
let farewell=0;
const css='button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:6px;max-width:min(560px,80vw);'+
  'height:28px;padding:0 12px;border-radius:14px;font:600 12px/28px system-ui,sans-serif;color:#fff;cursor:pointer;'+
  'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 1px 6px #0004;border:1px solid #ffffff40;'+
  'touch-action:none;user-select:none;opacity:.95;transition:opacity .2s}'+
  '.bar{position:relative;display:flex;align-items:center}'+
  '.bar.fold .chip{opacity:.45;padding:0 10px;box-shadow:none}.bar.fold.warn .chip{opacity:.8}.bar.drag .chip{cursor:grabbing}'+
  'button:focus-visible{outline:2px solid #fff;outline-offset:-3px}'+
  '.close{width:28px;padding:0;justify-content:center;margin-left:4px;font-size:15px;flex:none;background:#3c4043}.bar.fold .close{display:none}'+
  '.menu{position:absolute;top:34px;right:0;width:270px;padding:6px;border-radius:12px;background:#fff;box-shadow:0 4px 18px #0006;font:13px/1.5 system-ui,sans-serif}'+
  '.menu[hidden]{display:none}.menu.up{top:auto;bottom:34px}.menu.left{right:auto;left:0}'+
  '.menu button{display:block;width:100%;height:auto;max-width:none;padding:8px 10px;border:0;border-radius:8px;box-shadow:none;color:#1e1b3a;font:600 13px/1.5 system-ui,sans-serif;white-space:normal}'+
  '.menu button:hover{background:#f1f0f8}.menu button:focus-visible{outline-color:#3c3489}.menu button.stop{color:#a01c14}'+
  '.menu small{display:block;font-weight:400;font-size:11.5px;color:#55526f}';
const tell=m=>send(m).catch(()=>{});
const make=(tag,cls,words)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(words)e.textContent=words;return e};
const within=(v,max)=>Math.min(Math.max(0,v),max);

function applyPlace(){
  if(!host)return;
  if(place){
    const w=host.offsetWidth||80,h=host.offsetHeight||28;
    const x=within(place.x*innerWidth,innerWidth-w),y=within(place.y*innerHeight,innerHeight-h);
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
function build(){
  host=make('div');
  host.id='tenko-status';
  host.style.cssText='position:fixed;z-index:2147483600;width:max-content';
  bar=make('div','bar');
  chip=make('button','chip');
  chip.title='Tenko：クリックで記録中の一覧を開く ・ ドラッグで移動 ・ ダブルクリックで既定の位置に戻す';
  makeDraggable();
  const closer=make('button','close','×');
  closer.title='閉じる';closer.setAttribute('aria-label','Tenko の表示を閉じる');
  menu=make('div','menu');menu.hidden=true;
  closer.addEventListener('click',()=>{
    // Nothing to choose from once the recording has stopped: just take the message away.
    if(!recording())return hide();
    if(menu.hidden)openMenu();else menu.hidden=true;
    paint();
  });
  bar.addEventListener('mouseenter',paint);bar.addEventListener('mouseleave',paint);
  bar.append(chip,closer,menu);
  host.attachShadow({mode:'closed'}).append(make('style','',css),bar);
  document.documentElement.append(host);
  applyPlace();
}
function makeDraggable(){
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
    if(!moved)return tell({type:'open'});
    // Store where the chip actually ended up (already clamped to the window), not the raw pointer offset.
    const r=host.getBoundingClientRect();
    place={x:within(r.left/innerWidth,1),y:within(r.top/innerHeight,1)};
    tell({type:'pos',place});
  });
  chip.addEventListener('dblclick',()=>{place=null;applyPlace();tell({type:'pos',place:null})});
}
function openMenu(){
  const item=(title,sub,fn,cls)=>{
    const b=make('button',cls,title),s=make('small','',sub);
    b.append(s);b.addEventListener('click',()=>fn(b,s));return b;
  };
  let sure=false;
  menu.replaceChildren(
    item('この会議では表示しない','記録は続けます。次の会議ではまた表示します',hide),
    item('今後も表示しない','記録は続けます。出欠ノートの「設定」で戻せます',()=>{hidden=true;hide();tell({type:'chip',hidden:true})}),
    item('この会議の記録を終了する','ここまでの記録は保存します',(b,s)=>{
      if(sure)return quit();
      sure=true;b.firstChild.data='もう一度押すと、記録を終了します';s.textContent='この会議では再開できません（入り直すと新しく記録します）';
    },'stop'));
  const r=host.getBoundingClientRect();
  menu.classList.toggle('up',r.top>innerHeight/2);menu.classList.toggle('left',r.left+r.width/2<innerWidth/2);
  menu.hidden=false;
}
function closeMenu(){if(menu&&!menu.hidden){menu.hidden=true;paint()}}
document.addEventListener('pointerdown',e=>{if(e.target!==host)closeMenu()},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()},true);
addEventListener('resize',applyPlace);

function show(){
  if(!forced&&(hidden!==false||closed)){host?.remove();return}
  if(!detail)return;
  if(!host?.isConnected)build();
  bar.classList.toggle('warn',!fine);
  chip.style.background=fine?'#3c3489':'#9a4a0a';
  paint();
}
function hide(){forced=false;closed=true;clearTimeout(farewell);host?.remove()}
function status(words,ok,brief=words){detail=words;short=brief;fine=ok;show()}
return {
  status,
  // A call begins: shown again, also when it was closed in the call before.
  begin(){closed=false;forced=false;clearTimeout(farewell)},
  // The call is over: nothing left to say.
  end(){host?.remove();closed=false;detail=''},
  // Said even when the chip is hidden, because the recording has stopped (× takes it away). ms: goes by itself.
  announce(words,ok,brief,ms){
    clearTimeout(farewell);forced=true;
    if(menu)menu.hidden=true;
    status(words,ok,brief);
    if(ms)farewell=setTimeout(hide,ms);
  },
  silence(){clearTimeout(farewell)},
  setPlace(p){if(p)place=p;applyPlace()},
  // The saved choice comes with every answer to a sample, so a change in the notebook's 設定 shows within
  // seconds. Switching it on again also brings back a chip closed for this meeting.
  setHidden(v){
    v=!!v;if(v===hidden)return;
    if(hidden&&!v)closed=false;
    hidden=v;show();
  },
};
};
// How many people are recorded. screen, net: people seen on the screen and in the network messages (net null:
// none received). expected: Meet's own number, if known. ok: everyone is seen.
MeetChip.words=(screen,net,expected,ok)=>{
  const best=Math.max(screen,net??0),count=best+(expected?'/'+expected:'')+'名';
  const detail='通信 '+(net==null?'未受信':net+'名')+' ・ 画面 '+screen+'名';
  return {
    detail:best?'● 記録中　'+count+'（'+detail+'）'+(ok?'':' ・ 参加者欄を開くと全員を確認できます'):'⚠ 取得 0名 ・ 参加者欄を開いてください（'+detail+'）',
    short:(ok?'● ':'⚠ ')+count,
  };
};
