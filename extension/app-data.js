'use strict';
// What the notebook knows: a copy of the stored data, the meeting on screen, and how changes are stored.
// Stored (chrome.storage.local): 'meet:<id>' a meeting, 'settings:<id>' what was decided about it
// ({group: its roster, choices, early, omitExtra, seenExtra}), groups (rosters by id), defaultRoster,
// chipPlace and chipHidden (the display on the Meet screen).
const db=chrome.storage.local;
let cache={};         // everything stored

let chosen='';        // id of the meeting on screen
let record;           // that meeting as stored
let meeting;          // the same with one list of people from screen and network, and how it was put together
let mergeInfo;        // (merge.js)
let roster;           // its roster
let match;            // the comparison of both (match.js)

let mode='att';       // the tab: 'att' 参加者一覧, 'cmp' 出欠確認
let filter=null;      // the list open in 出欠確認; null: the first one with something to check
let ask=null;         // absences waiting for a yes during the call
let leaving=false;    // the open list still had something to check
let advance='';       // after an action, go on to the next step once this one is empty

const records=()=>Object.entries(cache).filter(([k])=>k.startsWith('meet:')).map(([,m])=>m).sort((a,b)=>(b.end||b.last)-(a.end||a.last));
const groups=()=>Object.values(cache.groups||{});
const settingKey=(id=chosen)=>'settings:'+id;
const settings=(id=chosen)=>cache[settingKey(id)]||{};
const decisions=()=>settings().choices||{};
const rosterId=()=>settings().group??meeting?.roster??'';
// Changes to what was decided about this meeting, or to its roster, ready for save(). From the first decision on
// a meeting keeps its roster, also when another one becomes the default.
const deciding=changes=>({[settingKey()]:{...settings(),group:roster.id,...changes}});
const withRoster=rows=>({groups:{...cache.groups,[roster.id]:{...roster,rows}}});
// What someone of the roster is called who was not seen: 未参加 during the call, 欠席候補 after it.
const openState=()=>meeting.end?'欠席候補':'未参加';

async function store(values){await db.set(values);Object.assign(cache,values)}
async function save(values){await store(values);refresh()}

// Same content, whatever the key order (chrome.storage returns keys sorted).
const same=(a,b)=>a===b||!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&
  Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>k in b&&same(a[k],b[k]));
// A decision with one click: run it, say what happened, offer 「元に戻す」 (this meeting's decisions and the roster).
async function act(run,msg){
  const id=chosen,list=filter,now=()=>({[settingKey(id)]:cache[settingKey(id)],groups:cache.groups}),before=now();
  ask=null;advance=leaving?'todo':'empty';
  await run();
  const after=now(),changed=Object.keys(before).filter(k=>!same(before[k],after[k]));
  note(msg,10000,async()=>{
    if(changed.some(k=>!same(cache[k],after[k])))return note('このあとに別の変更があったため、元に戻せませんでした');
    const back={};
    for(const k of changed)if(before[k]===undefined){await db.remove(k);delete cache[k]}else back[k]=before[k];
    if(chosen===id){filter=list;advance=''}
    await save(back);note('元に戻しました');
  });
}
