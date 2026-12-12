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
 // An explicit OAuth departure may resume this tab once, without enabling
 // ordinary remembered login or copying any password/SDK credential.
 const OAUTH_TTL=10*60*1000,OAUTH_ORIGIN='https://s-note.kr';
 const OAUTH_ERRORS=new Set(['GOOGLE_SETUP_REQUIRED','GOOGLE_OAUTH_STATE_INVALID','GOOGLE_OAUTH_BROWSER_REQUIRED','GCAL_INVALID_STATE','GCAL_CONTEXT_CHANGED','GCAL_AUTH_REQUIRED','GCAL_FORBIDDEN','GOOGLE_PERMISSION_REQUIRED','GOOGLE_RECONNECT_REQUIRED','GOOGLE_IDENTITY_INVALID','GOOGLE_CREDENTIAL_ERROR','GOOGLE_RATE_LIMIT','GOOGLE_UNAVAILABLE','GOOGLE_TIMEOUT','GOOGLE_CALENDAR_UNAVAILABLE']);
 function createOAuthReturn({project,storage,now=Date.now}={}){
  if(typeof project!=='string'||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(project))throw Error('INVALID_RESTORE_PROJECT');
  const key='snote-google-oauth-return:v1:'+encodeURIComponent(project);let active=null;
  const read=()=>{try{return JSON.parse(storage.getItem(key));}catch{return null;}};
  const valid=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===7&&value.version===1&&value.project===project&&UUID.test(value.userId||'')&&UUID.test(value.sessionId||'')&&UUID.test(value.companyId||'')&&Number.isSafeInteger(value.issuedAt)&&value.issuedAt>0&&value.issuedAt<=now()&&Number.isSafeInteger(value.expiresAt)&&value.expiresAt>value.issuedAt&&value.expiresAt<=value.issuedAt+OAUTH_TTL&&now()<value.expiresAt;
  const clear=()=>{active=null;try{storage.removeItem(key);return storage.getItem(key)===null;}catch{return false;}};
  function issue(session,authorizationUrl,{companyId,idleDeadline}={}){
   if(!clear())return false;const actor=identity(session),issuedAt=now();
   if(!actor||!UUID.test(companyId||'')||!Number.isSafeInteger(idleDeadline)||idleDeadline<=issuedAt)return false;
   try{
    const url=new URL(authorizationUrl);
    if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.username||url.password||url.hash||url.searchParams.get('redirect_uri')!==OAUTH_ORIGIN+'/api/google-calendar-callback'||url.searchParams.get('response_type')!=='code'||!/^[A-Za-z0-9_-]{43,128}$/.test(url.searchParams.get('state')||''))return false;
    const value={version:1,project,...actor,companyId,issuedAt,expiresAt:Math.min(issuedAt+OAUTH_TTL,idleDeadline)};
    if(!valid(value))return false;storage.setItem(key,JSON.stringify(value));const saved=read();return valid(saved)&&Object.keys(value).every(name=>saved[name]===value[name]);
   }catch{clear();return false;}
  }
  function notice(returnUrl){
   try{const url=new URL(returnUrl),result=url.searchParams.get('google_calendar');if(url.origin!==OAUTH_ORIGIN||url.pathname!=='/'||url.username||url.password||url.searchParams.getAll('google_calendar').length!==1||!['connected','cancelled','unavailable'].includes(result))return null;const reason=url.searchParams.getAll('google_calendar_error').length===1?url.searchParams.get('google_calendar_error'):'';return Object.freeze({result,errorCode:result==='unavailable'&&OAUTH_ERRORS.has(reason)?reason:''});}catch{return null;}
  }
  function consume(returnUrl){
   const value=read();if(!clear()||!notice(returnUrl)||!valid(value))return null;
   active=Object.freeze({...value});return active;
  }
  function matches(captured,session){const actor=identity(session);return active===captured&&valid(captured)&&!!actor&&actor.userId===captured.userId&&actor.sessionId===captured.sessionId;}
  function observe(session){const expected=active||read(),actor=identity(session);if(expected&&(!actor||actor.userId!==expected.userId||actor.sessionId!==expected.sessionId))clear();}
  return Object.freeze({issue,consume,matches,observe,notice,clear,key});
 }
 const api=Object.freeze({create,createOAuthReturn,identity,hourMilliseconds:HOUR,oauthReturnMilliseconds:OAUTH_TTL});root.SnoteRememberLogin=api;
 if(typeof module==='object')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
