/* Limits automatic workspace restoration only; never removes SDK credentials. */
(function(root){
 'use strict';
 const HOUR=60*60*1000,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 function identity(session){
  try{
   const token=session?.access_token;if(typeof token!=='string'||token.length>65536)return null;
   const parts=token.split('.');if(parts.length!==3)return null;
   const body=JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/')));
   return UUID.test(body.sub||'')&&UUID.test(body.session_id||'')&&session?.user?.id===body.sub?{userId:body.sub,sessionId:body.session_id}:null;
  }catch{return null;}
 }
 function create({project,storage,now=Date.now,randomId=()=>root.crypto?.randomUUID?.()}={}){
  if(typeof project!=='string'||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(project))throw Error('INVALID_RESTORE_PROJECT');
  const key='snote-remember-login:v1:'+encodeURIComponent(project),intentKey=key+':pending';
  const read=target=>{try{const raw=storage?.getItem(target);return raw?JSON.parse(raw):null;}catch{return null;}};
  const present=target=>{try{return !!storage?.getItem(target);}catch{return true;}};
  const write=(target,value)=>{try{storage.setItem(target,JSON.stringify(value));return true;}catch{return false;}};
  const remove=target=>{try{storage.removeItem(target);return true;}catch{return false;}};
  const valid=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===6&&value.version===1&&value.project===project&&UUID.test(value.userId||'')&&UUID.test(value.sessionId||'')&&Number.isSafeInteger(value.issuedAt)&&value.issuedAt>0&&value.issuedAt<=now()&&Number.isSafeInteger(value.expiresAt)&&value.expiresAt===value.issuedAt+HOUR&&now()<value.expiresAt;
  const same=(a,b)=>!!a&&!!b&&['version','project','userId','sessionId','issuedAt','expiresAt'].every(name=>a[name]===b[name]);
  const current=attempt=>{
   const pending=read(intentKey);return !!attempt&&pending?.version===1&&pending.project===project&&pending.id===attempt.id&&pending.at===attempt.at;
  };
  function cancel(attempt){if(current(attempt))remove(intentKey);}
  function begin(){
   try{const id=randomId(),at=now();if(!UUID.test(id||'')||!Number.isSafeInteger(at)||at<=0)return null;
    const attempt={version:1,project,id,at};return write(intentKey,attempt)?Object.freeze({...attempt}):null;
   }catch{return null;}
  }
  function commit(attempt,session,enabled){
   if(!current(attempt))return false;
   const actor=identity(session);if(!actor){cancel(attempt);return false;}
   if(enabled!==true){remove(key);cancel(attempt);return true;}
   const issuedAt=now(),record={version:1,project,...actor,issuedAt,expiresAt:issuedAt+HOUR};
   if(!valid(record)){cancel(attempt);return false;}
   const saved=write(key,record);cancel(attempt);return saved;
  }
  function capture(){if(present(intentKey))return null;const value=read(key);return valid(value)?Object.freeze({...value}):null;}
  function matches(captured,session){const stored=capture(),actor=identity(session);return valid(captured)&&same(captured,stored)&&!!actor&&actor.userId===captured.userId&&actor.sessionId===captured.sessionId;}
  return Object.freeze({begin,commit,cancel,capture,matches,key});
 }
 const api=Object.freeze({create,identity,hourMilliseconds:HOUR});root.SnoteRememberLogin=api;
 if(typeof module==='object')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
