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
 function same(bridge,ctx){
   const now=bridge?.context?.();
   return !!(ctx?.key&&ctx.canWrite&&ctx.company_id&&ctx.user_id&&now?.canWrite&&
     now.key===ctx.key&&now.company_id===ctx.company_id&&now.user_id===ctx.user_id);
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
     order(missing){return same(bridge,ctx)?plan(layout,stats,missing):{};},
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
 return Object.freeze({begin,plan,outcome});
});
