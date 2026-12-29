'use strict';
// 出欠確認: the lists (① 要確認 → ② 未照合 → ③ 欠席候補, then those to look at), the line above each, and the
// buttons in its rows. What a button does to the stored decisions is in app-decide.js.

// The roster check as lists: roster rows by 判定, plus participants no row took (未照合, or 除外 once left out;
// those are also left out of 出席者をコピー). todo: how many are still to be checked in each step.
function checkLists(){
  const open=openState(),omit=omitted(),self=selfKeys(),seen=new Set(nowKeys(settings().seenExtra||[]));
  // Someone who may be a 要確認 person is settled there first, so nobody is counted twice.
  const asked=new Set(match.items.filter(x=>x.state==='要確認').flatMap(x=>(x.choices||[]).map(c=>c.p)));
  const others=match.extra.filter(p=>omit.has(p.key)||!asked.has(p)).map(p=>omit.has(p.key)?
    {p,state:'除外',reason:self.has(p.key)?'自分（自動で除外）':'照合から外した'}:
    {p,state:'未照合',reason:'名簿に該当なし'+(seen.has(p.key)?'（確認済み）':'')});
  const list=[...match.items,...others],of=k=>list.filter(x=>k==='全員'?!!x.a:x.state===k);
  const unseen=of('未照合').filter(x=>!seen.has(x.p.key)),steps=['要確認','未照合',open];
  const todo={'要確認':of('要確認').length,'未照合':unseen.length,'欠席候補':of('欠席候補').length};
  const total=steps.reduce((n,k)=>n+(todo[k]||0),0);
  return {of,seen,unseen,steps,todo,total,first:steps.find(k=>todo[k])||'全員',done:!!meeting.end&&!total&&!of('記録不足').length};
}
function drawCheck(lists){
  exportRows=[];text('foot','');
  if(!roster){
    ask=null;$('filters').replaceChildren();bar('名簿を選ぶと、出席と欠席がわかります','右上で登録済みの名簿を選ぶか、新しく登録してください。');
    return table([],[],button('名簿を登録する',()=>editor(true),'primary'));
  }
  const {of,todo,steps}=lists,looks=['全員','出席','欠席','除外','記録不足'].filter(k=>!['除外','記録不足'].includes(k)||of(k).length);
  const finished=advance&&filter!=='全員'&&!(advance==='todo'?todo[filter]:of(filter).length);
  if(![...steps,...looks].includes(filter)||finished)filter=lists.first;
  leaving=!!todo[filter];
  drawFilters(lists,looks);
  const view=of(filter);
  if(!drawQuestion())bar(...aboutList(lists,view));
  const heads=['名簿氏名','Meet 表示名','判定','理由'];
  table([...heads,'確認'],view.map(x=>{
    const name=el('div',x.a?.name||'—');
    if(x.a)name.append(el('small',[x.a.num,x.a.dept].filter(Boolean).join(' / ')));
    const reason=x.reason+(x.p?.src==='通信のみ'?'（通信のみで確認）':'');
    return [name,x.p?.name||x.choices?.map(c=>c.p.name).join('、')||'—',pill(x.state),reason,x.a?rowActions(x):extraActions(x)];
  }),'該当する人はいません','roll');
  exportRows=[[...heads,'取得元','ID','所属','予定名簿'],...view.map(x=>[x.a?.name,x.p?.name,x.state,x.reason,x.p?.src||'',x.a?.num,x.a?.dept,roster.name])];
  text('foot',view.length?'CSV・Excel・印刷には、いま表示している一覧が入ります。':'');
}
function drawFilters({of,todo,steps},looks){
  const choice=(k,name,cls)=>{
    const b=button(name+' '+of(k).length,()=>openList(mode,k),cls);
    b.setAttribute('aria-pressed',filter===k);return b;
  };
  const active=k=>filter===k?'active':'';
  $('filters').replaceChildren(...steps.map((k,i)=>{
    const state=todo[k]?'todo':k==='未参加'&&of(k).length?'':'done';
    const b=choice(k,k,['step',active(k),state].filter(Boolean).join(' '));
    b.dataset.no=i+1;return b;
  }),...looks.map(k=>choice(k,k==='全員'?'名簿全員':k,active(k))));
}
// During the call an absence is asked about first (see absent). True while there is something to ask.
function drawQuestion(){
  if(!ask)return false;
  ask.items=match.items.filter(x=>ask.was.get(x.a.key)===x.state);
  if(ask.id!==chosen||meeting.end||!ask.items.length){ask=null;return false}
  const who=ask.items,names=who.slice(0,4).map(x=>x.a.name).join('、')+(who.length>4?' ほか、計'+who.length+'名':'');
  // Keep the two buttons while the list behind them is redrawn: they may hold the focus.
  if(ask.shown!==names){ask.shown=names;ask.buttons=[button('やめる',()=>{ask=null;render()}),button('確定する',()=>absentNow(ask.items),'stop')]}
  bar('まだ会議中です。'+names+' を今の時点で欠席に確定しますか？','このあと参加したら「要確認」に戻るので、出席に直せます。',...ask.buttons);
  return true;
}
// What bar() says about the open list: title, help, button for all.
function aboutList({of,seen,unseen,total,done},view){
  const some=view.length,ended=!!meeting.end;
  switch(filter){
    case '要確認':{
      if(!some)return ['要確認の人はいません'];
      const plan=clearChoices(view),rest=some-plan.length,title='名簿と Meet の名前が少し違います';
      if(plan.length<2)return [title,'同じ人なら出席にします。違うときは選び直します。'];
      return [title,'違う人がいれば先に選び直し、残りをまとめて出席にします。'+(rest?'候補が決めきれない '+rest+'名は、行のボタンで選びます。':''),
        button(plan.length+'名をまとめて出席にする',()=>act(()=>decide(plan),plan.length+'名を出席にしました（次回はこの表示名で自動照合）'),'primary')];
    }
    // 未照合 is usually left as it is: one button marks it checked. Changes are per row, on purpose.
    case '未照合':return [some?'名簿にいない参加者です':'未照合の参加者はいません',
      some?'名簿の誰かなら「名簿から選ぶ」。端末やスタッフなら「照合から外す」。そのままでも構いません。':'',
      ...(unseen.length?[button('このままで確認を終える',()=>act(()=>save(deciding({seenExtra:[...seen,...unseen.map(x=>x.p.key)]})),'未照合の確認を終えました'),'primary')]:[])];
    case '未参加':case '欠席候補':
      if(!some)return [filter+'の人はいません'];
      return [ended?'参加の記録がありません':'まだ参加していません',
        ended?'別の名前で参加していた人は「参加者から選ぶ」。':'会議が終わってから確認します。急ぐときは、今の時点で欠席に確定できます。',
        ...(some>1&&meeting.people.length?[button(some+'名をまとめて欠席にする',()=>absent(view),'stop')]:[])];
    case '全員':
      if(of('記録不足').length)return ['参加者を記録できていません','欠席かどうかは判定できません。'];
      if(done)return ['確認が終わりました','右上の「出席者をコピー」「欠席者をコピー」で報告できます。'];
      if(total)return ['確認が '+total+'名残っています','左の番号の順に確認します。黄色の項目がなくなれば終わりです。'];
      return ['今の時点の確認は終わりました',of('未参加').length?'未参加の人は、会議が終わってから確認します。':'このあと参加した人がいると、また黄色になります。'];
    case '出席':return ['出席の人です','「出席者をコピー」に入ります。'];
    case '欠席':return ['欠席に確定した人です','「欠席者をコピー」に入ります。'];
    case '除外':return ['照合から外した参加者です','「出席者をコピー」に入りません。'];
    case '記録不足':return ['参加者を記録できていません','欠席かどうかは判定できません。'];
  }
}

