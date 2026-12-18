'use strict';
// Minimal protobuf reader for the few Meet fields Tenko needs.
// Field numbers follow Meet Attendance List 5.5.0's generated definitions; Meet does not publish them.
const MeetPB=(()=>{
  const utf8=new TextDecoder('utf-8',{fatal:true});
  function varint(b,p){
    let v=0,mul=1,byte;
    do{
      if(p>=b.length)throw Error('truncated varint');
      byte=b[p++];v+=(byte&0x7f)*mul;mul*=128;
      if(mul>2**63)throw Error('varint too long');
    }while(byte&0x80);
    return [v,p];
  }
  // Returns [{no, wire, value?, bytes?}] or throws if the buffer is not a well-formed message.
  function fields(b){
    const out=[];let p=0;
    while(p<b.length){
      let key;[key,p]=varint(b,p);
      const no=Math.floor(key/8),wire=key%8;
      if(no<1)throw Error('bad field number');
      if(wire===0){let v;[v,p]=varint(b,p);out.push({no,wire,value:v})}
      else if(wire===2){let n;[n,p]=varint(b,p);if(p+n>b.length)throw Error('truncated bytes');out.push({no,wire,bytes:b.subarray(p,p+n)});p+=n}
      else if(wire===1){if(p+8>b.length)throw Error('truncated fixed64');p+=8;out.push({no,wire})}
      else if(wire===5){if(p+4>b.length)throw Error('truncated fixed32');p+=4;out.push({no,wire})}
      else throw Error('unsupported wire type '+wire);
    }
    return out;
  }
  const first=(fs,no)=>fs.find(f=>f.no===no&&f.wire===2)?.bytes;
  function path(b,nos){
    for(const no of nos){
      if(!b)return null;
      b=first(fields(b),no);
    }
    return b||null;
  }
  function str(fs,no){
    const b=first(fs,no);
    if(!b)return '';
    try{return utf8.decode(b)}catch{return ''}
  }
  // MeetingDevice: 1 meetingDeviceId, 2 displayName, 7 mediaSessionId (self only),
  // 9 disconnected, 21 primaryDeviceId (companion / secondary device), 29 firstName.
  function device(b){
    const fs=fields(b);
    const id=str(fs,1);
    if(!id)return null;
    return {id,name:str(fs,2),self:!!str(fs,7),left:fs.some(f=>f.no===9&&f.wire===0&&f.value>0),
      primary:str(fs,21),first:str(fs,29)};
  }
  // RealtimeMessage 1 → realtime 2 → communication 13 → capture 1 → participant 2 → device
  function realtime(b){
    const d=path(b,[1,2,13,1,2]);
    return d?[device(d)].filter(Boolean):[];
  }
  // SyncCollectionsMessage 2 → meeting 2 → space, repeated 2 → device
  function sync(b){
    const space=path(b,[2,2]);
    if(!space)return [];
    return fields(space).filter(f=>f.no===2&&f.wire===2).map(f=>device(f.bytes)).filter(Boolean);
  }
  // Field-number outline of the first three levels, e.g. "1>2>3,13". Holds no names; used to notice format changes.
  function outline(b){
    try{
      const top=fields(b),a=first(top,1),fa=a?fields(a):[],c=first(fa,2),fc=c?fields(c):[];
      const nos=fs=>[...new Set(fs.map(f=>f.no))].sort((x,y)=>x-y).join(',');
      return [nos(top),nos(fa),nos(fc)].filter(Boolean).join('>');
    }catch{return 'malformed'}
  }
  const isB64=b=>b.length>=4 && b.every(c=>(c>=48&&c<=57)||(c>=65&&c<=90)||(c>=97&&c<=122)||c===43||c===47||c===61||c===10||c===13||c===45||c===95);
  async function unwrap(b,maybeText){
    // Sync responses arrive as base64 text; either kind may be gzip-compressed.
    if(maybeText&&isB64(b)){
      try{
        const t=new TextDecoder().decode(b).replace(/\s+/g,'').replace(/-/g,'+').replace(/_/g,'/');
        const raw=atob(t);b=Uint8Array.from(raw,c=>c.charCodeAt(0));
      }catch{}
    }
    if(b[0]===0x1f&&b[1]===0x8b&&typeof DecompressionStream==='function'){
      const s=new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
      b=new Uint8Array(await new Response(s).arrayBuffer());
    }
    return b;
  }
  return {fields,realtime,sync,outline,unwrap};
})();
if(typeof module!=='undefined')module.exports=MeetPB;
