'use strict';
// 出席者をコピー and 欠席者をコピー: a dialog each, to check and edit the text before copying.

// Names as they are written in the text: no spaces inside Japanese names, no reading in brackets, no さん.
const tidyRoster=v=>String(v||'').trim().replace(/[\s\u3000]+/g,' ').replace(/(?<=[^\x00-\x7f]) (?=[^\x00-\x7f])/g,'');
const tidyMeet=v=>tidyRoster(String(v||'').replace(/\s*[（(][ぁ-ゖァ-ヺーｦ-ﾟ・\s\u3000]+[）)]\s*$/u,'')).replace(/さん$/,'');
const rosterWith=state=>match.items.filter(x=>x.state===state).map(x=>x.a.name);

// "A、B、C　計3+2名 Dさん、Eさん": roster order, then participants not on the roster (each name once).
function presentParts(){
  const omit=omitted(),extras=new Map();
  for(const p of match.extra){
    const name=tidyMeet(p.name),k=squashName(name);
    if(name&&!omit.has(p.key)&&!extras.has(k))extras.set(k,name);
  }
  return {present:rosterWith('出席').map(tidyRoster),extras:[...extras.values()],omit};
}
function fillPresent(){
  const {present,extras,omit}=presentParts(),self=selfKeys(),unsure=rosterWith('要確認').length;
  $('extraList').replaceChildren(...match.extra.map(p=>{
    const label=el('label'),box=el('input');box.type='checkbox';box.checked=!omit.has(p.key);
    box.onchange=async()=>{await store({[settingKey()]:{...settings(),omitExtra:omitWith(p,!box.checked)}});fillPresent()};
    label.append(box,tidyMeet(p.name)||p.name,el('small',(self.has(p.key)?'（自分）':'')+'　元の表示名 '+p.name));
    return label;
  }));
  if(!match.extra.length)$('extraList').append(el('span','いません','empty'));
  $('presentText').value=present.join('、')+'　計'+present.length+(extras.length?'+'+extras.length+'名 '+extras.map(v=>v+'さん').join('、'):'名');
  text('presentCount','名簿の出席 '+present.length+'名 ＋ 名簿外 '+extras.length+'名');
  warn('presentWarn',unsure&&'要確認の '+unsure+'名は含まれていません。出席に確定すると含まれます。',
    !meeting.end&&'会議はまだ記録中です。現時点までの出席者です。');
}
// One name per line, as on the roster.
function fillAbsent(){
  const absent=rosterWith('欠席'),open=rosterWith(openState()).map(tidyRoster);
  $('absentText').value=absent.join('\n');
  text('absentCount','欠席 '+absent.length+'名');
  warn('absentWarn',open.length&&openState()+'の '+open.length+'名（'+open.join('、')+'）は含まれていません。「欠席にする」で確定すると含まれます。',
    !meeting.end&&'会議はまだ記録中です。このあと参加する人がいるかもしれません。');
}
async function copyFrom(area,dialog,done){
  try{await navigator.clipboard.writeText($(area).value);$(dialog).close();note(done)}
  catch{$(area).select();note('選択された文字をコピーしてください（Ctrl+C）')}
}
click('copyPresent',()=>{fillPresent();$('presentDialog').showModal()});
click('copy',()=>{fillAbsent();$('absentDialog').showModal()});
click('doCopyPresent',()=>copyFrom('presentText','presentDialog','出席者をコピーしました'));
click('doCopyAbsent',()=>copyFrom('absentText','absentDialog','欠席者をコピーしました'));
