'use strict';
// The four short clips of the first screen and of 使い方, with a small player. [data-tour="auto"] plays by itself
// while it is in view. Clips and captions: tour-data.js, made by scripts/tour (see README).
for(const box of document.querySelectorAll('[data-tour]')){
  const auto=box.dataset.tour==='auto'&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
  let at=-1;           // the clip shown
  let cover=false;     // it has not been started: its result with a ▶ over it
  let wanted=auto;     // the reader wants it to run (it stops for dialogs and out of view, and goes on after)
  let held=false;      // the bar is being dragged
  let seen=false;      // on screen
  let frame=0,startedByClick=false;

  // ── Parts ──
  const make=(tag,cls,words)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(words)e.textContent=words;return e};
  // The buttons carry the usual player signs; their names are for the tooltip and screen readers.
  const signs={
    play:['再生','M8 5v14l11-7z'],
    pause:['一時停止','M6 5h4v14H6zM14 5h4v14h-4z'],
    full:['全画面で見る','M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z'],
    small:['元の大きさに戻す','M8 4h2v6H4V8h4zM14 4h2v4h4v2h-6zM4 14h6v6H8v-4H4zM14 14h6v2h-4v4h-2z'],
  };
  function sign(b,k){
    if(b.dataset.sign===k)return;
    const [name,shape]=signs[k],draw=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
    const svg=draw('svg'),path=draw('path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',shape);svg.append(path);
    b.dataset.sign=k;b.title=name;b.setAttribute('aria-label',name);b.replaceChildren(svg);
  }
  const screen=make('div','tourScreen');screen.setAttribute('role','group');screen.setAttribute('aria-label','操作の動画');
  const video=make('video');video.muted=true;video.playsInline=true;video.preload='metadata';
  // Lies over the picture. Not a button, so that no page's button colours can cover the clip.
  const big=make('div','tourBig'),view=make('div','tourView');view.append(video,big);
  const bar=make('input','tourBar');bar.type='range';bar.min=0;bar.step=.05;bar.setAttribute('aria-label','再生位置');
  const play=make('button'),full=make('button');play.type=full.type='button';sign(play,'play');sign(full,'full');
  const time=make('span'),say=make('p'),foot=make('div','tourSay');foot.append(play,time,say,full);
  screen.append(view,bar,foot);
  const list=make('ol'),side=make('div','tourSide');
  tourClips.forEach((c,i)=>{
    const li=make('li'),b=make('button','tourClip'),words=make('span');b.type='button';
    words.append(make('b','',c.name),make('small','',c.about+'・'+Math.round(c.sec)+'秒'));
    b.append(make('span','tourNo',String(i+1)),words,make('i'));
    b.onclick=()=>start(i);li.append(b);list.append(li);
  });
  side.append(list,...box.childNodes);box.append(screen,side);
  for(const e of document.querySelectorAll('[data-tour-seconds]'))e.textContent=Math.round(tourClips.reduce((n,c)=>n+c.sec,0));

  // ── Showing ──
  const clock=s=>'0:'+String(Math.floor(s)).padStart(2,'0');
  function draw(){
    const c=tourClips[at],now=cover?0:Math.min(c.sec,video.currentTime),done=now/c.sec*100+'%';
    const words=cover?c.name:(c.cues.filter(q=>q[0]<=now+.05).pop()||c.cues[0])[1];
    if(say.textContent!==words)say.textContent=words;
    bar.max=c.sec;if(!held)bar.value=now;
    bar.style.setProperty('--done',done);bar.setAttribute('aria-valuetext',Math.floor(now)+'秒');
    time.textContent=clock(now)+' / '+clock(Math.round(c.sec));
    big.classList.toggle('on',cover);
    [...list.children].forEach((li,i)=>li.querySelector('i').style.width=i===at?done:'0');
  }
  // The bar moves smoothly while a clip plays. A dialog stops the clip behind it.
  const busy=()=>document.querySelector('dialog[open]');
  function tick(){
    cancelAnimationFrame(frame);draw();
    if(busy())video.pause();
    if(!video.paused)frame=requestAnimationFrame(tick);
  }
  video.ontimeupdate=video.onseeked=draw;
  video.onplay=()=>{sign(play,'pause');tick()};
  video.onpause=()=>{if(!held)sign(play,'play')};
  // Until it is played, a clip shows its result, not its first picture.
  video.onloadedmetadata=()=>{if(cover)video.currentTime=tourClips[at].cues.at(-1)[0]+.6};

  // ── Playing ──
  function show(i,still){
    at=i;cover=!!still;video.src=tourClips[i].file;
    [...list.children].forEach((li,k)=>li.firstChild.setAttribute('aria-current',k===i));
    draw();
  }
  function run(){
    if(cover){cover=false;video.currentTime=0}
    video.play().catch(()=>{});
  }
  // Asked for by the reader: the whole clip and its caption come into view.
  function start(i){
    wanted=true;if(i!==undefined)show(i);
    screen.scrollIntoView({block:'nearest'});run();
  }
  video.onended=()=>{const next=(at+1)%tourClips.length,go=next||auto;show(next,!go);if(go)run()};
  play.onclick=()=>{if(video.paused)return start();wanted=false;video.pause()};
  // A double click on a clip that has not started: the first click starts it, the second leaves it running.
  big.onclick=e=>{if(e.detail===2&&startedByClick)return;startedByClick=cover;play.onclick()};
  // 「▶ 動画で見る」 beside an explanation: plays that clip.
  for(const a of document.querySelectorAll('[data-clip]'))a.addEventListener('click',e=>{e.preventDefault();start(Number(a.dataset.clip));play.focus({preventScroll:true})});
  // Another button beside the clips (名簿を登録する) ends the show.
  side.addEventListener('click',e=>{if(!e.target.closest('.tourClip'))video.pause()});

  // ── The bar: dragging shows each scene at once; the clip goes on from there if it was playing ──
  function seek(s){cover=false;video.currentTime=Math.max(0,Math.min(tourClips[at].sec-.1,s));draw()}
  bar.oninput=()=>{if(!held&&!video.paused){held=true;video.pause()}seek(Number(bar.value))};
  bar.onchange=()=>{if(held){held=false;run()}};
  bar.onkeydown=e=>{
    const by={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
    if(!by&&e.key!==' ')return;
    e.preventDefault();
    if(by)seek(video.currentTime+by);else play.click();
  };

  // ── The whole screen: the clip with its caption. The buttons stay, Esc also returns ──
  full.hidden=!document.fullscreenEnabled;
  full.onclick=()=>document.fullscreenElement?document.exitFullscreen():screen.requestFullscreen().catch(()=>{});
  if(!full.hidden)big.ondblclick=full.onclick;
  screen.addEventListener('fullscreenchange',()=>sign(full,document.fullscreenElement?'small':'full'));

  // Nothing is loaded until the clips are on screen (the notebook usually opens on a meeting instead).
  new IntersectionObserver(([e])=>{
    if(document.fullscreenElement)return;
    seen=e.isIntersecting;if(!seen)return video.pause();
    if(at<0)show(0,!wanted);
    if(wanted&&!busy())run();
  },{threshold:.2}).observe(box);
  document.addEventListener('close',()=>{if(seen&&wanted&&video.paused&&!busy())run()},true);
}
