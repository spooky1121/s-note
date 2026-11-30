/* Read-only spreadsheet previews. Original workbook bytes stay on this device. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.SnoteFormsSpreadsheetPreview=api;})(typeof window==='object'?window:globalThis,function(root){
 'use strict';
 const LIMITS=Object.freeze({bytes:5*1024*1024,rows:200,columns:30,sheets:10,cellCharacters:1000,totalCharacters:500000,timeoutMs:8000});
 const failure=code=>Object.assign(Error(code),{code});
 const current=check=>{try{return check()===true;}catch{return false;}};
 const errors=new Set(['SPREADSHEET_INVALID_FILE','SPREADSHEET_PARSE_FAILED','SPREADSHEET_TOO_COMPLEX','SPREADSHEET_UNAVAILABLE']);
 function result(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||!Array.isArray(value.sheets)||!value.sheets.length||value.sheets.length>LIMITS.sheets||typeof value.truncated!=='boolean')throw failure('SPREADSHEET_INVALID_RESPONSE');
  let characters=0;
  const sheets=value.sheets.map(sheet=>{
   if(!sheet||typeof sheet.name!=='string'||sheet.name.length>100||typeof sheet.truncated!=='boolean'||!Array.isArray(sheet.rows)||sheet.rows.length>LIMITS.rows)throw failure('SPREADSHEET_INVALID_RESPONSE');
   const rows=sheet.rows.map(row=>{if(!Array.isArray(row)||row.length>LIMITS.columns)throw failure('SPREADSHEET_INVALID_RESPONSE');return Object.freeze(row.map(cell=>{if(typeof cell!=='string'||cell.length>LIMITS.cellCharacters||(characters+=cell.length)>LIMITS.totalCharacters)throw failure('SPREADSHEET_INVALID_RESPONSE');return cell;}));});
   return Object.freeze({name:sheet.name,rows:Object.freeze(rows),truncated:sheet.truncated});
  });
  return Object.freeze({sheets:Object.freeze(sheets),truncated:value.truncated,limits:LIMITS});
 }
 function create({timeoutMs=LIMITS.timeoutMs}={}){
  let pending=null,sequence=0,destroyed=false;
  const timeout=Number.isFinite(timeoutMs)?Math.max(10,Math.min(LIMITS.timeoutMs,timeoutMs)):LIMITS.timeoutMs;
  function finish(job,error,value){
   if(pending!==job)return;pending=null;clearTimeout(job.timer);clearInterval(job.guard);if(job.worker){job.worker.onmessage=null;job.worker.onerror=null;job.worker.onmessageerror=null;job.worker.terminate();job.worker=null;}if(error)job.reject(error);else job.resolve(value);
  }
  function cancel(){if(pending)finish(pending,failure('SPREADSHEET_CANCELLED'));}
  function parse(blob,{filename=blob?.name,isCurrent=()=>true}={}){
   if(destroyed)return Promise.reject(failure('SPREADSHEET_UNAVAILABLE'));
   if(!current(isCurrent))return Promise.reject(failure('SPREADSHEET_CONTEXT_CHANGED'));
   if(!(blob instanceof root.Blob)||blob.size<1||blob.size>LIMITS.bytes||typeof filename!=='string'||filename.length>720||!/^.+\.(xlsx|xls)$/i.test(filename)||/[\u0000-\u001f\u007f\\/]/.test(filename))return Promise.reject(failure('SPREADSHEET_INVALID_FILE'));
   if(typeof root.Worker!=='function')return Promise.reject(failure('SPREADSHEET_UNAVAILABLE'));
   cancel();
   return new Promise((resolve,reject)=>{
    const job={id:++sequence,resolve,reject,worker:null,timer:null,guard:null};pending=job;
    const check=()=>pending===job&&current(isCurrent);
    job.timer=setTimeout(()=>finish(job,failure('SPREADSHEET_TIMEOUT')),timeout);
    job.guard=setInterval(()=>{if(!current(isCurrent))finish(job,failure('SPREADSHEET_CONTEXT_CHANGED'));},100);
    void(async()=>{
     try{
      const buffer=await blob.arrayBuffer();if(!check()){if(pending===job)finish(job,failure('SPREADSHEET_CONTEXT_CHANGED'));return;}
      const base=new URL('assets/',root.document?.baseURI||root.location?.href),url=new URL('forms-spreadsheet-worker.js?v=2.278',base);if(url.origin!==root.location.origin)throw failure('SPREADSHEET_UNAVAILABLE');
      const worker=new root.Worker(url.href,{name:'snote-forms-spreadsheet-preview'});job.worker=worker;
      worker.onmessage=event=>{if(pending!==job)return;if(!check()){finish(job,failure('SPREADSHEET_CONTEXT_CHANGED'));return;}const data=event.data;if(!data||data.id!==job.id)return;if(data.ok!==true){finish(job,failure(errors.has(data.code)?data.code:'SPREADSHEET_PARSE_FAILED'));return;}try{finish(job,null,result(data.result));}catch(error){finish(job,error);}};
      worker.onerror=()=>finish(job,failure('SPREADSHEET_PARSE_FAILED'));worker.onmessageerror=()=>finish(job,failure('SPREADSHEET_INVALID_RESPONSE'));
      worker.postMessage({id:job.id,filename,buffer},[buffer]);
     }catch(error){if(pending===job)finish(job,failure(error?.code==='SPREADSHEET_UNAVAILABLE'?error.code:'SPREADSHEET_PARSE_FAILED'));}
    })();
   });
  }
  function destroy(){destroyed=true;cancel();}
  return Object.freeze({parse,cancel,destroy});
 }
 return Object.freeze({create,LIMITS});
});
