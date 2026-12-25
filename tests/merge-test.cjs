// Unit tests for merge.js (network first, screen fills gaps). No browser; runs in well under a second.
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const {mergePeople}=require('../extension/merge.js');
const ctx={};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/match.js'),'utf8')+';this.compare=compare',ctx);
const T0=1_700_000_000_000,min=60_000,at=m=>T0+m*min;
const person=(name,id,start=0,end=30)=>({key:'k:'+name+':'+(id||''),ids:id?['id:'+id]:['name:'+name],name,spans:[{start:at(start),end:at(end),closed:true}]});
const dev=(id,name,extra={})=>({id,name,names:[name],first:at(0),last:at(30),state:'joined',events:[['joined',at(0)]],...extra});
const stay=(id,name,from,to,extra={})=>dev(id,name,{first:at(from),last:at(to),state:'left',events:[['joined',at(from)],['left',at(to)]],...extra});
const rec=(people,devices,extra={})=>({id:'m1',code:'abc-defg-hij',start:T0,last:at(30),end:at(30),people,
  net:devices&&{devices:Object.fromEntries(devices.map(d=>[d.id,d])),stats:{decoded:10,failed:0}},...extra});
const len=p=>p.spans.reduce((n,z)=>n+z.end-z.start,0)/min;
let n=0;const t=(name,fn)=>{fn();n++;console.log('ok',name)};

