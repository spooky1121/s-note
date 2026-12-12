'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=import('../functions/_shared/google-calendar-google.mjs');
const C='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',U='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',I='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const json=(value,status=200,headers={})=>Response.json(value,{status,headers});
test('OAuth proof uses unpredictable state/browser/nonce and S256 with only dedicated-calendar permission',async()=>{
 const a=await api,p=await a.createOAuthProof(),other=await a.createOAuthProof(),url=new URL(a.buildAuthorizationURL({clientId:'client.example',redirectUri:'https://s-note.kr/api/google-calendar-callback'},p));
 assert.notEqual(p.state,other.state);assert.notEqual(p.browser,p.state);assert.equal(p.stateHash,await a.sha256(p.state));assert.equal(p.browserHash,await a.sha256(p.browser));assert.equal(p.nonceHash,await a.sha256(p.nonce));
 assert.equal(url.origin,'https://accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('code_challenge'),p.challenge);assert.equal(url.searchParams.get('access_type'),'offline');assert.equal(url.searchParams.get('prompt'),'consent select_account');assert.equal(url.searchParams.get('client_secret'),null);assert.equal(url.searchParams.get('scope'),a.GOOGLE_SCOPES.join(' '));
 assert.throws(()=>a.buildAuthorizationURL({clientId:'client',redirectUri:'http://evil.invalid/callback'},p),e=>e.code==='GOOGLE_INVALID_ARGUMENT');
});
test('AES-GCM encrypts credentials with unique IVs and rejects cross-owner/generation/tampered envelopes',async()=>{
 const a=await api,key=a.randomToken(),scope={companyId:C,ownerId:U,connectionId:I,generation:1},aad=a.credentialAAD(scope),value={accessToken:'synthetic-access',refreshToken:'synthetic-refresh'};
 const first=await a.encryptJSON(value,key,aad),second=await a.encryptJSON(value,key,aad);assert.deepEqual(Object.keys(first).sort(),['ciphertext','iv','v']);assert.notEqual(first.iv,second.iv);assert(!JSON.stringify(first).includes(value.refreshToken));assert.deepEqual(await a.decryptJSON(first,key,aad),value);
 await assert.rejects(()=>a.decryptJSON(first,key,a.credentialAAD({...scope,generation:2})),e=>e.code==='GOOGLE_CREDENTIAL_ERROR');await assert.rejects(()=>a.decryptJSON({...first,ciphertext:first.ciphertext.slice(0,-3)+'abc'},key,aad),e=>e.code==='GOOGLE_CREDENTIAL_ERROR');await assert.rejects(()=>a.decryptJSON(first,a.randomToken(),aad),e=>e.code==='GOOGLE_CREDENTIAL_ERROR');
 assert.notEqual(a.oauthAAD({companyId:C,ownerId:U},'a'.repeat(64)),a.oauthAAD({companyId:C,ownerId:I},'a'.repeat(64)));
});
test('OIDC identity verifies RSA signature, issuer/audience/nonce/email and keys by immutable Google sub',async()=>{
 const a=await api,keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']),pub=await crypto.subtle.exportKey('jwk',keys.publicKey),now=Date.now(),nonce='nonce-synthetic-'+a.randomToken(),nonceHash=await a.sha256(nonce);let calls=0;
 const fetchImpl=async url=>{calls++;assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');return json({keys:[{...pub,kid:'test-key',alg:'RS256'}]},200,{'Cache-Control':'public,max-age=3600'});};
 const sign=async(overrides={},head={})=>{const header=a.base64url(new TextEncoder().encode(JSON.stringify({alg:'RS256',kid:'test-key',...head}))),claims=a.base64url(new TextEncoder().encode(JSON.stringify({iss:'https://accounts.google.com',aud:'client.test',sub:'google-sub-1',email:'google@example.invalid',email_verified:true,iat:Math.floor(now/1000),exp:Math.floor(now/1000)+3600,nonce,...overrides}))),message=header+'.'+claims,signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(message));return message+'.'+a.base64url(new Uint8Array(signature));};
 assert.deepEqual(await a.verifyGoogleIdentity(await sign(),{clientId:'client.test',nonceHash,fetchImpl,now:()=>now}),{sub:'google-sub-1',email:'google@example.invalid'});assert.equal(calls,1);
 for(const overrides of[{nonce:'wrong'},{aud:'other-client'},{iss:'https://evil.invalid'},{exp:Math.floor(now/1000)-60},{email_verified:false},{iat:Math.floor(now/1000)+120}])await assert.rejects(()=>sign(overrides).then(token=>a.verifyGoogleIdentity(token,{clientId:'client.test',nonceHash,fetchImpl,now:()=>now})),e=>e.code==='GOOGLE_IDENTITY_INVALID');
 const token=await sign();await assert.rejects(()=>a.verifyGoogleIdentity(token.slice(0,-20)+'A'.repeat(20),{clientId:'client.test',nonceHash,fetchImpl,now:()=>now}),e=>e.code==='GOOGLE_IDENTITY_INVALID');assert.equal(calls,1);
 await assert.rejects(()=>sign({}, {alg:'HS256',jku:'https://evil.invalid/key'}).then(token=>a.verifyGoogleIdentity(token,{clientId:'client.test',nonceHash,fetchImpl,now:()=>now})),e=>e.code==='GOOGLE_IDENTITY_INVALID');assert.equal(calls,1);
});
test('code exchange uses confidential POST plus PKCE and requires granted app-created scope',async()=>{
 const a=await api,p=await a.createOAuthProof();let seen;
 const config={clientId:'client.test',clientSecret:'secret-test-only',redirectUri:'https://s-note.kr/api/google-calendar-callback',code:'synthetic-code',verifier:p.verifier,fetchImpl:async(url,init)=>{seen={url,init};return json({access_token:'access-test',refresh_token:'refresh-test',expires_in:3600,token_type:'Bearer',id_token:'identity-test',scope:a.GOOGLE_SCOPES.join(' ')});}};
 const result=await a.exchangeAuthorizationCode(config);assert.equal(result.refreshToken,'refresh-test');assert.equal(seen.url,'https://oauth2.googleapis.com/token');assert.equal(seen.init.redirect,'manual');assert.equal(seen.init.cache,'no-store');const form=new URLSearchParams(seen.init.body);assert.equal(form.get('client_secret'),config.clientSecret);assert.equal(form.get('code_verifier'),p.verifier);assert.equal(form.get('grant_type'),'authorization_code');assert(!seen.url.includes(config.clientSecret));
 await assert.rejects(()=>a.exchangeAuthorizationCode({...config,fetchImpl:async()=>json({access_token:'a',expires_in:3600,token_type:'Bearer',id_token:'id',scope:'openid email'})}),e=>e.code==='GOOGLE_PERMISSION_REQUIRED');
 const canonicalScope='openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar.app.created';
 const canonical=await a.exchangeAuthorizationCode({...config,fetchImpl:async()=>json({access_token:'a',expires_in:3600,token_type:'Bearer',id_token:'id',scope:canonicalScope})});
 assert.deepEqual(canonical.scope,canonicalScope.split(' '));
});
test('refresh accepts omitted replacement refresh token; invalid grant is sanitized and revocation accepts an empty success',async()=>{
 const a=await api,config={clientId:'client',clientSecret:'synthetic-secret',refreshToken:'synthetic-refresh'};
 const refreshed=await a.refreshAccessToken({...config,fetchImpl:async()=>json({access_token:'new-access',expires_in:3600,token_type:'Bearer'})});assert.equal(refreshed.refreshToken,undefined);assert.equal(refreshed.accessToken,'new-access');
 await assert.rejects(()=>a.refreshAccessToken({...config,fetchImpl:async()=>json({error:'invalid_grant',error_description:'PRIVATE TOKEN synthetic-refresh'},400)}),e=>e.code==='GOOGLE_RECONNECT_REQUIRED'&&!e.message.includes('synthetic-refresh')&&!JSON.stringify(e).includes('PRIVATE TOKEN'));
 assert.equal(await a.revokeGoogleToken({token:'synthetic-refresh',fetchImpl:async()=>new Response(null,{status:200})}),true);
});
test('deterministic event IDs are stable across retries/account reconnects and isolated by calendar/source/incarnation',async()=>{
 const a=await api,id=await a.deterministicEventId(I,C,'personal:'+U);assert.match(id,/^[0-9a-v]{5,1024}$/);assert.equal(id,await a.deterministicEventId(I,C,'personal:'+U));assert.notEqual(id,await a.deterministicEventId(I,U,'personal:'+U));assert.notEqual(id,await a.deterministicEventId(I,C,'personal:'+U,1));assert.notEqual(id,await a.deterministicEventId(I,C,'personal:'+C));
});
test('incremental list keeps fixed parameters, original token and page token, including deletes and unexpanded recurrence',async()=>{
 const a=await api,calls=[],client=new a.GoogleCalendarClient({accessToken:'access-only',fetchImpl:async(url,init)=>{calls.push({url:new URL(url),init});return json({items:[],nextPageToken:'next-page'});}});
 await client.listEvents('dedicated@group.calendar.google.com',{syncToken:'original-sync',pageToken:'next-page'});const {url,init}=calls[0];assert(url.pathname.includes('dedicated%40group.calendar.google.com'));assert.equal(url.searchParams.get('syncToken'),'original-sync');assert.equal(url.searchParams.get('pageToken'),'next-page');assert.equal(url.searchParams.get('showDeleted'),'true');assert.equal(url.searchParams.get('singleEvents'),'false');assert.equal(url.searchParams.get('maxResults'),'25');for(const forbidden of ['timeMin','timeMax','updatedMin','q','privateExtendedProperty','orderBy'])assert.equal(url.searchParams.has(forbidden),false);assert.equal(init.headers.Authorization,'Bearer access-only');
});
test('event writes use conditional ETag and never send guest updates; watch uses dedicated channel proof',async()=>{
 const a=await api,calls=[],client=new a.GoogleCalendarClient({accessToken:'access',fetchImpl:async(url,init)=>{calls.push({url:new URL(url),init});return init.method==='DELETE'?new Response(null,{status:204}):json({id:'event',etag:'"etag-next"'});}});
 await client.patchEvent('calendar','event',{summary:'Updated'},'"etag-old"');assert.equal(calls[0].init.headers['If-Match'],'"etag-old"');assert.equal(calls[0].url.searchParams.get('sendUpdates'),'none');await client.deleteEvent('calendar','event','"etag-next"');assert.equal(calls[1].init.headers['If-Match'],'"etag-next"');assert.throws(()=>client.patchEvent('calendar','event',{},''),e=>e.code==='GOOGLE_ETAG_REQUIRED');
 const proof=a.randomToken();await client.watchEvents('calendar',{id:I,token:proof,address:'https://s-note.kr/api/google-calendar-webhook',expiration:Date.now()+604800000});const body=JSON.parse(calls[2].init.body);assert.equal(body.type,'web_hook');assert.equal(body.token,proof);assert(!body.token.includes('access'));assert.equal(body.address,'https://s-note.kr/api/google-calendar-webhook');
});
test('provider errors are bounded, normalized and backoff-aware without logging provider bodies',async()=>{
 const a=await api;
 for(const [status,error,code,retryable]of[[429,{},'GOOGLE_RATE_LIMIT',true],[403,{errors:[{reason:'userRateLimitExceeded'}]},'GOOGLE_RATE_LIMIT',true],[503,{},'GOOGLE_UNAVAILABLE',true],[410,{},'GOOGLE_GONE',false],[412,{},'GOOGLE_ETAG_CONFLICT',false],[409,{},'GOOGLE_ALREADY_EXISTS',false],[401,{},'GOOGLE_RECONNECT_REQUIRED',false]]){
  const client=new a.GoogleCalendarClient({accessToken:'not-exposed',fetchImpl:async()=>json({error:{...error,message:'private email address/secret'}},status,{'Retry-After':'12'})});await assert.rejects(()=>client.getEvent('calendar','event'),e=>e.code===code&&e.retryable===retryable&&!JSON.stringify(e).includes('private email')&&(retryable?e.retryAfterMs===12000:true));
 }
 assert.equal(a.retryDelay(0,12000,()=>0),12000);assert(a.retryDelay(20,null,()=>1)<=3600000);
});
test('redirects, large responses, exhausted deadlines and call budgets fail safely',async()=>{
 const a=await api;
 await assert.rejects(()=>new a.GoogleCalendarClient({accessToken:'a',fetchImpl:async()=>new Response(null,{status:302,headers:{Location:'https://evil.invalid'}})}).getCalendar('id'),e=>e.code==='GOOGLE_INVALID_RESPONSE');
 await assert.rejects(()=>new a.GoogleCalendarClient({accessToken:'a',fetchImpl:async()=>json({},200,{'Content-Length':'9000000'})}).getCalendar('id'),e=>e.code==='GOOGLE_RESPONSE_TOO_LARGE');
 await assert.rejects(()=>new a.GoogleCalendarClient({accessToken:'a',deadline:0,now:()=>1,fetchImpl:async()=>{throw Error('must not run');}}).getCalendar('id'),e=>e.code==='GOOGLE_BUDGET_EXHAUSTED');
 const client=new a.GoogleCalendarClient({accessToken:'a',fetchImpl:async()=>json({})});for(let i=0;i<12;i++)await client.getCalendar('id');await assert.rejects(()=>client.getCalendar('id'),e=>e.code==='GOOGLE_BUDGET_EXHAUSTED');
});
test('absolute deadline bounds stalled fetch and stalled response bodies even if transport ignores abort',async()=>{
 const a=await api;
 await assert.rejects(()=>new a.GoogleCalendarClient({accessToken:'a',deadline:Date.now()+150,fetchImpl:()=>new Promise(()=>{})}).getCalendar('id'),e=>e.code==='GOOGLE_TIMEOUT');
 let cancelled=false;await assert.rejects(()=>new a.GoogleCalendarClient({accessToken:'a',deadline:Date.now()+150,fetchImpl:async()=>new Response(new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled=true;}}),{status:200})}).getCalendar('id'),e=>e.code==='GOOGLE_TIMEOUT');assert.equal(cancelled,true);
});
test('response masks preserve inferred-end metadata and instance lookup uses originalStart without current-time filtering',async()=>{
 const a=await api,calls=[],client=new a.GoogleCalendarClient({accessToken:'synthetic',fetchImpl:async(url,init)=>{calls.push(new URL(url));return json({items:[],nextSyncToken:'sync'});}});
 await client.listEvents('dedicated');assert(calls[0].searchParams.get('fields').includes('endTimeUnspecified'));await client.instances('dedicated','master',{originalStart:'2026-12-10T00:30:00Z'});assert.equal(calls[1].searchParams.get('originalStart'),'2026-12-10T00:30:00Z');assert.equal(calls[1].searchParams.has('timeMin'),false);assert.equal(calls[1].searchParams.has('timeMax'),false);
});
