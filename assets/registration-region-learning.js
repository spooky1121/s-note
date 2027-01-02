// Only counters change how a scan is scheduled. No server-provided coordinates,
// OCR values, executable rules, or changes to recognition thresholds are accepted.
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SnoteRegistrationLearning=api;
})(globalThis,function(root){
 'use strict';
 const keys=['vin','year','seats','spec'];
 const layoutOf=value=>value==='legacy'||value==='modern'?value:'unknown';
 const clean=value=>String(value??'').trim().normalize('NFKC').toUpperCase();
 const cells=values=>({
   vin:clean(values.vin),year:clean(values.manufactureYearMonth||values.modelYear),
   seats:clean(values.seatingCapacity),spec:clean(values.specManagementNumber)
 });
 function outcome(before,read,final,assisted=false){
   const a=cells(before),b=cells(read),c=cells(final);
   return Object.fromEntries(keys.map(k=>[k,assisted?'assisted':
     !b[k]?'missing':b[k]!==c[k]?'corrected':a[k]===b[k]?'direct':'retry']));
 }
 function counts(row){
   const values=['direct','retry','missing','corrected'].map(k=>row?.[k]);
   if(!values.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e7))return null;
   const [direct,retry,missing,corrected]=values;
   const total=direct+retry+missing+corrected;
   return total>=5?{total,score:(retry+1)/(retry+missing+corrected+2),retry,corrected}:null;
 }
 // Move the code cell ahead of seating only when a time-limited rescue
 // has a substantially better track record. Otherwise avoid a language switch.
 function plan(layout,stats,missing){
   if(layoutOf(layout)==='unknown')return {};
   const rows=stats?.[layout],seats=counts(rows?.seats),spec=counts(rows?.spec);
   // Frequent human corrections justify a single second opinion in that
   // same cell, on-device. Missing cells and weak digits already get priority.
   if(missing?.seatingCapacity===false&&missing.specManagementNumber===false&&missing.reviewSeat==null){
     const bad=metric=>metric&&metric.corrected>=2&&metric.corrected*5>=metric.total?
       metric.corrected/metric.total:0;
     if(!bad(seats)&&!bad(spec))return {};
     const useSpec=bad(spec)>bad(seats);
     return {verifyField:useSpec?'specManagementNumber':'seatingCapacity',samples:(useSpec?spec:seats).total};
   }
   if(missing?.seatingCapacity!==true||missing?.specManagementNumber!==true||
      !seats||!spec||spec.retry<3||spec.score-seats.score<.25)return {};
   return {specFirst:true,samples:Math.min(spec.total,seats.total)};
 }
 function uncertain(layout,stats){
   if(layoutOf(layout)==='unknown')return [];
   const list=[];
   for(const [cell,key] of [['seats','seatingCapacity'],['spec','specManagementNumber']]){
     const metric=counts(stats?.[layout]?.[cell]);
     if(metric&&metric.corrected>=2&&metric.corrected*5>=metric.total)list.push([metric.corrected/metric.total,key]);
   }
   return list.sort((a,b)=>b[0]-a[0]).map(([,key])=>key);
 }
 function same(bridge,ctx){
   const now=bridge?.context?.();
   return !!(ctx?.key&&ctx.canWrite&&ctx.company_id&&ctx.user_id&&now?.canWrite&&
     now.key===ctx.key&&now.company_id===ctx.company_id&&now.user_id===ctx.user_id);
 }
 // Keep the result of a *method* separate from the catalogue and the
 // server's independent OCR votes. A reviewed correction is negative
 // feedback. No digit, name, identifier or crop is saved in this store.
 const methods=['overlap','offset','edge'];
 const lifetime=180*24*60*60*1000,limit=128;
 function chooseMethod(rows){
   let best='',score=0;
   for(const method of methods){
     const uses=rows.filter(r=>r.method===method);
     const wins=uses.filter(r=>r.ok===true).length;
     // Laplace smoothing breaks ties in favour of the larger sample.
     const rank=(wins+1)/(uses.length+2);
     if(uses.length>=5&&wins*5>=uses.length*4&&rank>score){best=method;score=rank;}
   }
   return best;
 }
 async function digest(scope,kind,value){
   const bytes=await new Blob([scope,'|',kind,'|',value]).arrayBuffer();
   const hash=await root.crypto.subtle.digest('SHA-256',bytes);
   return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
 }
 // A single transaction guards against concurrent saves from two tabs.
 // A quota failure, blocked database or expired login never gates an upload.
 function methodLog(scope,live,entry){
   return new Promise(resolve=>{
     if(!live()||!root.indexedDB)return resolve(null);
     const req=root.indexedDB.open('snote-ocr-method-v1',1);
     req.onupgradeneeded=()=>req.result.createObjectStore('outcomes');
     req.onerror=req.onblocked=()=>resolve(null);
     req.onsuccess=()=>{
       const db=req.result;
       if(!live()){db.close();return resolve(null);}
       db.onversionchange=()=>db.close();
       let tx;
       try{tx=db.transaction('outcomes','readwrite');}
       catch{db.close();return resolve(null);}
       const store=tx.objectStore('outcomes'),get=store.get(scope);
       let result=null;
       tx.onabort=()=>{db.close();resolve(null);};
       tx.oncomplete=()=>{db.close();resolve(live()?result:null);};
       get.onsuccess=()=>{
         if(!live())return tx.abort();
         const old=get.result,now=Date.now(),rows=[];
         const seen=new Set();
         for(const r of Array.isArray(old)?old.slice(0,limit):[]){
           if(!methods.includes(r?.method)||typeof r.ok!=='boolean'||!Number.isSafeInteger(r.at)||
              r.at>now||now-r.at>lifetime)continue;
           const tokens=[r.doc,r.vin,r.plate];
           if(tokens.some(s=>typeof s!=='string'||!/^[a-f0-9]{64}$/.test(s)||seen.has(s)))continue;
           for(const token of tokens)seen.add(token);
           rows.push({method:r.method,ok:r.ok,at:r.at,doc:r.doc,vin:r.vin,plate:r.plate});
         }
         if(entry){
           const prior=rows.find(r=>r.vin===entry.vin||r.plate===entry.plate||r.doc===entry.doc);
           if(!prior)rows.unshift({...entry,at:now});
           else if(prior.vin===entry.vin&&prior.plate===entry.plate&&prior.method===entry.method&&!entry.ok)
             prior.ok=false; // Repeated approvals cannot erase a correction.
           else return;
         }
         result=rows.slice(0,limit);
         if(entry||old?.length!==rows.length&&old!==undefined){
           if(result.length)store.put(result,scope);
           else store.delete(scope);
         }
       };
     };
   });
 }
 function methodSession(layout,bridge,ctx){
   const live=()=>same(bridge,ctx);
   let enabled=false;
   try{enabled=layout==='legacy'&&!!root.indexedDB&&!!root.crypto?.subtle;}catch{/* Disabled site storage. */}
   const scope=enabled?digest('snote-method-v1',layout,JSON.stringify([ctx.company_id,ctx.user_id])).catch(()=>null):null;
   let preferred='';
   if(scope)void scope.then(async key=>{
     const rows=key&&await methodLog(key,live);
     if(rows&&live())preferred=chooseMethod(rows);
   }).catch(()=>{});
   return {
     preferredMethod(){return live()?preferred:'';},
     prepareMethod(file,row,reading,confirmed){
       const e=row?.registrationEvidence,kind=reading?.kind;
       if(!enabled||confirmed!==true||!live()||!file?.size||!row?.id||!methods.includes(kind)||
          e?.reviewed!==true||e.conflicts?.length||e.recheckSeat||e.restoredVin)return;
       const vin=clean(row.vin),plate=clean(row.plate);
       if(!/^[A-HJ-NPR-Z0-9]{13}\d{4}$/.test(vin)||!/[A-Z]/.test(vin)||
          !/^(?:[가-힣]{2})?\d{2,3}[가-힣]\d{4}$/.test(plate)||
          vin!==clean(reading.vin)||plate!==clean(reading.plate)||
          ![e.seatingCapacity,reading.seats].every(n=>Number.isInteger(n)&&n>0&&n<=60))return;
       const ok=e.seatingCapacity===reading.seats;
       let pending;
       return ()=>pending??=(async()=>{
         try{
           const key=await scope;
           if(!key||!live())return false;
           const [d,v,p]=await Promise.all([digest(key,'file',file),digest(key,'vin',vin),digest(key,'plate',plate)]);
           if(!live())return false;
           const rows=await methodLog(key,live,{method:kind,ok,doc:d,vin:v,plate:p});
           return !!rows&&live();
         }catch{return false;}
       })();
     }
   };
 }
 // Prefetch during the existing masked request. Never delay normal OCR.
 function begin(layout,bridge=root.snoteVehicleTaxonomyBridge){
   layout=layoutOf(layout);
   const ctx=bridge?.context?.();
   if(!same(bridge,ctx)||!bridge.regionStats||!bridge.observeRegions)return null;
   let stats;
   if(layout!=='unknown')void (async()=>{
     try{
       const reply=await bridge.regionStats(ctx);
       if(same(bridge,ctx))stats=reply;
     }catch{/* A missing migration or offline connection uses the normal order. */}
   })();
   return {
     ...methodSession(layout,bridge,ctx),
     order(missing){return same(bridge,ctx)?plan(layout,stats,missing):{};},
     // Cells this user corrected often enough to deserve a stricter reading.
     uncertain(){return same(bridge,ctx)?uncertain(layout,stats):[];},
     // Capture only categorical outcomes. The raw image stays on this device.
     // The caller invokes the returned callback only after the car save ACK.
     prepare(file,row,before,read,confirmed){
       if(!confirmed||!same(bridge,ctx)||!file?.size||!row?.id||row.registrationEvidence?.reviewed!==true)return;
       const e=row.registrationEvidence;
       const regions=outcome(before,read,{...e,vin:row.vin,manufactureYearMonth:row.manufactureYearMonth,
         modelYear:row.year},e.assisted||e.conflicts?.length||e.recheckSeat||e.restoredVin);
       const id=row.id;
       let pending;
       return ()=>pending??=(async()=>{
         try{
           if(!same(bridge,ctx))return false;
           const prefix='snote-region-v1|'+ctx.company_id+'|'+ctx.user_id+'|';
           const bytes=await new Blob([prefix,file]).arrayBuffer();
           const hash=await root.crypto.subtle.digest('SHA-256',bytes);
           if(!same(bridge,ctx))return false;
           const key=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
           const result=await bridge.observeRegions(ctx,{p_document_key:key,p_layout:layout,p_car_id:id,p_regions:regions});
           return same(bridge,ctx)&&result?.recorded===true;
         }catch{return false;}
       })();
     }
   };
 }
 return Object.freeze({begin,plan,uncertain,outcome});
});