t('no network record: screen list as before',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a')],null));
  assert.equal(people.length,1);assert.equal(people[0].src,'画面');assert.equal(info.used,false);
});
t('same device ID (renamed during the call): one person, network name first',()=>{
  const {people,info}=mergePeople(rec([person('Hanaka','a')],[dev('a','水野花蓮',{names:['Hanaka']})]));
  assert.equal(people.length,1);assert.equal(people[0].src,'画面＋通信');assert.equal(info.byId,1);
  assert.equal(people[0].name,'水野花蓮');assert.deepEqual(people[0].altNames,['Hanaka']);
  assert.equal(people[0].key,'k:Hanaka:a','screen key kept so manual decisions still apply');
});
t('same name once on both sides: linked by name',()=>{
  const {people,info}=mergePeople(rec([person('石井健太郎',null)],[dev('x','石井 健太郎')]));
  assert.equal(people.length,1);assert.equal(info.byName,1);
});
t('participant list closed: network adds people the screen never saw',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a')],[dev('a','水野花蓮'),dev('b','森川拓')]));
  assert.equal(people.length,2);assert.equal(info.netOnly,1);
  const p=people.find(p=>p.name==='森川拓');assert.equal(p.src,'通信のみ');assert.equal(p.key,'net:b');
});
t('participant list closed: stay time comes from the network, not from when the tile was visible',()=>{
  const p=mergePeople(rec([person('水野花蓮','a',0,3)],[stay('a','水野花蓮',0,25)])).people[0];
  assert.equal(len(p),25);
});
t('network gap: screen time fills it (union)',()=>{
  const p=mergePeople(rec([person('水野花蓮','a',0,30)],[stay('a','水野花蓮',0,10)])).people[0];
  assert.equal(len(p),30);
});
t('screen broken entirely: network alone gives attendance',()=>{
  const {people}=mergePeople(rec([],[dev('a','水野花蓮'),dev('b','森川拓')]));
  assert.deepEqual(people.map(p=>p.name).sort(),['森川拓','水野花蓮']);
});
t('network broken (no devices): screen alone, nothing lost',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a'),person('森川拓','b')],[]));
  assert.equal(people.length,2);assert.equal(info.used,false);
});
t('network missed someone the screen saw: added as screen only',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a'),person('青木りこ','r')],[dev('a','水野花蓮')]));
  assert.equal(people.length,2);assert.equal(info.screenOnly,1);
  assert.equal(people.find(p=>p.name==='青木りこ').src,'画面のみ');
});
t('rejoin: two devices, same name, one after the other = one person',()=>{
  const {people,info}=mergePeople(rec([person('森川拓','b1',0,10),person('森川拓','b2',15,30)],[stay('b1','森川拓',0,10),stay('b2','森川拓',15,30)]));
  assert.equal(people.length,1);assert.equal(people[0].spans.length,2);assert.equal(info.rejoins,1);assert.equal(len(people[0]),25);
});
t('companion device (primary set) is not a person',()=>{
  const {people}=mergePeople(rec([person('水野花蓮','a')],[dev('a','水野花蓮'),dev('c','水野花蓮',{primary:'a'})]));
  assert.equal(people.length,1);
});
t('two people with the same name at the same time: two, never three',()=>{
  const {people,info}=mergePeople(rec([person('王小明',null)],[dev('x','王小明'),dev('y','王小明')]));
  assert.equal(people.length,2);assert.equal(info.sameName,1);
  const both=mergePeople(rec([person('王小明',null),{...person('王小明',null),key:'k2'}],[dev('x','王小明'),dev('y','王小明')]));
  assert.equal(both.people.length,2);
});
t('switch off: screen only',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a')],[dev('b','森川拓')]),false);
  assert.equal(people.length,1);assert.equal(info.used,false);
});
t('network spans follow join/leave/rejoin on one device',()=>{
  const d=dev('b','森川拓',{events:[['joined',T0],['left',at(5)],['joined',at(10)]]});
  const p=mergePeople(rec([],[d])).people[0];
  assert.equal(p.spans.length,2);assert.equal(p.spans[0].end,at(5));assert.equal(p.spans[1].end,at(30));
});
t('roster: network-only person counts as present',()=>{
  const s=rec([person('水野花蓮','a')],[dev('a','水野花蓮'),dev('b','森川拓')]);
  const m=ctx.compare({...s,people:mergePeople(s).people},{rows:[{key:'r1',name:'水野花蓮'},{key:'r2',name:'森川拓'},{key:'r3',name:'青木りこ'}]});
  assert.deepEqual(m.items.map(x=>x.state),['出席','出席','欠席候補']);
});
t('roster: the screen name is tried when the network name does not match',()=>{
  const s=rec([person('水野花蓮','a')],[dev('a','Hanaka',{names:['水野花蓮']})]);
  const m=ctx.compare({...s,people:mergePeople(s).people},{rows:[{key:'r1',name:'水野花蓮'}]});
  assert.equal(m.items[0].state,'出席');assert.match(m.items[0].reason,/別の表示名/);
});
// Real meeting, 2026-12-18 (names changed): the screen record held one person twice, once under her own
// device ID and once under another participant's ID. The roster then matched the wrong person.
t('screen name under someone else\'s device ID is ignored, not trusted',()=>{
  const s=rec([person('水野花蓮（ミズノ カレン）','a',0,30),person('水野花蓮（ミズノ カレン）','b',10,30)],[dev('a','水野花蓮（ミズノ カレン）'),dev('b','MING HAO LIN')]);
  const {people,info}=mergePeople(s);
  assert.equal(info.misread,1);assert.equal(people.length,2);
  const ming=people.find(p=>p.name==='MING HAO LIN');assert.equal(ming.src,'通信のみ');assert.deepEqual(ming.altNames,[]);
  const her=people.find(p=>p.name.startsWith('水野'));assert.deepEqual(her.altNames,[]);
  const m=ctx.compare({...s,people},{rows:[{key:'r1',name:'水野花蓮'},{key:'r2',name:'LINMINGHAO'}]});
  assert.equal(m.items[0].state,'出席');assert.equal(m.items[0].p,her);
  assert.equal(m.items[1].state,'要確認');assert.deepEqual(m.items[1].choices.map(c=>c.p.name),['MING HAO LIN']);
});
t('roster: reversed names, with or without a space',()=>{
  const rel=(a,b)=>ctx.compare({end:1,people:[{key:'p',name:b,spans:[]}]},{rows:[{key:'r',name:a}]}).items[0];
  for(const [a,b] of [['LINMINGHAO','MING HAO LIN'],['LIN MING HAO','MING HAO LIN'],['WEI MING CHEN','CHEN WEI MING'],['山田 太郎','太郎 山田']])
    assert.equal(rel(a,b).state,'要確認',a+' / '+b);
  assert.equal(rel('LINMINGHAO','水野花蓮').state,'欠席候補');
});
// 1.0.0: decisions made during the call.
t('a link to a network-only person survives when the screen sees that person later',()=>{
  const s=rec([],[dev('b','Taku')]),rows=[{key:'r2',name:'森川拓'}],pick={r2:mergePeople(s).people[0].key};
  assert.equal(pick.r2,'net:b');
  const later=rec([person('Taku','b',10)],[dev('b','Taku')]),people=mergePeople(later).people;
  assert.equal(people[0].key,'k:Taku:b');
  assert.equal(ctx.compare({...later,people},{rows},pick).items[0].state,'出席');
});
t('absence confirmed during the call: kept, until someone who fits joins',()=>{
  const rows=[{key:'r1',name:'水野 花蓮'},{key:'r2',name:'森川拓'}],pick={r2:'absent'};
  const state=(devices,early,extra)=>{const s=rec([],devices,extra),m=ctx.compare({...s,people:mergePeople(s).people},{rows},pick,early);return [m.items[1].state,!!m.items[1].late]};
  assert.deepEqual(state([dev('a','水野花蓮')],{r2:[]},{end:undefined}),['欠席',false]);
  assert.deepEqual(state([dev('a','水野花蓮'),dev('b','森川拓')],{r2:[]},{end:undefined}),['要確認',true],'not silently absent');
  assert.deepEqual(state([dev('a','水野花蓮'),dev('b','森川拓')],{r2:[]}),['要確認',true],'also after the call');
  assert.deepEqual(state([dev('a','水野花蓮'),dev('b','森川拓')],{r2:['net:b']}),['欠席',false],'known when it was decided');
  assert.deepEqual(state([dev('a','水野花蓮'),dev('b','森川拓')],{}),['欠席',false],'decided after the call: final');
});
// Screen record: one misread sample must not rename a person (track.js).
t('a single misread name does not rename a known participant',()=>{
  const c2={crypto:{randomUUID:()=>Math.random().toString(36).slice(2)}};vm.createContext(c2);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/track.js'),'utf8')+';this.ingest=ingest',c2);
  const s={people:[],last:T0};let t1=T0;
  const sample=name=>{t1+=1000;c2.ingest(s,{rows:[{id:'id:a',name}],full:true,expected:1},t1)};
  for(let i=0;i<3;i++)sample('水野花蓮');
  sample('森川拓');assert.equal(s.people[0].name,'水野花蓮');
  sample('水野花蓮');for(let i=0;i<3;i++)sample('森川拓');assert.equal(s.people[0].name,'水野花蓮');
  sample('森川拓');assert.equal(s.people[0].name,'森川拓','a real rename is taken after 4 readings in a row');
  assert.equal(s.people.length,1);
});
// 0.9.9: 「ズームイン」 (the zoom button of a shared screen) was saved as a screen-only person.
t('Meet control words are not people, also in records saved before the fix',()=>{
  const r=rec([person('水野花蓮','a'),person('ズームイン','z'),person('Zoom in','')],[dev('a','水野花蓮')]);
  const {people,info}=mergePeople(r);
  assert.deepEqual(people.map(p=>p.name),['水野花蓮']);assert.equal(info.ui,2);assert.equal(info.screenOnly,0);
  assert.deepEqual(mergePeople(rec([person('ズームイン','z'),person('森川拓','b')],null)).people.map(p=>p.name),['森川拓'],'screen only');
});
// 0.9.14: 「新しいウィンドウで開く」 (a tooltip on a shared screen) was saved as a screen-only person.
t('tooltip texts are not people; names that merely contain such words stay',()=>{
  const words=['新しいウィンドウで開く','新しいタブで開く','Open in new window','Open in a new tab','ピクチャー イン ピクチャー','ピクチャーインピクチャーで開く','Picture-in-picture'];
  const {people,info}=mergePeople(rec([person('水野花蓮','a'),...words.map((w,i)=>person(w,'w'+i))],[dev('a','水野花蓮')]));
  assert.deepEqual(people.map(p=>p.name),['水野花蓮']);assert.equal(info.ui,words.length);
  assert.deepEqual(mergePeople(rec([person('新井 開','b'),person('Newman Open','c')],null)).people.map(p=>p.name),['新井 開','Newman Open']);
  // The screen reading (observe.js) and the saved-record filter (merge.js) use the same words.
  const src=f=>require('fs').readFileSync(require('path').join(__dirname,'../extension',f),'utf8').match(/\/\^\(\?:ズームイン.*?\$\/i/)[0];
  assert.equal(src('observe.js'),src('merge.js'));
});
console.log(n+' merge tests passed');
