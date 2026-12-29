'use strict';
// Loaded first in the notebook. Does nothing there, except in the frame of a clip (tour-stage.js opens
// index.html?demo): then this is the real notebook with made-up people, and the steps of tour-data.js are carried
// out in it. Nothing the user has stored is read or changed: the frame is sandboxed, and `chrome` is a stand-in.
window.tourDemo=self!==top&&new URLSearchParams(location.search).has('demo');
if(window.tourDemo)(()=>{
const minute=6e4,start=new Date().setHours(9,0,0,0),end=start+14*minute;
const roster=[['青木 真央','アオキ マオ'],['石井 健太','イシイ ケンタ'],['上田 陽介','ウエダ ヨウスケ'],['遠藤 千夏','エンドウ チナツ'],['大野 拓海','オオノ タクミ'],['加藤 由美','カトウ ユミ'],['木村 航','キムラ ワタル'],['小林 彩','コバヤシ アヤ'],['斎藤 涼','サイトウ リョウ'],['鈴木 大和','スズキ ヤマト'],['高橋 美月','タカハシ ミヅキ'],['田中 翔','タナカ ショウ'],['千葉 悠斗','チバ ユウト'],['中島 萌','ナカジマ モエ'],['野村 美咲','ノムラ ミサキ'],['橋本 颯太','ハシモト ソウタ'],['林 結衣','ハヤシ ユイ'],['松本 楓','マツモト カエデ'],['山本 葵','ヤマモト アオイ'],['CHEN WEI MING','チェン ウェイミン'],['NGUYEN THI HOA','グエン ティ ホア']];
const away=['加藤 由美','千葉 悠斗','林 結衣'];
const inMeet={'石井 健太':'石井健太郎','高橋 美月':'髙橋美月','野村 美咲':'野村美咲（営業）','NGUYEN THI HOA':'Hoa Nguyen Thi','CHEN WEI MING':'CHEN WEI MING'};
const people=[...roster.map(r=>r[0]).filter(n=>!away.includes(n)).map(n=>inMeet[n]||n.replace(' ','')),'iPad','佐野光'];
const colours=['#6a60c0','#2f7d6b','#b0632a','#3f6fb5','#a0457a','#7a6a2e','#4b5a86','#8a4a3a'];
const rosterFile='# 朝礼メンバー\n\n| 氏名 | カナ |\n| --- | --- |\n'+roster.map(r=>`| ${r[0]} | ${r[1]} |`).join('\n')+'\n';

// ── What is stored when a clip starts ──
const withRosterStored=()=>({defaultRoster:'r',groups:{r:{id:'r',name:'朝礼メンバー',rows:roster.map(([name,kana],i)=>({key:'r'+i,name,kana,num:'',dept:'',aliases:[]}))}}});
const theMeeting=()=>({'meet:demo':{id:'demo',code:'abc-defg-hij',title:'朝礼',start,last:end,end,reason:'退出',full:true,gap:false,peak:people.length,roster:'r',
  people:people.map((name,i)=>({key:'p'+i,ids:['id:'+i],name,visible:false,spans:[{start,end,closed:true}]}))}});
const beginnings={empty:()=>({}),call:withRosterStored,meeting:()=>({...withRosterStored(),...theMeeting()})};

// ── Stand-ins ──
let stored={};
const listeners=[];
const changed=changes=>listeners.forEach(f=>f(changes,'local'));
const local={
  get:async()=>structuredClone(stored),
  set:async values=>{
    const changes={};
    for(const [k,v] of Object.entries(values)){changes[k]={oldValue:stored[k],newValue:v};stored[k]=structuredClone(v)}
    changed(changes);
  },
  remove:async keys=>{for(const k of [keys].flat()){delete stored[k];changed({[k]:{}})}},
};
window.chrome={storage:{local,onChanged:{addListener:f=>listeners.push(f)}},runtime:{sendMessage:async()=>({})}};
// 「コピー」 in a clip must leave the reader's clipboard alone.
Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{}}});
// The keyboard stays with the reader's page: nothing here takes it, also not a dialog that opens.
HTMLElement.prototype.focus=()=>{};
const showModal=HTMLDialogElement.prototype.showModal;
HTMLDialogElement.prototype.showModal=function(){this.inert=true;showModal.call(this);this.inert=false};
// Going back in a clip does all its steps again from the start. The browser must not draw in between (the picture
// would flicker), so nothing here waits for it: timers follow the time of the clip (the message at the bottom goes
// after some seconds of it), and the made-up file is read at once.
let now=0,timers=[],timerId=0;
const later=setTimeout.bind(window);
window.setTimeout=(fn,ms=0)=>{timers.push({id:++timerId,at:now+ms,fn});return timerId};
window.clearTimeout=id=>{timers=timers.filter(t=>t.id!==id)};
Blob.prototype.arrayBuffer=async()=>new TextEncoder().encode(rosterFile).buffer;
// Lets everything finish that was started and only waits for its turn (storing, redrawing).
const settle=async()=>{for(let i=0;i<200;i++)await null};

