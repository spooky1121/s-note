// Optional, on-device second reading of a bounded vehicle cell. The worker
// gets only a pixel buffer. No identifiers, documents or results are stored.
(() => {
  'use strict';
  let worker, sequence=0, idle;
  const pending=new Map();
  function stop(){
    clearTimeout(idle);
    worker?.terminate();
    worker=null;
    for(const request of pending.values()){
      clearTimeout(request.timeout);
      request.resolve(null);
    }
    pending.clear();
  }
  function open(){
    if(worker)return worker;
    const w=new Worker('/assets/registration-line-worker.mjs?v=2.421',{type:'module'});
    worker=w;
    w.onerror=w.onmessageerror=()=>{if(worker===w)stop();};
    w.onmessage=event=>{
      if(w!==worker)return;
      const {id,result}=event.data,request=pending.get(id);
      if(!request)return;
      pending.delete(id);
      clearTimeout(request.timeout);
      request.resolve(result);
      if(!pending.size)idle=setTimeout(stop,45000);
    };
    return w;
  }
  async function read(canvas){
    const {width,height}=canvas;
    if(width<10||height<5||height>600||width>6000||width*height>1500000||pending.size>=8)return null;
    try{
      const w=open(),id=++sequence;
      clearTimeout(idle);
      const frame=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,width,height);
      const data=frame.data.buffer;
      return await new Promise(resolve=>{
        pending.set(id,{resolve,timeout:setTimeout(stop,12500)});
        w.postMessage({id,width,height,data},[data]);
      });
    }catch{stop();return null;}
  }
  window.SnoteLocalLine=Object.freeze({read,stop});
  window.addEventListener('pagehide',stop);
})();
