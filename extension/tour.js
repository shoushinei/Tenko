'use strict';
// The four short clips of the first screen and of 使い方. [data-tour="auto"] plays by itself while it is in view.
// Clips and captions: tour-data.js, made by scripts/tour (see README).
for(const box of document.querySelectorAll('[data-tour]')){
  const make=(tag,name,text)=>{const e=document.createElement(tag);if(name)e.className=name;if(text)e.textContent=text;return e};
  const auto=box.dataset.tour==='auto'&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
  const video=make('video'),say=make('p'),play=make('button','','再生'),big=make('button','tourBig'),full=make('button','','大きく見る'),view=make('div','tourView'),list=make('ol'),screen=make('div','tourScreen'),foot=make('div','tourSay'),row=make('div','tourBar'),bar=make('input'),time=make('span'),side=make('div','tourSide');
  let at=-1,wanted=auto,cover=false,held=false;
  video.muted=true;video.playsInline=true;video.preload='metadata';play.type=big.type=full.type='button';big.tabIndex=-1;big.setAttribute('aria-hidden','true');bar.type='range';bar.min=0;bar.step=.05;bar.setAttribute('aria-label','再生位置');screen.setAttribute('role','group');screen.setAttribute('aria-label','操作の動画');
  const draw=()=>{
    const c=tourClips[at],now=cover?0:Math.min(c.sec,video.currentTime),words=cover?c.name:(c.cues.filter(q=>q[0]<=now+.05).pop()||c.cues[0])[1],clock=s=>'0:'+String(Math.floor(s)).padStart(2,'0');
    if(say.textContent!==words)say.textContent=words;
    bar.max=c.sec;if(!held)bar.value=now;time.textContent=clock(now)+' / '+clock(Math.round(c.sec));bar.setAttribute('aria-valuetext',Math.floor(now)+'秒');big.classList.toggle('on',cover);
    [...list.children].forEach((li,i)=>li.querySelector('i').style.width=i===at?now/c.sec*100+'%':'0');
  };
  const run=()=>{if(cover){cover=false;video.currentTime=0}video.play().catch(()=>{})};
  // Until it is played, a clip shows its result, not its first picture.
  video.onloadedmetadata=()=>{if(cover)video.currentTime=tourClips[at].cues.at(-1)[0]+.6};
  // Asked for by the reader: the whole clip and its caption come into view.
  const start=i=>{wanted=true;if(i!==undefined)show(i);screen.scrollIntoView({block:'nearest'});run()};
  const show=(i,still)=>{at=i;cover=!!still;video.src=tourClips[i].file;[...list.children].forEach((li,k)=>li.firstChild.setAttribute('aria-current',k===i));draw()};
  tourClips.forEach((c,i)=>{
    const li=make('li'),b=make('button','tourClip'),words=make('span');b.type='button';
    words.append(make('b','',c.name),make('small','',c.about+'・'+Math.round(c.sec)+'秒'));b.append(make('span','tourNo',String(i+1)),words,make('i'));
    b.onclick=()=>start(i);li.append(b);list.append(li);
  });
  // The bar moves smoothly while a clip plays.
  const tick=()=>{draw();if(!video.paused)requestAnimationFrame(tick)};
  video.ontimeupdate=video.onseeked=draw;video.onpause=()=>play.textContent=held?'止める':'再生';video.onplay=()=>{play.textContent='止める';tick()};
  // Dragging shows each scene at once; the clip goes on from there if it was playing.
  const seek=s=>{cover=false;video.currentTime=Math.max(0,Math.min(tourClips[at].sec-.1,s));draw()};
  bar.oninput=()=>{if(!held&&!video.paused){held=true;video.pause()}seek(Number(bar.value))};
  bar.onchange=()=>{if(held){held=false;run()}};
  bar.onkeydown=e=>{const by={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];if(by){e.preventDefault();seek(video.currentTime+by)}};
  video.onended=()=>{const next=(at+1)%tourClips.length,go=next||auto;show(next,!go);if(go)run()};
  // 「▶ 動画で見る」 beside an explanation: plays that clip.
  for(const a of document.querySelectorAll('[data-clip]'))a.addEventListener('click',e=>{e.preventDefault();start(Number(a.dataset.clip));play.focus({preventScroll:true})});
  play.onclick=()=>{if(video.paused)return start();wanted=false;video.pause()};
  big.onclick=play.onclick;
  // The whole screen: the clip with its caption. The buttons stay, Esc also returns.
  full.hidden=!document.fullscreenEnabled;full.onclick=()=>document.fullscreenElement?document.exitFullscreen():screen.requestFullscreen().catch(()=>{});
  screen.addEventListener('fullscreenchange',()=>full.textContent=document.fullscreenElement?'元の大きさ':'大きく見る');
  view.append(video,big);row.append(bar,time);foot.append(say,play,full);screen.append(view,row,foot);side.append(list,...box.childNodes);box.append(screen,side);
  for(const e of document.querySelectorAll('[data-tour-seconds]'))e.textContent=Math.round(tourClips.reduce((n,c)=>n+c.sec,0));
  // Nothing is loaded until the clips are on screen (the notebook usually opens on a meeting instead).
  new IntersectionObserver(([e])=>{
    if(!e.isIntersecting)return video.pause();
    if(at<0)show(0,!wanted);
    if(wanted&&!document.querySelector('dialog[open]'))run();
  },{threshold:.2}).observe(box);
  side.addEventListener('click',e=>{if(!e.target.closest('.tourClip'))video.pause()});
}
