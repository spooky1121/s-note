'use strict';
// Offline-only simulation. The app runs on a .example fixture, all HTTP is
// routed locally, and the production bridge is instantiated against fake
// storage, synthetic in-memory records and an injected Location object.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('./encar/node_modules/playwright');
const {attach,checkCrops}=require('./registration-synthetic.cjs');
const {backend,boot,dashboardReady,constants}=require('./normal-login.browser.cjs');
const {extractRegistrationReport}=require('../functions/_shared/registration-extract.mjs');
const code=fs.readFileSync(require.resolve('../snote-app-cloud.js'),'utf8');
const bridge=code.slice(code.indexOf('function snoteMediaScope()'),code.indexOf('\n',code.indexOf('function snoteMediaScopeError()')));
const batch=fs.readFileSync(require.resolve('../assets/registration-batch.js'),'utf8');
const raw=['차종 중형 승용','용도 자가용','차명 Model Y Long Range','형식 및 모델연도 003 2025',
  '제작연월 2024.11','원동기형식 3D3','연료의 종류 전기','최초등록일 2025-01-02',
  '제원관리번호 A08-1-00115-0237-1321','승차정원 5명','최대적재량 0 kg','차량총중량 2500 kg'].join('\n');
const fields={model:'Model Y Long Range',registrationFormat:'003',manufactureYearMonth:'2024-11',year:'2025'};
const {taxEvidence}=extractRegistrationReport({text:raw},fields,true);
async function check(browser,width){
  const state=backend(),read=state.from;
  state.from=(label,q)=>{
    const result=read(label,q);
    if(q.table==='zc_members'&&result.data)for(const row of [].concat(result.data))row.role='admin';
    return result;
  };
  const f=await boot(browser,state,'synthetic-consent',{width}),p=f.page;
  p.setDefaultTimeout(12000);
  const bodies=[];
  try{
    await p.route(constants.ORIGIN+'/api/ocr',route=>{
      const req=route.request();assert.equal(req.method(),'POST');
      assert.equal(req.headers()['x-snote-tax-evidence'],'1');
      assert.equal(req.headers()['content-type'],'image/jpeg');
      bodies.push(req.postDataBuffer());
      return route.fulfill({json:{ok:true,engine:'google-vision',fields,taxEvidence}});
    });
    await f.login();await dashboardReady(f);
    assert.equal(await p.evaluate(()=>SnoteRegistrationAuditBridge.valid()),false);
    const cases=width>1000?[['upright','portrait'],['inverted'],['upright','pair'],['blank','empty']]:[['upright','landscape'],['sideways']];
    for(const [kind,scene] of cases){
      await attach(p,kind,scene,true);
      await checkCrops(p,scene||kind);
      await p.evaluate(()=>{(window.fakeDocuments??=[]).push(window.syntheticDocument)});
    }
    await p.evaluate(({bridge,batch})=>{
      const locationMock={origin:'https://s-note.kr'};
      const app=window.syntheticAudit={reads:0,lookups:[],sent:[],events:[]};
      const rows=fakeDocuments.map((_,i)=>({owner_id:'fixture',car_id:i+1,file_path:String(i),mime_type:'image/png'}));
      const client={
        from(table){
          if(table!=='zc_media')throw Error();
          return {select(keys,opts){
            app.events.push(opts.head?'count':'list');
            return {eq(){return this;},order(){return this;},count:rows.length,data:opts.head?null:rows};
          }};
        },
        storage:{from(){return {download:async path=>{app.reads++;return {data:fakeDocuments[+path]};}}}}
      };
      const S={client,ready:true,user:{id:'fixture'},company:{id:'synthetic'},
        members:[{active:true,user_id:'fixture',company_id:'synthetic',role:'admin'}]};
      const vehicles=app.vehicles=rows.map(row=>({ownerId:currentUser.username,id:row.car_id,make:'테슬라',registrationFormat:'003',
        registrationEvidence:{name:'Model Y Long Range',fuel:'전기',origin:'imported',seatingCapacity:5,maxPayloadKg:0,
          firstRegistrationDate:'2025-01-02',modelYear:'2025',engineType:'3D3',grossWeightKg:2500,specManagementNumber:'A08-1-00115-0237-1321'},
        manufactureYearMonth:'2024-11',purchaseAt:'2027-01-01',buy:27000000,moneyUnit:'KRW',costs:{acquisitionTax:0}}));
      app.before=JSON.stringify(vehicles);
      new Function('location','S','ownerAlias','snote220CatalogEpoch','BUCKET','cars',bridge)(
        locationMock,S,()=>currentUser.username,1,'stub',vehicles);
      // Origin is derived only after identifying a model group. Include
      // the same two group fields as a real catalogue row.
      window.SnoteVehicleCatalog={version:()=>1,rows:()=>[{make:'테슬라',group:'모델 Y',model_group_eng_name:'Model Y',model:'Model Y Long Range',manufacturer_eng_name:'TESLA',origin:'imported'}]};
      window.snoteVehicleTaxonomyBridge={context:()=>({canWrite:true}),prices:async(ctx,q)=>{
        app.lookups.push(q);
        const row={serial:490,row:495,sheet:'외산 1-1.승용(친환경 형식)',kind:'format',eco:true,category:'passenger',
          origin:'imported',make:'TESLA',makeKey:'TESLA',format:'3',formatKey:'3',name:'Model Y Long Range',nameKey:'MODELYLONGRANGE',
          model:'',modelKey:'',fuel:'전기',fuelKey:'전기',priceWon:68000000,standards:{private:[0,0,0,34000000]}};
        return {source:SnoteVehiclePriceLookup.source,rules:SnoteVehicleStandardValue.rules,total:1,candidates:[row]};
      }};
      const receiver='https://'+'b'.repeat(32)+'--8788--preview.chatgpt.site';
      const opener={closed:false,postMessage(data,to){if(typeof data==='object'&&to===receiver)app.sent.push(data);}};
      Object.defineProperty(window,'opener',{value:opener,configurable:true});
      new Function('location',batch)(locationMock);
      window.dispatchEvent(Object.assign(new Event('message'),{source:opener,origin:receiver,data:'snote-audit-receiver'}));
      openAutoRegistration();
    },{bridge,batch});
    const get=()=>p.evaluate(()=>({events:syntheticAudit.events,reads:syntheticAudit.reads,lookups:syntheticAudit.lookups,
      sent:syntheticAudit.sent,unchanged:syntheticAudit.before===JSON.stringify(syntheticAudit.vehicles)}));
    const d=p.locator('#snote-batch-check'),b=s=>d.locator('[data-'+s+']');
    await p.locator('#audit-batch').click();await b('consent').waitFor();
    assert.equal((await get()).reads,0);assert.deepEqual((await get()).events,['count']);
    assert.ok(await b('read').isDisabled());await b('consent').check();await b('read').click();
    await b('run').waitFor();assert.equal((await get()).reads,cases.length);
    assert.equal(await d.locator('img').count(),2);
    assert.equal(bodies.length,0);assert.ok(await b('run').isDisabled());
    assert.ok(!await b('share').isChecked());assert.ok(await b('share').isEnabled());
    for(const img of await d.locator('img').all())await img.scrollIntoViewIfNeeded();
    await p.waitForFunction(()=>document.querySelectorAll('#snote-batch-check article input:enabled').length===2);
    for(const box of await d.locator('article input:enabled').all())await box.check();
    assert.ok(await d.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+2));
    if(width>1000)await b('share').check();
    assert.equal((await get()).sent.length,0);assert.equal(bodies.length,0);
    await b('run').click();await d.locator('output').filter({hasText:'검사 종료'}).waitFor();
    const result=await get();
    assert.equal(bodies.length,2);
    for(const body of bodies) {
      const clean=await p.evaluate(async b=>{
        const bmp=await createImageBitmap(new Blob([Uint8Array.from(atob(b),v=>v.charCodeAt(0))]));
        const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
        const ctx=c.getContext('2d');ctx.drawImage(bmp,0,0);bmp.close();
        const a=ctx.getImageData(0,0,c.width,c.height).data;
        for(let i=0;i<a.length;i+=4)if(Math.max(a[i],a[i+2])-a[i+1]>90)return false;
        return true;
      },body.toString('base64'));
      assert.equal(clean,true,'synthetic personal and identifier markers must not be transmitted');
    }
    assert.equal(result.unchanged,true);assert.equal(result.sent.length,width>1000?1:0);
    if(result.sent.length){
      const {summary}=result.sent[0];assert.equal(summary.fields.length,16);
      assert.equal(summary.tax,2);assert.equal(summary.processed,2);
      assert.doesNotMatch(JSON.stringify(summary),/fixture|Model|TESLA|003|salary|357000/);
    }
    assert.ok(result.lookups.length>=2);assert.ok(result.lookups.every(q=>q.formatKey==='3'));
    for(const el of (await d.locator('article').all()).slice(0,2)){
      assert.match(await el.textContent(),/제작연도 2024년.*시가표준액 34,000,000원.*모의 취득세 357,000원/);
    }
    await b('close').click();assert.equal(await d.locator('img').count(),0);
    const single=p.locator('#snote-registration-audit');
    await p.locator('#snote-registration-audit-open').click();
    await single.locator('[data-consent=read]').check();
    assert.equal((await get()).reads,cases.length);
    await single.locator('[data-action=crop]').click();
    await single.locator('[data-consent=privacy]').waitFor();
    assert.equal(bodies.length,2);assert.ok(await single.locator('[data-action=run]').isDisabled());
    await single.locator('[data-consent=privacy]').check();
    await single.locator('[data-action=run]').click();
    await single.locator('[data-action=price]').waitFor();assert.equal(bodies.length,3);
    assert.equal(await single.locator('tbody tr').count(),16);
    assert.equal((await get()).lookups.length,result.lookups.length);
    await single.locator('[data-action=close]').click();
    assert.equal((await get()).unchanged,true);assert.equal(state.downloads.length,0);
    console.log('passed synthetic consent, crop, guarded OCR, catalog, standard, tax and summary',width);
  }catch(e){
    console.error('synthetic diagnostics',await p.evaluate(()=>({state:document.querySelector('#snote-batch-check output')?.innerText.slice(0,110),
      reads:window.syntheticAudit?.reads,queries:window.syntheticAudit?.lookups.length})),f.errors);
    throw e;
  }finally{await f.finish();}
}
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  try{await check(b,1440);await check(b,390);}finally{await b.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
