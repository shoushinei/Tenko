'use strict';
// 通信の記録: the network record on its own, next to the screen record, to check how the two line up.
let netRows=[];  // the table, as its CSV and Excel get it

function screenMatch(d){
  const names=[d.name,...(d.names||[])],fits=p=>names.some(v=>sameName(v,p.name));
  const byId=record.people.find(p=>p.ids.includes('id:'+d.id));
  if(byId&&fits(byId))return {p:byId,how:'ID 一致'};
  const byName=record.people.filter(fits),only=byName.length===1&&byName[0];
  // The screen gave this device's ID to someone else's name (merge.js leaves that entry out).
  if(byId)return only?{p:only,how:'名前一致（画面の読み違いあり）'}:{how:'画面の読み違い'};
  return only?{p:only,how:'名前一致'}:{how:byName.length?'同名が複数':'画面記録なし'};
}
function drawNetwork(){
  const {devices,stats}=record.net,list=Object.values(devices).sort((a,b)=>a.first-b.first),links=list.map(screenMatch);
  const heads=['表示名','端末 ID','状態','初回受信','最終受信','入室回数','区分','画面記録との対応'];
  const rows=list.map((d,i)=>{
    const name=el('div',d.name||'（名前なし）');
    if(d.names.length)name.append(el('small','以前の表示名 '+d.names.join('、')));
    const kind=[d.self?'自分':'',d.primary?'従属端末':'',d.src.includes('sync')?'初期一覧':''].filter(Boolean).join(' / ')||'—';
    const state=d.state==='left'?'退出':meeting.end?'記録済み':'参加中';
    return [name,el('small',d.id),pill(state),time(d.first),time(d.last),d.events.filter(e=>e[0]==='joined').length,kind,links[i].how];
  });
  table(heads,rows,'通信から参加者を読み取れていません','','netTable');
  netRows=[heads,...rows.map((r,i)=>[list[i].name,list[i].id,r[2].textContent,...r.slice(3)])];
  drawNetworkFoot(list,links,stats);
}
function drawNetworkFoot(list,links,st){
  const main=list.filter(d=>!d.primary).length,byId=links.filter(x=>x.how==='ID 一致').length;
  const linked=new Set(links.map(x=>x.p)),screenOnly=record.people.filter(p=>!linked.has(p)).map(p=>p.name);
  const counts=o=>Object.entries(o||{}).map(([k,v])=>k+' ×'+v).join('、')||'なし';
  const lines=['通信で確認した端末 '+main+'件（従属端末 '+(list.length-main)+'件）・ 画面記録 '+record.people.length+'名 ・ 端末 ID が画面の ID と一致 '+byId+'件',
    '画面記録のみ：'+(screenOnly.join('、')||'なし'),
    '受信 '+st.msgs+'件（'+Math.round(st.bytes/1024)+' KB）・ 端末情報 '+st.decoded+'件 ・ 初期一覧 '+st.syncs+'回（'+st.syncDevices+'端末）・ 解析失敗 '+st.failed+'件',
    'DataChannel：'+counts(st.channels),
    '端末情報を含まないメッセージの構造：'+counts(st.outlines)];
  $('netFoot').replaceChildren(...lines.flatMap((v,i)=>i?[el('br'),el('span',v)]:[el('span',v)]));
}
$('netBox').ontoggle=()=>render();
