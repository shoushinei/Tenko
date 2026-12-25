'use strict';
const $=id=>document.getElementById(id),db=chrome.storage.local;
let cache={},chosen='',mode='att',modeFor=null,filter=null,s,raw,mergeInfo,g,match,exportRows=[],editing,toastTimer;
const text=(id,v)=>$(id).textContent=v;
const click=(id,fn)=>$(id).onclick=fn;
function el(tag,v,cls){
  const e=document.createElement(tag);e.textContent=v??'';if(cls)e.className=cls;return e;
}
const button=(v,fn,cls)=>{const b=el('button',v,cls);b.onclick=fn;return b};
const day=t=>new Date(t).toLocaleDateString('ja-JP',{year:'numeric',month:'2-digit',day:'2-digit'});
const time=t=>new Date(t).toTimeString().slice(0,8);
function dur(ms){
  if(ms==null)return '—';
  const n=Math.floor(ms/1000);
  return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(n=>String(n).padStart(2,'0')).join(':');
}
const period=p=>p.spans.map(z=>time(z.start)+' – '+(z.closed?time(z.end):p.visible?'参加中':time(z.end)+'?')).join(' / ');
const lengthMs=p=>p.spans.reduce((n,z)=>n+z.end-z.start,0);
const records=()=>Object.entries(cache).filter(([k])=>k.startsWith('meet:')).map(([,m])=>m).sort((a,b)=>(b.end||b.last)-(a.end||a.last));
const groups=()=>Object.values(cache.groups||{});
const settingKey=()=> 'settings:'+chosen;
const settings=()=>cache[settingKey()]||{};
const choiceKey=()=>'choices';
const decisions=()=>settings()[choiceKey()]||{};
const groupId=()=>settings().group??s?.roster??'';
const groupLabel=r=>r.name+'　'+r.rows.length+'名';
function note(msg,ms=3500){
  const modal=document.querySelector('dialog[open]');
  (modal||document.body).append($('toast'));
  $('toast').hidden=false;text('toast',msg);clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('toast').hidden=true,ms);
}
async function save(values){await db.set(values);Object.assign(cache,values);refresh()}
function select(id){
  chosen=id;modeFor=null;filter=null;
  history.replaceState(null,'','#'+id);
  render();
}
// Number of participants per stored record (a changed record is a new object).
const headcount=new WeakMap();
function nav(){
  const list=records(),q=$('find').value.toLowerCase();
  text('num',list.length+'件');$('history').replaceChildren();
  for(const entry of list){
    const a=entry;
    if(!(a.title+' '+a.code+' '+day(a.start)).toLowerCase().includes(q))continue;
    const b=button('',()=>select(a.id),'history'+(a.id===chosen?' selected':''));
    if(!headcount.has(a))headcount.set(a,mergePeople(a).people.length);
    const count=headcount.get(a);
    b.append(el('b',a.title),el('small',day(a.start)+'　'+time(a.start).slice(0,5)+'　'+count+'名'),
      el('small',!a.end?'● 記録中':a.reason==='手動保存'?'手動保存':a.code));
    $('history').append(b);
  }
  if(!$('history').children.length)$('history').append(el('p',list.length?'検索結果がありません':'まだ会議はありません','note'));
}
function options(select,blank,selected){
  // Unchanged: leave it, an open list would close (this runs every few seconds during a call).
  const labels=[blank,...groups().map(groupLabel)].join('\n');
  if(select.dataset.labels===labels&&select.options.length===groups().length+1&&groups().every((r,i)=>select.options[i+1].value===r.id)){select.value=selected||'';return}
  select.dataset.labels=labels;
  select.replaceChildren(new Option(blank,''));
  for(const r of groups())select.add(new Option(groupLabel(r),r.id));
  select.value=selected||'';
}
function pill(v){return el('span',v,'pill '+(['参加中','出席'].includes(v)?'good':['欠席','欠席候補'].includes(v)?'bad':['未参加','要確認','確認待ち','記録不足'].includes(v)?'warn':''))}
function table(headers,rows,empty){
  const t=el('table'),head=t.createTHead().insertRow(),body=t.createTBody();
  for(const h of headers)head.append(el('th',h));
  for(const line of rows){
    const tr=body.insertRow();
    for(const v of line)tr.insertCell().append(v instanceof Node?v:document.createTextNode(v??'—'));
  }
  $('table').replaceChildren(rows.length?t:el('div',empty,'empty'));
}
function render(){
  if(!cache['meet:'+chosen])chosen=records()[0]?.id||'';
  nav();raw=cache['meet:'+chosen];
  $('welcome').hidden=!!raw;$('report').hidden=!raw;
  if(!raw){s=null;return}
  // Attendance uses the screen record plus Meet's own participant updates (see merge.js).
  const merged=mergePeople(raw);
  s={...raw,people:merged.people};mergeInfo=merged.info;
  g=cache.groups?.[groupId()];
  match=g?compare(s,g,decisions(),settings().early):null;
  // A meeting opens on 名簿照合 when it has a roster (that is what it is for), otherwise on 参加記録.
  if(modeFor!==chosen){modeFor=chosen;mode=g?'cmp':'att'}
  if(mode==='net'&&!s.net)mode='att';
  const ended=!!s.end, cmp=mode==='cmp', netMode=mode==='net';
  $('remove').hidden=!ended;$('exportMeeting').hidden=!ended;$('save').hidden=ended;
  text('title',s.title);text('eyebrow',(ended?'記録済み　/　'+s.reason:'● 記録中')+'　 ·　'+s.code);
  text('meta',day(s.start)+'　'+time(s.start)+' 〜 '+(ended?(day(s.start)===day(s.end)?'':day(s.end)+' ')+time(s.end):'現在')+'　　対象時間 '+dur((s.end||s.last)-s.start));
  const n=state=>match?.items.filter(x=>x.state===state).length;
  const open=ended?'欠席候補':'未参加';
  // Cards double as shortcuts: each opens the list it counts.
  const go=(m,f)=>()=>{mode=m;filter=f;render()};
  const stat=g?[['記録した参加者',s.people.length,'参加記録を見る',go('att')],['名簿の出席',n('出席')+' / '+g.rows.length,'',go('cmp','出席')],
    ['要確認',n('要確認'),n('要確認')?'確認する':'',go('cmp','要確認'),n('要確認')?'todo':''],
    // During the call people not there yet are 未参加; the card turns into the absence card once one is confirmed.
    ended||n('欠席')?['欠席（確定）',n('欠席')+'名',n(open)?'ほかに'+open+' '+n(open)+'名（未確定）':ended?'未確定の欠席候補なし':'ほかに未参加の人はいません',go('cmp',n(open)?open:'欠席'),ended&&n(open)?'todo bad':'']:['未参加',n('未参加'),'',go('cmp','未参加')]]:
    [['記録した参加者',s.people.length,'',go('att')],['Meet の表示人数（最大）',s.peak||'—'],
     ['名簿照合','未設定','名簿を登録すると欠席者がわかります',()=>editor(true),'setup']];
  $('stats').replaceChildren(...stat.map(([k,v,sub,act,cls])=>{
    const d=el(act?'button':'div',k,'stat'+(cls?' '+cls:''));if(act){d.type='button';d.onclick=act}
    d.append(el('b',v));if(sub)d.append(el('small',sub));return d;
  }));
  // Network first (merge.js): the screen record only matters when the network is missing or off.
  const info=mergeInfo,screenGap=!raw.full||raw.gap||raw.peak>raw.people.length;
  const warn=[
    !s.people.length?'参加者名を取得できていません。Meet の参加者欄を確認してください。欠席は判定できません。':'',
    s.people.length&&!info.used&&!raw.net&&screenGap?'通信の記録がないため画面の記録だけで判定しています。参加者欄を十分に確認できなかった時間があり、記録漏れや滞在時間の誤差にご注意ください。':'',
    raw.net&&!info.devices&&raw.people.length?'通信から参加者を受信できませんでした。画面の記録だけで判定しています。':'',
    info.screenOnly?'通信では確認できなかった '+info.screenOnly+'名を画面の記録で補いました（取得元「画面のみ」）。':'',
    info.sameName?'同じ名前の参加者がいるため、画面と通信の対応を名前だけでは決められませんでした。人数は多い方に合わせています。':'',
    info.used&&info.failed>5&&info.failed>info.decoded?'通信の解析に失敗が多く、記録できていない人がいる可能性があります。':'',
  ].filter(Boolean).join(' ');
  $('warning').hidden=!warn;text('warning',warn);
  $('att').classList.toggle('active',!cmp&&!netMode);$('cmp').classList.toggle('active',cmp);
  $('netTab').hidden=!s.net;$('netTab').classList.toggle('active',netMode);
  $('rosterTools').hidden=!cmp;
  if(netMode)renderNet();
  else if(!cmp){
    const heads=['表示名','取得元','状態','初回確認','最終確認','滞在時間','入室回数'];
    const rows=s.people.map(p=>{
      const name=el('div',p.name);
      if(p.altNames?.length)name.append(el('small','別の表示名 '+p.altNames.join('、')));
      if(p.spans.length>1)name.append(el('small',period(p)));
      const state=ended?'記録済み':p.visible?'参加中':p.spans.at(-1).closed?'退出':'確認待ち';
      return [name,el('small',p.src||'画面'),pill(state),time(p.spans[0].start),time(p.spans.at(-1).end),dur(lengthMs(p)),p.spans.length];
    });
    table(heads,rows,'参加者の記録がありません');
    exportRows=[[...heads,'入退室の内訳'],...rows.map((r,i)=>[s.people[i].name,r[1].textContent,r[2].textContent,...r.slice(3),period(s.people[i])])];
    text('foot',g?'予定名簿「'+g.name+'」と照合中。「名簿照合」で欠席候補を確認できます。':'「名簿照合」で予定名簿を選択すると、欠席候補を確認できます。');
  }else{
    options($('which'),'予定名簿を選択',g?.id);$('filters').replaceChildren();
    $('copy').disabled=!n('欠席');$('copyPresent').disabled=!g;
    // A greyed-out button says why, in a line under it.
    const why=!g||n('欠席')?'':!ended&&n('未参加')?'欠席者をコピーするには、「未参加」の人を「欠席にする」で確定してください（会議中でも確定できます）。':n('欠席候補')?'欠席者をコピーするには、まず欠席候補を確認して欠席を確定してください。':'欠席者はいません。';
    $('copy').title=why;text('copyWhy',why);$('copyWhy').hidden=!why;
    exportRows=[];
    if(!g){
      table([],[],'「＋ 名簿」から氏名を貼り付けるか、登録済みの予定名簿を選んでください。');text('foot','');text('flow','');
    }else{
      // Participants no roster row took: 未照合, or 除外 once left out (also left out of 出席者をコピー).
      const omit=omitted(),self=selfKeys(),seen=new Set(nowKeys(settings().seenExtra||[]));
      const list=[...match.items,...match.extra.map(p=>omit.has(p.key)?{p,state:'除外',reason:self.has(p.key)?'自分（自動で除外）':'照合から外した'}:
        {p,state:'未照合',reason:'名簿との対応なし'+(seen.has(p.key)?'（確認済み）':'')})];
      // Order of work: 欠席候補 and 要確認 first, then 未照合, a look at 出席, then copy or export.
      const cats=['全員',open,'要確認','未照合','出席','欠席','除外','記録不足'].filter(k=>!['記録不足','除外',ended?'':'欠席'].includes(k)||list.some(x=>x.state===k));
      const subset=k=>list.filter(x=>k==='全員'?!!x.a:x.state===k);
      const unseen=subset('未照合').filter(x=>!seen.has(x.p.key));
      const todo={'欠席候補':ended&&subset('欠席候補').length,'要確認':subset('要確認').length,'未照合':unseen.length};
      if(!cats.includes(filter))filter=cats.find(k=>todo[k])||'全員';
      for(const k of cats)$('filters').append(button((k==='全員'?'名簿全員':k)+' '+subset(k).length,()=>{filter=k;render()},
        [filter===k?'active':'',todo[k]?'todo'+(k==='欠席候補'?' bad':''):''].filter(Boolean).join(' ')));
      const left=cats.filter(k=>todo[k]);
      $('flow').className='flow'+(left.length?'':' done');
      text('flow',left.length?'確認が必要：'+left.map(k=>k+' '+(k==='未照合'?unseen.length:subset(k).length)+'名').join(' → ')+'（色の付いた項目。確認すると色が消えます）':
        ended?'確認が終わりました。出席の一覧を確認して、「出席者をコピー」「欠席者をコピー」または CSV・Excel で出力してください。':
        n('未参加')?'会議中です。未参加の人は会議が終わってから確認します。今の時点で欠席に確定することもできます（「未参加」→「欠席にする」）。':'会議中です。今の時点の確認は終わりました。このあと参加した人には、また色が付きます。');
      const unsure=subset('要確認'),plan=firstChoices(unsure);
      if(filter==='要確認'&&plan.length)$('filters').append(button('この '+plan.length+'名を第一候補で出席にする',async()=>{
        if(!confirm('次の組み合わせで出席にしますか？\n'+plan.map(([x,,name])=>x.a.name+' → '+name).join('\n')+(plan.length<unsure.length?'\n\n候補が重なる '+(unsure.length-plan.length)+'名はそのままにします。':'')+'\n\n表示名は別名として名簿に覚え、次回から自動で照合します。'))return;
        await decide(plan);note(plan.length+'名を出席にしました');
      },'good'));
      const pending=subset(open);
      if(filter===open&&pending.length&&s.people.length)$('filters').append(button('この '+pending.length+'名をすべて欠席にする',async()=>{
        if(!(ended?confirm('欠席候補の '+pending.length+'名をすべて欠席として確定しますか？\n'+pending.map(x=>x.a.name).join('、')):sureNow(pending)))return;
        await decide(pending.map(x=>[x,'absent']));note(pending.length+'名を欠席にしました');
      },'quick'));
      // 未照合 is usually left as it is: one button marks it checked. Changes are per row, on purpose.
      if(filter==='未照合'&&unseen.length)$('filters').append(button('未照合の確認を完了',async()=>{
        await save({[settingKey()]:{...settings(),group:g.id,seenExtra:[...seen,...unseen.map(x=>x.p.key)]}});
        note('未照合の確認を完了しました。'+(ended?'':'このあと入室した人は、また色が付きます。'));
      },'good'));
      const view=subset(filter);
      const heads=['名簿氏名','Meet 表示名','判定','理由'];
      table([...heads,'確認'],view.map(x=>{
        const name=el('div',x.a?.name||'—');
        if(x.a)name.append(el('small',[x.a.num,x.a.dept].filter(Boolean).join(' / ')));
        return [name,x.p?.name||x.choices?.map(c=>c.p.name).join('、')||'—',pill(x.state),reasonOf(x),x.a?rowActions(x):extraActions(x)];
      }),'この条件に該当する人はいません');
      exportRows=[[...heads,'取得元','ID','所属','予定名簿'],...view.map(x=>[x.a?.name,x.p?.name,x.state,x.reason,x.p?.src||'',x.a?.num,x.a?.dept,g.name])];
      text('foot','予定名簿 '+g.rows.length+'名 ＋ 未照合の参加記録 '+subset('未照合').length+'件'+(subset('除外').length?'（除外 '+subset('除外').length+'件）':'')+'。要確認は「出席：表示名」、'+open+'は「欠席にする」、未照合は「名簿に追加」「照合から外す」の1クリックで処理できます（「出席」「欠席」「除外」から取り消し可）。コピーは確定した欠席者のみ、ファイル出力は表示中の行が対象です。');
    }
  }
  for(const id of ['csv','excel','pdf'])$(id).disabled=exportRows.length<=1;
}
// Absences during the call: asked every time, because people may still join.
const sureNow=items=>confirm('まだ会議中です。今の時点で、次の '+items.length+'名を欠席に確定していいですか？\n'+items.map(x=>x.a.name).join('、')+
  '\n\nこのあと参加した場合は「要確認」に出るので、出席に直せます。');
