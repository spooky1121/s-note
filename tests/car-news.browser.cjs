'use strict';
// The production HTML and application scripts run against the synthetic login
// fixture. Intercept even the new tab, so no article or remote server is read.
const assert = require('node:assert/strict');
const {chromium} = require('./encar/node_modules/playwright');
const {backend, boot, dashboardReady, deferred, constants} = require('./normal-login.browser.cjs');
const home = '#snote-dashboard-home', news = '#snote-car-news';
const article = n => ({title:'합성 자동차 소식 ' + n, category:['법률','시세','업계','리콜','세제'][n-1],
  source:'테스트 출처', summary:'가상 브리핑 요약 ' + n, lawStatus:n===1?'시행 중':'해당 없음',
  url:'https://article.example/' + n, publishedAt:'2027-01-0'+n});
async function check(browser,width,role) {
  const state=backend(),read=state.from;
  state.from=(label,q)=>{
    const result=read(label,q);
    if(q.table==='zc_members' && result.data){
      for(const row of [].concat(result.data))row.role=role;
    }
    return result;
  };
  const rpc=state.rpc;
  state.rpc=(label,q)=>q.name==='snote_company_purchase_rows' && state.valid(q.token)
    ? {data:{companyId:constants.COMPANY,owners:[],datasets:[]},error:null} : rpc(label,q);
  const gate=deferred(), f=await boot(browser,state,'car-news-'+role,{width}), p=f.page;
  const urls=[],methods=[],errors=[];
  let fail=false,doc={updatedAt:'2027-01-05T02:00:00.000Z',items:[article(1),article(2),article(3),{...article(2),url:article(2).url+'?utm_source=test'}]};
  try {
    await f.context.route('**/*',r=>{
      const url=new URL(r.request().url());
      if(url.origin==='https://article.example'){
        urls.push(url.href);
        return r.fulfill({contentType:'text/html',body:'<title>Mock source</title>'});
      }
      errors.push(url.origin);return r.abort();
    });
    await p.route(constants.ORIGIN+'/api/news.json',async r=>{
      const req=r.request(), method=req.method();
      methods.push(method);
      if(!state.valid(req.headers().authorization?.replace(/^Bearer /,'')))errors.push('missing session');
      if(method==='POST'){
        if(role!=='admin')errors.push('unauthorized edit');
        const edit=req.postDataJSON();
        if(doc.updatedAt!==edit.updatedAt)errors.push('wrong revision');
        doc={...edit,updatedAt:'2027-01-05T02:01:00.000Z'};
      }
      await gate.promise;
      if(fail)return r.fulfill({status:502,json:{ok:false}});
      return r.fulfill({json:doc});
    });
    assert.deepEqual(methods,[]);
    await f.login();await dashboardReady(f);
    const panel=p.locator(news), wait=state=>p.locator(news+'[data-car-news-state="'+state+'"]').waitFor();
    await p.locator(home+'[data-state="ready"]').waitFor({timeout:5000});
    await wait('loading');
    const before=await p.locator(home).evaluate(el=>[...el.children].filter(e=>e.id!=='snote-car-news').map(e=>e.innerText));
    assert.ok(before.length>0);
    gate.resolve();await wait('ready');
    const items=panel.locator('details.snote-car-news-item');
    assert.equal(await items.count(),3);
    assert.match(await panel.locator('time.snote-car-news-updated').innerText(),/2027.01.05 11:00/);
    assert.match(await items.first().innerText(),/업계.*|합성 자동차 소식 3/);
    assert.ok(await panel.evaluate(el=>el.parentElement.lastElementChild===el));
    await p.evaluate(()=>document.fonts.ready);
    const [a,b]=await items.evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}));
    if(width>1000)assert.ok(b[0]>a[0]&&b[1]===a[1],'desktop horizontal');
    else assert.ok(b[1]>a[1]&&b[0]===a[0],'narrow stacked');
    assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1),true);
    assert.deepEqual(await p.locator(home).evaluate(el=>[...el.children].filter(e=>e.id!=='snote-car-news').map(e=>e.innerText)),before);
    const top=items.first(),link=top.locator('a');
    assert.equal(await link.isVisible(),false);await top.locator('summary').click();
    assert.match(await top.innerText(),/가상 브리핑 요약 3/);
    assert.equal(await link.getAttribute('target'),'_blank');assert.deepEqual(urls,[]);
    const opened=f.context.waitForEvent('page');
    await link.click();const popup=await opened;await popup.waitForLoadState();
    assert.equal(popup.url(),article(3).url);assert.equal(await popup.evaluate(()=>window.opener===null),true);
    await popup.close();assert.deepEqual(urls,[article(3).url]);
    const action=name=>panel.locator('[data-car-news-action="'+name+'"]').first();
    assert.equal(await action('manage').isVisible(),role==='admin');
    if(role==='admin'){
      await action('manage').click();await action('edit').click();
      await panel.locator('[name=title]').fill('직접 수정한 제목');
      await action('save').click();await wait('ready');
      await panel.getByText('직접 수정한 제목',{exact:true}).waitFor();
      assert.deepEqual(methods,['GET','POST']);
    }else{
      assert.equal(await p.evaluate(async()=>{
        const B=snoteCarNewsBridge;
        try{await B.save(B.context(),{});return false;}catch(e){return e.status===403;}
      }),true);
      assert.deepEqual(methods,['GET']);
    }
    // Reattach from fresh session cache, then age it and simulate an outage.
    const remount=expired=>p.evaluate(expired=>{
      const key='snote.car-news.v1.'+snoteCarNewsBridge.context().cacheKey;
      if(expired){const v=JSON.parse(sessionStorage.getItem(key));v.readAt-=660000;sessionStorage.setItem(key,JSON.stringify(v));}
      SnoteCarNews.reset();
      window.dispatchEvent(new CustomEvent('snote:home-dashboard-rendered'));
    },expired);
    const count=methods.length;
    await remount(false);await wait('ready');assert.equal(methods.length,count);
    fail=true;await remount(true);await wait('stale');assert.equal(await items.count(),3);
    assert.equal(methods.length,count+1);
    fail=false;doc={updatedAt:null,items:[]};
    await action('retry').click();await wait('empty');
    assert.equal(await items.count(),0);assert.equal(await action('manage').isVisible(),role==='admin');
    if(role==='admin'){
      await action('manage').click();await action('add').click();
      for(const [name,value] of Object.entries(article(4))){
        const input=panel.locator('[name='+name+']');
        if(['category','lawStatus'].includes(name))await input.selectOption({label:value});
        else await input.fill(value);
      }
      await action('save').click();await wait('ready');assert.equal(await items.count(),1);
    }
    await p.evaluate(()=>window.dispatchEvent(new Event('snote:auth-reset')));
    assert.equal(await panel.count(),0);
    assert.deepEqual(errors,[]);assert.equal(state.downloads.length,0);
    console.log('passed',role,width);
  } catch(error) {
    console.error({role,width,methods,errors,pageErrors:f.errors,view:await p.evaluate(()=>({
      home:document.querySelector('#snote-dashboard-home')?.dataset.state,
      news:document.querySelector('#snote-car-news')?.dataset.carNewsState,
      context:!!window.snoteCarNewsBridge?.context(),cloud:!!window.zc86Cloud?.ready
    }))});
    throw error;
  } finally {gate.resolve();await f.finish();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  try{for(const [width,role] of [[1280,'accountant'],[1440,'admin'],[390,'dealer'],[360,'admin']])await check(browser,width,role);}
  finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