// ── The mock call: a sheet over the notebook, with the real display of Tenko on it (meet-chip.js) ──
const icon=d=>`<svg viewBox="0 0 24 24">${d}</svg>`;
const callPage=`<style>
*{box-sizing:border-box}:host{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;background:#1d1c26;color:#fff;font:15px "BIZ UDPGothic","Yu Gothic UI",sans-serif;overflow:hidden}
header{height:64px;padding:0 24px;display:flex;align-items:center;justify-content:space-between}button{border:0;color:#fff;font:inherit;background:#35333f}
header button{border-radius:20px;height:38px;padding:0 16px;font-weight:700}
#grid{flex:1;display:grid;grid-template-columns:repeat(5,1fr);grid-template-rows:repeat(4,1fr);gap:12px;padding:0 24px}
#grid div{position:relative;border-radius:14px;background:#33313f}
#grid b{position:absolute;left:50%;top:42%;width:64px;height:64px;margin:-32px;border-radius:50%;background:var(--c);font-size:26px;display:flex;align-items:center;justify-content:center}
#grid span{position:absolute;left:12px;bottom:8px;font-size:13px}
footer{height:88px;display:flex;gap:14px;align-items:center;justify-content:center}footer button{width:52px;height:52px;border-radius:50%;padding:0;display:grid;place-items:center}
svg{width:24px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}footer .end{width:120px;border-radius:26px;background:#c5221f;font-weight:700}
</style><header><strong>朝礼</strong><button>参加者 <span id="n"></span></button></header><div id="grid"></div>
<footer><button>${icon('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>')}</button><button>${icon('<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 11 6-4v10l-6-4"/>')}</button><button class="end">退出</button></footer>`;
const call=document.createElement('div'),callRoot=call.attachShadow({mode:'open'});callRoot.innerHTML=callPage;
let chip,chipBar;
function join(n){
  callRoot.querySelector('#grid').innerHTML=people.slice(0,n).map((p,i)=>`<div style="--c:${colours[i%colours.length]}"><b>${p[0]}</b><span>${p}</span></div>`).join('');
  callRoot.querySelector('#n').textContent=n;
  const words=MeetChip.words(n,n,n,true);
  chip.status(words.detail,true,words.short);
}
function openCall(on){
  if(!on){call.remove();chip?.end();return}
  if(!chip){
    // The display unfolds under the mouse. There is none here: the pointer of the clip counts as one.
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(o){
      const root=attach.call(this,o);
      queueMicrotask(()=>{chipBar=root.querySelector('.bar');const real=chipBar.matches;chipBar.matches=q=>q===':hover'?onChip:real.call(chipBar,q)});
      return root;
    };
    chip=MeetChip({send:async()=>({}),recording:()=>true,quit(){}});chip.setHidden(false);
  }
  call.style.opacity=1;document.body.append(call);chip.begin();join(1);
}
let onChip=false;
function hoverChip(){
  const r=document.getElementById('tenko-status')?.getBoundingClientRect(),[x,y]=value(pointer);
  const over=!!r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;
  if(over!==onChip){onChip=over;chipBar?.dispatchEvent(new Event(over?'mouseenter':'mouseleave'))}
}

// ── Moving things: from one set of numbers to another ──
const still=(...v)=>({from:v,to:v,at:0,ms:0});
function value(m,t=now){
  const u=m.ms?Math.min(1,Math.max(0,(t-m.at)/m.ms)):1,k=u*u*(3-2*u);
  return m.to.map((v,i)=>m.from[i]+(v-m.from[i])*k);
}
const onward=(m,to,ms)=>({from:value(m),to,at:now,ms});
let pointer,camera,scroll,fade,file,clicked;

