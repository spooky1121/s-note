/* Opt-in credential prefill. Authentication and session lifetime remain separate. */
(function(root){
 'use strict';
 if(root.SnoteLoginAutofillForm)return;
 const mounted=new WeakMap(),PROJECT=/^https:\/\/[a-z0-9-]+\.supabase\.co$/;
 const emailKey=value=>typeof value==='string'?value.trim().toLowerCase():'';
 function mount({form,email,password,checkbox,note,context}={}){
  if(!form||!email||!password||!checkbox||typeof context!=='function'||!form.contains(email)||!form.contains(password)||!form.contains(checkbox))return null;
  if(mounted.has(form))return mounted.get(form);
  let epoch=0,readSerial=0,attemptSerial=0,choiceSerial=0,currentAttempt=null,filled=null;
  const attempts=new WeakMap(),stores=new Map(),baseNote=note?.textContent||'';
  const state=()=>{try{const value=context();return value&&PROJECT.test(value.project||'')?{project:value.project,canFill:value.canFill===true}:null;}catch{return null;}};
  const connected=()=>form.isConnected&&email.isConnected&&password.isConnected&&checkbox.isConnected&&form.contains(email)&&form.contains(password)&&form.contains(checkbox);
  const sameProject=project=>state()?.project===project;
  const choiceKey=project=>'snote-login-autofill-choice:v1:'+encodeURIComponent(project);
  const choice=project=>{try{const raw=root.localStorage.getItem(choiceKey(project));if(raw===null)return{available:true,enabled:true,raw};const value=JSON.parse(raw);return{available:true,enabled:value?.version===1&&value.enabled===true,raw};}catch{return{available:false,enabled:false,raw:null};}};
  const setChoice=(project,enabled)=>{try{const revision=root.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+(++choiceSerial)+'-'+Math.random().toString(36).slice(2);root.localStorage.setItem(choiceKey(project),JSON.stringify({version:1,enabled,revision}));return true;}catch{return false;}};
  const store=project=>{try{if(!stores.has(project)){const value=root.SnoteLoginAutofill?.create({project});if(value)stores.set(project,value);}return stores.get(project)||null;}catch{return null;}};
  const bounded=async(operation,fallback)=>{
   let timer;
   try{return await Promise.race([Promise.resolve().then(operation),new Promise(resolve=>{timer=root.setTimeout(()=>resolve(fallback),7000);})]);}catch{return fallback;}finally{root.clearTimeout(timer);}
  };
  function cancel(attempt){if(attempt&&typeof attempt==='object')attempts.delete(attempt);if(currentAttempt===attempt)currentAttempt=null;}
  function invalidate(){epoch++;readSerial++;cancel(currentAttempt);}
  function notice(text){if(note?.isConnected){note.textContent=text||baseNote;note.toggleAttribute?.('data-default-note',!text);}}
  function clearFilled(optionalEmail){
   if(filled&&(!optionalEmail||emailKey(optionalEmail)===emailKey(filled.email))){if(password.value===filled.password&&emailKey(email.value)===emailKey(filled.email))password.value='';filled=null;}
  }
  function input(event){if(event?.target===email&&filled&&emailKey(email.value)!==emailKey(filled.email)&&password.value===filled.password)password.value='';invalidate();filled=null;notice();}
  email.addEventListener('input',input);password.addEventListener('input',input);
  checkbox.addEventListener('change',()=>{
   invalidate();notice();
   if(!checkbox.checked){clearFilled();const project=state()?.project,captured=epoch;if(project){const disabled=setChoice(project,false);void bounded(()=>store(project)?.clear(),false).then(ok=>{if(captured===epoch&&sameProject(project)&&ok!==true)notice(disabled?'입력 정보 자동 채우기는 해제했지만 저장 정보 삭제를 확인하지 못했습니다.':'이 브라우저에서 로그인 입력 정보 해제를 확인하지 못했습니다.');});}}
  });
  root.addEventListener?.('storage',event=>{const value=state();let storage;try{storage=root.localStorage;}catch{return;}if(!value||event.storageArea!==storage||event.key!==choiceKey(value.project))return;invalidate();if(!choice(value.project).enabled){clearFilled();checkbox.checked=false;}});
  function begin(){
   invalidate();const value=state();if(!value||!connected())return null;
   const token=Object.freeze({attempt:++attemptSerial});
   attempts.set(token,{epoch,project:value.project,email:email.value.trim(),password:password.value,remember:checkbox.checked,choice:choice(value.project)});currentAttempt=token;return token;
  }
  async function verified(token,value){
   const captured=token&&attempts.get(token);
   const permitted=()=>captured&&attempts.get(token)===captured&&currentAttempt===token&&captured.epoch===epoch&&connected()&&sameProject(captured.project)&&email.value.trim()===captured.email&&password.value===captured.password&&checkbox.checked===captured.remember&&value?.email===captured.email&&value?.password===captured.password&&value?.remember===captured.remember&&choice(captured.project).available&&choice(captured.project).raw===captured.choice.raw;
   try{
    if(!permitted())return false;
    const target=store(captured.project);
    if(!captured.remember){setChoice(captured.project,false);captured.choice=choice(captured.project);}
    const ok=await bounded(()=>{if(!permitted())return false;return captured.remember?target?.save({email:captured.email,password:captured.password}):target?.clear();},false);
    const enabled=ok===true&&captured.remember&&permitted()?setChoice(captured.project,true):!captured.remember;
    if(captured.epoch===epoch&&sameProject(captured.project))notice(ok===true&&enabled?null:'이 브라우저에서 로그인 입력 정보를 기억하지 못했습니다.');
    return ok===true&&enabled;
   }finally{cancel(token);filled=null;}
  }
  async function restore(){
   const value=state();if(!value?.canFill||!connected()||password.value||password.type!=='password')return false;
   const permission=choice(value.project);if(!permission.available||!permission.enabled)return false;
   const captured={epoch,serial:++readSerial,project:value.project,email:email.value,password:password.value,checked:checkbox.checked,type:password.type,choice:permission.raw};
   const saved=await bounded(()=>store(captured.project)?.read(),null),latest=state();
   const permissionNow=choice(captured.project);
   if(!saved||typeof saved.email!=='string'||typeof saved.password!=='string'||!saved.email||!saved.password||captured.epoch!==epoch||captured.serial!==readSerial||!latest?.canFill||latest.project!==captured.project||!permissionNow.available||!permissionNow.enabled||permissionNow.raw!==captured.choice||!connected()||email.value!==captured.email||password.value!==captured.password||checkbox.checked!==captured.checked||password.type!==captured.type||captured.email&&emailKey(captured.email)!==emailKey(saved.email))return false;
   email.value=saved.email;password.value=saved.password;checkbox.checked=true;filled={email:saved.email,password:saved.password};notice();return true;
  }
  async function forget(optionalEmail){
   invalidate();const value=state(),captured=epoch;
   if(!value)return false;
   clearFilled(optionalEmail);
   const target=store(value.project),conditional=typeof optionalEmail==='string'&&emailKey(optionalEmail),permission=choice(value.project),disabled=conditional?false:setChoice(value.project,false);
   const ok=await bounded(()=>conditional?target?.clearMatching?.(optionalEmail):target?.clear(),false);
   if(captured===epoch&&sameProject(value.project)){if(ok===true&&conditional&&choice(value.project).raw===permission.raw)setChoice(value.project,false);if(!conditional||emailKey(email.value)===emailKey(optionalEmail)){if(ok===true)checkbox.checked=false;notice(ok===true?null:disabled?'입력 정보 자동 채우기는 해제했지만 저장 정보 삭제를 확인하지 못했습니다.':'이 브라우저에서 로그인 입력 정보 삭제를 확인하지 못했습니다.');}}
   return ok===true;
  }
  async function passwordChanged(accountEmail,newPassword){
   const value=state(),captured=epoch;if(!value||!emailKey(accountEmail)||typeof newPassword!=='string'||!newPassword)return false;
   const permission=choice(value.project);if(!permission.available||!permission.enabled)return false;
   const target=store(value.project);if(typeof target?.updateMatching!=='function')return false;
   // The vault performs an atomic compare-and-swap against the remembered row.
   // A cleared choice or another account's credentials cannot be recreated here.
   const ok=await bounded(()=>{if(captured!==epoch||!sameProject(value.project)||choice(value.project).raw!==permission.raw)return false;return target.updateMatching({email:accountEmail,password:newPassword});},false);
   if(captured===epoch&&sameProject(value.project))filled=null;
   return ok===true;
  }
  const controller=Object.freeze({begin,verified,restore,forget,passwordChanged,cancel});mounted.set(form,controller);return controller;
 }
 root.SnoteLoginAutofillForm=Object.freeze({mount});
})(typeof window!=='undefined'?window:globalThis);
