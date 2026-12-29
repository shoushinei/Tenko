'use strict';
// 書き出す and the history's … menu: CSV, Excel and print of the list on screen, files with whole meeting records
// (meetings.js) and back, a snapshot, and deleting a record.

const dateMark=t=>day(t).replaceAll('/','');
function exportTable(format,net=false){
  const {start,title,code}=meeting,source=net?'通信の記録':mergeInfo.used?'画面＋通信':'画面記録';
  const [heads,...rows]=net?netRows:exportRows;
  const about=[day(start),time(start),title,code,source];
  download([['開催日','集計開始','会議名','会議コード','取得元',...heads],...rows.map(r=>[...about,...r])],format,
    'Tenko_'+dateMark(start)+'_'+time(start).replaceAll(':','')+'_'+(net?'通信':mode==='cmp'?'照合':'参加者'));
}
click('csv',()=>exportTable('csv'));click('excel',()=>exportTable('xlsx'));click('pdf',()=>window.print());
click('netCsv',()=>exportTable('csv',true));click('netExcel',()=>exportTable('xlsx',true));

// ── Meeting records as files ──
function saveMeetings(list,name){
  const items=list.map(m=>packMeeting(m,settings(m.id),cache.groups||{}));
  saveFile(meetingFile(items),'application/json','Tenko_記録_'+name+'.tenko-meeting.json');
}
const stamp=t=>dateMark(t)+'_'+clock(t).replace(':','');
click('exportMeeting',()=>{
  if(!record?.end)return;
  saveMeetings([record],stamp(record.start)+'_'+fileName(record.title,'会議',60));
  note('会議記録を書き出しました');
});
click('exportAll',()=>{
  const list=records().filter(m=>m.end);
  if(!list.length)return note('書き出せる記録済みの会議がありません');
  saveMeetings(list,'全'+list.length+'件_'+stamp(Date.now()));
  note(list.length+'件の会議記録を書き出しました');
});
click('importMeetings',()=>$('meetingFile').click());
$('meetingFile').onchange=async e=>{
  const files=[...e.target.files];e.target.value='';
  const updates={},missing=new Set();let added=0,replaced=0,skipped=0,lost=0,last='';
  for(const f of files){
    if(f.size>meetingMaxBytes)throw Error(f.name+' は大きすぎます（64 MB まで）');
    for(const x of unpackMeetings(await f.text(),cache.groups||{})){
      const {id,title,start}=x.meeting,key='meet:'+id,old=updates[key]||cache[key];
      // A meeting that is being recorded is never touched.
      if(old&&(!old.end||!confirm('「'+title+'」（'+day(start)+'）は既に履歴にあります。取り込んだ内容で上書きしますか？'))){skipped++;continue}
      if(old)replaced++;else added++;
      updates[key]=x.meeting;updates[settingKey(id)]=x.settings;last=id;
      lost+=x.lost;if(x.rosterName&&!x.rosterFound)missing.add(x.rosterName);
    }
  }
  if(!last)return note('取り込んだ記録はありません'+(skipped?'（'+skipped+'件はそのままにしました）':''));
  await store(updates);select(last);
  const msg=[added&&added+'件を取り込みました',replaced&&replaced+'件を上書きしました',skipped&&skipped+'件はそのままにしました'].filter(Boolean).join('、')+'。';
  note(msg+(missing.size?'名簿「'+[...missing].join('」「')+'」がこの PC にないため、手動の判定 '+lost+'件は引き継げませんでした。先に名簿を取り込み、記録をもう一度取り込んでください。':''),missing.size?12000:4000);
};

// ── The record itself (the worker owns it) ──
click('remove',async()=>{
  if(!meeting?.end||!confirm('この会議の記録を削除しますか？'))return;
  await chrome.runtime.sendMessage({type:'deleteRecord',id:chosen});
  delete cache['meet:'+chosen];delete cache[settingKey()];
  select('');
});
click('save',async()=>{
  const id=await chrome.runtime.sendMessage({type:'snapshot',id:chosen});
  if(typeof id!=='string')return note('保存できませんでした。履歴を確認してください');
  await db.set({[settingKey(id)]:{...settings(),group:rosterId()}});
  note('現在の記録を履歴に保存しました。記録は継続します');
});