// ── Buttons in a row ──
// The usual answers as buttons, the others in a list. Each is named after the person for screen readers.
function rowTools(who){
  const box=el('div','','rowActions');
  return {box,
    add(label,run,cls,full=label){
      const b=button(label,run,cls);b.setAttribute('aria-label',who+'：'+full);if(full!==label)b.title=full;box.append(b);
    },
    // choices: [[label, run]]
    list(label,choices){
      const s=el('select');s.setAttribute('aria-label',who+'：'+label);s.add(new Option(label,''));
      choices.forEach(([v],i)=>s.add(new Option(v,i)));
      s.onpointerdown=s.onkeydown=()=>pickedAt=Date.now();
      s.onchange=()=>{pickedAt=0;const run=choices[s.value]?.[1];s.value='';run?.()};
      box.append(s);
    }};
}
let pickedAt=0;  // when a list in a row was opened (refresh waits for it)
function rowActions(x){
  const who=x.a.name,{box,add,list}=rowTools(who),open=['要確認','出席'].includes(x.state);
  const present=p=>act(()=>decide([[x,p.key]]),who+' を「'+p.name+'」で出席にしました（次回はこの表示名で自動照合）');
  // 要確認: one button per candidate (up to 3); with a single one the name is already in the row.
  if(x.state==='要確認'){
    const maybe=(x.choices||[]).slice(0,3),several=maybe.length>1;
    for(const {p} of maybe)add(several?'出席：'+p.name:'出席にする',()=>present(p),'good',several?undefined:'出席にする（'+p.name+'）');
  }
  if(x.late)add('欠席のまま',()=>act(()=>decide([[x,'absent']]),who+' を欠席のままにしました'));
  if(x.state===openState()&&meeting.people.length)add('欠席にする',()=>absent([x]),'quick');
  if(x.state==='欠席')add('欠席を取り消す',()=>act(()=>decide([[x]]),who+' を'+openState()+'に戻しました'));
  if(!meeting.people.length)return box;
  const free=[...new Set([...(x.choices||[]).map(c=>c.p),...match.extra])].filter(p=>p!==x.p);
  list(open?'選び直す':'参加者から選ぶ',[...free.map(p=>[personLabel(p),()=>present(p)]),
    ...(open&&!x.late?[['欠席にする',()=>absent([x])]]:[]),
    ...(x.state==='出席'&&decisions()[x.a.key]?[['自動の判定に戻す',()=>act(()=>decide([[x]]),who+' を自動の判定に戻しました')]]:[]),
    ['くわしく選ぶ…',()=>review(x)]]);
  return box;
}
// 未照合: link to a roster name, add to the roster (出席 here) or leave out. 除外: put back.
function extraActions(x){
  const p=x.p,who=p.name,{box,add,list}=rowTools(who);
  if(x.state!=='未照合'){add('戻す',()=>act(()=>setOmit(p,false),who+' を未照合に戻しました'));return box}
  add('照合から外す',()=>act(()=>setOmit(p,true),who+' を照合から外しました'));
  add('名簿に追加',()=>act(()=>addToRoster(p),who+' を名簿「'+roster.name+'」に追加し、出席にしました'),'good');
  const free=match.items.filter(t=>t.state!=='出席');
  if(free.length)list('名簿から選ぶ',free.map(t=>[t.a.name+(t.state==='欠席'?'（欠席）':''),
    ()=>act(()=>decide([[t,p.key]]),t.a.name+' を「'+who+'」で出席にしました（次回はこの表示名で自動照合）')]));
  return box;
}
// Two participants with the same name are told apart by when they came.
const personLabel=p=>p.name+(meeting.people.some(o=>o!==p&&o.name===p.name)?'　'+time(p.spans[0].start):'');
