'use strict';
const inside=location.protocol==='chrome-extension:';
if(inside){
  document.documentElement.classList.add('inside');
  const manifest=chrome.runtime.getManifest();
  document.getElementById('version').textContent=manifest.version;
  document.getElementById('mode').textContent='Tenko '+manifest.version+' を導入済み';
}
const links=Array.from(document.querySelectorAll('nav a'));
const anchors=links.map(a=>document.getElementById(a.hash.slice(1)));
function mark(){
  let index=0;
  for(let i=0;i<anchors.length;i++)if(anchors[i].getBoundingClientRect().top<=112)index=i;
  if(window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-2)index=anchors.length-1;
  for(const [i,link] of links.entries()){
    if(i===index)link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll',mark,{passive:true});
window.addEventListener('resize',mark);
mark();
let opened=[];
window.addEventListener('beforeprint',()=>{
  opened=Array.from(document.querySelectorAll('details:not([open])'));
  opened.forEach(d=>d.open=true);
});
window.addEventListener('afterprint',()=>opened.forEach(d=>d.open=false));
// 不具合の報告: version, browser and OS only (no names, no meeting data).
const envButton=document.getElementById('copyEnv');
if(envButton)envButton.addEventListener('click',async()=>{
  const ua=navigator.userAgent,chromeVersion=(ua.match(/Chrome\/([\d.]+)/)||[])[1]||'不明';
  const os=/Windows NT 10/.test(ua)?'Windows 10/11':/Mac OS X/.test(ua)?'macOS':/CrOS/.test(ua)?'ChromeOS':/Linux/.test(ua)?'Linux':'不明';
  const text=['Tenko: '+(inside?chrome.runtime.getManifest().version:'未導入（ファイルから表示）'),'Chrome: '+chromeVersion,'OS: '+os,'言語: '+navigator.language].join('\n');
  const done=document.getElementById('copyEnvDone');
  try{await navigator.clipboard.writeText(text);done.textContent='コピーしました。報告に貼り付けてください。'}
  catch{done.textContent=text.replace(/\n/g,' ／ ')}
});
