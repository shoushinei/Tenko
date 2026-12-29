// Follows the call in this tab: notices when it begins and ends, and sends what the screen shows to the worker.
// The names come from meet-people.js, the display on the Meet screen is meet-chip.js.
(()=>{
'use strict';
const {all,visible,label,labelKeys,idSel}=MeetPeople;
const endControl=/(?:leave (?:the )?(?:call|meeting)|hang up|end call|(?:通話|会議|ミーティング)(?:から|を)?(?:退出|退場|終了|切断|抜ける)|^退出(?:\s|$)|通話を切る)/i;
const peopleControl=/^(?:show (?:everyone|people|all participants|participants)|people|participants|everyone|全員を表示|参加者を表示|ユーザーを表示|参加者|ユーザー|全員)(?:$|[\s（(,:、\d]|を表示)/i;
// Newer Meet layouts put an avatar stack with a count (e.g. "12") at the top right; its label varies.
const peopleLoose=/(?:参加者|ユーザー|全員|people|participants|everyone)/i;
const notPeople=/(?:追加|招待|削除|ミュート|固定|共有|add |invite|remove|mute|pin |share)/i;
const endedLabel=/^rejoin\b|^return to home screen|^もう一度参加|^再参加|^ホーム画面に戻る|^再度参加/i;
const endedHeading=/退出しました|通話が終了しました|会議が終了しました|you('ve| have)? left|meeting (?:has )?ended|通話から退出しました/i;
const micControl=/(?:turn (?:on|off) (?:your )?microphone|マイクを|マイクのオン)/i;

let active=false;               // a call is being recorded
let code='',started=0;          // its meeting code, and when it was noticed
let last=0,lastStamp='',lastSent=0,pending=false;  // the last sample: read at, content, sent at, on its way
let lost=0,leaving=0;           // since when the call's controls are gone; when 退出 was pressed
let attempted=false;            // the participant list has been opened (or was open)
let quit='';                    // code of a call whose recording the user ended
let dead=false;
const chip=MeetChip({send,recording:()=>active&&!dead,quit:quitCall});

// After the extension is reloaded or updated, this copy of the script stays in open Meet tabs but can no
// longer reach the extension: chrome.runtime.sendMessage then throws ("Extension context invalidated")
// instead of returning a rejected promise. Every call goes through send(), which retires this copy.
function send(m){
  if(!dead){
    try{if(chrome.runtime?.id)return chrome.runtime.sendMessage(m)}catch{}
    retire();
  }
  return Promise.reject(Error('Tenko was reloaded'));
}
// Stop everything in this old copy and say why; Chrome does not put the new version into open tabs.
function retire(){
  if(dead)return;
  dead=true;active=false;
  clearInterval(ticker);clearTimeout(waiting);watcher.disconnect();chip.silence();
  if(!quit)chip.announce('⚠ Tenko が更新されました ・ このタブを再読み込みすると記録を再開します',false,'⚠ 要再読み込み');
}
function forget(){active=false;lost=0;last=0;attempted=false;leaving=0;lastStamp=''}
function begin(now){
  active=true;started=now;code=meetingCode();
  chip.begin();
  send({type:'pos'}).then(r=>{chip.setPlace(r?.place);chip.setHidden(r?.hidden)}).catch(()=>chip.setHidden(false));
  chip.status('● Tenko　参加者を確認中…',true,'● Tenko');
}
function stop(type){
  if(!active)return;
  const now=Date.now(),at=leaving && now-leaving<3500?leaving:lost||now;
  forget();chip.end();
  send({type,at}).catch(()=>{});
}
// The user ended the recording of this call. Nothing more is recorded until the call is left (see gone).
function quitCall(){
  if(!active)return;
  quit=code;forget();
  send({type:'quit',code:quit}).catch(()=>{});
  chip.announce('■ 記録を終了しました ・ ここまでの記録は出欠ノートにあります',true,'■ 記録を終了しました',5000);
}

// What the page shows now: whether it is a call, whether it says the call is over, and the button of the
// participant list.
function look(){
  const buttons=all('button,[role="button"]').filter(b=>labelKeys.some(k=>b.hasAttribute(k)));
  const find=re=>buttons.find(b=>re.test(label(b))&&visible(b));
  const outside=b=>!b.closest('[role="listitem"],[role="dialog"],[data-participant-id]') && visible(b);
  const hang=find(endControl)||all('button i, [role="button"] i').some(e=>e.textContent.trim()==='call_end'&&visible(e));
  const people=buttons.find(b=>peopleControl.test(label(b)) && outside(b)) ||
    buttons.find(b=>{const l=label(b);return peopleLoose.test(l) && !notPeople.test(l) && /\d/.test(l+' '+(b.innerText||'')) && outside(b)});
  const ended=!!find(endedLabel)||all('h1,h2,[role="heading"]').some(h=>visible(h)&&endedHeading.test(h.innerText));
  return {people,ended,inCall:!!(hang || people && find(micControl) && document.querySelector(idSel))};
}
// The controls of the call are gone. They can also be missing for a moment (a change of layout), so without a
// clear sign (the page says so, another meeting, 退出 was pressed) this waits 14 seconds.
function gone(now,sure){
  if(!active&&!quit)return;
  lost||=now;
  const pressed=leaving && now-leaving<7000 && now-lost>=850;
  if(!sure && !pressed && now-lost<=14000)return;
  if(!quit)return stop('leave');
  quit='';lost=0;leaving=0;
  send({type:'resume'}).catch(()=>{});
}
function scan(){
  if(dead || !document.body)return;
  if(!chrome.runtime?.id)return retire();
  const now=Date.now(),{people,ended,inCall}=look();
  if(active && meetingCode()!==code)stop('leave');
  const moved=!!quit && meetingCode()!==quit;
  if(ended || !inCall || moved)return gone(now,ended||moved);
  lost=0;
  if(quit)return;
  if(!active)begin(now);
  if(now-last<550||pending)return;
  last=now;
  const data=MeetPeople.read(people);
  if(data.panel)attempted=true;
  openList(people,now);
  report(data,now);
}
// The participant list shows everyone, the tiles only some: open it once, unless the user has.
function openList(button,now){
  if(attempted || now-started<=900 || !button || button.disabled || all('[role="dialog"]').some(visible))return;
  attempted=true;
  if(!['aria-pressed','aria-expanded','aria-selected'].some(a=>button.getAttribute(a)==='true'))button.click();
}
// Sends a sample when something changed, and at least every 3 seconds.
function report(data,now){
  const stamp=JSON.stringify(data);
  if(stamp===lastStamp && now-lastSent<3000)return;
  lastSent=now;lastStamp=stamp;
  const title=document.title.replace(/^Meet\s*[-–]\s*|\s*[-–]\s*Google Meet$/gi,'').trim()||code;
  pending=true;
  send({...data,type:'sample',code,title,started}).then(r=>{
    if(!active)return;
    if(!r?.id)throw Error();
    chip.setHidden(r.hidden);
    // The dashboard counts screen ∪ network, so the chip is fine when either side sees everyone.
    const n=data.rows.length,net=r.net??0,best=Math.max(n,net),ok=everyoneSeen(data,net);
    const count=best+(data.expected?'/'+data.expected:'')+'名';
    const detail='通信 '+(r.net==null?'未受信':net+'名')+' ・ 画面 '+n+'名';
    chip.status(best?'● 記録中　'+count+'（'+detail+'）'+(ok?'':' ・ 参加者欄を開くと全員を確認できます'):
      '⚠ 取得 0名 ・ 参加者欄を開いてください（'+detail+'）',ok,(ok?'● ':'⚠ ')+count);
  }).catch(()=>{if(active&&!dead)chip.status('⚠ 保存エラー ・ 履歴を確認',false,'⚠ エラー')}).finally(()=>pending=false);
}

let waiting=0;
function schedule(){
  if(waiting||dead)return;
  waiting=setTimeout(()=>{waiting=0;scan()},350);
}
document.addEventListener('click',e=>{
  const b=e.target.closest?.('button,[role="button"]');
  if(active && b && (endControl.test(label(b)) || b.innerText?.trim()==='call_end'))leaving=Date.now();
  schedule();
},true);
window.addEventListener('pagehide',()=>stop('hide'));
window.addEventListener('pageshow',schedule);
const watcher=new MutationObserver(schedule);
watcher.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-label','data-participant-id']});
const ticker=setInterval(scan,1050);
scan();
})();
