// The clips of the first screen as video files, for use outside Tenko (a chat, slides). Not part of the extension.
// Run: node scripts/tour-video.cjs [1-4 …] — writes dist/Tenko-動画-1.mp4 … Needs ffmpeg on the PATH.
// Each moment is asked for in turn, so the videos run evenly on any computer.
const {chromium}=require('playwright-core'),{spawn}=require('child_process'),fs=require('fs'),path=require('path');
const {exe,dir,closeGuide}=require('../tests/env.cjs');
const FPS=30,out=path.join(__dirname,'../dist'),wanted=process.argv.slice(2).map(Number),numbers=wanted.length?wanted:[1,2,3,4];
async function film(c,url,no){
  const p=await c.newPage(),i=no-1;
  await p.goto(url);
  await p.locator('.tourClip').nth(i).click();
  await p.evaluate(()=>document.querySelector('.tourSay button').click());
  // Only the picture and its caption, 1280 wide.
  await p.addStyleTag({content:'.tourScreen{position:fixed!important;inset:0!important;z-index:99;width:1280px!important;height:876px;margin:0!important;border:0!important;border-radius:0!important}.tourBar,.tourSay button,.tourSay span,.tourBig{display:none!important}.tourSay{height:76px;justify-content:center;text-align:center}.tour .tourSay p{font-size:26px!important}'});
  const sec=await p.evaluate(i=>tourClips[i].sec,i),file=path.join(out,`Tenko-動画-${no}.mp4`);
  const ff=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-c:v','mjpeg','-r',String(FPS),'-i','-','-c:v','libx264','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',file],{stdio:['pipe','inherit','inherit']});
  for(let n=0;n<=sec*FPS;n++){
    await p.evaluate(async([i,s])=>{
      const bar=document.querySelector('.tourBar'),view=document.querySelector('.tourView');bar.step='any';bar.value=s;bar.dispatchEvent(new Event('input'));
      for(let k=0;k<300;k++){
        const [clip,ms]=(view.dataset.shown||'').split(':');if(clip==i&&Math.abs(ms-Math.min(s,bar.max-.1)*1000)<2)return;
        await new Promise(requestAnimationFrame);
      }
      throw Error('no picture at '+s);
    },[i,n/FPS]);
    if(!ff.stdin.write(await p.screenshot({type:'jpeg',quality:95})))await new Promise(r=>ff.stdin.once('drain',r));
  }
  ff.stdin.end();await new Promise((ok,no)=>ff.on('close',code=>code?no(Error('ffmpeg '+code)):ok()));
  console.log(file,(fs.statSync(file).size/1e6).toFixed(1)+' MB');
}
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  // One browser for each clip: pages in the background are not drawn.
  await Promise.all(numbers.map(async no=>{
    const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:1280,height:876},args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
    try{
      const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');await closeGuide(c);
      await film(c,w.url().replace('worker.js','使い方.html'),no);
    }finally{await c.close()}
  }));
})().catch(e=>{console.error(e);process.exit(1)});
