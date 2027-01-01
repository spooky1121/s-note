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
function newsBackend(role) {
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
  return state;
}
// Decode simulated publisher responses, including lazy images below the fold.
// Inspect the closed summaries and the actual outbound anchors, not their wrappers.
async function checkTiles(panel,width,count,kind) {
  const tiles=panel.locator('.snote-car-news-list .snote-car-news-column a, .snote-car-news-list .snote-car-news-item summary');
  await panel.page().mouse.move(0,0);
  assert.equal(await tiles.count(),count,kind);
  const sources=new Set();
  for(let i=0;i<count;i++){
    const tile=tiles.nth(i),image=tile.locator('img');
    await tile.scrollIntoViewIfNeeded();
    if(kind.startsWith('tenant') || (kind==='rss' && (await tile.getAttribute('href')).startsWith('https://www.molit.go.kr/'))){
      await tile.locator('img').waitFor({state:'detached'});
      assert.notEqual(await tile.getAttribute('data-text-only'),null);
      assert.ok(await tile.locator('.snote-car-news-title').isVisible());
      assert.equal(await tile.locator('.snote-car-news-media').evaluate(e=>getComputedStyle(e,'::after').display),'none');
      continue;
    }
    assert.equal(await image.count(),1,kind+' image '+i);
    await image.scrollIntoViewIfNeeded();
    const photo=await image.evaluate(async img=>{
      await img.decode();
      return {url:img.currentSrc,alt:img.getAttribute('alt'),width:img.naturalWidth,height:img.naturalHeight};
    });
    const url=new URL(photo.url);
    assert.equal(url.origin,constants.ORIGIN);
    assert.equal(url.pathname,'/api/news-photo');
    assert.ok(await tile.evaluate(el=>{
      const a=el.getBoundingClientRect(),b=el.querySelector('img').getBoundingClientRect();
      const t=el.querySelector('.snote-car-news-title').getBoundingClientRect();
      return b.width>=a.width-2&&b.height>=a.height-2&&t.bottom<=b.bottom&&t.top>b.top+25;
    }),'full tile and title overlay');
    assert.equal(photo.alt,'');
    assert.ok(photo.width>0&&photo.height>0&&await image.isVisible(),kind+' decoded image '+i);
    assert.ok(await tile.locator('.snote-car-news-title').isVisible(),kind+' visible headline '+i);
    sources.add(url.href);
  }
  if(kind==='featured')assert.equal(sources.size,5,'different photos for the five featured stories');
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1),kind+' viewport fit');
  const positions=await tiles.evaluateAll(nodes=>nodes.map(n=>{
    const {left,right,top,bottom,width}=n.getBoundingClientRect();
    return {left,right,top,bottom,width};
  }));
  const rail=panel.locator('.snote-car-news-list');
  await rail.evaluate(el=>el.scrollLeft=0);
  const first=positions[0];
  assert.ok(positions.every(tile=>Math.abs(tile.top-first.top)<2 && tile.bottom-tile.top>=100 && tile.bottom-tile.top<=148),kind+' compact news row');
  const overflow=await rail.evaluate(el=>el.scrollWidth>el.clientWidth+1);
  const next=panel.getByRole('button',{name:'다음 기사'}),prev=panel.getByRole('button',{name:'이전 기사'});
  assert.equal(await next.isVisible(),overflow,kind+' navigation when needed');
  if(overflow){
    await next.click();
    await panel.page().waitForFunction(()=>document.querySelector('.snote-car-news-list').scrollLeft>0);
    await prev.click();
    await panel.page().waitForFunction(()=>document.querySelector('.snote-car-news-list').scrollLeft===0);
    await prev.click();
    assert.ok(await rail.evaluate(el=>Math.abs(el.scrollLeft+el.clientWidth-el.scrollWidth)<=1));
    await next.click();
    assert.equal(await rail.evaluate(el=>el.scrollLeft),0);
  }
  if (kind==='featured'){
    const size=await panel.boundingBox();
    console.log('news box',width,size.width,size.height);
    assert.ok(size.height<=(width>1000?170:220),'compact dashboard panel');
  }
  if(process.env.NEWS_QA_DIR&&kind!=='featured'){
    await panel.screenshot({path:process.env.NEWS_QA_DIR+'/news-'+kind+'-'+width+'.png',animations:'disabled'});
  }
}
async function check(browser,width,role) {
  const state=newsBackend(role);
  const gate=deferred(), f=await boot(browser,state,'car-news-'+role,{width}), p=f.page;
  const urls=[],methods=[],errors=[];
  let fail=false,doc={updatedAt:'2027-01-05T02:00:00.000Z',items:[article(1),article(2),article(3),{...article(2),url:article(2).url+'?utm_source=test'}]};
  try {
    p.on('request',req=>{
      if(new URL(req.url()).pathname.startsWith('/assets/news/'))errors.push('unrelated photo requested');
    });
    await f.context.route('**/*',r=>{
      const url=new URL(r.request().url());
      if(url.origin==='https://article.example'||url.origin==='https://auto.example.org'){
        urls.push(url.href);
        return r.fulfill({contentType:'text/html',body:'<title>Mock source</title>'});
      }
      errors.push(url.origin);return r.abort();
    });
    await p.route(constants.ORIGIN+'/api/news-photo?*',r=>{
      const req=r.request(), u=new URL(req.url());
      if(req.headers().referer||req.headers().authorization)errors.push('private headers in preview');
      if(u.searchParams.has('molit'))return r.fulfill({status:404,body:''});
      const topic=u.searchParams.get('featured')||'charging';
      if(!/^(inspection|market|charging|winter|autonomous)$/.test(topic))return r.abort();
      return r.fulfill({contentType:'image/webp',path:require.resolve('../assets/news/'+topic+'.webp')});
    });
    const newsScript=/\/assets\/car-news\.js(?:\?.*)?$/;
    if(role==='dealer')await p.route(newsScript,r=>r.abort());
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
    if(role==='dealer'){
      const retry=panel.getByRole('button',{name:'자동차 뉴스 다시 불러오기'});
      await retry.waitFor();
      assert.deepEqual(methods,[]);
      await p.unroute(newsScript);
      await retry.click();
    }
    await wait('loading');
    const featured = panel.locator('[data-news-source="featured"] a');
    assert.equal(await featured.count(),5);
    assert.ok(await featured.first().isVisible());
    const before=await p.locator(home).evaluate(el=>[...el.children].filter(e=>e.id!=='snote-car-news').map(e=>e.innerText));
    assert.ok(before.length>0);
    gate.resolve();await wait('ready');
    assert.equal(await featured.count(),0);
    const items=panel.locator('details.snote-car-news-item');
    assert.equal(await items.count(),3);
    assert.match(await panel.locator('time.snote-car-news-updated').innerText(),/2027.01.05 11:00/);
    assert.match(await items.first().innerText(),/업계.*|합성 자동차 소식 3/);
    assert.ok(await panel.evaluate(el=>el.parentElement.lastElementChild===el));
    await p.evaluate(()=>document.fonts.ready);
    await checkTiles(panel,width,3,'tenant-3');
    assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1),true);
    assert.deepEqual(await p.locator(home).evaluate(el=>[...el.children].filter(e=>e.id!=='snote-car-news').map(e=>e.innerText)),before);
    const top=items.first(),link=top.locator('a');
    assert.equal(await link.isVisible(),false);await top.locator('summary').click();
    assert.match(await top.innerText(),/가상 브리핑 요약 3/);
    await top.locator('summary').press('Enter');
    assert.equal(await link.isVisible(),false);
    await top.locator('summary').press('Space');
    assert.equal(await link.isVisible(),true);
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(process.env.NEWS_QA_DIR)await panel.screenshot({path:process.env.NEWS_QA_DIR+'/news-open-'+width+'.png',animations:'disabled'});
    assert.equal(await link.getAttribute('target'),'_blank');assert.deepEqual(urls,[]);
    const opened=f.context.waitForEvent('page');
    await link.click();const popup=await opened;await popup.waitForLoadState();
    assert.equal(popup.url(),article(3).url);assert.equal(await popup.evaluate(()=>window.opener===null),true);
    await popup.close();assert.deepEqual(urls,[article(3).url]);
    const action=name=>panel.locator('[data-car-news-action="'+name+'"]').first();
    assert.equal(await action('manage').count(),0);
    assert.equal(await panel.getByRole('button',{name:'새로고침'}).locator('svg').count(),1);
    assert.equal(await action('refresh').innerText(),'');
    if(role!=='admin'){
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
    assert.equal(await featured.count(),5);
    await checkTiles(panel,width,5,'featured');
    const tint=await panel.locator('.snote-car-news-card').evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.doesNotMatch(tint,/^(rgb\(255, 255, 255\)|rgba\(0, 0, 0, 0\))$/);
    assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    if(process.env.NEWS_QA_DIR)await panel.screenshot({path:process.env.NEWS_QA_DIR+'/news-'+width+'.png'});
    assert.equal(await items.count(),0);assert.equal(await action('manage').count(),0);
    assert.equal(await panel.locator('a[href^="https://search.naver.com/"]').count(),1);
    doc={updatedAt:null,items:[],columnsConfigured:false};
    await action('refresh').click();await wait('unconfigured');
    assert.equal(await featured.count(),5);
    assert.doesNotMatch(await panel.innerText(),/네이버 뉴스 검색이 설정되지/);
    doc={updatedAt:null,items:[],headlines:[{title:'자동차 안전 보도자료',publisher:'국토교통부',
      url:'https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092825',publishedAt:'2026-12-30T04:57:33.000Z'}]};
    await action('refresh').click();await wait('ready');
    assert.equal(await panel.locator('[data-news-source="rss"] a').count(),5);
    assert.equal(await panel.locator('a[href^="https://www.molit.go.kr/"]').count(),1);
    await checkTiles(panel,width,5,'rss');
    doc={updatedAt:null,items:[]};
    await action('refresh').click();await wait('empty');
    doc={updatedAt:null,items:[],columnsUnavailable:true};
    await action('refresh').click();await wait('provider-error');
    assert.equal(await featured.count(),5);
    assert.doesNotMatch(await panel.innerText(),/네이버 자동차 칼럼을 불러오지/);
    fail=true;
    await action('refresh').click();await wait('error');
    assert.equal(await featured.count(),5);
    assert.match(await panel.innerText(),/상사 뉴스를 불러오지/);
    assert.equal(await action('manage').count(),0);
    fail=false;doc={updatedAt:null,items:[]};
    doc.columns=[{navId:'001.0012345678',title:'[칼럼] 전기차 시장의 변화',url:'https://auto.example.org/news',publishedAt:'2027-01-05T02:00:00.000Z'}];
    await p.evaluate(()=>dispatchEvent(new Event('online')));await wait('ready');
    assert.equal(await panel.locator('.snote-car-news-column a').getAttribute('href'),'https://auto.example.org/news');
    assert.equal(await items.count(),0);
    assert.deepEqual(urls,[article(3).url]);
    await checkTiles(panel,width,1,'naver');
    const photo=panel.locator('.snote-car-news-column a img');
    await photo.scrollIntoViewIfNeeded();
    const box=await photo.boundingBox(),articleWindow=f.context.waitForEvent('page');
    await p.mouse.click(box.x+box.width/2,box.y+box.height/2);
    const original=await articleWindow;await original.waitForLoadState();
    assert.equal(original.url(),doc.columns[0].url);
    assert.equal(await original.evaluate(()=>window.opener===null&&document.referrer===''),true);
    await original.close();
    if(role==='admin'){
      delete doc.columns;
      doc.updatedAt='2027-01-05T02:00:00.000Z';
      for(const size of [1,2,4,5]){
        doc.items=Array.from({length:size},(_,i)=>article(i+1));
        doc.items[0].title='주행안전'.repeat(30);
        doc.items[0].source='출처'.repeat(40);
        await action('refresh').click();await wait('ready');
        await checkTiles(panel,width,size,'tenant-'+size);
      }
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

// In both browser time zones the local calendar date stays unchanged when
// midnight arrives in Seoul. All replies and preview bytes are local fixtures.
async function checkKstRollover(browser, sleeping) {
  const state=newsBackend('dealer');
  const context=await browser.newContext({
    viewport:{width:sleeping?390:1280,height:950}, timezoneId:sleeping?'America/Los_Angeles':'UTC',
    offline:true, serviceWorkers:'block'
  });
  const midnight=Date.parse('2027-01-01T15:00:00.000Z');
  const column=n=>({title:'가상 자동차 칼럼 '+n, url:'https://auto.example.org/column/'+n,
    navId:'001.001234567'+n, publishedAt:new Date(midnight+(n===1?-60000:0)).toISOString()});
  const seen=[],previews=[],errors=[];
  let f;
  try {
    await context.clock.install({time:new Date(midnight-90000)});
    f=await boot(browser,state,'car-news-kst-'+(sleeping?'hidden':'visible'),{context});
    const p=f.page,panel=p.locator(news);
    await p.route(constants.ORIGIN+'/api/news.json',r=>{
      const request=r.request();
      if(request.method()!=='GET'||!state.valid(request.headers().authorization?.replace(/^Bearer /,'')))
        errors.push('expected authenticated news read');
      seen.push(request.method());
      return r.fulfill({json:{items:[],updatedAt:null,columns:sleeping?[]:[column(seen.length)]}});
    });
    await p.route(constants.ORIGIN+'/api/news-photo?*',r=>{
      const req=r.request(),url=new URL(req.url());
      if(req.headers().authorization||req.headers().referer)errors.push('private preview headers');
      previews.push(url.pathname+url.search);
      const name=url.searchParams.get('featured')||(
        url.searchParams.get('naver')===column(1).navId?'market':'charging');
      if(!/^(market|charging|winter|autonomous|inspection)$/.test(name))return r.abort();
      return r.fulfill({contentType:'image/webp',path:require.resolve('../assets/news/'+name+'.webp')});
    });
    await f.login();
    await dashboardReady(f);
    const feed=sleeping?'featured':'naver';
    const links=panel.locator('[data-news-source="'+feed+'"] a');
    const snapshot=async()=>{
      await panel.locator('[data-news-source="'+feed+'"]').waitFor();
      const image=links.first().locator('img');
      await image.evaluate(img=>{img.scrollIntoView({block:'center'});});
      assert.ok(await image.evaluate(async img=>{
        await img.decode();
        return img.naturalWidth>0&&img.currentSrc===img.src;
      }));
      return links.evaluateAll(nodes=>nodes.map(a=>({
        link:a.href, title:a.querySelector('.snote-car-news-title').textContent,
        date:a.querySelector('time').dateTime, image:a.querySelector('img').getAttribute('src')
      })));
    };
    await p.locator(news+'[data-car-news-state="'+(sleeping?'empty':'ready')+'"]').waitFor();
    const before=await snapshot();
    assert.equal(before.length,sleeping?5:1);
    await context.clock.pauseAt(new Date(midnight-5000));
    const localDay=await p.evaluate(()=>new Date().getDate());
    if(sleeping)await p.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await context.clock.runFor(4999);
    assert.deepEqual(seen,['GET']);
    // A suspended tab can resume with its timers still pending.
    if(sleeping)await context.clock.setSystemTime(new Date(midnight+10000));
    else await context.clock.runFor(1);
    assert.equal(await p.evaluate(()=>new Date().getDate()),localDay);
    if(sleeping){
      assert.deepEqual(seen,['GET']);
      assert.deepEqual(await snapshot(),before);
      await p.evaluate(()=>{
        delete document.hidden;
        delete document.visibilityState;
        document.dispatchEvent(new Event('visibilitychange'));
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }
    // The dashboard key itself contains the Korean date. Its one-second
    // identity check can replace the whole panel before the news read.
    await context.clock.runFor(1200);
    const firstLink=sleeping?before[1].link:column(2).url;
    await p.locator(news+'[aria-busy="false"] .snote-car-news-column:first-child a[href="'+firstLink+'"]')
      .waitFor({state:'attached',timeout:8000});
    const after=await snapshot();
    assert.deepEqual(seen,['GET','GET']);
    assert.notEqual(after[0].image,before[0].image);
    assert.ok(previews.includes(before[0].image)&&previews.includes(after[0].image));
    if(sleeping){
      assert.deepEqual(after,[...before.slice(1),before[0]],'a story keeps its photo, title, link and original publication date');
    }else{
      for(const [n,rows] of [[1,before],[2,after]]){
        const value=column(n);
        assert.deepEqual(rows,[{link:value.url,title:value.title,date:'2027-01-0'+n,
          image:'/api/news-photo?naver='+value.navId}]);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('passed Korean midnight news and decoded photo rollover',sleeping?'on resume':'while visible');
  } catch(error) {
    console.error({sleeping,seen,previews,errors,clock:await f?.page.evaluate(()=>({
      now:new Date().toISOString(),visible:document.visibilityState,
      state:document.getElementById('snote-car-news')?.dataset.carNewsState,
      current:!!window.snoteCarNewsBridge?.context()
    }))});
    throw error;
  } finally {
    try{if(f)await f.finish();}finally{await context.close();}
  }
}

// Two distinct authenticated Chromium sessions use the deployed UI and API
// handler. Hold both Storage writes until both have read the same revision.
async function concurrentEditors(browser) {
  const {onRequest}=await import('../functions/api/news.json.js');
  const state=newsBackend('admin'), original=globalThis.fetch, sessions=new Set(), tabs=[], uploads=[];
  const env={SUPABASE_URL:'https://synthetic.supabase.co',SUPABASE_PUBLISHABLE_KEY:'synthetic-public',SUPABASE_SERVICE_ROLE_KEY:'synthetic-private'};
  const key='zc-vehicle-private/'+constants.COMPANY.replaceAll('-','')+'/snote-news/news.json';
  let file=null,etag=null,barrier;
  globalThis.fetch=async(input,opts)=>{
    const url=new URL(input);
    if(url.origin==='https://www.molit.go.kr')return new Response(null,{status:503});
    const token=opts.headers.Authorization?.replace(/^Bearer /,'');
    assert.equal(url.origin,env.SUPABASE_URL);
    if(url.pathname==='/auth/v1/user'){
      assert.ok(state.valid(token));
      sessions.add(token);
      return Response.json({id:constants.USER});
    }
    if(url.pathname==='/rest/v1/zc_members'){
      assert.ok(state.valid(token));
      return Response.json([{user_id:constants.USER,company_id:constants.COMPANY,active:true,role:'admin'}]);
    }
    assert.equal(url.pathname,'/storage/v1/object/'+key);
    assert.equal(token,env.SUPABASE_SERVICE_ROLE_KEY);
    if(opts.method==='GET')return file ? Response.json(file,{headers:{ETag:etag}}) :
      Response.json({code:'NoSuchKey'},{status:404});
    const row={headers:opts.headers,data:JSON.parse(opts.body)};
    uploads.push(row);
    if(uploads.length%2===0)barrier.resolve();
    await barrier.promise;
    if(opts.headers['x-upsert']==='false'&&file)return Response.json({error:'Duplicate'},{status:409});
    if(file&&opts.headers['If-Match']!==etag)return Response.json({error:'PreconditionFailed'},{status:412});
    file=row.data;
    etag='"revision-'+uploads.length+'"';
    return Response.json({Key:key});
  };
  try{
    for(const label of ['A','B']){
      const f=await boot(browser,state,'news-editor-'+label);
      const panel=f.page.locator(news),action=name=>panel.locator('[data-car-news-action="'+name+'"]').first();
      tabs.push({f,panel,action,label});
      await f.page.route(constants.ORIGIN+'/api/news.json',async r=>{
        const req=r.request();
        const request=new Request(req.url(),{method:req.method(),headers:req.headers(),body:req.postData()});
        const res=await onRequest({request,env});
        await r.fulfill({status:res.status,contentType:'application/json',body:await res.text()});
      });
      await f.login();
      await dashboardReady(f);
      await action('refresh').waitFor();
    }
    assert.equal(sessions.size,2);
    for(const round of [0,1]){
      barrier=deferred();
      const prior=etag;
      const results=await Promise.all(tabs.map(({f,label})=>f.page.evaluate(async edit=>{
        const bridge=window.snoteCarNewsBridge;
        try {await bridge.save(bridge.context(),edit);return 200;} catch(e){return e.status;}
      },{updatedAt:file?.updatedAt||null,items:[{...article(1),title:'경합 테스트 '+round+label}]})));
      assert.deepEqual([...results].sort(),[200,409]);
      const winner=tabs[results.indexOf(200)];
      assert.equal(file.items[0].title,'경합 테스트 '+round+winner.label);
      for(const row of uploads.slice(-2)){
        assert.equal(row.headers['x-upsert'],String(!!round));
        assert.equal(row.headers[round?'If-Match':'If-None-Match'],prior||'*');
      }
      for(const tab of tabs)await tab.action('refresh').click();
      for(const tab of tabs)await tab.panel.getByText(file.items[0].title,{exact:true}).waitFor();
    }
    assert.equal(uploads.length,4);
    console.log('passed overlapping create and update with two authenticated editor sessions');
  }finally{
    barrier?.resolve();
    globalThis.fetch=original;
    await Promise.all(tabs.map(({f})=>f.finish()));
  }
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    await checkKstRollover(browser,false);
    await checkKstRollover(browser,true);
    await concurrentEditors(browser);
    for(const [width,role] of [[1280,'accountant'],[1440,'admin'],[390,'dealer'],[360,'admin']])await check(browser,width,role);
  }
  finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
