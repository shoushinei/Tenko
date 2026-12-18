// Unit tests for merge.js (screen ∪ network). No browser; runs in well under a second.
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const {mergePeople}=require('../extension/merge.js');
const ctx={};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/match.js'),'utf8')+';this.compare=compare',ctx);
const T0=1_700_000_000_000,min=60_000;
const person=(name,id,start=0,end=30)=>({key:'k:'+name,ids:id?['id:'+id]:['name:'+name],name,spans:[{start:T0+start*min,end:T0+end*min,closed:true}],talk:null});
const dev=(id,name,extra={})=>({id,name,names:[name],first:T0,last:T0+30*min,state:'joined',events:[['joined',T0]],...extra});
const rec=(people,devices,extra={})=>({id:'m1',code:'abc-defg-hij',start:T0,last:T0+30*min,end:T0+30*min,people,
  net:devices&&{devices:Object.fromEntries(devices.map(d=>[d.id,d])),stats:{decoded:10,failed:0}},...extra});
let n=0;const t=(name,fn)=>{fn();n++;console.log('ok',name)};

t('no network record: screen list unchanged',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a')],null));
  assert.equal(people.length,1);assert.equal(people[0].src,'画面');assert.equal(info.used,false);
});
t('same device ID: one person, both sources',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a')],[dev('a','水野 花蓮')]));
  assert.equal(people.length,1);assert.equal(people[0].src,'画面＋通信');assert.equal(info.byId,1);
  assert.deepEqual(people[0].altNames,['水野 花蓮']);
});
t('same name once on both sides: linked by name',()=>{
  const {people,info}=mergePeople(rec([person('石井健太郎',null)],[dev('x','石井 健太郎')]));
  assert.equal(people.length,1);assert.equal(info.byName,1);
});
t('screen missed someone: network adds them',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a')],[dev('a','水野花蓮'),dev('b','森川拓')]));
  assert.equal(people.length,2);assert.equal(info.added,1);
  const p=people.find(p=>p.name==='森川拓');assert.equal(p.src,'通信のみ');assert.equal(p.key,'net:b');
});
t('screen broken entirely: network alone gives attendance',()=>{
  const {people}=mergePeople(rec([],[dev('a','水野花蓮'),dev('b','森川拓')]));
  assert.deepEqual(people.map(p=>p.name),['水野花蓮','森川拓']);
});
t('network broken: screen alone, nothing lost',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a'),person('森川拓','b')],[]));
  assert.equal(people.length,2);assert.equal(info.devices,0);
});
t('companion device (primary set) is not a person',()=>{
  const {people}=mergePeople(rec([person('水野花蓮','a')],[dev('a','水野花蓮'),dev('c','水野花蓮',{primary:'a'})]));
  assert.equal(people.length,1);
});
t('same name twice: only the missing one is added',()=>{
  const {people,info}=mergePeople(rec([person('王小明',null)],[dev('x','王小明'),dev('y','王小明')]));
  assert.equal(people.length,2);assert.equal(info.added,1);assert.equal(info.sameName,1);
});
t('same name twice on both sides: nothing added',()=>{
  const {people}=mergePeople(rec([person('王小明',null),{...person('王小明',null),key:'k2'}],[dev('x','王小明'),dev('y','王小明')]));
  assert.equal(people.length,2);
});
t('switch off: network ignored',()=>{
  const {people,info}=mergePeople(rec([person('水野花蓮','a')],[dev('b','森川拓')]),false);
  assert.equal(people.length,1);assert.equal(info.used,false);
});
t('network spans follow join/leave/rejoin',()=>{
  const d=dev('b','森川拓',{events:[['joined',T0],['left',T0+5*min],['joined',T0+10*min]]});
  const p=mergePeople(rec([],[d])).people[0];
  assert.equal(p.spans.length,2);assert.equal(p.spans[0].end,T0+5*min);assert.equal(p.spans[1].end,T0+30*min);
});
t('roster: network-only person counts as present',()=>{
  const s=rec([person('水野花蓮','a')],[dev('a','水野花蓮'),dev('b','森川拓')]);
  const m=ctx.compare({...s,people:mergePeople(s).people},{rows:[{key:'r1',name:'水野花蓮'},{key:'r2',name:'森川拓'},{key:'r3',name:'青木りこ'}]});
  assert.deepEqual(m.items.map(x=>x.state),['出席','出席','欠席候補']);
});
t('roster: other display name from network is tried',()=>{
  const s=rec([person('Hanaka','a')],[dev('a','水野花蓮')]);
  const m=ctx.compare({...s,people:mergePeople(s).people},{rows:[{key:'r1',name:'水野花蓮'}]});
  assert.equal(m.items[0].state,'出席');assert.match(m.items[0].reason,/別の表示名/);
});
console.log(n+' merge tests passed');
