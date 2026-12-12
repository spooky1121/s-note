// Same-origin Pages gateway. OAuth secrets and Google tokens live only in Edge.
const ROUTES = new Set(['api', 'callback', 'webhook', 'worker']);
const MAX_RESPONSE = 192 * 1024;
const responseHeaders = () => ({'Cache-Control':'no-store, private, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
const failed = (code, status=503) => new Response(JSON.stringify({ok:false,code,error:'Google 캘린더 연결 설정을 확인해 주세요.'}),{status,headers:{...responseHeaders(),'Content-Type':'application/json; charset=utf-8'}});
const callbackFailure = (origin, code) => new Response(null,{status:303,headers:{...responseHeaders(),Location:origin+'/?google_calendar=unavailable&google_calendar_error='+(['GOOGLE_SETUP_REQUIRED','GOOGLE_OAUTH_RESPONSE_INVALID'].includes(code)?code:'GOOGLE_CALENDAR_UNAVAILABLE')+'#page=settings','Set-Cookie':'__Secure-snote_gcal=; Path=/api/; Max-Age=0; HttpOnly; Secure; SameSite=Lax'}});
async function bounded(body, maximum, wait, registerReader) {
  if (!body) return new Uint8Array();
  const reader=body.getReader(), chunks=[];let size=0;
  registerReader(reader);
  try {for(;;){const part=await wait(reader.read());if(part.done)break;size+=part.value.byteLength;if(size>maximum){void reader.cancel().catch(()=>{});throw Error('TOO_LARGE');}chunks.push(part.value);}}
  finally {registerReader(null);reader.releaseLock();}
  const result=new Uint8Array(size);let offset=0;for(const part of chunks){result.set(part,offset);offset+=part.byteLength;}return result;
}
export async function proxyGoogleCalendar(context, route, fetchImpl=fetch, {timeoutMs=20000}={}) {
  if(!ROUTES.has(route))return failed('NOT_FOUND',404);
  const {request,env}=context, incoming=new URL(request.url);
  let upstream;
  try {const base=new URL(env.SUPABASE_URL);if(base.protocol!=='https:'||!base.hostname.endsWith('.supabase.co')||base.username||base.password||base.port||base.pathname!=='/'||base.search||base.hash)throw Error();upstream=new URL('/functions/v1/google-calendar-sync/'+route,base);}
  catch{return route==='callback'?callbackFailure(incoming.origin,'GOOGLE_SETUP_REQUIRED'):failed('GOOGLE_CALENDAR_SETUP_REQUIRED');}
  const callback={};
  if(route==='callback') {
    // Only OAuth response parameters are forwarded, never arbitrary query data.
    for(const key of ['code','state','error']){const values=incoming.searchParams.getAll(key);if(values.length>1||values.some(value=>value.length>2048))return callbackFailure(incoming.origin,'GOOGLE_OAUTH_RESPONSE_INVALID');if(values.length)callback[key]=values[0];}
  }
  const headers=new Headers({'Accept':'application/json','X-Snote-Public-Origin':incoming.origin});
  for(const key of ['Authorization','Origin','Content-Type','X-Snote-Calendar-Worker','X-Goog-Channel-Id','X-Goog-Channel-Token','X-Goog-Resource-Id','X-Goog-Resource-State','X-Goog-Message-Number']){const value=request.headers.get(key);if(value)headers.set(key,value);}
  const cookie=(request.headers.get('Cookie')||'').split(';').map(value=>value.trim()).filter(value=>value.startsWith('__Secure-snote_gcal='));
  if(cookie.length===1&&cookie[0].length<=512)headers.set('Cookie',cookie[0]);
  const publicKey=env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY;if(publicKey)headers.set('apikey',publicKey);
  if(route==='callback')headers.set('Content-Type','application/json');
  const controller=new AbortController();let activeReader=null,rejectTimeout;
  const timeout=new Promise((_,reject)=>{rejectTimeout=reject;});
  const timer=setTimeout(()=>{rejectTimeout(Error('DEADLINE'));controller.abort();void activeReader?.cancel().catch(()=>{});},Math.max(1,Math.min(20000,Number.isInteger(timeoutMs)?timeoutMs:20000)));
  const wait=promise=>Promise.race([promise,timeout]),registerReader=reader=>{activeReader=reader;};
  try {
    // Keep the authorization code out of the Edge URL/access-log metadata.
    const payload=route==='callback'?new TextEncoder().encode(JSON.stringify(callback)):request.method==='POST'?await bounded(request.body,route==='api'?32768:4096,wait,registerReader):undefined;
    const result=await wait(fetchImpl(upstream,{method:route==='callback'?'POST':request.method,headers,body:payload,redirect:'manual',cache:'no-store',signal:controller.signal}));
    const output=new Headers(responseHeaders());
    for(const key of ['Content-Type','Retry-After','Set-Cookie']){const value=result.headers.get(key);if(value)output.set(key,value);}
    if(result.status>=300&&result.status<400){
      if(route!=='callback')return failed('GOOGLE_CALENDAR_UPSTREAM',502);
      const location=new URL(result.headers.get('Location')||'',incoming.origin);
      if(location.origin!==incoming.origin||location.pathname!=='/')return failed('GOOGLE_CALENDAR_UPSTREAM',502);
      output.set('Location',location.href);return new Response(null,{status:303,headers:output});
    }
    if(route==='callback')return callbackFailure(incoming.origin);
    const data=await bounded(result.body,MAX_RESPONSE,wait,registerReader);
    // The service returns only safe JSON/empty webhook replies, never token HTML.
    if(data.length&&!/^application\/json(?:;|$)/i.test(output.get('Content-Type')||''))return failed('GOOGLE_CALENDAR_UPSTREAM',502);
    return new Response(result.status===204?null:data,{status:result.status,headers:output});
  }catch{return route==='callback'?callbackFailure(incoming.origin):failed('GOOGLE_CALENDAR_UNAVAILABLE',502);}finally{clearTimeout(timer);}
}
