'use strict';
// The four short clips of the first screen and of 使い方. [data-tour="auto"] plays by itself while it is in view.
// Clips and captions: tour-data.js, made by scripts/tour (see README).
for(const box of document.querySelectorAll('[data-tour]')){
  const make=(tag,name,text)=>{const e=document.createElement(tag);if(name)e.className=name;if(text)e.textContent=text;return e};
  const auto=box.dataset.tour==='auto'&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
  const video=make('video'),say=make('p'),play=make('button','','再生'),list=make('ol'),screen=make('div','tourScreen'),foot=make('div','tourSay'),side=make('div','tourSide');
  let at=-1,wanted=auto;
  video.muted=true;video.playsInline=true;video.preload='metadata';play.type='button';screen.setAttribute('role','group');screen.setAttribute('aria-label','操作の動画');
  const draw=()=>{
    const c=tourClips[at];say.textContent=(c.cues.filter(q=>q[0]<=video.currentTime+.05).pop()||c.cues[0])[1];
    [...list.children].forEach((li,i)=>li.querySelector('i').style.width=i===at?Math.min(100,video.currentTime/c.sec*100)+'%':'0');
  };
  const run=()=>video.play().catch(()=>{});
  const show=i=>{at=i;video.src=tourClips[i].file;[...list.children].forEach((li,k)=>li.firstChild.setAttribute('aria-current',k===i));draw()};
  tourClips.forEach((c,i)=>{
    const li=make('li'),b=make('button','tourClip'),words=make('span');b.type='button';
    words.append(make('b','',c.name),make('small','',c.about+'・'+Math.round(c.sec)+'秒'));b.append(make('span','tourNo',String(i+1)),words,make('i'));
    b.onclick=()=>{wanted=true;show(i);run()};li.append(b);list.append(li);
  });
  video.ontimeupdate=draw;video.onplay=video.onpause=()=>play.textContent=video.paused?'再生':'止める';
  video.onended=()=>{show((at+1)%tourClips.length);if(at||auto)run()};
  // 「▶ 動画で見る」 beside an explanation: plays that clip.
  for(const a of document.querySelectorAll('[data-clip]'))a.addEventListener('click',()=>{wanted=true;show(Number(a.dataset.clip));run()});
  play.onclick=()=>{wanted=video.paused;wanted?run():video.pause()};
  foot.append(say,play);screen.append(video,foot);side.append(list,...box.childNodes);box.append(screen,side);
  for(const e of document.querySelectorAll('[data-tour-seconds]'))e.textContent=Math.round(tourClips.reduce((n,c)=>n+c.sec,0));
  // Nothing is loaded until the clips are on screen (the notebook usually opens on a meeting instead).
  new IntersectionObserver(([e])=>{
    if(!e.isIntersecting)return video.pause();
    if(at<0)show(0);
    if(wanted&&!document.querySelector('dialog[open]'))run();
  },{threshold:.2}).observe(box);
  side.addEventListener('click',e=>{if(!e.target.closest('.tourClip'))video.pause()});
}
