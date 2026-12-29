'use strict';
// Meeting record files (.tenko-meeting.json): move finished meetings between PCs, like the roster files.
// Roster members get new internal keys when a roster is imported elsewhere, so manual decisions are
// carried by roster name + member name (+ position among same-name members), not by key.
if(typeof mergePeople==='undefined')Object.assign(globalThis,require('./merge.js'));  // unit tests (Node)
const meetingFileType='Tenko.meetings',meetingMaxBytes=64*1024*1024;
function badMeeting(){return Error('Tenko の会議記録ファイルではないか、内容が壊れています。')}
const mStr=(v,max)=>{if(typeof v!=='string')throw badMeeting();return v.slice(0,max)};
const mNum=v=>{if(typeof v!=='number'||!Number.isFinite(v))throw badMeeting();return v};
const mStrs=(v,max)=>{if(!Array.isArray(v))throw badMeeting();return v.slice(0,max).map(x=>mStr(x,300))};
// Whitelist what a record may hold, so a hand-edited or foreign file cannot store anything else.
function cleanMeeting(m){
  if(!m||typeof m!=='object')throw badMeeting();
  const out={id:mStr(m.id,100),code:mStr(m.code,100),title:mStr(m.title,300),
    start:mNum(m.start),last:mNum(m.last),end:mNum(m.end),reason:typeof m.reason==='string'?m.reason.slice(0,40):'記録済み'};
  if(!/^[\w-]{8,100}$/.test(out.id))throw badMeeting();
  for(const k of ['full','gap'])if(typeof m[k]==='boolean')out[k]=m[k];
  for(const k of ['peak','count','expected'])if(typeof m[k]==='number'&&Number.isFinite(m[k]))out[k]=m[k];
  if(!Array.isArray(m.people)||m.people.length>5000)throw badMeeting();
  out.people=m.people.map(p=>{
    if(!p||typeof p!=='object'||!Array.isArray(p.spans)||!p.spans.length)throw badMeeting();
    return {key:mStr(p.key,100),ids:mStrs(p.ids,50),name:mStr(p.name,300),
      spans:p.spans.slice(0,1000).map(z=>({start:mNum(z?.start),end:mNum(z?.end),closed:true})),
      talk:p.talk==null?null:mNum(p.talk),visible:false};
  });
  if(m.net&&typeof m.net==='object'&&m.net.devices&&typeof m.net.devices==='object'){
    const devices={};
    for(const d of Object.values(m.net.devices).slice(0,5000)){
      const id=mStr(d?.id,300);
      devices[id]={id,name:mStr(d.name??'',300),names:mStrs(d.names??[],50),first:mNum(d.first),last:mNum(d.last),
        state:['joined','left'].includes(d.state)?d.state:'',self:d.self===true,primary:typeof d.primary==='string'?d.primary.slice(0,300):'',
        events:(Array.isArray(d.events)?d.events:[]).slice(0,200).filter(e=>Array.isArray(e)&&['joined','left'].includes(e[0])&&Number.isFinite(e[1])).map(e=>[e[0],e[1]]),
        src:mStrs(d.src??[],10)};
    }
    const st=m.net.stats||{},stats={};
    for(const [k,v] of Object.entries(st))if(typeof v==='number'&&Number.isFinite(v))stats[k]=v;
    for(const k of ['channels','outlines'])if(st[k]&&typeof st[k]==='object')
      stats[k]=Object.fromEntries(Object.entries(st[k]).slice(0,30).filter(([,v])=>Number.isFinite(v)).map(([a,v])=>[String(a).slice(0,100),v]));
    out.net={devices,stats};
  }
  return out;
}
// One meeting + what was decided about it on this PC.
function packMeeting(rec,cfg={},groups={}){
  const g=groups[cfg.group??rec.roster];
  const item={meeting:cleanMeeting(rec),roster:g?.name||''};
  if(Array.isArray(cfg.omitExtra))item.omitExtra=cfg.omitExtra.slice();
  if(Array.isArray(cfg.seenExtra))item.seenExtra=cfg.seenExtra.slice();
  const ch=cfg.choices||{};
  if(g&&Object.keys(ch).length){
    item.choices=[];
    for(const [key,pick] of Object.entries(ch)){
      const i=g.rows.findIndex(r=>r.key===key);if(i<0)continue;
      const name=g.rows[i].name;
      item.choices.push({name,n:g.rows.slice(0,i).filter(r=>r.name===name).length,pick,
        ...(pick==='absent'&&Array.isArray(cfg.early?.[key])?{early:cfg.early[key].slice()}:{})});
    }
  }
  return item;
}
function meetingFile(items){return JSON.stringify({type:meetingFileType,version:1,exported:Date.now(),meetings:items})}
// Returns [{meeting, settings, rosterFound, rosterName, lost}] ready to store. groups = this PC's rosters.
function unpackMeetings(text,groups={}){
  let data;
  try{data=JSON.parse(String(text).replace(/^﻿/,''))}catch{throw badMeeting()}
  if(data?.type!==meetingFileType||data.version!==1||!Array.isArray(data.meetings)||!data.meetings.length)throw badMeeting();
  return data.meetings.map(item=>{
    const meeting=cleanMeeting(item?.meeting),settings={};
    const rosterName=typeof item.roster==='string'?item.roster:'';
    const g=rosterName?Object.values(groups).find(r=>r.name===rosterName):null;
    // Keys as the report shows them: people seen only on the network are 'net:<device>' (merge.js).
    const keys=new Set([...meeting.people,...mergePeople(meeting).people].flatMap(p=>[p.key,...(p.keys||[])]));
    for(const k of ['omitExtra','seenExtra'])if(Array.isArray(item[k]))settings[k]=item[k].filter(v=>keys.has(v));
    let lost=0;
    const choices=Array.isArray(item.choices)?item.choices:[];
    if(g){
      settings.group=g.id;settings.choices={};settings.early={};
      for(const c of choices){
        const pick=c?.pick==='absent'||keys.has(c?.pick)?c.pick:null;
        const row=g.rows.filter(r=>r.name===c?.name)[Number(c?.n)||0];
        if(pick&&row){
          settings.choices[row.key]=pick;
          if(pick==='absent'&&Array.isArray(c.early))settings.early[row.key]=c.early.filter(v=>keys.has(v));
        }else lost++;
      }
    }else{settings.group='';lost=choices.length}
    meeting.roster=settings.group;
    return {meeting,settings,rosterFound:!!g,rosterName,lost};
  });
}
if(typeof module!=='undefined')module.exports={cleanMeeting,packMeeting,meetingFile,unpackMeetings,meetingMaxBytes};
