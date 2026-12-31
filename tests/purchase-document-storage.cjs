'use strict';
const assert=require('node:assert/strict');
// Synthetic private upload and metadata transaction. The generic login fixture
// supplies neither of these services.
module.exports=async function prepare(f){
 const p=f.page;
 await p.evaluate(()=>{
   const S=__encarFixtureState;
   S.revisions.set('covers:'+S.user.id,0);
   S.ready=false;localStorage.setItem('s-note-office-v12-covers-'+currentUser.username,'{}');S.ready=true;
   window.registrationUploads=[];
   S.client.storage={from(bucket){
     if(bucket!=='zc-vehicle-private')throw Error('Unexpected bucket');
     return {async upload(path,file,options){
       registrationUploads.push({path,bytes:file.size,type:file.type,options});
       return {data:{path},error:null};
     },async remove(){throw Error('Unexpected removal');}};
   }};
 });
 const saved=[];
 await f.context.route('https://synthetic.supabase.co/rest/v1/rpc/snote_recycle_media',async route=>{
   const req=route.request(),headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization, apikey, content-type'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const args=req.postDataJSON();
   const json=await p.evaluate(a=>({ok:true,kind:'media',ownerId:a.p_owner,companyId:a.p_company,carId:a.p_car_id,
     cars:{payload:structuredClone(__encarFixtureCars),revision:__encarFixtureRevision},covers:{payload:{},revision:0},
     customerChanged:false,mediaChanged:true}),args);
   saved.push(...args.p_records);
   return route.fulfill({status:200,headers,json});
 });
 return async id=>{
   for(let n=0;n<60&&!saved.length;n++)await p.waitForTimeout(100);
   const uploads=await p.evaluate(()=>registrationUploads);
   assert.equal(uploads.length,1);assert.equal(saved.length,1);
   assert.equal(saved[0].car_id,id);assert.equal(saved[0].group_name,'registration');
   assert.equal(saved[0].file_path,uploads[0].path);assert.equal(saved[0].file_size,uploads[0].bytes);
   assert.equal(uploads[0].type,'image/png');assert.equal(uploads[0].options.upsert,false);
 };
};
