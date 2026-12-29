'use strict';
// The page of one meeting: history on the left, cards, tabs, and 参加者一覧. 出欠確認 is in app-check.js.
let modeFor=null;       // the meeting whose tab was chosen
let exportRows=[];      // the list on screen, as CSV and Excel get it

function select(id){
  chosen=id;modeFor=null;filter=null;ask=null;advance='';
  history.replaceState(null,'','#'+id);
  render();
}
// Opens a tab, or one list of 出欠確認.
function openList(tab,list=null){mode=tab;filter=list;ask=null;advance='';render()}

function render(){
  if(!cache['meet:'+chosen])chosen=records()[0]?.id||'';
  drawHistory();
  record=cache['meet:'+chosen];
  $('welcome').hidden=!!record;$('report').hidden=!record;
  if(!record){meeting=null;return drawWelcome()}
  // Attendance uses the screen record plus Meet's own participant updates (see merge.js).
  const merged=mergePeople(record);
  meeting={...record,people:merged.people};mergeInfo=merged.info;
  roster=cache.groups?.[rosterId()];
  match=roster?compare(meeting,roster,decisions(),settings().early):null;
  // A meeting opens on 出欠確認 when it has a roster (that is what it is for), otherwise on 参加者一覧.
  if(modeFor!==chosen){modeFor=chosen;mode=roster?'cmp':'att'}
  const lists=roster&&checkLists();
  drawHead();drawCards(lists);drawWarning();drawTools(lists);
  $('netBox').hidden=mode==='cmp'||!record.net;
  if(!$('netBox').hidden&&$('netBox').open)drawNetwork();
  if(mode==='cmp')drawCheck(lists);else drawPeople();
  for(const id of ['csv','excel','pdf'])$(id).disabled=exportRows.length<=1;
}
function drawWelcome(){
  const ready=groups().length;
  text('startRoster',ready?'登録した名簿を見る':'名簿を登録する');
  text('startNote',ready?'準備はできています。次の会議から自動で記録します。':'使い方を知っている方は、すぐに始められます。');
}

// Number of participants per stored record (a changed record is a new object).
const headcount=new WeakMap();
function countOf(m){
  if(!headcount.has(m))headcount.set(m,mergePeople(m).people.length);
  return headcount.get(m);
}
function drawHistory(){
  const list=records(),q=$('find').value.toLowerCase();
  const found=list.filter(m=>(m.title+' '+m.code+' '+day(m.start)).toLowerCase().includes(q));
  text('num',list.length+'件');
  $('history').replaceChildren(...found.map(m=>{
    const b=button('',()=>select(m.id),'history'+(m.id===chosen?' selected':''));
    b.append(el('b',m.title),el('small',day(m.start)+'　'+clock(m.start)+'　'+countOf(m)+'名'),
      el('small',!m.end?'● 記録中':m.reason==='手動保存'?'手動保存':m.code,m.end?'':'live'));
    return b;
  }));
  if(!found.length)$('history').append(el('p',list.length?'検索結果がありません':'まだ会議はありません','note'));
}
function drawHead(){
  const {start,end,last,title,reason,code}=meeting;
  $('remove').hidden=$('exportMeeting').hidden=!end;$('save').hidden=!!end;
  text('title',title);
  text('eyebrow',(end?'記録済み　/　'+reason:'● 記録中')+'　 ·　'+code);$('eyebrow').className=end?'':'live';
  const until=!end?'現在':(day(start)===day(end)?'':day(end)+' ')+time(end);
  text('meta',day(start)+'　'+time(start)+' 〜 '+until+'　　対象時間 '+dur((end||last)-start));
}
// Cards double as shortcuts: each opens the list it counts.
function drawCards(lists){
  const card=(name,value,sub,run,cls)=>{
    const d=el(run?'button':'div',name,'stat'+(cls?' '+cls:''));
    if(run){d.type='button';d.onclick=run}
    d.append(el('b',value));if(sub)d.append(el('small',sub));
    return d;
  };
  const everyone=meeting.people.length+'名',toPeople=()=>openList('att');
  if(!roster)return $('stats').replaceChildren(
    card('記録した参加者',everyone,'',toPeople),
    card('Meet の表示人数（最大）',record.peak||'—'),
    card('予定名簿','未設定','名簿を登録すると欠席者がわかります',()=>editor(true),'setup'));
  const {of,todo,steps,total,first}=lists,n=k=>of(k).length,open=openState();
  const left=total?steps.filter(k=>todo[k]).map(k=>k+' '+todo[k]).join('・'):
    n('記録不足')?'参加者を記録できていません':meeting.end?'すべて確認しました':'今の時点で残りなし';
  $('stats').replaceChildren(
    card('記録した参加者',everyone,'参加者一覧を見る',toPeople),
    card('名簿の出席',n('出席')+' / '+roster.rows.length,'出席の人を見る',()=>openList('cmp','出席')),
    card('確認が必要',total+'名',left,()=>openList('cmp',first),total?'todo':''),
    // During the call people not there yet are 未参加.
    card('欠席（確定）',n('欠席')+'名',n(open)?'ほかに'+open+' '+n(open)+'名':open+'なし',()=>openList('cmp',n(open)&&!n('欠席')?open:'欠席'),n('欠席')?'bad':''));
}
// Network first (merge.js): the screen record only matters when the network is missing or off.
function drawWarning(){
  const info=mergeInfo,people=meeting.people.length,screenGap=!record.full||record.gap||record.peak>record.people.length;
  warn('warning',
    !people&&'参加者名を取得できていません。Meet の参加者欄を確認してください。欠席は判定できません。',
    people&&!info.used&&!record.net&&screenGap&&'通信の記録がないため画面の記録だけで判定しています。参加者欄を十分に確認できなかった時間があり、記録漏れや滞在時間の誤差にご注意ください。',
    record.net&&!info.devices&&record.people.length&&'通信から参加者を受信できませんでした。画面の記録だけで判定しています。',
    info.screenOnly&&'通信では確認できなかった '+info.screenOnly+'名を画面の記録で補いました（取得元「画面のみ」）。',
    info.sameName&&'同じ名前の参加者がいるため、画面と通信の対応を名前だけでは決められませんでした。人数は多い方に合わせています。',
    info.used&&info.failed>5&&info.failed>info.decoded&&'通信の解析に失敗が多く、記録できていない人がいる可能性があります。');
}
// Tabs, the choice of roster and the two copy buttons.
function drawTools(lists){
  for(const id of ['att','cmp']){$(id).classList.toggle('active',id===mode);$(id).setAttribute('aria-pressed',id===mode)}
  rosterOptions($('which'),'予定名簿を選択',roster?.id);
  const n=k=>lists?lists.of(k).length:0,why=roster&&!n('欠席')?noAbsentees(n):'';
  $('copy').hidden=$('copyPresent').hidden=!roster;$('copy').disabled=!n('欠席');
  for(const id of ['copy','copyPresent'])$(id).classList.toggle('primary',!!lists?.done);
  // A greyed-out button says why, in a line under it.
  $('copy').title=why;text('copyWhy',why);$('copyWhy').hidden=!why;
}
function noAbsentees(n){
  if(!meeting.end&&n('未参加'))return '「欠席者をコピー」は、③ 未参加の人を「欠席にする」で確定すると使えます（会議中でも確定できます）。';
  if(n('欠席候補'))return '「欠席者をコピー」は、③ 欠席候補の人を「欠席にする」で確定すると使えます。';
  return n('記録不足')?'':'欠席者はいません。';
}
// The line above the list: what these people are, what to do, and one button for all of them.
function bar(title,help='',...buttons){
  for(const [id,v] of [['barTitle',title],['barNote',help]])if($(id).textContent!==v)text(id,v);
  // The same buttons stay where they are: taking them out and back would drop the keyboard focus.
  const old=$('barActions').children;
  if(old.length!==buttons.length||buttons.some((b,i)=>b!==old[i]))$('barActions').replaceChildren(...buttons);
  $('bar').classList.toggle('ask',!!ask);
}

