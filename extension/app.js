'use strict';
// The notebook starts here (loaded last): buttons that belong to no other part, and redrawing when the stored
// data changes.
click('att',()=>openList('att'));click('cmp',()=>openList('cmp'));
click('manage',()=>editor(false));click('newRoster',()=>editor(true));click('startRoster',()=>editor(!groups().length));
click('prefs',()=>{$('showChip').checked=!cache.chipHidden;$('prefsDialog').showModal()});
$('showChip').onchange=()=>db.set({chipHidden:!$('showChip').checked});
$('find').oninput=drawHistory;
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
for(const d of document.querySelectorAll('dialog'))d.onclose=render;
window.onunhandledrejection=e=>note('操作を完了できませんでした。'+e.reason.message);

// ── Small menus (… and 書き出す) ──
// They close after a choice or a click elsewhere.
document.addEventListener('click',e=>{
  for(const m of document.querySelectorAll('details.menu[open]'))if(!m.contains(e.target)||e.target.closest('.menuList button'))m.open=false;
});
// One opened near the edge of a narrow window moves back inside it.
document.addEventListener('toggle',e=>{
  const list=e.target.open&&e.target.matches('details.menu')&&e.target.querySelector('.menuList');if(!list)return;
  list.style.translate='';
  const r=list.getBoundingClientRect(),over=r.right-document.documentElement.clientWidth+8;
  if(r.left<8)list.style.translate=8-r.left+'px';else if(over>0)list.style.translate=-over+'px';
},true);

// ── Redrawing ──
// During a call the record changes every few seconds. Redrawing replaces the buttons, so it waits while the
// mouse is pressed (the click would be lost) or a list in a row is open (it would close), and gives the keyboard
// focus back to the same button. A dialog keeps the page as it is; closing it redraws.
let pressed=false,due=false,release=0;
const dialogOpen=()=>!!document.querySelector('dialog[open]');
const listOpen=()=>Date.now()-pickedAt<30000&&document.activeElement?.matches('.rowActions select');
function refresh(){
  if(pressed||listOpen()){due=true;return}
  due=false;
  const controls=()=>[...document.querySelectorAll('#report button,.rowActions select')],was=document.activeElement,i=controls().indexOf(was);
  const name=b=>b?.getAttribute('aria-label')||b?.textContent;
  render();
  const now=controls()[i];
  if(i>=0&&!was.isConnected&&name(now)===name(was))now.focus({preventScroll:true});
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  for(const [key,{newValue}] of Object.entries(changes))if(newValue===undefined)delete cache[key];else cache[key]=newValue;
  if(!dialogOpen())refresh();
});
document.addEventListener('focusout',e=>{if(due&&e.target.matches?.('.rowActions select'))setTimeout(()=>{if(due&&!dialogOpen())refresh()})});
addEventListener('pointerdown',()=>{pressed=true;clearTimeout(release)},true);
for(const type of ['pointerup','pointercancel','blur'])addEventListener(type,()=>{
  clearTimeout(release);
  release=setTimeout(()=>{
    pressed=false;
    if(due){due=false;if(!dialogOpen())refresh()}
  });
},type!=='blur');

// ── Start ──
document.addEventListener('DOMContentLoaded',async()=>{
  cache=await db.get(null);
  // ?open=roster (from the guide): the roster editor at once.
  const panel=new URLSearchParams(location.search).get('open');
  if(panel)history.replaceState(null,'',location.pathname+location.hash);
  select(location.hash.slice(1));
  if(panel==='roster')editor(false);
});
