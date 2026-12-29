// Drives the real Tenko in a mock meeting (made-up people only) and writes the shots and timeline of the clips on
// the first screen. Run after a change of the screens: node scripts/tour/record.cjs && python scripts/tour/render.py
// `record.cjs roster` stops after the first clip. That clip shows the first screen itself, so run it once more after
// the others are new.
const {chromium}=require('playwright-core'),{exe,closeGuide,dir,out}=require('../../tests/env.cjs'),fs=require('fs'),path=require('path');
const D=path.join(out,'tour');fs.mkdirSync(D,{recursive:true});
const W=1280,H=800,sleep=ms=>new Promise(r=>setTimeout(r,ms));
fs.rmSync(path.join(D,'shots'),{recursive:true,force:true});fs.mkdirSync(path.join(D,'shots'));
const clips=[];let clip,no=0,page;
const start=(id,at)=>{clip={id,at,ops:[]};clips.push(clip)};
const add=o=>clip.ops.push(o);
const shot=async(fade=160)=>{const f=`shots/${clip.id}-${String(no++).padStart(2,'0')}.png`;await page.screenshot({path:path.join(D,f)});add({op:'img',f,fade})};
const say=t=>add({op:'say',t}),hold=ms=>add({op:'hold',ms}),cam=(x,y,z,ms=700)=>add({op:'cam',x,y,z,ms});
const spot=async l=>{const b=await l.boundingBox();if(!b)throw Error('not on screen');return [b.x+b.width/2,b.y+b.height/2]};
const go=async(l,ms=750)=>{const [x,y]=await spot(l);add({op:'move',x,y,ms});await page.mouse.move(x,y);await sleep(120);await shot(0);return [x,y]};
const press=async(l,o={})=>{const [x,y]=await go(l,o.ms);hold(o.before??220);add({op:'click'});await page.mouse.click(x,y);await sleep(o.wait||450);await shot(o.fade)};
const R=[['青木 真央','アオキ マオ'],['石井 健太','イシイ ケンタ'],['上田 陽介','ウエダ ヨウスケ'],['遠藤 千夏','エンドウ チナツ'],['大野 拓海','オオノ タクミ'],['加藤 由美','カトウ ユミ'],['木村 航','キムラ ワタル'],['小林 彩','コバヤシ アヤ'],['斎藤 涼','サイトウ リョウ'],['鈴木 大和','スズキ ヤマト'],['高橋 美月','タカハシ ミヅキ'],['田中 翔','タナカ ショウ'],['千葉 悠斗','チバ ユウト'],['中島 萌','ナカジマ モエ'],['野村 美咲','ノムラ ミサキ'],['橋本 颯太','ハシモト ソウタ'],['林 結衣','ハヤシ ユイ'],['松本 楓','マツモト カエデ'],['山本 葵','ヤマモト アオイ'],['CHEN WEI MING','チェン ウェイミン'],['NGUYEN THI HOA','グエン ティ ホア']];
const away=['加藤 由美','千葉 悠斗','林 結衣'],shown={'石井 健太':'石井健太郎','高橋 美月':'髙橋美月','野村 美咲':'野村美咲（営業）','NGUYEN THI HOA':'Hoa Nguyen Thi','CHEN WEI MING':'CHEN WEI MING'};
const colours=['#6a60c0','#2f7d6b','#b0632a','#3f6fb5','#a0457a','#7a6a2e','#4b5a86','#8a4a3a'];
const md='# 朝礼メンバー\n\n| 氏名 | カナ |\n| --- | --- |\n'+R.map(r=>`| ${r[0]} | ${r[1]} |`).join('\n')+'\n';
const P=[...R.map(r=>r[0]).filter(n=>!away.includes(n)).map(n=>shown[n]||n.replace(' ','')),'iPad','佐野光'].map((n,i)=>[n,colours[i%8]]);
const pbLib=`const vi=n=>{const o=[];while(n>127){o.push((n&127)|128);n=Math.floor(n/128)}o.push(n);return o};
const fld=(no,b)=>[...vi(no*8+2),...vi(b.length),...b],fv=(no,v)=>[...vi(no*8),...vi(v)],str=t=>[...new TextEncoder().encode(t)];
const dev=(id,name,o={})=>[...fld(1,str(id)),...fld(2,str(name)),...fld(3,str('https://lh3/a.png')),...(o.self?fld(7,str('ms-1')):[]),...(o.left?fv(9,1):[]),...(o.primary?fld(21,str(o.primary)):[])];
const rt=d=>new Uint8Array(fld(1,fld(2,fld(13,fld(1,fld(2,d))))));
const media=()=>new Uint8Array(fld(1,fld(2,fld(3,[...fv(1,5)]))));
const sync=ds=>new Uint8Array([...fld(1,fld(1,[8,1])),...fld(2,fld(2,ds.flatMap(d=>fld(2,d))))]);`;
const connect=`window.connect=async()=>{
  const a=new RTCPeerConnection(),b=new RTCPeerConnection();
  a.onicecandidate=e=>e.candidate&&b.addIceCandidate(e.candidate);
  b.onicecandidate=e=>e.candidate&&a.addIceCandidate(e.candidate);
  const ch=a.createDataChannel('collections');a.createDataChannel('other');
  b.ondatachannel=e=>{e.channel.binaryType='arraybuffer';e.channel.onmessage=()=>window.got++};
  await a.setLocalDescription(await a.createOffer());await b.setRemoteDescription(a.localDescription);
  await b.setLocalDescription(await b.createAnswer());await a.setRemoteDescription(b.localDescription);
  await new Promise(r=>ch.readyState==='open'?r():ch.onopen=r);window.ch=ch;
};
`;
const url0='https://meet.google.com/abc-defg-hij';
const scene=`<!doctype html><html lang="ja"><meta charset="utf-8"><title>Meet - 朝礼</title><style>
*{box-sizing:border-box}body{margin:0;height:100vh;background:#1d1c26;color:#fff;font:15px "BIZ UDPGothic","Yu Gothic UI",sans-serif;display:flex;flex-direction:column;overflow:hidden}
header{height:64px;padding:0 24px;display:flex;align-items:center;justify-content:space-between}header button,footer button{border:0;color:#fff;font:inherit;background:#35333f}
header button{border-radius:20px;height:38px;padding:0 16px;font-weight:700}#grid{flex:1;display:grid;grid-template-columns:repeat(5,1fr);grid-template-rows:repeat(4,1fr);gap:12px;padding:0 24px}
.tile{position:relative;border-radius:14px;background:#33313f}.tile::before{content:attr(data-i);position:absolute;left:50%;top:42%;width:64px;height:64px;margin:-32px;border-radius:50%;background:var(--c);font-size:26px;font-weight:700;display:flex;align-items:center;justify-content:center}
.name{position:absolute;left:12px;bottom:8px;font-size:13px}footer{height:88px;display:flex;gap:14px;align-items:center;justify-content:center}footer button{width:52px;height:52px;border-radius:50%;padding:0;display:grid;place-items:center}
svg{width:24px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}footer .end{width:120px;border-radius:26px;background:#c5221f;font-weight:700}
.bye{margin:auto;text-align:center}</style><body><header><strong>朝礼</strong><button aria-label="通話中のユーザーを表示">参加者 <span id="n">0</span></button></header><div id="grid"></div>
<footer><button aria-label="マイクをオフにする"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button><button aria-label="カメラをオフにする"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 11 6-4v10l-6-4"/></svg></button><button class="end" aria-label="通話から退出">退出</button></footer>
<script>${pbLib}${connect}const P=${JSON.stringify(P)};window.join=n=>{const g=document.querySelector('#grid');for(let i=g.children.length;i<n;i++)g.insertAdjacentHTML('beforeend','<div class="tile" style="--c:'+P[i][1]+'" data-i="'+P[i][0][0]+'" data-participant-id="spaces/s1/devices/'+(i+1)+'"><div class="name"><span class="notranslate">'+P[i][0]+'</span></div></div>');document.querySelector('#n').textContent=n;for(;sent<n;sent++)ch.send(rt(dev('spaces/s1/devices/'+(sent+1),P[sent][0])))};let sent=0;window.addEventListener('error',e=>console.log(e.message));connect().then(()=>join(1));
document.querySelector('.end').onclick=()=>{document.body.innerHTML='<div class="bye"><h1>通話から退出しました</h1><button style="display:none">再参加</button></div>'}</script></body></html>`;
(async()=>{
const c=await chromium.launchPersistentContext('',{executablePath:exe,headless:true,viewport:{width:W,height:H},reducedMotion:'reduce',deviceScaleFactor:2,locale:'ja-JP',permissions:['clipboard-write'],args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run','--disable-background-timer-throttling','--disable-features=WebRtcHideLocalIpsWithMdns']});
try{
c.setDefaultTimeout(8000);const errs=[];c.on('page',p=>p.on('pageerror',e=>errs.push(e.message)));
await c.route(/^https?:/,r=>r.request().url()===url0?r.fulfill({body:scene,contentType:'text/html; charset=utf-8'}):r.abort());
const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');await closeGuide(c);
const home=w.url().replace('worker.js','index.html');
// 1. The roster, from a file
page=await c.newPage();await page.goto(home);await page.waitForSelector('#welcome');await page.locator('.tourClip').nth(1).click();await sleep(600);await page.evaluate(async()=>{const v=document.querySelector('.tour video');v.pause();v.currentTime=5;await new Promise(r=>setTimeout(r,700))});
start('roster',[860,560]);say('「名簿を登録する」を押します');{const [x,y]=await spot(page.locator('#startRoster'));cam(x,y,2.7,0)}await shot(0);hold(700);await press(page.locator('#startRoster'),{before:500});cam(W/2,320,1.25,600);hold(250);
say('名簿のファイルを画面に入れます。貼り付けもできます');add({op:'file',name:'朝礼メンバー.md',x:W-190,y:590});add({op:'move',x:W-190,y:590,ms:600});add({op:'grab'});hold(200);
const drop=page.locator('#drop'),[dx,dy]=await spot(drop);
const drag=k=>page.evaluate(([k,md])=>{const d=new DataTransfer();d.items.add(new File([md],'朝礼メンバー.md',{type:'text/markdown'}));document.querySelector('#drop').dispatchEvent(new DragEvent(k,{dataTransfer:d,bubbles:true,cancelable:true}))},[k,md]);
add({op:'move',x:dx,y:dy,ms:1000});await drag('dragover');await sleep(100);await shot(120);hold(250);add({op:'drop'});await drag('drop');await sleep(600);await shot();
say('氏名が入りました。「保存して使用」で完了です');hold(1400);for(let i=1;i<13;i++){await page.evaluate(k=>{const e=document.querySelector('#editor');e.scrollTop=(e.scrollHeight-e.clientHeight)*k},(1-Math.cos(Math.PI*i/12))/2);await shot(0);hold(34)}cam(W/2,H-320,1.25,400);
await press(page.locator('#rosterForm button[type=submit]'),{wait:700});cam(W/2,H/2,1,500);hold(1100);
// 2. In the call
const m=await c.newPage();page=m;m.on('console',x=>console.log('meet:',x.text()));await m.goto(url0);await sleep(4500);
if(process.argv[2]==='roster'){fs.writeFileSync(path.join(D,'timeline.json'),JSON.stringify({W,H,clips}));console.log('ok',errs);return}
start('meet',[760,520]);say('いつもどおり Meet に参加します');await shot(0);hold(700);
for(const n of [4,11,20]){await m.evaluate(n=>join(n),n);await sleep(5200);await shot(200);hold(n===20?300:450)}
say('上の表示が、記録できた人数です');cam(W/2,110,1.9,800);add({op:'move',x:W/2+20,y:30,ms:700});await m.mouse.move(W/2,30);await sleep(400);await shot(160);hold(2000);cam(W/2,H/2,1,700);await m.mouse.move(W/2,H/2);await sleep(400);await shot(160);
say('会議が終わったら、退出するだけです');
const opened=c.waitForEvent('page');{const [x,y]=await go(m.locator('.end'));hold(300);add({op:'click'});await m.mouse.click(x,y)}
const a=await opened;await sleep(1500);await a.screenshot({path:path.join(D,'a.png')});console.log(a.url().slice(-60));await a.waitForSelector('#filters button');await a.setViewportSize({width:W,height:H});await a.bringToFront();await sleep(700);
page=a;say('確認の画面が自動で開きます');await shot(350);hold(1500);
// 3. Checking
const B=t=>a.locator('#barActions button',{hasText:t});
start('check',[620,560]);say('黄色の項目を、番号の順に確認します');await shot(0);hold(1100);
cam(768,H*.62,1.3,800);say('① 要確認：同じ人なら「出席」にします');await press(B('まとめて出席'),{ms:900,before:1300});hold(500);
say('② 未照合：会議室の iPad などは「照合から外す」');await press(a.locator('#table tr',{hasText:'iPad'}).getByRole('button',{name:'照合から外す'}),{before:1500});hold(500);
say('名簿にいない参加者は、問題なければそのまま次へ');await press(B('このまま'),{before:1100});hold(400);
say('③ 欠席候補：参加の記録がない人を欠席にします');await press(B('まとめて欠席'),{before:1500});cam(W/2,H/2,1,700);
say('これで確認は終わりです');hold(1500);
// 4. Copying
start('copy',[620,420]);await sleep(10500);say('「出席者をコピー」を押します');await shot(0);hold(500);await press(a.locator('#copyPresent'));
say('このまま貼り付けられる文になっています');cam(W/2,H/2,1.4,700);hold(1700);await press(a.locator('#doCopyPresent'),{before:500});cam(W/2,H/2,1,600);
say('欠席者も同じように、一人一行でコピーできます');await press(a.locator('#copy'));cam(W/2,H/2,1.4,700);hold(900);await press(a.locator('#doCopyAbsent'),{before:300});cam(W/2,H/2,1,600);say('あとはチャットに貼り付けて報告します');hold(1400);
fs.writeFileSync(path.join(D,'timeline.json'),JSON.stringify({W,H,clips}));console.log(clips.map(k=>k.id+' '+k.ops.length).join(', '),errs);
}catch(e){await page?.screenshot({path:path.join(D,'fail.png')});throw e}finally{await c.close()}
})().catch(e=>{console.error(e.stack);process.exit(1)});
