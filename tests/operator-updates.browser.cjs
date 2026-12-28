'use strict';
// Local operator page with a synthetic session, releases and API. All other
// requests go through boot's offline fixture, including the SDK and fonts.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {chromium}=require('./encar/node_modules/playwright');
const out=process.env.OPERATOR_ARTIFACTS||path.join(os.tmpdir(),'snote-operator-updates');
process.env.OPERATOR_ARTIFACTS=out;
const {boot}=require('./operator-console.browser.cjs');
const menu='#operator-navigation [data-view=updates]';
const articles='#operator-updates > article';
const releases=Array.from({length:23},(_,i)=>({
 version:'2.'+(395-i),date:'2026-12-'+String(28-i).padStart(2,'0'),
 title:i?'차량 목록 개선 '+i:'업데이트 로그 추가',
 changes:i?['차량 사진 표시와 목록을 개선했습니다.']:['배포 버전별 변경 사항을 확인할 수 있습니다.','운영자 메뉴에서 변경 내용을 검색할 수 있습니다.']
}));
releases[1].title='등록 사진과 기본 사진 크기 통일';
releases[1].changes=['목록에서 직접 등록한 사진과 기본 이미지를 같은 크기로 표시합니다.'];
releases[2].title='차량 목록 기본 이미지 확대';
releases[2].changes=['기본 사진을 크게 표시하고 배경을 투명하게 바꿨습니다.'];
releases[3].title='사진 없는 차량에 기본 이미지 표시';
releases[3].changes=['해당 차종의 사진이 없을 때 비슷한 차종의 사진을 표시합니다.'];
releases[18].title='문자 발송 <em data-test-tag>테스트</em>';
releases[18].changes=['서류 선택 <b data-test-tag>안내</b>', '목록에서 전송할 서류를 선택할 수 있습니다.'];
releases[21].changes=['정산 화면의 비용 항목을 읽기 쉽게 정리했습니다.'];

async function check(browser,width){
 const f=await boot(browser,width,{resume:true}),p=f.page;
 const rows=p.locator(articles),log=p.locator('#operator-updates'),table=p.locator('#operator-table-wrap');
 const nav=p.locator(menu),search=p.locator('#operator-search'),refresh=p.locator('#operator-refresh');
 const requests=[];
 let release;
 p.setDefaultTimeout(8000);
 try{
  await f.ready();
  assert.equal(f.requests[0].action,'context');
  assert(!f.requests.some(r=>r.action==='updates'));
  await p.route(new URL('/api/operator',p.url()).href,async route=>{
   const req=route.request(),body=req.postDataJSON();
   if(body.action!=='updates')return route.fallback();
   requests.push({body,method:req.method(),auth:req.headers().authorization});
   const {page,query}=body.query;
   const items=releases.filter(r=>[r.version,r.title,...r.changes].join(' ').includes(query));
   if(release){
    const hold=release;release=null;
    await hold;
   }
   await route.fulfill({json:{ok:true,currentVersion:releases[0].version,total:items.length,items:items.slice((page-1)*20,page*20)}});
  });
  const verify=async(action,page,query,count)=>{
   const prev=requests.length;
   const response=p.waitForResponse(r=>r.url().endsWith('/api/operator')&&r.request().postDataJSON().action==='updates');
   await Promise.all([action(),response]);
   await p.waitForFunction(({articles,count})=>document.querySelectorAll(articles).length===count&&!document.querySelector('#operator-refresh').disabled,{articles,count});
   assert.equal(requests.length,prev+1);
   assert.deepEqual(requests.at(-1),{method:'POST',auth:'Bearer synthetic-operator-token',body:{action:'updates',query:{page,query}}});
  };
  assert.equal(await nav.count(),1);
  assert.equal((await nav.innerText()).trim(),'업데이트 로그');
  await verify(()=>nav.click(),1,'',20);
  assert.equal(await nav.getAttribute('aria-current'),'page');
  assert.equal(await p.locator('#operator-page-title').innerText(),'업데이트 로그');
  assert(await table.isHidden()&&await log.isVisible());
  assert(await p.locator('#operator-empty').isHidden());
  const first=await rows.first().innerText();
  assert(first.includes(releases[0].version)&&first.includes(releases[0].title));
  assert.equal(await rows.first().locator('time').getAttribute('datetime'),releases[0].date);
  assert.equal(await log.getByText('최신',{exact:true}).count(),1);
  assert.match(first,/2026\D+12\D+28/);
  for(const line of releases[0].changes)assert(first.includes(line));
  assert((await rows.nth(18).innerText()).includes(releases[18].title));
  assert((await rows.nth(18).innerText()).includes(releases[18].changes[0]));
  assert.equal(await rows.nth(18).locator('[data-test-tag]').count(),0);
  await p.evaluate(()=>document.fonts.ready);
  assert.deepEqual(await p.evaluate(()=>{
   const boxes=[document.documentElement,...document.querySelectorAll('#operator-updates,#operator-updates > article')];
   return boxes.filter(e=>e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>innerWidth+1).map(e=>e.id||e.tagName);
  }),[],width+'px layout has no horizontal overflow');
  await p.screenshot({path:path.join(out,'updates-'+width+'.png')});
  if(width===1440){
   await verify(()=>p.locator('#operator-pagination').getByRole('button',{name:'다음',exact:true}).click(),2,'',3);
   assert((await rows.first().innerText()).includes(releases[20].version));
   assert.equal(await log.getByText('최신',{exact:true}).count(),0);
   await verify(()=>search.fill('정산'),1,'정산',1);
   assert((await rows.first().innerText()).includes(releases[21].changes[0]));
   // The shared search popover covers refresh while it has focus.
   await search.press('Escape');
   await verify(()=>refresh.click(),1,'정산',1);
   await verify(()=>search.fill('검색결과없음'),1,'검색결과없음',0);
   assert(await p.locator('#operator-empty').isVisible()&&await table.isHidden());
   await verify(()=>search.fill(''),1,'',20);
   await search.press('Escape');
   // Return a response only after the user has left the view.
   let resume;
   release=new Promise(done=>resume=done);
   const reply=p.waitForResponse(r=>r.url().endsWith('/api/operator')&&r.request().postDataJSON().action==='updates');
   const pending=p.waitForRequest(r=>r.url().endsWith('/api/operator')&&r.postDataJSON().action==='updates');
   await refresh.click();await pending;
   await p.locator('#operator-navigation [data-view=vehicles]').click();
   await table.waitFor({state:'visible'});
   await p.locator('#operator-table tbody tr').first().waitFor();
   resume();await reply;
   await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   assert(await log.isHidden()&&await table.isVisible());
   assert.equal(await p.locator('#operator-page-title').innerText(),'모든차량DB');
   await verify(()=>nav.click(),1,'',20);
  }
  await p.locator('#operator-signout').click();
  await p.locator('#operator-login').waitFor({state:'visible'});
  assert.equal(await rows.count(),0);
  assert(!((await log.textContent())||'').includes(releases[0].title));
  assert.deepEqual(f.state.mutations,[]);
  console.log('PASS operator updates',width,'plain text, geometry, navigation and logout');
 }catch(error){
  await p.screenshot({path:path.join(out,'failure-'+width+'.png')}).catch(()=>{});
  throw error;
 }finally{await f.finish();}
}

