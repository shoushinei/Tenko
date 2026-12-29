'use strict';
// The four clips of the first screen and of 使い方, as scripts. No video files: tour-stage.js shows the real notebook
// in a frame, and tour-demo.js in it carries out these steps with made-up people. A change of the screens shows at
// once; only a renamed or moved button needs a change here (tests/tour-test.cjs plays every step).
//
// Steps run one after another. Times are in milliseconds. A place is a selector, 'selector|words on it',
// 'row|words >> button|words', [x,y] in the picture of 1280 × 800, 'meet:selector' in the mock call, or 'chip'.
//   say words                 the caption from here on
//   wait ms
//   look place zoom ms        the camera; without a place the whole picture
//   move place ms             the pointer
//   click place before ms     moves there (ms), waits (before) and clicks
//   file name place           a file lies there; take: it follows the pointer; over / drop place: onto the page
//   scroll place ms           down to the end of it
//   join n                    n people are in the call
//   leave ms                  the call is left, and the notebook opens on it
// begin: what is stored when the clip starts (tour-demo.js), or after: it goes on where that clip ended.
// pointer, look: where pointer and camera are at first.
const tourClips=[
  {name:'名簿を入れる',about:'ファイルを入れる',begin:'empty',pointer:[860,560],look:['#startRoster',2.7],steps:[
    ['say','「名簿を登録する」を押します'],['wait',700],
    ['click','#startRoster',500],['look',[640,320],1.25,600],['wait',250],
    ['say','名簿のファイルを画面に入れます。貼り付けもできます'],
    ['file','朝礼メンバー.md',[1030,570]],['move',[1090,590],600],['take'],['wait',200],
    ['move','#drop',1000],['over','#drop'],['wait',370],['drop','#drop'],['wait',200],
    ['say','氏名が入りました。「保存して使用」で完了です'],['wait',1400],
    ['scroll','#editor',900],['look',[640,480],1.25,400],
    ['click','#rosterForm button[type=submit]',220],['look',null,1,500],['wait',1100],
  ]},
  {name:'Meet に参加する',about:'人数の表示と退出',begin:'call',pointer:[760,520],steps:[
    ['say','いつもどおり Meet に参加します'],['wait',700],
    ['join',4],['wait',500],['join',11],['wait',650],['join',20],['wait',500],
    ['say','上の表示が、記録できた人数です'],['look',[640,110],1.9,800],['move','chip',700],['wait',2200],
    ['look',null,1,700],['move',[640,400],300],
    ['say','会議が終わったら、退出するだけです'],['click','meet:.end',300,650],['leave',350],
    ['say','確認の画面が自動で開きます'],['wait',2200],
  ]},
  {name:'出欠を確認する',about:'番号の順に3つ',begin:'meeting',pointer:[620,560],steps:[
    ['say','黄色の項目を、番号の順に確認します'],['wait',1100],['look',[768,496],1.3,800],
    ['say','① 要確認：同じ人なら「出席」にします'],['click','#barActions button|まとめて出席',1100,900],['wait',650],
    ['say','② 未照合：会議室の iPad などは「照合から外す」'],['click','#table tr|iPad >> button|照合から外す',1400],['wait',650],
    ['say','名簿にいない参加者は、問題なければそのまま次へ'],['click','#barActions button|このまま',1100],['wait',550],
    ['say','③ 欠席候補：参加の記録がない人を欠席にします'],['click','#barActions button|まとめて欠席',1400],['wait',200],['look',null,1,700],
    ['say','これで確認は終わりです'],['wait',1900],
  ]},
  {name:'コピーして報告する',about:'出席者と欠席者',after:2,pointer:[620,420],steps:[
    ['say','「出席者をコピー」を押します'],['wait',500],['click','#copyPresent',220],['wait',150],
    ['say','このまま貼り付けられる文になっています'],['look',[640,400],1.4,700],['wait',1700],['click','#doCopyPresent',500],['wait',150],['look',null,1,600],
    ['say','欠席者も同じように、一人一行でコピーできます'],['click','#copy',220],['wait',150],['look',[640,400],1.4,700],['wait',900],['click','#doCopyAbsent',300],['wait',150],['look',null,1,600],
    ['say','あとはチャットに貼り付けて報告します'],['wait',1800],
  ]},
];
// Adds to each clip: plan (steps with the time they begin, click taken apart), sec, cues ([second, caption]).
for(const c of tourClips){
  let at=0;
  c.plan=[];
  const add=(ms,...step)=>{c.plan.push({at,ms,step});at+=ms};
  for(const [op,a,b,d] of c.steps){
    if(op==='click'){add(d??750,'move',a);add(b,'wait');add(160,'press',a)}
    else add({wait:a,look:d,move:b,scroll:b,leave:a}[op]??0,op,a,b);
  }
  c.sec=at/1000;
  c.cues=c.plan.filter(s=>s.step[0]==='say').map(s=>[s.at/1000,s.step[1]]);
}
