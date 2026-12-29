'use strict';
// 出欠確認: decisions made by hand, and how they are stored.

// Stored participant keys as they are now (see hasKey in match.js).
const personOf=k=>meeting.people.find(p=>hasKey(p,k));
const nowKeys=list=>list.map(k=>personOf(k)?.key??k);
// The user's own entry, left out unless they say otherwise.
function selfKeys(){
  const me=Object.values(meeting.net?.devices||{}).filter(d=>d.self);
  const isMe=p=>p.self||me.some(d=>p.ids.includes('id:'+d.id)||squashName(p.name)===squashName(d.name));
  return new Set(meeting.people.filter(isMe).map(p=>p.key));
}
// Participants left out of the check and of 出席者をコピー.
const omitted=()=>new Set(nowKeys(settings().omitExtra??[...selfKeys()]));
const setOmit=(p,on)=>save(deciding({omitExtra:omitWith(p,on)}));
function omitWith(p,on){
  const next=omitted();
  if(on)next.add(p.key);else next.delete(p.key);
  return [...next];
}
// A new roster row under the Meet name without a reading in brackets; the full Meet name becomes an alias so
// the next meeting matches it on its own. Linked as 出席 in this meeting.
async function addToRoster(p){
  const name=tidyMeet(p.name)||p.name,row=newMember(name,name===p.name?[]:[p.name]);
  await save({...withRoster([...roster.rows,row]),
    ...deciding({choices:{...decisions(),[row.key]:p.key},omitExtra:omitWith(p,false)})});
}
// list: [[item, pick]]; pick = participant key, 'absent', or nothing to remove the decision.
// Linking a roster name to a participant also remembers that Meet name as the person's 別名, so the next
// meeting matches it without asking; removing the link forgets it again. learn=false: link only.
async function decide(list,learn=true){
  const choices={...decisions()},early={...settings().early},rows=roster.rows.map(r=>({...r,aliases:[...(r.aliases||[])]}));
  const person=k=>k&&k!=='absent'&&personOf(k);
  let learned=false;
  for(const [{a:{key}},pick] of list){
    const row=rows.find(r=>r.key===key),before=person(choices[key]);
    if(pick)choices[key]=pick;else delete choices[key];
    if(pick==='absent'&&!meeting.end)early[key]=[...new Set([...(early[key]||[]),...knownNow(key)])];
    else delete early[key];
    if(!row)continue;
    if(!pick&&before&&row.aliases.includes(before.name)){row.aliases=row.aliases.filter(v=>v!==before.name);learned=true}
    const p=learn&&person(pick);
    if(p&&squashName(p.name)!==squashName(row.name)&&!row.aliases.includes(p.name)){row.aliases.push(p.name);learned=true}
  }
  await save({...deciding({choices,early}),...(learned?withRoster(rows):{})});
}
// Whoever fits this row and is in the call now was seen when the absence was decided; only later arrivals
// reopen it (compare in match.js).
function knownNow(key){
  const x=match.items.find(t=>t.a.key===key);
  return [x?.p,...(x?.choices||[]).map(c=>c.p)].filter(Boolean).flatMap(p=>[p.key,...(p.keys||[])]);
}
// 要確認 rows that can be settled together: one candidate, and no other row has the same person.
function clearChoices(items){
  const claims=new Map();
  for(const x of items)for(const c of x.choices||[])claims.set(c.p.key,1+(claims.get(c.p.key)||0));
  return items.filter(x=>x.choices?.length===1&&claims.get(x.choices[0].p.key)===1).map(x=>[x,x.choices[0].p.key]);
}
// Absences. During the call the bar asks first, because people may still join (drawQuestion).
const absentNow=items=>act(()=>decide(items.map(x=>[x,'absent'])),(items.length>1?items.length+'名':items[0].a.name+' ')+'を欠席にしました');
function absent(items){
  if(meeting.end)return absentNow(items);
  ask={id:chosen,was:new Map(items.map(x=>[x.a.key,x.state])),items};render();
  ask?.buttons[0].focus({preventScroll:true});
}

// ── くわしく選ぶ: one person, all participants ──
let reviewing='';  // key of the roster row
const reviewed=()=>match.items.find(t=>t.a.key===reviewing);
function review(x){
  reviewing=x.a.key;text('target',x.a.name+' の判定');
  const list=$('pick');list.replaceChildren(new Option('参加者を選択してください',''));
  if(meeting.people.length)list.add(new Option(meeting.end?'欠席として確定':'欠席として確定（会議中）','absent'));
  for(const p of new Set([x.p,...(x.choices||[]).map(c=>c.p),...meeting.people].filter(Boolean))){
    const other=match.items.find(t=>t.a.key!==reviewing&&t.p===p);
    const o=new Option(p.name+'　'+time(p.spans[0].start)+'　#'+(meeting.people.indexOf(p)+1)+(other?'（'+other.a.name+' に割当済み）':''),p.key);
    o.disabled=!!other;list.add(o);
  }
  list.value=x.p?.key||'';$('remember').checked=true;$('choice').showModal();
}
$('matchForm').onsubmit=async e=>{
  e.preventDefault();
  const pick=$('pick').value;if(!pick)return note('参加者を選んでください');
  const x=reviewed();$('choice').close();if(!x)return;
  if(pick==='absent')absent([x]);
  else await act(()=>decide([[x,pick]],$('remember').checked),x.a.name+' の判定を更新しました');
};
click('reset',async()=>{
  const x=reviewed();$('choice').close();
  if(x)await act(()=>decide([[x]]),x.a.name+' を自動の判定に戻しました');
});