// 参加者一覧: everyone recorded, on the roster or not.
const lengthMs=p=>p.spans.reduce((n,z)=>n+z.end-z.start,0);
const period=p=>p.spans.map(z=>time(z.start)+' – '+(z.closed?time(z.end):p.visible?'参加中':time(z.end)+'?')).join(' / ');
const presence=p=>meeting.end?'記録済み':p.visible?'参加中':p.spans.at(-1).closed?'退出':'確認待ち';
function drawPeople(){
  const running=!meeting.end,nameOf=roster&&rosterNames();
  $('filters').replaceChildren();
  bar('Meet に参加した人の全員です',(roster?'名簿にいない人も含みます。':'')+'入退室の時刻はここで確認できます。');
  const from=p=>time(p.spans[0].start),to=p=>time(p.spans.at(-1).end),source=p=>p.src||'画面';
  table(['Meet 表示名',...(roster?['名簿氏名']:[]),...(running?['状態']:[]),'初回確認','最終確認','滞在時間','取得元'],meeting.people.map(p=>{
    const name=el('div',p.name);
    if(p.altNames?.length)name.append(el('small','別の表示名 '+p.altNames.join('、')));
    if(p.spans.length>1)name.append(el('small','入室 '+p.spans.length+'回：'+period(p)));
    return [name,...(roster?[nameOf(p)]:[]),...(running?[pill(presence(p))]:[]),from(p),to(p),dur(lengthMs(p)),source(p)];
  }),'参加者の記録がありません');
  // The file keeps the columns of earlier versions; 名簿氏名 is added at the end.
  exportRows=[['表示名','取得元','状態','初回確認','最終確認','滞在時間','入室回数','入退室の内訳',...(roster?['名簿氏名']:[])],
    ...meeting.people.map(p=>[p.name,source(p),presence(p),from(p),to(p),dur(lengthMs(p)),p.spans.length,period(p),...(roster?[nameOf(p)]:[])])];
  text('foot',roster?'':'予定名簿を選ぶと、「出欠確認」で欠席の人がわかります。');
}
// Who each participant is on the roster.
function rosterNames(){
  const owner=new Map(match.items.filter(x=>x.p).map(x=>[x.p,x.a.name])),omit=omitted();
  return p=>{
    if(owner.has(p))return owner.get(p);
    if(omit.has(p.key))return '（除外）';
    const maybe=match.items.find(x=>x.state==='要確認'&&x.choices?.some(c=>c.p===p));
    return maybe?maybe.a.name+'（要確認）':'（名簿にいません）';
  };
}