// ── Finding a place (see tour-data.js) ──
const wrong=[];
async function find(place){
  const look=()=>{
    if(place==='chip')return document.getElementById('tenko-status');
    let e=document;
    if(place.startsWith('meet:')){e=callRoot;return e.querySelector(place.slice(5))}
    for(const part of place.split(' >> ')){
      const [css,words='']=part.split('|');
      e=e&&[...e.querySelectorAll(css)].find(x=>x.textContent.includes(words)&&x.getClientRects().length);
    }
    return e;
  };
  const e=look()||(await settle(),look());
  if(e)return e;
  throw Error('見つかりません：'+place);
}
async function spot(place){
  if(!place)return [640,400];
  if(Array.isArray(place))return place;
  const r=(await find(place)).getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  if(x<0||y<0||x>innerWidth||y>innerHeight)wrong.push('画面の外：'+place);
  return [x,y];
}

// ── The steps ──
const dragOver=(e,type)=>{
  const d=new DataTransfer();d.items.add(new File([rosterFile],file.name,{type:'text/markdown'}));
  e.dispatchEvent(new DragEvent(type,{dataTransfer:d,bubbles:true,cancelable:true}));
};
const steps={
  say(){},wait(){},
  async look(ms,place,zoom){camera=onward(camera,[...await spot(place),zoom],ms)},
  async move(ms,place){pointer=onward(pointer,await spot(place),ms)},
  async press(ms,place){const e=await find(place);clicked=now;if(e.disabled)wrong.push('押せません：'+place);e.click()},
  file(ms,name,at){file={name,at}},
  take(){file.held=true},
  async over(ms,place){dragOver(await find(place),'dragover')},
  async drop(ms,place){dragOver(await find(place),'drop');file=null;clicked=now;await find('#rosterTable tr:nth-child(3)')},
  async scroll(ms,place){scroll={e:await find(place),by:onward(still(0),[1],ms)}},
  join(ms,n){join(n)},
  async leave(ms){chip.end();await local.set(theMeeting());select('demo');fade=onward(still(1),[0],ms)},
};
function draw(){
  if(scroll){const e=scroll.e;e.scrollTop=(e.scrollHeight-e.clientHeight)*value(scroll.by)[0]}
  if(fade){const [v]=value(fade);call.style.opacity=v;if(!v){call.remove();fade=null}}
  if(call.isConnected)hoverChip();
}
let clip=-1,next=0;
async function begin(i){
  const c=tourClips[i];
  if(c.after!==undefined){await begin(c.after);await onTo(Infinity)}
  clip=i;next=0;now=0;timers=[];scroll=fade=file=null;clicked=-1e4;
  $('toast').hidden=true;pointer=still(...c.pointer);camera=still(640,400,1);
  if(c.after!==undefined)return;
  wrong.length=0;
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  stored=beginnings[c.begin]();cache=await local.get();leaving=false;
  $('find').value='';$('drop').classList.remove('over');
  openCall(c.begin==='call');select('');scrollTo(0,0);
  if(c.look)camera=still(...await spot(c.look[0]),c.look[1]);
}
// Brings the picture to a moment of a clip: from where it is, or from the start again when that lies behind.
async function go(i,ms){
  if(i!==clip||ms<now)await begin(i);
  await onTo(ms);
}
async function onTo(ms){
  const {plan}=tourClips[clip];
  for(;;){
    const step=plan[next],timer=timers.reduce((a,t)=>!a||t.at<a.at?t:a,null);
    if(timer&&timer.at<=ms&&(!step||timer.at<=step.at)){now=timer.at;timers=timers.filter(t=>t!==timer);timer.fn();continue}
    if(!step||step.at>ms)break;
    now=step.at;next++;draw();
    const [op,...rest]=step.step;
    try{await steps[op](step.ms,...rest)}catch(e){wrong.push(e.message)}
    if(op==='press'||op==='drop')await settle();
  }
  if(ms!==Infinity)now=ms;
  draw();
}

// ── The frame's side of tour-stage.js: it asks for a moment, the answer says where pointer and camera are ──
let wish=null,working=false;
addEventListener('message',async e=>{
  if(e.source!==parent)return;
  wish=e.data;if(working)return;
  working=true;
  while(wish){
    const {clip:i,ms,no}=wish;wish=null;
    await go(i,ms);
    parent.postMessage({no,camera:value(camera),pointer:value(pointer),click:now-clicked,file:file&&{name:file.name,at:file.held?null:file.at},wrong:[...wrong]},'*');
  }
  working=false;
});
document.addEventListener('DOMContentLoaded',()=>{
  const css=document.createElement('style');css.textContent='*{scrollbar-width:none}:focus-visible{outline:none!important}';document.head.append(css);
  const s=document.createElement('script');s.src='meet-chip.js';
  // After the notebook's own start (app.js).
  s.onload=()=>later(()=>parent.postMessage({ready:true},'*'),30);
  document.head.append(s);
});
})();
