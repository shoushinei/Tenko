'use strict';
const $=id=>document.getElementById(id),db=chrome.storage.local;
let cache={},chosen='',mode='att',modeFor=null,filter=null,s,raw,mergeInfo,g,match,exportRows=[],netRows=[],editing,toastTimer;
// ask: absences waiting for a yes during the call. leaving: the open list still had something to check.
// advance: after an action, go on to the next step once this one is empty.
let ask=null,leaving=false,advance='';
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
// undo: shows 「元に戻す」 and runs it when pressed.
function note(msg,ms=3500,undo){
  const modal=document.querySelector('dialog[open]'),box=$('toast');
  (modal||document.body).append(box);
  box.hidden=false;box.replaceChildren(el('span',msg));clearTimeout(toastTimer);
  const hide=()=>box.hidden=true;
  if(undo)box.append(button('元に戻す',()=>{hide();undo()}));
  toastTimer=setTimeout(hide,ms);
}
// Same content, whatever the key order (chrome.storage returns keys sorted).
const same=(a,b)=>a===b||!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&
  Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>k in b&&same(a[k],b[k]));
// A decision with one click: run it, say what happened, offer 「元に戻す」 (this meeting's decisions and the roster).
async function act(run,msg){
  const key=settingKey(),id=chosen,at=filter,was={[key]:cache[key],groups:cache.groups};
  ask=null;advance=leaving?'todo':'empty';
  await run();
  const now={[key]:cache[key],groups:cache.groups},changed=Object.keys(was).filter(k=>!same(was[k],now[k]));
  note(msg,10000,async()=>{
    if(changed.some(k=>!same(cache[k],now[k])))return note('このあとに別の変更があったため、元に戻せませんでした');
    const back=Object.fromEntries(changed.filter(k=>was[k]!==undefined).map(k=>[k,was[k]]));
    for(const k of changed)if(was[k]===undefined){await db.remove(k);delete cache[k]}
    if(chosen===id){filter=at;advance=''}
    await save(back);note('元に戻しました');
  });
}
async function save(values){await db.set(values);Object.assign(cache,values);refresh()}
function select(id){
  chosen=id;modeFor=null;filter=null;ask=null;advance='';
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
      el('small',!a.end?'● 記録中':a.reason==='手動保存'?'手動保存':a.code,a.end?'':'live'));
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
function pill(v){return el('span',v,'pill '+(['参加中','出席'].includes(v)?'good':v==='欠席'?'gone':['欠席候補','未参加'].includes(v)?'bad':['要確認','未照合','確認待ち','記録不足'].includes(v)?'warn':''))}
function table(headers,rows,empty,cls='',into='table'){
  const t=el('table','',cls),head=t.createTHead().insertRow(),body=t.createTBody();
  for(const h of headers){const th=el('th',h);th.scope='col';head.append(th)}
  for(const line of rows){
    const tr=body.insertRow();
    for(const v of line)tr.insertCell().append(v instanceof Node?v:document.createTextNode(v??'—'));
  }
  if(rows.length)return $(into).replaceChildren(t);
  const box=el('div','','empty');box.append(empty);$(into).replaceChildren(box);
}
// The line above the list: what these people are, what to do, and one button for all of them.
function bar(title,help='',...buttons){
  for(const [id,v] of [['barTitle',title],['barNote',help]])if($(id).textContent!==v)text(id,v);
  // The same buttons stay where they are: taking them out and back would drop the keyboard focus.
  const old=$('barActions').children;
  if(old.length!==buttons.length||buttons.some((b,i)=>b!==old[i]))$('barActions').replaceChildren(...buttons);
  $('bar').classList.toggle('ask',!!ask);
}
function render(){
  if(!cache['meet:'+chosen])chosen=records()[0]?.id||'';
  nav();raw=cache['meet:'+chosen];
  $('welcome').hidden=!!raw;$('report').hidden=!raw;
  if(!raw){
    s=null;const ready=groups().length;
    text('startRoster',ready?'登録した名簿を見る':'名簿を登録する');text('startNote',ready?'準備はできています。次の会議から自動で記録します。':'使い方を知っている方は、すぐに始められます。');return;
  }
  // Attendance uses the screen record plus Meet's own participant updates (see merge.js).
  const merged=mergePeople(raw);
  s={...raw,people:merged.people};mergeInfo=merged.info;
  g=cache.groups?.[groupId()];
  match=g?compare(s,g,decisions(),settings().early):null;
  // A meeting opens on 出欠確認 when it has a roster (that is what it is for), otherwise on 参加者一覧.
  if(modeFor!==chosen){modeFor=chosen;mode=g?'cmp':'att'}
  const ended=!!s.end,cmp=mode==='cmp',open=ended?'欠席候補':'未参加';
  $('remove').hidden=!ended;$('exportMeeting').hidden=!ended;$('save').hidden=ended;
  text('title',s.title);text('eyebrow',(ended?'記録済み　/　'+s.reason:'● 記録中')+'　 ·　'+s.code);$('eyebrow').className=ended?'':'live';
  text('meta',day(s.start)+'　'+time(s.start)+' 〜 '+(ended?(day(s.start)===day(s.end)?'':day(s.end)+' ')+time(s.end):'現在')+'　　対象時間 '+dur((s.end||s.last)-s.start));
  const w=g&&work(open),n=k=>w.of(k).length;
  // Cards double as shortcuts: each opens the list it counts.
  const go=(m,f)=>()=>{mode=m;filter=f;ask=null;advance='';render()};
  const stat=g?[['記録した参加者',s.people.length+'名','参加者一覧を見る',go('att')],['名簿の出席',n('出席')+' / '+g.rows.length,'出席の人を見る',go('cmp','出席')],
    ['確認が必要',w.total+'名',w.total?w.steps.filter(k=>w.todo[k]).map(k=>k+' '+w.todo[k]).join('・'):n('記録不足')?'参加者を記録できていません':ended?'すべて確認しました':'今の時点で残りなし',go('cmp',w.first),w.total?'todo':''],
    // During the call people not there yet are 未参加.
    ['欠席（確定）',n('欠席')+'名',n(open)?'ほかに'+open+' '+n(open)+'名':open+'なし',go('cmp',n(open)&&!n('欠席')?open:'欠席'),n('欠席')?'bad':'']]:
    [['記録した参加者',s.people.length+'名','',go('att')],['Meet の表示人数（最大）',s.peak||'—'],
     ['予定名簿','未設定','名簿を登録すると欠席者がわかります',()=>editor(true),'setup']];
  $('stats').replaceChildren(...stat.map(([k,v,sub,run,cls])=>{
    const d=el(run?'button':'div',k,'stat'+(cls?' '+cls:''));if(run){d.type='button';d.onclick=run}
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
  $('att').classList.toggle('active',!cmp);$('cmp').classList.toggle('active',cmp);
  for(const id of ['att','cmp'])$(id).setAttribute('aria-pressed',(id==='cmp')===cmp);
  options($('which'),'予定名簿を選択',g?.id);
  $('copy').hidden=$('copyPresent').hidden=!g;$('copy').disabled=!g||!n('欠席');
  const done=!!g&&ended&&!w.total&&!n('記録不足');
  for(const id of ['copy','copyPresent'])$(id).classList.toggle('primary',done);
  // A greyed-out button says why, in a line under it.
  const why=!g||n('欠席')?'':!ended&&n('未参加')?'「欠席者をコピー」は、③ 未参加の人を「欠席にする」で確定すると使えます（会議中でも確定できます）。':n('欠席候補')?'「欠席者をコピー」は、③ 欠席候補の人を「欠席にする」で確定すると使えます。':n('記録不足')?'':'欠席者はいません。';
  $('copy').title=why;text('copyWhy',why);$('copyWhy').hidden=!why;
  $('netBox').hidden=cmp||!s.net;if(!$('netBox').hidden&&$('netBox').open)renderNet();
  if(cmp)renderCheck(w,open,done);else renderPeople();
  for(const id of ['csv','excel','pdf'])$(id).disabled=exportRows.length<=1;
}
// 参加者一覧: everyone recorded, on the roster or not.
function renderPeople(){
  const ended=!!s.end,owner=new Map((match?.items||[]).filter(x=>x.p).map(x=>[x.p,x.a.name])),omit=g?omitted():new Set();
  const maybe=p=>match.items.find(x=>x.state==='要確認'&&x.choices?.some(c=>c.p===p));
  const rosterName=p=>owner.get(p)||(omit.has(p.key)?'（除外）':maybe(p)?maybe(p).a.name+'（要確認）':'（名簿にいません）');
  const stateOf=p=>ended?'記録済み':p.visible?'参加中':p.spans.at(-1).closed?'退出':'確認待ち';
  $('filters').replaceChildren();
  bar('Meet に参加した人の全員です',(g?'名簿にいない人も含みます。':'')+'入退室の時刻はここで確認できます。');
  table(['Meet 表示名',...(g?['名簿氏名']:[]),...(ended?[]:['状態']),'初回確認','最終確認','滞在時間','取得元'],s.people.map(p=>{
    const name=el('div',p.name);
    if(p.altNames?.length)name.append(el('small','別の表示名 '+p.altNames.join('、')));
    if(p.spans.length>1)name.append(el('small','入室 '+p.spans.length+'回：'+period(p)));
    return [name,...(g?[rosterName(p)]:[]),...(ended?[]:[pill(stateOf(p))]),time(p.spans[0].start),time(p.spans.at(-1).end),dur(lengthMs(p)),p.src||'画面'];
  }),'参加者の記録がありません');
  // The file keeps the columns of earlier versions; 名簿氏名 is added at the end.
  exportRows=[['表示名','取得元','状態','初回確認','最終確認','滞在時間','入室回数','入退室の内訳',...(g?['名簿氏名']:[])],
    ...s.people.map(p=>[p.name,p.src||'画面',stateOf(p),time(p.spans[0].start),time(p.spans.at(-1).end),dur(lengthMs(p)),p.spans.length,period(p),...(g?[rosterName(p)]:[])])];
  text('foot',g?'':'予定名簿を選ぶと、「出欠確認」で欠席の人がわかります。');
}
// The roster check as lists: roster rows by 判定, plus participants no row took (未照合, or 除外 once left out;
// those are also left out of 出席者をコピー). todo: how many are still to be checked in each step.
function work(open){
  const omit=omitted(),self=selfKeys(),seen=new Set(nowKeys(settings().seenExtra||[]));
  // Someone who may be a 要確認 person is settled there first, so nobody is counted twice.
  const asked=new Set(match.items.filter(x=>x.state==='要確認').flatMap(x=>(x.choices||[]).map(c=>c.p)));
  const list=[...match.items,...match.extra.filter(p=>omit.has(p.key)||!asked.has(p)).map(p=>omit.has(p.key)?{p,state:'除外',reason:self.has(p.key)?'自分（自動で除外）':'照合から外した'}:
    {p,state:'未照合',reason:'名簿に該当なし'+(seen.has(p.key)?'（確認済み）':'')})];
  const of=k=>list.filter(x=>k==='全員'?!!x.a:x.state===k),unseen=of('未照合').filter(x=>!seen.has(x.p.key));
  const steps=['要確認','未照合',open],todo={'要確認':of('要確認').length,'未照合':unseen.length,'欠席候補':of('欠席候補').length};
  return {of,seen,unseen,steps,todo,total:steps.reduce((n,k)=>n+(todo[k]||0),0),first:steps.find(k=>todo[k])||'全員'};
}
function renderCheck(w,open,done){
  $('filters').replaceChildren();exportRows=[];text('foot','');
  if(!g){
    ask=null;bar('名簿を選ぶと、出席と欠席がわかります','右上で登録済みの名簿を選ぶか、新しく登録してください。');
    return table([],[],button('名簿を登録する',()=>editor(true),'primary'));
  }
  const {of,todo}=w,looks=['全員','出席','欠席','除外','記録不足'].filter(k=>!['除外','記録不足'].includes(k)||of(k).length);
  if(![...w.steps,...looks].includes(filter)||advance&&filter!=='全員'&&!(advance==='todo'?todo[filter]:of(filter).length))filter=w.first;
  leaving=!!todo[filter];
  const pick=k=>()=>{filter=k;ask=null;advance='';render()};
  w.steps.forEach((k,i)=>{
    const b=button(k+' '+of(k).length,pick(k),['step',filter===k?'active':'',todo[k]?'todo':k==='未参加'&&of(k).length?'':'done'].filter(Boolean).join(' '));
    b.dataset.no=i+1;b.setAttribute('aria-pressed',filter===k);$('filters').append(b);
  });
  for(const k of looks){const b=button((k==='全員'?'名簿全員':k)+' '+of(k).length,pick(k),filter===k?'active':'');b.setAttribute('aria-pressed',filter===k);$('filters').append(b)}
  const view=of(filter);
  if(ask){
    ask.items=match.items.filter(x=>ask.was.get(x.a.key)===x.state);
    if(ask.id!==chosen||s.end||!ask.items.length)ask=null;
  }
  if(ask){
    const who=ask.items,names=who.slice(0,4).map(x=>x.a.name).join('、')+(who.length>4?' ほか、計'+who.length+'名':'');
    // Keep the two buttons while the list behind them is redrawn: they may hold the focus.
    if(ask.shown!==names){ask.shown=names;ask.buttons=[button('やめる',()=>{ask=null;render()}),button('確定する',()=>absentNow(ask.items),'stop')]}
    bar('まだ会議中です。'+names+' を今の時点で欠席に確定しますか？','このあと参加したら「要確認」に戻るので、出席に直せます。',...ask.buttons);
  }else if(filter==='要確認'){
    const plan=clearChoices(view),rest=view.length-plan.length;
    bar(view.length?'名簿と Meet の名前が少し違います':'要確認の人はいません',!view.length?'':plan.length>1?'違う人がいれば先に選び直し、残りをまとめて出席にします。'+(rest?'候補が決めきれない '+rest+'名は、行のボタンで選びます。':''):'同じ人なら出席にします。違うときは選び直します。',
      ...(plan.length>1?[button(plan.length+'名をまとめて出席にする',()=>act(()=>decide(plan),plan.length+'名を出席にしました（次回はこの表示名で自動照合）'),'primary')]:[]));
  }else if(filter==='未照合'){
    // 未照合 is usually left as it is: one button marks it checked. Changes are per row, on purpose.
    bar(view.length?'名簿にいない参加者です':'未照合の参加者はいません',view.length?'名簿の誰かなら「名簿から選ぶ」。端末やスタッフなら「照合から外す」。そのままでも構いません。':'',
      ...(w.unseen.length?[button('このままで確認を終える',()=>act(()=>save({[settingKey()]:{...settings(),group:g.id,seenExtra:[...w.seen,...w.unseen.map(x=>x.p.key)]}}),'未照合の確認を終えました'),'primary')]:[]));
  }else if(filter===open){
    bar(!view.length?open+'の人はいません':s.end?'参加の記録がありません':'まだ参加していません',!view.length?'':s.end?'別の名前で参加していた人は「参加者から選ぶ」。':'会議が終わってから確認します。急ぐときは、今の時点で欠席に確定できます。',
      ...(view.length>1&&s.people.length?[button(view.length+'名をまとめて欠席にする',()=>absent(view),'stop')]:[]));
  }else if(filter==='全員'){
    if(of('記録不足').length)bar('参加者を記録できていません','欠席かどうかは判定できません。');
    else if(done)bar('確認が終わりました','右上の「出席者をコピー」「欠席者をコピー」で報告できます。');
    else if(w.total)bar('確認が '+w.total+'名残っています','左の番号の順に確認します。黄色の項目がなくなれば終わりです。');
    else bar('今の時点の確認は終わりました',of('未参加').length?'未参加の人は、会議が終わってから確認します。':'このあと参加した人がいると、また黄色になります。');
  }else bar(...{'出席':['出席の人です','「出席者をコピー」に入ります。'],'欠席':['欠席に確定した人です','「欠席者をコピー」に入ります。'],
    '除外':['照合から外した参加者です','「出席者をコピー」に入りません。'],'記録不足':['参加者を記録できていません','欠席かどうかは判定できません。']}[filter]);
  const heads=['名簿氏名','Meet 表示名','判定','理由'];
  table([...heads,'確認'],view.map(x=>{
    const name=el('div',x.a?.name||'—');
    if(x.a)name.append(el('small',[x.a.num,x.a.dept].filter(Boolean).join(' / ')));
    return [name,x.p?.name||x.choices?.map(c=>c.p.name).join('、')||'—',pill(x.state),reasonOf(x),x.a?rowActions(x):extraActions(x)];
  }),'該当する人はいません','roll');
  exportRows=[[...heads,'取得元','ID','所属','予定名簿'],...view.map(x=>[x.a?.name,x.p?.name,x.state,x.reason,x.p?.src||'',x.a?.num,x.a?.dept,g.name])];
  text('foot',view.length?'CSV・Excel・印刷には、いま表示している一覧が入ります。':'');
}
// Absences. During the call the bar asks first, because people may still join.
const absentNow=items=>act(()=>decide(items.map(x=>[x,'absent'])),(items.length>1?items.length+'名':items[0].a.name+' ')+'を欠席にしました');
function absent(items){
  if(s.end)return absentNow(items);
  ask={id:chosen,was:new Map(items.map(x=>[x.a.key,x.state])),items};render();
  ask?.buttons[0].focus({preventScroll:true});
}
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
  table(heads,rows,'通信から参加者を読み取れていません','','netTable');
  netRows=[heads,...rows.map((r,i)=>[list[i].name,list[i].id,r[2].textContent,...r.slice(3)])];
  const st=n.stats,main=list.filter(d=>!d.primary);
  const used=new Set([...links.values()].map(x=>x.p).filter(Boolean));
  const domOnly=raw.people.filter(p=>!used.has(p)).map(p=>p.name);
  const idHits=[...links.values()].filter(x=>x.how==='ID 一致').length;
  const fmt=o=>Object.entries(o||{}).map(([k,v])=>k+' ×'+v).join('、')||'なし';
  $('netFoot').replaceChildren(
    el('span','通信で確認した端末 '+main.length+'件（従属端末 '+(list.length-main.length)+'件）・ 画面記録 '+raw.people.length+'名 ・ 端末 ID が画面の ID と一致 '+idHits+'件'),el('br'),
    el('span','画面記録のみ：'+(domOnly.join('、')||'なし')),el('br'),
    el('span','受信 '+st.msgs+'件（'+Math.round(st.bytes/1024)+' KB）・ 端末情報 '+st.decoded+'件 ・ 初期一覧 '+st.syncs+'回（'+st.syncDevices+'端末）・ 解析失敗 '+st.failed+'件'),el('br'),
    el('span','DataChannel：'+fmt(st.channels)),el('br'),
    el('span','端末情報を含まないメッセージの構造：'+fmt(st.outlines)));
}
// What to do with one person: one click for the usual answer, a list for the others.
function rowActions(x){
  const box=el('div','','rowActions'),who=x.a.name,decided=decisions()[x.a.key];
  const add=(label,run,cls,full=label)=>{const b=button(label,run,cls);b.setAttribute('aria-label',who+'：'+full);if(full!==label)b.title=full;box.append(b)};
  const present=p=>act(()=>decide([[x,p.key]]),who+' を「'+p.name+'」で出席にしました（次回はこの表示名で自動照合）');
  // 要確認: one button per candidate (up to 3); with a single one the name is already in the row.
  if(x.state==='要確認'){
    const list=(x.choices||[]).slice(0,3);
    for(const {p} of list)add(list.length>1?'出席：'+p.name:'出席にする',()=>present(p),'good',list.length>1?'出席：'+p.name:'出席にする（'+p.name+'）');
  }
  if(x.late)add('欠席のまま',()=>act(()=>decide([[x,'absent']]),who+' を欠席のままにしました'));
  if((x.state==='欠席候補'||x.state==='未参加')&&s.people.length)add('欠席にする',()=>absent([x]),'quick');
  if(x.state==='欠席')add('欠席を取り消す',()=>act(()=>decide([[x]]),who+' を'+(s.end?'欠席候補':'未参加')+'に戻しました'));
  if(!s.people.length)return box;
  const free=[...new Set([...(x.choices||[]).map(c=>c.p),...match.extra])].filter(p=>p!==x.p);
  box.append(picker(who,['要確認','出席'].includes(x.state)?'選び直す':'参加者から選ぶ',[...free.map(p=>[personLabel(p),()=>present(p)]),
    ...(['要確認','出席'].includes(x.state)&&!x.late?[['欠席にする',()=>absent([x])]]:[]),
    ...(x.state==='出席'&&decided?[['自動の判定に戻す',()=>act(()=>decide([[x]]),who+' を自動の判定に戻しました')]]:[]),
    ['くわしく選ぶ…',()=>review(x)]]));
  return box;
}
// 未照合: link to a roster name, add to the roster (出席 here) or leave out. 除外: put back.
function extraActions(x){
  const box=el('div','','rowActions'),who=x.p.name;
  const add=(label,run,cls)=>{const b=button(label,run,cls);b.setAttribute('aria-label',who+'：'+label);box.append(b)};
  if(x.state!=='未照合'){add('戻す',()=>act(()=>setOmit([x.p],false),who+' を未照合に戻しました'));return box}
  add('照合から外す',()=>act(()=>setOmit([x.p],true),who+' を照合から外しました'));
  add('名簿に追加',()=>act(()=>addToRoster([x.p]),who+' を名簿「'+g.name+'」に追加し、出席にしました'),'good');
  const free=match.items.filter(t=>t.state!=='出席');
  if(free.length)box.append(picker(who,'名簿から選ぶ',free.map(t=>[t.a.name+(t.state==='欠席'?'（欠席）':''),()=>act(()=>decide([[t,x.p.key]]),t.a.name+' を「'+who+'」で出席にしました（次回はこの表示名で自動照合）')])));
  return box;
}
// Two participants with the same name are told apart by when they came.
const personLabel=p=>p.name+(s.people.some(o=>o!==p&&o.name===p.name)?'　'+time(p.spans[0].start):'');
let pickedAt=0;
function picker(who,label,list){
  const box=el('select');box.setAttribute('aria-label',who+'：'+label);box.add(new Option(label,''));
  list.forEach(([v],i)=>box.add(new Option(v,i)));
  box.onpointerdown=box.onkeydown=()=>pickedAt=Date.now();
  box.onchange=()=>{pickedAt=0;const run=list[box.value]?.[1];box.value='';run?.()};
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
  const ch={...decisions()},next=omitted();
  rows.forEach((r,i)=>{ch[r.key]=people[i].key;next.delete(people[i].key)});
  await save({groups:{...cache.groups,[g.id]:{...g,rows:[...g.rows,...rows]}},
    [settingKey()]:{...settings(),group:g.id,[choiceKey()]:ch,omitExtra:[...next]}});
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
// 要確認 rows that can be settled together: one candidate, and no other row has the same person.
function clearChoices(items){
  const claims=new Map();
  for(const x of items)for(const c of x.choices||[])claims.set(c.p.key,1+(claims.get(c.p.key)||0));
  return items.filter(x=>x.choices?.length===1&&claims.get(x.choices[0].p.key)===1).map(x=>[x,x.choices[0].p.key]);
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
  const x=match.items.find(t=>t.a.key===editing);$('choice').close();if(!x)return;
  if(pick==='absent')absent([x]);
  else await act(()=>decide([[x,pick]],$('remember').checked),x.a.name+' の判定を更新しました');
};
click('reset',async()=>{
  const x=match.items.find(t=>t.a.key===editing);$('choice').close();
  if(x)await act(()=>decide([[x]]),x.a.name+' を自動の判定に戻しました');
});
// Roster editor: a table of 氏名 and 別名 (Meet names remembered for that person). It edits a copy (draftRows);
// nothing is stored until 「保存して使用」. Rows keep their keys, so past decisions stay attached.
let draftRows=[],loadNumber=0,addedKeys=new Set();
function transferStatus(msg='',invalid=false){
  $('importLine').hidden=!msg;$('importUndo').hidden=true;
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
  $('groupName').value=r?.name||freeName(datedName());$('upload').value='';$('tablePick').hidden=true;$('drop').hidden=false;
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
  if(!$('tablePick').hidden)throw Error('取り込む表を選んで「この表を取り込む」を押すか、「やめる」を押してください。');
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
// names missing from the file are removed. Into 「＋ 新規作成」: a new roster. Exact names first, then names that
// differ only in spaces or full-width letters.
function mergeRows(current,incoming){
  const left=[...current],kept=new Map();
  for(const eq of [(o,r)=>o.name.trim()===r.name,(o,r)=>squash(o.name)===squash(r.name)])for(const r of incoming){
    if(kept.has(r))continue;
    const i=left.findIndex(o=>eq(o,r));
    if(i>=0)kept.set(r,left.splice(i,1)[0]);
  }
  const rows=incoming.map(r=>{const o=kept.get(r);return o?{...o,name:r.name,kana:r.kana||o.kana,aliases:[...new Set([...o.aliases,...(r.aliases||[])])]}:r});
  return {rows,added:incoming.filter(r=>!kept.has(r)),removed:left.filter(o=>o.name.trim())};
}
const nameList=v=>v.length?'（'+v.slice(0,5).map(r=>r.name).join('、')+(v.length>5?' ほか':'')+'）':'';
function takeRoster(result){
  const before=draftRows.map(r=>({...r})),name=$('groupName').value;
  if($('editGroup').value){
    const {rows,added,removed}=mergeRows(draftRows,result.rows);
    showNames(rows,added.map(r=>r.key));
    transferStatus('ファイルと比べて：追加 '+added.length+'名'+nameList(added)+'・削除 '+removed.length+'名'+nameList(removed)+
      '・そのまま '+(rows.length-added.length)+'名。別名は残しています。「保存して使用」で反映します（閉じれば取り消し）。');
  }else{
    $('groupName').value=freeName(result.name||datedName());
    $('default').checked=!cache.defaultRoster;
    $('delGroup').hidden=true;
    showNames(result.rows);
    transferStatus(result.rows.length+'名を読み込みました。「保存して使用」で新しい名簿として登録します。');
  }
  $('importUndo').hidden=false;
  $('importUndo').onclick=()=>{$('groupName').value=name;showNames(before);transferStatus()};
}
// A document with several rosters: choose one, seeing what it would change. The largest is chosen at first.
function chooseTable(tables){
  const best=tables.reduce((a,t)=>t.rows.length>a.rows.length?t:a);
  text('tableTitle','名簿に使える表が '+tables.length+'つ見つかりました');
  $('tableList').replaceChildren(...tables.map((t,i)=>{
    const label=el('label'),box=el('input'),words=el('span'),{added,removed}=mergeRows(draftRows,t.rows);
    box.type='radio';box.name='rosterTable';box.value=i;box.checked=t===best;
    words.append(el('b',(t.title||(i+1)+'つ目の表')+'　'+t.rows.length+'名'),el('small',$('editGroup').value?'今の名簿と比べて：追加 '+added.length+'名'+nameList(added)+'・削除 '+removed.length+'名'+nameList(removed):t.rows.slice(0,5).map(r=>r.name).join('、')+(t.rows.length>5?' ほか':'')));
    label.append(box,words);return label;
  }));
  const close=()=>{$('tablePick').hidden=true;$('drop').hidden=false};
  $('tableCancel').onclick=close;
  $('tableTake').onclick=()=>{const t=tables[document.querySelector('[name=rosterTable]:checked').value];close();takeRoster({name:t.title,rows:t.rows})};
  transferStatus();$('drop').hidden=true;$('tablePick').hidden=false;$('tableTake').focus();
}
async function importRoster(f){
  if(!f)return;
  const ticket=++loadNumber;
  try{
    const result=await readRoster(f);
    if(ticket!==loadNumber||!$('editor').open)return;
    if(result.tables)chooseTable(result.tables);else takeRoster(result);
  }catch(err){if(ticket===loadNumber)transferStatus(err.message,true)}
}
$('upload').onchange=e=>{const f=e.target.files[0];e.target.value='';importRoster(f)};
// A file dropped anywhere on the editor (elsewhere the browser would open it in place of this page).
$('editor').ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('drop').classList.add('over')}};
$('editor').ondragleave=e=>{if(!$('editor').contains(e.relatedTarget))$('drop').classList.remove('over')};
$('editor').ondrop=e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();$('drop').classList.remove('over');importRoster(e.dataTransfer.files[0])};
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
  const warn=[pending?'要確認の '+pending+'名は含まれていません。出席に確定すると含まれます。':'',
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
function file(kind,net=false){
  const src=net?'通信の記録':mergeInfo.used?'画面＋通信':'画面記録';
  const rows=(net?netRows:exportRows).map((r,i)=>i? [day(s.start),time(s.start),s.title,s.code,src,...r]:['開催日','集計開始','会議名','会議コード','取得元',...r]);
  download(rows,kind,'Tenko_'+day(s.start).replaceAll('/','')+'_'+time(s.start).replaceAll(':','')+'_'+(net?'通信':mode==='cmp'?'照合':'参加者'));
}
click('csv',()=>file('csv'));click('excel',()=>file('xlsx'));click('pdf',()=>window.print());
click('netCsv',()=>file('csv',true));click('netExcel',()=>file('xlsx',true));$('netBox').ontoggle=()=>render();
click('att',()=>{mode='att';ask=null;render()});
// Small menus (… and 書き出す) close after a choice or a click elsewhere.
document.addEventListener('click',e=>{for(const m of document.querySelectorAll('details.menu[open]'))if(!m.contains(e.target)||e.target.closest('.menuList button'))m.open=false});
click('cmp',()=>{mode='cmp';filter=null;ask=null;advance='';render()});
click('manage',()=>editor(false));click('newRoster',()=>editor(true));click('startRoster',()=>editor(!groups().length));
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
// mouse is pressed (the click would be lost) or a list in a row is open (it would close), and gives the keyboard
// focus back to the same button.
let pressed=false,due=false,release=0;
function refresh(){
  if(pressed||Date.now()-pickedAt<30000&&document.activeElement?.matches('.rowActions select')){due=true;return}
  due=false;
  const list=()=>[...document.querySelectorAll('#report button,.rowActions select')],was=document.activeElement,i=list().indexOf(was);
  const label=b=>b?.getAttribute('aria-label')||b?.textContent;
  render();
  const now=list()[i];
  if(i>=0&&!was.isConnected&&label(now)===label(was))now.focus({preventScroll:true});
}
document.addEventListener('focusout',e=>{if(e.target.matches?.('.rowActions select')&&due)setTimeout(()=>{if(due&&!document.querySelector('dialog[open]'))refresh()})});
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
// A menu opened near the edge of a narrow window moves back inside it.
document.addEventListener('toggle',e=>{
  const list=e.target.open&&e.target.matches('details.menu')&&e.target.querySelector('.menuList');if(!list)return;
  list.style.translate='';const r=list.getBoundingClientRect(),over=r.right-document.documentElement.clientWidth+8;
  if(r.left<8)list.style.translate=8-r.left+'px';else if(over>0)list.style.translate=-over+'px';
},true);
