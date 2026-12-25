// Unit tests for meetings.js (meeting record files). No browser.
const assert=require('assert');
const {packMeeting,meetingFile,unpackMeetings}=require('../extension/meetings.js');
const T=1_700_000_000_000;
const rec={id:'0b6f1a2c-1111-4222-8333-944445555666',code:'abc-defg-hij',title:'月曜定例',start:T,last:T+60e3,end:T+60e3,reason:'退出',
  tab:42,doc:'x',suspend:true,full:true,peak:2,people:[{key:'k1',ids:['id:p1'],name:'水野花蓮',spans:[{start:T,end:T+60e3,closed:true}],talk:null,visible:true,speaking:true}],
  net:{devices:{d1:{id:'d1',name:'水野花蓮',names:['水野花蓮'],first:T,last:T,state:'joined',events:[['joined',T],['bad',1]],self:true,primary:'',src:['sync'],avatar:'x'}},stats:{msgs:3,failed:0,channels:{collections:1}}}};
const groups={g1:{id:'g1',name:'月曜定例',rows:[{key:'a',name:'水野花蓮'},{key:'b',name:'佐藤 翼'},{key:'c',name:'佐藤 翼'}]}};
const cfg={group:'g1',choices:{a:'k1',c:'absent'},omitExtra:['k1','gone']};
let n=0;const t=(name,fn)=>{fn();n++;console.log('ok',name)};
const file=meetingFile([packMeeting(rec,cfg,groups)]);

t('local-only fields are not exported',()=>{
  const m=JSON.parse(file).meetings[0].meeting;
  for(const k of ['tab','doc','suspend'])assert(!(k in m),k);
  assert.equal(m.people[0].visible,false);assert(!('speaking' in m.people[0]));
  assert(!('avatar' in m.net.devices.d1));assert.deepEqual(m.net.devices.d1.events,[['joined',T]]);
});
t('decisions map to the new roster keys by name and position',()=>{
  const other={x:{id:'x',name:'月曜定例',rows:[{key:'n1',name:'水野花蓮'},{key:'n2',name:'佐藤 翼'},{key:'n3',name:'佐藤 翼'}]}};
  const [r]=unpackMeetings(file,other);
  assert.deepEqual(r.settings.choices,{n1:'k1',n3:'absent'});assert.equal(r.settings.group,'x');assert.equal(r.lost,0);
  assert.deepEqual(r.settings.omitExtra,['k1']);
});
t('roster missing on this PC: decisions reported as lost',()=>{
  const [r]=unpackMeetings(file,{});
  assert.equal(r.rosterFound,false);assert.equal(r.rosterName,'月曜定例');assert.equal(r.lost,2);assert.equal(r.settings.group,'');
});
t('not a meeting file',()=>{
  assert.throws(()=>unpackMeetings('{"type":"Tenko.roster","version":1,"rows":[]}'),/会議記録ファイル/);
  assert.throws(()=>unpackMeetings('not json'),/会議記録ファイル/);
});
t('unfinished or malformed meeting is rejected',()=>{
  const bad=m=>meetingFile([{meeting:m}]);
  assert.throws(()=>unpackMeetings(bad({...rec,end:undefined})),/会議記録ファイル/);
  assert.throws(()=>unpackMeetings(bad({...rec,id:'../../x'})),/会議記録ファイル/);
  assert.throws(()=>unpackMeetings(bad({...rec,people:[{key:'k',ids:[],name:1,spans:[{start:1,end:2}]}]})),/会議記録ファイル/);
});
// Since 0.9.0 people seen only on the network have the key 'net:<device>'; their decisions must survive.
t('decisions about network-only people are kept',()=>{
  const r2={...rec,net:{...rec.net,devices:{...rec.net.devices,d2:{id:'d2',name:'森川拓',names:[],first:T,last:T+60e3,state:'left',events:[['joined',T],['left',T+60e3]],self:false,primary:'',src:['sync']}}}};
  const f=meetingFile([packMeeting(r2,{group:'g1',choices:{b:'net:d2'},omitExtra:['net:d2'],seenExtra:['net:d2','gone']},groups)]);
  const [r]=unpackMeetings(f,groups);
  assert.deepEqual(r.settings.choices,{b:'net:d2'});assert.equal(r.lost,0);
  assert.deepEqual(r.settings.omitExtra,['net:d2']);assert.deepEqual(r.settings.seenExtra,['net:d2']);
});
t('an absence confirmed during the call keeps the candidates known then',()=>{
  const f=meetingFile([packMeeting(rec,{group:'g1',choices:{c:'absent',b:'absent'},early:{c:['k1','gone']}},groups)]);
  const [r]=unpackMeetings(f,groups);
  assert.deepEqual(r.settings.choices,{b:'absent',c:'absent'});assert.deepEqual(r.settings.early,{c:['k1']});
});
console.log(n+' meeting file tests passed');
