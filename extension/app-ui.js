'use strict';
// The notebook (index.html): small tools for drawing the page, and the message at the bottom.
const $=id=>document.getElementById(id);
const text=(id,v)=>$(id).textContent=v;
const click=(id,fn)=>$(id).onclick=fn;
function el(tag,v,cls){
  const e=document.createElement(tag);e.textContent=v??'';if(cls)e.className=cls;return e;
}
const button=(v,fn,cls)=>{const b=el('button',v,cls);b.onclick=fn;return b};
// A button of a form that must not send it.
const plainButton=(v,fn,cls)=>{const b=button(v,fn,cls);b.type='button';return b};

const day=t=>new Date(t).toLocaleDateString('ja-JP',{year:'numeric',month:'2-digit',day:'2-digit'});
const time=t=>new Date(t).toTimeString().slice(0,8);
const clock=t=>time(t).slice(0,5);
function dur(ms){
  if(ms==null)return '—';
  const n=Math.floor(ms/1000);
  return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(n=>String(n).padStart(2,'0')).join(':');
}
// "山田、佐藤 ほか": the first names of a list.
const someNames=(people,max=5)=>people.slice(0,max).map(p=>p.name).join('、')+(people.length>max?' ほか':'');

const pillLook={'参加中':'good','出席':'good','欠席':'gone','欠席候補':'bad','未参加':'bad','要確認':'warn','未照合':'warn','確認待ち':'warn','記録不足':'warn'};
const pill=state=>el('span',state,'pill '+(pillLook[state]||''));

// Cells: text or elements. empty: what to say instead of a table without rows.
function table(headers,rows,empty,cls='',into='table'){
  if(!rows.length){const box=el('div','','empty');box.append(empty);return $(into).replaceChildren(box)}
  const t=el('table','',cls),head=t.createTHead().insertRow(),body=t.createTBody();
  for(const h of headers){const th=el('th',h);th.scope='col';head.append(th)}
  for(const line of rows){
    const tr=body.insertRow();
    for(const v of line)tr.insertCell().append(v instanceof Node?v:document.createTextNode(v??'—'));
  }
  $(into).replaceChildren(t);
}

// The message at the bottom. undo: shows 「元に戻す」 and runs it when pressed.
let toastTimer;
function note(msg,ms=3500,undo){
  const box=$('toast'),hide=()=>box.hidden=true;
  (document.querySelector('dialog[open]')||document.body).append(box);
  box.hidden=false;box.replaceChildren(el('span',msg));clearTimeout(toastTimer);
  if(undo)box.append(button('元に戻す',()=>{hide();undo()}));
  toastTimer=setTimeout(hide,ms);
}
// A line of warnings, shown only when there are any.
function warn(id,...lines){
  const v=lines.filter(Boolean).join(' ');
  $(id).hidden=!v;text(id,v);
}