const reasonOf=x=>x.reason+(x.p?.src==='通信のみ'?'（通信のみで確認）':'');
// The network record on its own, next to the screen record, to check how the two line up.
const squash=v=>String(v||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
function netLink(d){
  const byId=raw.people.find(p=>p.ids.includes('id:'+d.id));
  const names=[d.name,...(d.names||[])];
  if(byId&&names.some(v=>sameName(v,byId.name)))return {p:byId,how:'ID 一致'};
  // The screen gave this device's ID to someone else's name (merge.js leaves that entry out).
  const same=raw.people.filter(p=>names.some(v=>sameName(v,p.name)));
  if(byId)return same.length===1?{p:same[0],how:'名前一致（画面の読み違いあり）'}:{how:'画面の読み違い'};
  return same.length===1?{p:same[0],how:'名前一致'}:same.length>1?{how:'同名が複数'}:{how:'画面記録なし'};
}
function renderNet(){
  const n=s.net,list=Object.values(n.devices).sort((a,b)=>a.first-b.first),links=new Map(list.map(d=>[d,netLink(d)]));
  const heads=['表示名','端末 ID','状態','初回受信','最終受信','入室回数','区分','画面記録との対応'];
  const rows=list.map(d=>{
    const name=el('div',d.name||'（名前なし）');
    if(d.names.length)name.append(el('small','以前の表示名 '+d.names.join('、')));
    const kind=[d.self?'自分':'',d.primary?'従属端末':'',d.src.includes('sync')?'初期一覧':''].filter(Boolean).join(' / ')||'—';
    const state=d.state==='left'?'退出':s.end?'記録済み':'参加中';
    return [name,el('small',d.id),pill(state),time(d.first),time(d.last),d.events.filter(e=>e[0]==='joined').length,kind,links.get(d).how];
  });
  table(heads,rows,'通信から参加者を読み取れていません');
  exportRows=[heads,...rows.map((r,i)=>[list[i].name,list[i].id,r[2].textContent,...r.slice(3)])];
  const st=n.stats,main=list.filter(d=>!d.primary);
  const used=new Set([...links.values()].map(x=>x.p).filter(Boolean));
  const domOnly=raw.people.filter(p=>!used.has(p)).map(p=>p.name);
  const idHits=[...links.values()].filter(x=>x.how==='ID 一致').length;
  const fmt=o=>Object.entries(o||{}).map(([k,v])=>k+' ×'+v).join('、')||'なし';
  $('foot').replaceChildren(
    el('span','通信で確認した端末 '+main.length+'件（従属端末 '+(list.length-main.length)+'件）・ 画面記録 '+raw.people.length+'名 ・ 端末 ID が画面の ID と一致 '+idHits+'件'),el('br'),
    el('span','画面記録のみ：'+(domOnly.join('、')||'なし')),el('br'),
    el('span','受信 '+st.msgs+'件（'+Math.round(st.bytes/1024)+' KB）・ 端末情報 '+st.decoded+'件 ・ 初期一覧 '+st.syncs+'回（'+st.syncDevices+'端末）・ 解析失敗 '+st.failed+'件'),el('br'),
    el('span','DataChannel：'+fmt(st.channels)),el('br'),
    el('span','端末情報を含まないメッセージの構造：'+fmt(st.outlines)));
}
// One click from the list: 欠席候補 → 欠席 (and back), without opening the dialog.
function rowActions(x){
  const box=el('div','','rowActions');
  if(x.state==='欠席候補'||x.state==='未参加'&&s.people.length)box.append(button('欠席にする',async()=>{if(!s.end&&!sureNow([x]))return;await decide([[x,'absent']]);note(x.a.name+' を欠席にしました')},'quick'));
  if(x.state==='欠席'&&decisions()[x.a.key]==='absent')box.append(button('欠席を取り消す',async()=>{await decide([[x]]);note(x.a.name+' を'+(s.end?'欠席候補':'未参加')+'に戻しました')}));
  // 要確認: one button per candidate (up to 3) links the roster name to that participant as 出席.
  if(x.state==='要確認')for(const c of (x.choices||[]).slice(0,3)){
    const b=button('出席：'+c.p.name,async()=>{await decide([[x,c.p.key]]);note(x.a.name+' を「'+c.p.name+'」で出席にしました（次回はこの表示名で自動照合）')},'good');
    b.title=c.p.name;box.append(b);
  }
  if(x.late)box.append(button('欠席のまま',async()=>{await decide([[x,'absent']]);note(x.a.name+' を欠席のままにしました')}));
  if(x.state==='出席'&&decisions()[x.a.key]&&decisions()[x.a.key]!=='absent')box.append(button('紐付けを外す',async()=>{await decide([[x]]);note(x.a.name+' の紐付けと、覚えた表示名を外しました')}));
  box.append(button('判定を修正',()=>review(x)));
  return box;
}
// 未照合: add to the roster (linked as 出席 here) or leave out. 除外: put back.
function extraActions(x){
  const box=el('div','','rowActions');
  if(x.state==='未照合')box.append(button('名簿に追加',()=>addToRoster([x.p])),
    button('照合から外す',async()=>{await setOmit([x.p],true);note(x.p.name+' を照合から外しました')}));
  else box.append(button('戻す',async()=>{await setOmit([x.p],false);note(x.p.name+' を未照合に戻しました')}));
  return box;
}
// Stored participant keys as they are now (see hasKey in match.js).
const personOf=k=>s.people.find(p=>hasKey(p,k));
const nowKeys=list=>list.map(k=>personOf(k)?.key??k);
const omitted=()=>new Set(nowKeys(settings().omitExtra??[...selfKeys()]));
async function setOmit(people,on){
  const next=omitted();
  for(const p of people)on?next.add(p.key):next.delete(p.key);
  await save({[settingKey()]:{...settings(),group:g.id,omitExtra:[...next]}});
}
// New roster rows under the Meet name without a reading in brackets; the full Meet name becomes an alias so
// the next meeting matches it on its own. Linked as 出席 in this meeting.
async function addToRoster(people){
  const rows=people.map(p=>{const name=tidyMeet(p.name)||p.name;return newMember(name,name===p.name?[]:[p.name])});
  if(!confirm('名簿「'+g.name+'」に次の '+rows.length+'名を追加し、この会議では出席にしますか？\n'+rows.map(r=>r.name).join('、')+
    '\n\nこの名簿を使う他の会議の照合にも反映されます。名簿から外すときは「＋ 名簿」で編集してください。'))return;
  const ch={...decisions()},next=omitted();
  rows.forEach((r,i)=>{ch[r.key]=people[i].key;next.delete(people[i].key)});
  await save({groups:{...cache.groups,[g.id]:{...g,rows:[...g.rows,...rows]}},
    [settingKey()]:{...settings(),group:g.id,[choiceKey()]:ch,omitExtra:[...next]}});
  note(rows.length+'名を名簿「'+g.name+'」に追加しました');
}
// list: [[item, pick]]; pick = participant key, 'absent', or nothing to remove the decision.
// Linking a roster name to a participant also remembers that Meet name as the person's 別名, so the next
// meeting matches it without asking; removing the link forgets it again. learn=false: link only.
async function decide(list,learn=true){
  const ch={...decisions()},early={...settings().early},rows=g.rows.map(r=>({...r,aliases:[...(r.aliases||[])]}));
  let changed=false;
  const person=k=>k&&k!=='absent'&&personOf(k);
  for(const [x,pick] of list){
    const row=rows.find(r=>r.key===x.a.key),before=person(ch[x.a.key]);
    if(pick)ch[x.a.key]=pick;else delete ch[x.a.key];
    if(pick==='absent'&&!s.end){
      // Whoever is in the call now was seen when this was decided; only later arrivals reopen it (compare).
      const now=match.items.find(t=>t.a.key===x.a.key),known=[now?.p,...(now?.choices||[]).map(c=>c.p)].filter(Boolean);
      early[x.a.key]=[...new Set([...(early[x.a.key]||[]),...known.flatMap(p=>[p.key,...(p.keys||[])])])];
    }else delete early[x.a.key];
    if(!row)continue;
    if(!pick&&before&&row.aliases.includes(before.name)){row.aliases=row.aliases.filter(v=>v!==before.name);changed=true}
    const p=learn&&person(pick);
    if(p&&squash(p.name)!==squash(row.name)&&!row.aliases.includes(p.name)){row.aliases.push(p.name);changed=true}
  }
  const updates={[settingKey()]:{...settings(),group:g.id,[choiceKey()]:ch,early}};
  if(changed)updates.groups={...cache.groups,[g.id]:{...g,rows}};
  await save(updates);
}
// Each 要確認 row's best candidate, skipping a participant another row already took in this batch.
function firstChoices(items){
  const taken=new Set(),plan=[];
  for(const x of items){
    const c=(x.choices||[]).find(c=>!taken.has(c.p.key));
    if(c){taken.add(c.p.key);plan.push([x,c.p.key,c.p.name])}
  }
  return plan;
}
function review(x){
  editing=x.a.key;text('target',x.a.name+' の判定');
  const picks=$('pick');picks.replaceChildren(new Option('参加者を選択してください',''));
  if(s.people.length)picks.add(new Option(s.end?'欠席として確定':'欠席として確定（会議中）','absent'));
  const sorted=[...new Set([x.p,...(x.choices||[]).map(c=>c.p),...s.people].filter(Boolean))];
  for(const p of sorted){
    const other=match.items.find(t=>t.a.key!==editing&&t.p===p);
    const opt=new Option(p.name+'　'+time(p.spans[0].start)+'　#'+(s.people.indexOf(p)+1)+(other?'（'+other.a.name+' に割当済み）':''),p.key);
    opt.disabled=!!other;picks.add(opt);
  }
  picks.value=x.p?.key||'';$('remember').checked=true;$('choice').showModal();
}
$('matchForm').onsubmit=async e=>{
  e.preventDefault();
  const pick=$('pick').value;if(!pick)return note('参加者を選んでください');
  if(pick==='absent'&&!s.end&&!sureNow([match.items.find(t=>t.a.key===editing)]))return;
  await decide([[{a:{key:editing}},pick]],$('remember').checked);$('choice').close();note('判定を更新しました');
};
click('reset',async()=>{
  await decide([[{a:{key:editing}}]]);$('choice').close();
});
// Roster editor: a table of 氏名 and 別名 (Meet names remembered for that person). It edits a copy (draftRows);
// nothing is stored until 「保存して使用」. Rows keep their keys, so past decisions stay attached.
let draftRows=[],loadNumber=0,addedKeys=new Set();
function transferStatus(msg='',invalid=false){
  $('importStatus').hidden=!msg;
  $('importStatus').classList.toggle('invalid',invalid);
  text('importStatus',msg);
}
const named=()=>draftRows.filter(r=>r.name.trim());
function countNames(extra=0){
  const n=named().length+extra;
  text('rosterCount',n+'名');
  $('rosterBar').hidden=!n;$('exportMenu').hidden=!n;$('rosterFind').hidden=named().length<10;$('aliasHint').hidden=!draftRows.length;
}
function showNames(rows,added=[]){
  draftRows=rows.map(r=>({...r,aliases:[...(r.aliases||[])]}));addedKeys=new Set(added);
  $('rosterFind').value='';
  drawRows();
}
// Empty roster: one large box to paste or type the names into (one per line). A paste turns it into the list;
// typed names stay in the box (counted as you type) until 保存. Not on blur: the layout would jump under the click. Otherwise a plain list: the last row is always empty for one more person, and
// 別名 (optional) shows as small tags, with 「＋ 別名」 and 「×」 only on the row being pointed at.
function drawRows(focusNew=false){
  const box=$('rosterTable');
  if(!draftRows.length){
    const area=el('textarea');area.id='rosterPaste';area.rows=6;area.spellcheck=false;
    area.placeholder='ここに氏名を貼り付けるか、入力してください（一人一行）\n山田 太郎\n佐藤 花子\nExcel の「氏名」「別名」の列もそのまま貼り付けられます';
    area.setAttribute('aria-label','名簿の氏名（一人一行）');
    area.oninput=()=>countNames(rosterLines(area.value).length);
    area.onpaste=e=>{
      const v=e.clipboardData?.getData('text/plain')||'';if(!v.trim())return;
      e.preventDefault();takeArea(area.value+(area.value.trim()?'\n':'')+v,true);
    };
    box.className='pasteMode';box.replaceChildren(area);countNames();
    if(focusNew)area.focus();
    return;
  }
  box.className='';
  const q=squash($('rosterFind').value);
  const shown=draftRows.map((r,i)=>[r,i]).filter(([r])=>!q||[r.name,...r.aliases].some(v=>squash(v).includes(q)));
  countNames();
  const t=el('table'),body=t.createTBody();
  for(const [r,i] of shown)fillRow(body.insertRow(),r,i);
  if(!q)blankRow(body);
  else if(!shown.length){const c=body.insertRow().insertCell();c.colSpan=3;c.className='none';c.textContent='該当する人はいません'}
  box.replaceChildren(t);
  if(focusNew)body.querySelector('tr.blank input')?.focus();
}
function takeArea(value,focus=false){
  try{
    const rows=pastedRows(value);
    for(const r of rows){draftRows.push(r);addedKeys.add(r.key)}
    drawRows(focus);
    if(rows.length)transferStatus(rows.length+'名を入れました。確認して「保存して使用」を押してください。');
  }catch(err){transferStatus(err.message,true)}
}
function nameInput(){
  const name=el('input','','name');name.maxLength=110;name.setAttribute('aria-label','氏名');
  const fit=()=>name.size=Math.max(10,Math.min(40,[...name.value].length+3));
  name.addEventListener('input',fit);setTimeout(fit);
  name.onkeydown=e=>{
    if(e.key!=='Enter'||e.isComposing)return;
    e.preventDefault();
    name.closest('tr').nextElementSibling?.querySelector('input.name')?.focus();
  };
  name.onpaste=e=>{
    const v=e.clipboardData?.getData('text/plain')||'';
    if(!/[\n\t]/.test(v.trim()))return;
    e.preventDefault();
    try{
      const rows=pastedRows(v);
      for(const r of rows){draftRows.push(r);addedKeys.add(r.key)}
      drawRows(true);transferStatus(rows.length+'名を入れました。確認して「保存して使用」を押してください。');
    }catch(err){transferStatus(err.message,true)}
  };
  return name;
}
function fillRow(tr,r,i){
  tr.className=addedKeys.has(r.key)?'added':'';tr.dataset.key=r.key;
  tr.insertCell().textContent=i+1;tr.cells[0].className='no';
  const name=nameInput();name.value=r.name;bindName(name,r);
  const cell=tr.insertCell(),line=el('div','','who');line.append(name,aliasTags(r));cell.append(line);
  tr.insertCell().append(rowTools(r,line));tr.cells[2].className='act';
}
function bindName(name,r){name.placeholder='';name.oninput=()=>{r.name=name.value;countNames()}}
function aliasTags(r){
  const tags=el('span','','aliases');
  for(const a of r.aliases){
    const chip=el('span','','alias');chip.append(el('span',a));chip.title='別名：'+a;
    const x=button('×',()=>{r.aliases=r.aliases.filter(v=>v!==a);drawRows()});x.type='button';x.setAttribute('aria-label','別名 '+a+' を外す');
    chip.append(x);tags.append(chip);
  }
  return tags;
}
// 「＋ 別名」 opens a small field in place; Enter adds, Esc or leaving it empty closes it.
function rowTools(r,line){
  const box=el('span','','rowTools');
  const add=button('＋ 別名',()=>{
    if(line.querySelector('input.addAlias'))return line.querySelector('input.addAlias').focus();
    const more=el('input','','addAlias');more.placeholder='Meet の表示名';more.setAttribute('aria-label',r.name+' の別名');
    const done=()=>{const v=more.value.trim();if(v&&!r.aliases.includes(v))r.aliases.push(v);drawRows()};
    more.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter'){e.preventDefault();done()}if(e.key==='Escape'){e.preventDefault();e.stopPropagation();more.value='';done()}};
    more.onblur=done;line.append(more);more.focus();
  },'plain');add.type='button';add.className='plain addAliasBtn';
  const del=button('×',()=>{draftRows.splice(draftRows.indexOf(r),1);drawRows()},'del');del.type='button';del.title='この人を名簿から外す';
  del.setAttribute('aria-label',r.name+' を名簿から外す');
  box.append(add,del);return box;
}
function blankRow(body){
  const tr=body.insertRow();tr.className='blank';
  const name=nameInput();name.placeholder='氏名を追加…';
  tr.insertCell().className='no';
  const cell=tr.insertCell(),line=el('div','','who');cell.colSpan=2;line.append(name);cell.append(line);
  // First keystroke: this row becomes the person. Only cells around the input change, so it keeps focus
  // (and an IME composition in progress).
  name.oninput=()=>{
    if(!name.value.trim())return;
    const r={key:crypto.randomUUID(),name:name.value,kana:'',num:'',dept:'',aliases:[]};
    draftRows.push(r);addedKeys.add(r.key);
    tr.className='added';tr.dataset.key=r.key;tr.cells[0].textContent=draftRows.length;
    cell.colSpan=1;bindName(name,r);line.append(aliasTags(r));
    tr.insertCell().append(rowTools(r,line));tr.cells[2].className='act';
    blankRow(body);countNames();
  };
}
$('rosterFind').oninput=()=>drawRows();
// Pasted lines, or Excel/TSV: with a header (氏名, 別名 …), or two columns 氏名 and 別名 without one.
function pastedRows(value){
  if(!value.trim())return [];
  if(value.includes('\t')||/^(氏名|名前|姓名|参加者名)\s*,/.test(value)){
    const table=parseRows(value).filter(r=>r.some(v=>String(v).trim()));
    const headed=/^(氏名|名前|姓名|name|full name|参加者名|姓)$/i.test(String(table[0]?.[0]||'').trim());
    if(!headed&&table.every(r=>r.length<=2))
      return table.map(r=>newMember(String(r[0]).trim(),String(r[1]||'').split(/[|｜、]/).map(v=>v.trim()).filter(Boolean)));
    return rosterRows(table).map(r=>({...r,name:checkName(r.name)}));
  }
  const names=rosterLines(value);
  if(names.length>1&&/^(氏名|姓名|参加者名|名前)$/.test(names[0]))names.shift();
  return names.map(v=>newMember(v));
}
// Default name of a new roster: 「予定名簿 2026-12-22」 (today, local time), so the name tells when it was made.
function datedName(){
  const d=new Date(),two=n=>String(n).padStart(2,'0');
  return '予定名簿 '+d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());
}
// A roster name not used yet: base, base (2), base (3) …; except = the roster being edited.
function freeName(base,except){
  const taken=new Set(groups().filter(r=>r.id!==except).map(r=>r.name));
  let name=base;
  for(let i=2;taken.has(name);i++){const suffix=' ('+i+')';name=base.slice(0,80-suffix.length)+suffix}
  return name;
}
function fill(){
  ++loadNumber;
  const r=cache.groups?.[$('editGroup').value];
  $('groupName').value=r?.name||freeName(datedName());$('upload').value='';
  $('default').checked=!r||r.id===cache.defaultRoster;$('delGroup').hidden=!r;
  showNames(r?.rows||[]);
  transferStatus();
}
function editor(fresh){
  options($('editGroup'),'＋ 新規作成',fresh?'':g?.id||cache.defaultRoster||groups()[0]?.id);
  fill();$('editor').showModal();
}
function draft(){
  const name=checkName($('groupName').value.trim()||freeName(datedName(),$('editGroup').value));
  const area=$('rosterPaste');if(area?.value.trim())for(const r of pastedRows(area.value)){draftRows.push(r);addedKeys.add(r.key)}
  const rows=named().map(r=>({...r,name:checkName(r.name),aliases:[...new Set(r.aliases.map(v=>v.trim()).filter(Boolean))]}));
  if(!rows.length)throw Error('氏名を入力してください。');
  return {name,rows};
}
$('editGroup').onchange=fill;
function exportDraft(format){
  $('exportMenu').open=false;
  try{
    const {name,rows}=draft();
    downloadRoster(name,rows,format);
    transferStatus(rows.length+'名のダウンロードを開始しました。');
  }catch(err){transferStatus(err.message,true)}
}
click('exportRoster',()=>exportDraft('json'));click('exportNames',()=>exportDraft('txt'));
click('importRoster',()=>$('upload').click());
// Into an existing roster: same names keep their row (key, 別名; the file's 別名 are added), new names are added,
// names missing from the file are removed. Into 「＋ 新規作成」: a new roster.
function mergeRows(current,incoming){
  const left=[...current],rows=[],added=[];
  for(const r of incoming){
    const i=left.findIndex(o=>o.name.trim()===r.name);
    if(i<0){rows.push(r);added.push(r);continue}
    const [o]=left.splice(i,1);
    rows.push({...o,name:r.name,aliases:[...new Set([...o.aliases,...(r.aliases||[])])]});
  }
  return {rows,added,removed:left.filter(o=>o.name.trim())};
}
$('upload').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  const ticket=++loadNumber;
  e.target.value='';
  try{
    const result=await readRoster(f);
    if(ticket!==loadNumber||!$('editor').open)return;
    if($('editGroup').value){
      const {rows,added,removed}=mergeRows(draftRows,result.rows),list=v=>v.slice(0,5).map(r=>r.name).join('、')+(v.length>5?' ほか':'');
      showNames(rows,added.map(r=>r.key));
      transferStatus('ファイルと比べて：追加 '+added.length+'名'+(added.length?'（'+list(added)+'）':'')+'・削除 '+removed.length+'名'+(removed.length?'（'+list(removed)+'）':'')+
        '・そのまま '+(rows.length-added.length)+'名。別名は残しています。「保存して使用」で反映します（閉じれば取り消し）。');
      return;
    }
    $('groupName').value=freeName(result.name||datedName());
    $('default').checked=!cache.defaultRoster;
    $('delGroup').hidden=true;
    showNames(result.rows);
    transferStatus(result.rows.length+'名を読み込みました。「保存して使用」で新しい名簿として登録します。');
  }catch(err){if(ticket===loadNumber)transferStatus(err.message,true)}
};
$('rosterForm').onsubmit=async e=>{
  e.preventDefault();
  try{
    const {name,rows}=draft();
    const id=$('editGroup').value||crypto.randomUUID(),prev=cache.groups?.[id];
    if(prev && !confirm('この名簿を使用する過去の会議も再照合されます。更新しますか？'))return;
    const updates={groups:{...cache.groups,[id]:{id,name,rows}}};
    if($('default').checked)updates.defaultRoster=id;else if(cache.defaultRoster===id)updates.defaultRoster='';
    // The meeting on screen uses the saved roster, unless it already has another one: then ask, because
    // switching drops what was decided by hand in it.
    const same=groupId()===id,fixed=Object.keys(decisions()).length;
    if(s&&(same||!g||confirm('表示中の会議「'+s.title+'」の照合も、名簿「'+g.name+'」から「'+name+'」に切り替えますか？'+
      (fixed?'\nこの会議で手動で確定した '+fixed+'名の判定は解除されます。':'')+'\n\n「キャンセル」を選ぶと、名簿の保存だけ行います。'))){
      updates[settingKey()]=same?{...settings(),group:id}:{group:id};mode='cmp';filter=null;
    }
    await save(updates);$('editor').close();note(rows.length+'名の名簿を保存しました');
  }catch(err){note(err.message)}
};
click('delGroup',async()=>{
  const id=$('editGroup').value;if(!id||!confirm('この名簿と別名を削除しますか？ この名簿を使用した照合結果も参照できなくなります。'))return;
  const gs={...cache.groups};delete gs[id];
  await save({groups:gs,defaultRoster:cache.defaultRoster===id?'':cache.defaultRoster||''});$('editor').close();
});
$('which').onchange=async e=>{
  const id=e.target.value;
  if(['choices'].some(k=>Object.keys(settings()[k]||{}).length) && !confirm('名簿を変更すると今回の手動判定が解除されます。変更しますか？'))return render();
  filter=null;await save({[settingKey()]:{group:id}});
};
// 出席者をコピー: "A、B、C　計3+2名 Dさん、Eさん" — roster order, then participants not on the roster.
const tidyRoster=v=>String(v||'').trim().replace(/[\s\u3000]+/g,' ').replace(/(?<=[^\x00-\x7f]) (?=[^\x00-\x7f])/g,'');
const tidyMeet=v=>tidyRoster(String(v||'').replace(/\s*[（(][ぁ-ゖァ-ヺーｦ-ﾟ・\s\u3000]+[）)]\s*$/u,'')).replace(/さん$/,'');
function selfKeys(){
  const me=Object.values(s.net?.devices||{}).filter(d=>d.self);
  return new Set(s.people.filter(p=>p.self||me.some(d=>p.ids.includes('id:'+d.id)||squash(p.name)===squash(d.name))).map(p=>p.key));
}
function presentParts(){
  const present=match.items.filter(x=>x.state==='出席').map(x=>tidyRoster(x.a.name));
  const omit=omitted();
  const seen=new Set(),extras=[];
  for(const p of match.extra){
    const name=tidyMeet(p.name);
    if(!name||omit.has(p.key)||seen.has(squash(name)))continue;
    seen.add(squash(name));extras.push(name);
  }
  return {present,extras,omit};
}
function presentText(){
  const {present,extras}=presentParts();
  return present.join('、')+'　計'+present.length+(extras.length?'+'+extras.length+'名 '+extras.map(v=>v+'さん').join('、'):'名');
}
function fillPresent(){
  const {present,extras,omit}=presentParts(),self=selfKeys();
  $('extraList').replaceChildren();
  for(const p of match.extra){
    const box=document.createElement('input');box.type='checkbox';box.checked=!omit.has(p.key);
    box.onchange=async()=>{
      const next=new Set(presentParts().omit);
      if(box.checked)next.delete(p.key);else next.add(p.key);
      await db.set({[settingKey()]:{...settings(),omitExtra:[...next]}});cache[settingKey()]={...settings(),omitExtra:[...next]};
      fillPresent();
    };
    const label=el('label');label.append(box,document.createTextNode(tidyMeet(p.name)||p.name),el('small',(self.has(p.key)?'（自分）':'')+'　元の表示名 '+p.name));
    $('extraList').append(label);
  }
  if(!match.extra.length)$('extraList').append(el('span','いません','empty'));
  $('presentText').value=presentText();
  text('presentCount','名簿の出席 '+present.length+'名 ＋ 名簿外 '+extras.length+'名');
  const pending=match.items.filter(x=>x.state==='要確認').length;
  const warn=[pending?'要確認の '+pending+'名は含まれていません。「判定を修正」で出席に確定すると含まれます。':'',
    !s.end?'会議はまだ記録中です。現時点までの出席者です。':''].filter(Boolean).join(' ');
  $('presentWarn').hidden=!warn;text('presentWarn',warn);
}
click('copyPresent',()=>{fillPresent();$('presentDialog').showModal()});
click('doCopyPresent',async()=>{
  const v=$('presentText').value;
  try{await navigator.clipboard.writeText(v);$('presentDialog').close();note('出席者をコピーしました')}
  catch{$('presentText').select();note('選択された文字をコピーしてください（Ctrl+C）')}
});
// 欠席者をコピー: a dialog to check and edit before copying, like 出席者. One name per line (as before 0.9.10).
function fillAbsent(){
  const absent=match.items.filter(x=>x.state==='欠席').map(x=>x.a.name);
  const kind=s.end?'欠席候補':'未参加',open=match.items.filter(x=>x.state===kind).map(x=>tidyRoster(x.a.name));
  $('absentText').value=absent.join('\n');
  text('absentCount','欠席 '+absent.length+'名');
  const warn=[open.length?kind+'の '+open.length+'名（'+open.join('、')+'）は含まれていません。「欠席にする」で確定すると含まれます。':'',
    !s.end?'会議はまだ記録中です。このあと参加する人がいるかもしれません。':''].filter(Boolean).join(' ');
  $('absentWarn').hidden=!warn;text('absentWarn',warn);
}
click('copy',()=>{fillAbsent();$('absentDialog').showModal()});
click('doCopyAbsent',async()=>{
  const v=$('absentText').value;
  try{await navigator.clipboard.writeText(v);$('absentDialog').close();note('欠席者をコピーしました')}
  catch{$('absentText').select();note('選択された文字をコピーしてください（Ctrl+C）')}
});
click('remove',async()=>{
  if(!s?.end||!confirm('この会議の記録を削除しますか？'))return;
  const keys=['meet:'+chosen,settingKey()];await chrome.runtime.sendMessage({type:'deleteRecord',id:chosen});keys.forEach(k=>delete cache[k]);select('');
});
click('save',async()=>{
  const id=await chrome.runtime.sendMessage({type:'snapshot',id:chosen});
  if(typeof id==='string'){
    await db.set({['settings:'+id]:{...settings(),group:groupId()}});
    note('現在の記録を履歴に保存しました。記録は継続します');
  }else note('保存できませんでした。履歴を確認してください');
});
// Meeting record files (meetings.js): one meeting, or every finished meeting, and back.
function saveText(content,name){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([content],{type:'application/json'}));link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),20000);
}
const safeName=v=>String(v).replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/[. ]+$/,'').slice(0,60)||'会議';
const stamp=t=>day(t).replaceAll('/','')+'_'+time(t).slice(0,5).replace(':','');
click('exportMeeting',()=>{
  if(!raw?.end)return;
  saveText(meetingFile([packMeeting(raw,settings(),cache.groups||{})]),'Tenko_記録_'+stamp(raw.start)+'_'+safeName(raw.title)+'.tenko-meeting.json');
  note('会議記録を書き出しました');
});
click('exportAll',()=>{
  const list=records().filter(m=>m.end);
  if(!list.length)return note('書き出せる記録済みの会議がありません');
  saveText(meetingFile(list.map(m=>packMeeting(m,cache['settings:'+m.id]||{},cache.groups||{}))),'Tenko_記録_全'+list.length+'件_'+stamp(Date.now())+'.tenko-meeting.json');
  note(list.length+'件の会議記録を書き出しました');
});
click('importMeetings',()=>$('meetingFile').click());
$('meetingFile').onchange=async e=>{
  const files=[...e.target.files];e.target.value='';
  const updates={},missing=new Set();let added=0,replaced=0,skipped=0,lost=0,last='';
  for(const f of files){
    if(f.size>meetingMaxBytes)throw Error(f.name+' は大きすぎます（64 MB まで）');
    for(const x of unpackMeetings(await f.text(),cache.groups||{})){
      const key='meet:'+x.meeting.id,old=updates[key]||cache[key];
      if(old&&!old.end){skipped++;continue}
      if(old){
        if(!confirm('「'+x.meeting.title+'」（'+day(x.meeting.start)+'）は既に履歴にあります。取り込んだ内容で上書きしますか？')){skipped++;continue}
        replaced++;
      }else added++;
      updates[key]=x.meeting;updates['settings:'+x.meeting.id]=x.settings;last=x.meeting.id;
      lost+=x.lost;if(x.rosterName&&!x.rosterFound)missing.add(x.rosterName);
    }
  }
  if(!last)return note('取り込んだ記録はありません'+(skipped?'（'+skipped+'件はそのままにしました）':''));
  await db.set(updates);Object.assign(cache,updates);select(last);
  const msg=[added?added+'件を取り込みました':'',replaced?replaced+'件を上書きしました':'',skipped?skipped+'件はそのままにしました':''].filter(Boolean).join('、')+'。';
  note(msg+(missing.size?'名簿「'+[...missing].join('」「')+'」がこの PC にないため、手動の判定 '+lost+'件は引き継げませんでした。先に名簿を取り込み、記録をもう一度取り込んでください。':''),missing.size?12000:4000);
};
function file(kind){
  const src=mode==='net'?'通信の記録':mergeInfo.used?'画面＋通信':'画面記録';
  const rows=exportRows.map((r,i)=>i? [day(s.start),time(s.start),s.title,s.code,src,...r]:['開催日','集計開始','会議名','会議コード','取得元',...r]);
  download(rows,kind,'Tenko_'+day(s.start).replaceAll('/','')+'_'+time(s.start).replaceAll(':','')+'_'+(mode==='cmp'?'照合':mode==='net'?'通信':'参加者'));
}
click('csv',()=>file('csv'));click('excel',()=>file('xlsx'));click('pdf',()=>window.print());
click('att',()=>{mode='att';render()});
// Small menus (… and 書き出す) close after a choice or a click elsewhere.
document.addEventListener('click',e=>{for(const m of document.querySelectorAll('details.menu[open]'))if(!m.contains(e.target)||e.target.closest('.menuList button'))m.open=false});
click('netTab',()=>{mode='net';render()});click('cmp',()=>{mode='cmp';filter=null;render()});
click('manage',()=>editor(false));click('newRoster',()=>editor(true));click('startRoster',()=>editor(true));
click('prefs',()=>{$('showChip').checked=!cache.chipHidden;$('prefsDialog').showModal()});
$('showChip').onchange=()=>db.set({chipHidden:!$('showChip').checked});
$('find').oninput=nav;
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  for(const [key,val] of Object.entries(changes)){if(val.newValue===undefined)delete cache[key];else cache[key]=val.newValue}
  if(!document.querySelector('dialog[open]'))refresh();
});
// During a call the record changes every few seconds. Redrawing replaces the buttons, so it waits while the
// mouse is pressed (the click would be lost) and gives the keyboard focus back to the same button.
let pressed=false,due=false,release=0;
function refresh(){
  if(pressed){due=true;return}
  const list=()=>[...document.querySelectorAll('#report button')],was=document.activeElement,i=list().indexOf(was);
  render();
  const now=list()[i];
  if(i>=0&&!was.isConnected&&now?.textContent===was.textContent)now.focus({preventScroll:true});
}
addEventListener('pointerdown',()=>{pressed=true;clearTimeout(release)},true);
for(const type of ['pointerup','pointercancel','blur'])addEventListener(type,()=>{clearTimeout(release);release=setTimeout(()=>{
  pressed=false;
  if(due){due=false;if(!document.querySelector('dialog[open]'))refresh()}
})},type!=='blur');
for(const d of document.querySelectorAll('dialog'))d.onclose=render;
window.onunhandledrejection=e=>note('操作を完了できませんでした。'+e.reason.message);
document.addEventListener('DOMContentLoaded',async()=>{
  cache=await db.get(null);
  const panel=new URLSearchParams(location.search).get('open');
  if(panel)history.replaceState(null,'',location.pathname+location.hash);
  select(location.hash.slice(1));
  if(panel==='roster')editor(false);
});
