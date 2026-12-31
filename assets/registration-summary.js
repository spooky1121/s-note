// Rebuild the complete allowlisted numeric payload on both sides of the
// window boundary and at the private receiver. Never serialize a vehicle.
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SnoteRegistrationSummary=api;
})(globalThis,()=>{
  'use strict';
  const counts=['total','selected','processed','failed','derivedMake','derivedOrigin','price','standard','tax'];
  function aggregate(input){
    if(!input||typeof input!=='object'||Object.keys(input).length!==counts.length+1)return null;
    const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000;
    const result={};
    for(const key of counts){
      if(!Object.hasOwn(input,key)||!count(input[key]))return null;
      result[key]=input[key];
    }
    const {total,selected,processed,failed,derivedMake,derivedOrigin,price,standard,tax}=result;
    if(!processed||selected>total||processed+failed!==selected||derivedMake>processed||
        derivedOrigin>processed||price>processed||standard>price||tax>standard)return null;
    const fields=input.fields;
    if(!Array.isArray(fields)||fields.length!==16||Object.keys(fields).length!==16)return null;
    result.fields=[];
    for(const cells of fields){
      if(!Array.isArray(cells)||cells.length!==4||Object.keys(cells).length!==4||
          ![...cells].every(count)||cells.reduce((a,b)=>a+b,0)!==processed)return null;
      result.fields.push([...cells]);
    }
    return result;
  }
  return Object.freeze({aggregate});
});
