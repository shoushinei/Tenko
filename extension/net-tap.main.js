// Tenko 0.7.0: runs in the Meet page itself (MAIN world) before Meet's own scripts.
// Copies the bytes of Meet's participant updates and hands them to net-relay.js. Nothing is changed
// in what Meet sends or receives; every hook returns the original result and swallows its own errors.
(()=>{
'use strict';
const EVENT='tenko-net';
const LABEL='collections';
const watched=new WeakSet();
function b64(bytes){
  let out='';
  for(let i=0;i<bytes.length;i+=0x8000)out+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));
  return btoa(out);
}
function post(kind,bytes,label){
  try{window.dispatchEvent(new CustomEvent(EVENT,{detail:{kind,label:label||'',data:b64(bytes)}}))}catch{}
}
function take(kind,data,label){
  try{
    if(data instanceof ArrayBuffer)post(kind,new Uint8Array(data),label);
    else if(ArrayBuffer.isView(data))post(kind,new Uint8Array(data.buffer,data.byteOffset,data.byteLength),label);
    else if(data instanceof Blob)data.arrayBuffer().then(b=>post(kind,new Uint8Array(b),label),()=>{});
  }catch{}
}
// Path 1: listen on the "collections" channel directly, whichever way Meet consumes it.
function watch(ch){
  try{
    if(!ch||watched.has(ch))return;
    watched.add(ch);
    post('channel',new Uint8Array(0),String(ch.label));
    if(ch.label!==LABEL)return;
    ch.addEventListener('message',e=>take('rt',e.data,LABEL));
  }catch{}
}
try{
  const Native=window.RTCPeerConnection;
  if(typeof Native==='function'){
    const create=Native.prototype.createDataChannel;
    if(typeof create==='function')Native.prototype.createDataChannel=new Proxy(create,{
      apply(target,self,args){const ch=Reflect.apply(target,self,args);watch(ch);return ch}
    });
    window.RTCPeerConnection=new Proxy(Native,{
      construct(target,args,newTarget){
        const pc=Reflect.construct(target,args,newTarget);
        try{pc.addEventListener('datachannel',e=>watch(e.channel))}catch{}
        return pc;
      }
    });
  }
}catch{}
// Path 2 (as Meet Attendance List does): wrap callbacks assigned to onmessage, for channels path 1 missed.
try{
  const proto=window.RTCDataChannel?.prototype;
  const desc=proto&&Object.getOwnPropertyDescriptor(proto,'onmessage');
  if(desc?.set)Object.defineProperty(proto,'onmessage',{...desc,set:new Proxy(desc.set,{
    apply(target,self,[fn]){
      const wrapped=typeof fn!=='function'?fn:new Proxy(fn,{apply(t,th,args){
        try{const ch=args[0]?.target;if(ch&&!watched.has(ch)&&ch.label===LABEL)take('rt',args[0].data,LABEL)}catch{}
        return Reflect.apply(t,th,args);
      }});
      return Reflect.apply(target,self,[wrapped]);
    }
  })});
}catch{}
// Path 3: the participant list Meet downloads when joining.
const SYNC=/SyncMeetingSpaceCollections/;
try{
  const native=window.fetch;
  if(typeof native==='function')window.fetch=new Proxy(native,{
    apply(target,self,args){
      const res=Reflect.apply(target,self,args);
      try{
        const input=args[0],url=input instanceof Request?input.url:String(input);
        if(SYNC.test(url))res.then(r=>{if(r.ok)r.clone().arrayBuffer().then(b=>take('sync',b),()=>{})},()=>{});
      }catch{}
      return res;
    }
  });
}catch{}
try{
  const X=window.XMLHttpRequest?.prototype,open=X?.open;
  if(open)X.open=new Proxy(open,{
    apply(target,self,args){
      try{
        if(SYNC.test(String(args[1])))self.addEventListener('load',()=>{
          try{
            if(self.status<200||self.status>=300)return;
            const r=self.response;
            if(typeof r==='string')take('sync',new TextEncoder().encode(r));else take('sync',r);
          }catch{}
        });
      }catch{}
      return Reflect.apply(target,self,args);
    }
  });
}catch{}
})();
