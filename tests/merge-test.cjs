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
t('same device ID: one person, network name first',()=>{
  const {people,info}=mergePeople(rec([person('Hanaka','a')],[dev('a','水野花蓮')]));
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
  const s=rec([person('水野花蓮','a')],[dev('a','Hanaka')]);
  const m=ctx.compare({...s,people:mergePeople(s).people},{rows:[{key:'r1',name:'水野花蓮'}]});
  assert.equal(m.items[0].state,'出席');assert.match(m.items[0].reason,/別の表示名/);
});
console.log(n+' merge tests passed');
