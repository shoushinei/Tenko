'use strict';
// The picture of the clips: the real notebook in a frame of 1280 × 800, made to fit, with the camera, the pointer
// and the clock of the clip. It is used like a <video>: currentTime (seconds), paused, play(), pause(), onplay,
// onpause, ontimeupdate, onended; show(i, second) puts on another clip. The frame's side is tour-demo.js.
const tourStage=view=>{
const W=1280,H=800;
const part=cls=>{const e=document.createElement('div');e.className=cls;return e};
const world=part('tourWorld'),ring=part('tourRing'),pointer=part('tourPointer'),file=part('tourFile');
pointer.innerHTML='<svg viewBox="0 0 34 44"><path d="M4 3v30l7.500-6.500 5 11.500 5.500-2.500-5-11 10-.5z"/></svg>';
world.append(file,ring,pointer);view.append(world);world.classList.add('empty');

let frame=null,ready=false;
let clip=0,ms=0,paused=true,ticking=0,before=0;
let asked=0,shown=0;             // numbers of the last question to the frame and of its last answer
const film={
  onplay(){},onpause(){},ontimeupdate(){},onended(){},
  get paused(){return paused},
  get currentTime(){return ms/1000},
  set currentTime(s){ms=Math.max(0,Math.min(length(),s*1000));ask();film.ontimeupdate()},
  show(i,second=0){clip=i;open();film.currentTime=second},
  play(){
    if(!paused||window.tourDemo)return;
    paused=false;before=performance.now();film.onplay();ticking=requestAnimationFrame(tick);
  },
  pause(){if(paused)return;paused=true;cancelAnimationFrame(ticking);film.onpause()},
};
const length=()=>tourClips[clip].sec*1000;
// Opened when a clip is first shown. A clip shows the first screen, and with it this player: that one stays empty.
function open(){
  if(frame||window.tourDemo)return;
  frame=document.createElement('iframe');
  // Without the rights of the extension. A file opened from the disk has none, and could not load the page this way.
  if(location.protocol!=='file:')frame.sandbox='allow-scripts allow-forms';
  // Only to look at: no mouse, no keyboard, nothing for screen readers (the captions say what happens).
  frame.inert=true;frame.tabIndex=-1;frame.setAttribute('aria-hidden','true');frame.title='操作の画面';
  frame.src='index.html?demo';world.prepend(frame);
}
function ask(){if(ready)frame.contentWindow.postMessage({clip,ms,no:++asked},'*')}
function tick(t){
  if(paused)return;
  // Waits for the frame, so that a slow computer shows the clip slowly instead of leaving parts out.
  if(ready&&shown===asked){
    ms+=Math.min(100,Math.max(0,t-before));
    if(ms>=length()){ms=length();film.ontimeupdate();film.pause();return film.onended()}
    ask();film.ontimeupdate();
  }
  before=t;ticking=requestAnimationFrame(tick);
}
addEventListener('message',e=>{
  if(!frame||e.source!==frame.contentWindow)return;
  if(e.data.ready){ready=true;return ask()}
  shown=e.data.no;if(shown===asked)draw(e.data);
});
function draw({camera:[x,y,zoom],pointer:at,click,file:lying,wrong}){
  world.classList.remove('empty');
  const left=Math.min(Math.max(x-W/zoom/2,0),W-W/zoom),top=Math.min(Math.max(y-H/zoom/2,0),H-H/zoom);
  const put=(e,[x,y])=>e.style.translate=(x-left)*zoom+'px '+(y-top)*zoom+'px';
  frame.style.transform=`scale(${zoom}) translate(${-left}px,${-top}px)`;
  put(pointer,at);put(ring,at);
  const u=click/470;ring.style.opacity=u<1?1-u:0;ring.style.scale=.25+.75*Math.min(1,u);
  file.hidden=!lying;if(lying){file.textContent=lying.name;put(file,lying.at||at);file.classList.toggle('held',!lying.at)}
  // For the tests: steps that could not be carried out.
  view.dataset.wrong=wrong.join(' / ');view.dataset.shown=clip+':'+Math.round(ms);
}
new ResizeObserver(()=>{world.style.scale=Math.min(view.clientWidth/W,view.clientHeight/H)}).observe(view);
return film;
};
