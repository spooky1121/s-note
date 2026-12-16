'use strict';
const {createTransferFixture,ACCOUNTANT,COMPANY,OWNER,FOREIGN,ADMIN}=require('./scanner-document-transfer.sql.cjs');
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../supabase/migrations');
const sql=fs.readFileSync(path.join(dir,fs.readdirSync(dir).find(f=>f.endsWith('_scanner_review.sql'))),'utf8');

async function fixture(){
 const f=await createTransferFixture();
 await f.db.exec(sql);
 const call=(action,payload={},actor=ACCOUNTANT,company=COMPANY,role='service_role')=>
   f.as(role,null,null,()=>f.value('select public.snote_scanner_review($1,$2,$3,$4,$5)',
     [actor,f.sessions.get(actor),company,action,JSON.stringify(payload)]));
 const files=new Map();
 const store=async(name,bytes,mime)=>{
   await f.db.query("insert into storage.objects(bucket_id,name,metadata) values('snote-scanner-review',$1,$2)",
     [name,JSON.stringify({mimetype:mime,size:bytes.length})]);files.set(name,bytes);
 };
 let annotation;
 const transport=async(url,init)=>{
   const u=new URL(url),headers=new Headers(init.headers),reply=(body,status=200)=>Response.json(body,{status});
   if(u.origin==='https://vision.googleapis.com')return reply({responses:[{fullTextAnnotation:annotation()}]});
   if(u.origin!=='https://review-test.supabase.co')throw Error('External network disabled');
   try{
    if(u.pathname.endsWith('snote_office_context'))return reply(await f.context(ACCOUNTANT,JSON.parse(init.body).p_company));
    if(headers.get('authorization')!=='Bearer test-service')return reply({},403);
    if(u.pathname.endsWith('/snote_scanner_review')){
     const b=JSON.parse(init.body);return reply(await call(b.p_action,b.p_payload,b.p_actor,b.p_company));
    }
    if(u.pathname.endsWith('/snote_scanner_action')){
     const b=JSON.parse(init.body);return reply(await f.act(b.p_action,b.p_payload,b.p_actor,b.p_company,{session:b.p_session}));
    }
    const inbox='/storage/v1/object/snote-scanner-inbox/';
    if(u.pathname.startsWith(inbox)){
     const name=decodeURIComponent(u.pathname.slice(inbox.length));
     if(init.method==='GET')return new Response(files.get(name),{headers:{'Content-Type':'image/jpeg'}});
     if(headers.get('x-upsert')!=='false')throw Error('Upsert forbidden');
     await f.db.query("insert into storage.objects(bucket_id,name,metadata) values('snote-scanner-inbox',$1,$2)",
       [name,JSON.stringify({mimetype:headers.get('content-type'),size:init.body.length})]);
     files.set(name,init.body);return reply({});
    }
    const prefix='/storage/v1/object/snote-scanner-review/';
    if(!u.pathname.startsWith(prefix))throw Error('Unexpected route');
    const name=u.pathname.slice(prefix.length);
    if(init.method==='GET')return new Response(files.get(name));
    if(headers.get('x-upsert')!=='false')throw Error('Upsert forbidden');
    await store(name,init.body,headers.get('content-type'));return reply({});
   }catch(e){return reply({code:e.code},400);}
 };
 return {...f,call,store,transport,setAnnotation:fn=>{annotation=fn;}};
}
module.exports={fixture,ACCOUNTANT,COMPANY,OWNER,FOREIGN,ADMIN,
 env:{SUPABASE_URL:'https://review-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test-pub',SUPABASE_SERVICE_ROLE_KEY:'test-service',GOOGLE_VISION_API_KEY:'test-only'}};