async function directLink(browser){
 const f=await boot(browser,1440),p=f.page;
 const {operatorUpdates}=await import('../functions/_shared/operator-updates.mjs');
 const {onRequest}=await import('../functions/api/operator.js');
 const original=globalThis.fetch;
 try{
  const actorId='11111111-1111-4111-8111-111111111111',sessionId='22222222-2222-4222-8222-222222222222';
  globalThis.fetch=async url=>{
   const u=new URL(url);
   assert.equal(u.origin,'https://updates-fixture.supabase.co');
   if(u.pathname==='/auth/v1/user')return Response.json({id:actorId});
   assert.equal(u.pathname,'/rest/v1/rpc/snote_operator_context');
   return Response.json({actorId,sessionId,allowed:true});
  };
  await p.route(new URL('/api/operator',p.url()).href,async route=>{
   const body=route.request().postDataJSON();
   if(body.action!=='updates')return route.fallback();
   const request=new Request('https://example.invalid/api/operator',{method:'POST',body:JSON.stringify(body),
    headers:{'Content-Type':'application/json','Authorization':'Bearer synthetic.fixture.operator-updates-token'}});
   const response=await onRequest({request,env:{SUPABASE_URL:'https://updates-fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'fixture-public'}});
   await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
  await p.evaluate(()=>{location.hash='updates';});
  await f.login();
  await p.locator(articles).first().waitFor({timeout:8000});
  assert.equal(await p.locator(menu).getAttribute('aria-current'),'page');
  assert((await p.locator(articles).first().innerText()).includes(operatorUpdates[0].title));
  assert(!f.requests.some(r=>['vehicles','companies','accounts'].includes(r.action)));
  await p.screenshot({path:path.join(out,'updates-direct.png')});
  await p.locator('#operator-navigation [data-view=vehicles]').click();
  await f.ready();
  assert.equal(await p.locator(articles).count(),0);
 }finally{globalThis.fetch=original;await f.finish();}
}

(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  const denied=await boot(browser,390,{allowed:false,resume:true});
  try{
   await denied.page.waitForFunction(()=>__operatorAuthMock.signouts===1,null,{timeout:8000});
   assert(await denied.page.locator(menu).isHidden());
   assert(!denied.requests.some(r=>r.action==='updates'));
  }finally{await denied.finish();}
  await directLink(browser);
  for(const width of [1440,390,320])await check(browser,width);
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
