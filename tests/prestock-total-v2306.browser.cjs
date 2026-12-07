'use strict';
// Real dialog, financial snapshot and update bridge; all server data is synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const{chromium}=require('./encar/node_modules/playwright');
const{fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const{setup:setupCompany}=require('./company-purchase.browser.cjs');
const{hydrateFinance}=require('./finance-ledger-fixture.cjs');
const OUT=process.env.PRESTOCK_TOTAL_ARTIFACT_DIR||'/workspace/work/vehicle-year-v2306/prestock-total';
fs.mkdirSync(OUT,{recursive:true});
const saved={total:8500000,bank:'가상 은행',account:'SYNTHETIC-ACCOUNT-A',holder:'가상 상사 A',preserveExtra:{nested:true}};
const settings=[['검증 금융',10000000,3.7],['별도 금융',3300000,null],{_snote203_meta:{prestock:saved,other:{preserve:['untouched',7]}},otherRowKey:'preserved'},{opaqueRow:{unchanged:true}}];
const ledger=[{id:'ps-total-test',date:'2026-11-01',model:'합성 지급 차량',plate:'71가1000',amount:1000000,repaid:false,extra:{keep:true}}];
async function reload(f){f.answerConfirm(true,/서버에 저장된 데이터로 다시 불러올까요/);await f.page.evaluate(()=>zc86Cloud.reload());}
async function boot(width=1440){
 const f=await fixture(width),p=f.page;await setupCompany(p);
 await p.evaluate(()=>{const S=__encarFixtureState;S.members.find(row=>row.user_id===S.user.id).role='accountant';currentUser={...currentUser,role:'accountant'};buildMenus();});
 await hydrateFinance(f,[],settings,ledger);
 await p.evaluate(()=>{closeDashboardGate();navigate('prestock');});await p.locator('#ps-bank-account').waitFor();await p.waitForFunction(()=>window.SnoteRouteTransition?.pending()!==true);
 await p.evaluate(()=>{
  const S=__encarFixtureState,originalRpc=S.client.rpc.bind(S.client);
  window.__totalTest={mode:'ok',calls:[],held:[],waiting:false,resolved:0,detached:[],initial:structuredClone(__financeScope.rows.find(row=>row.dataset==='finance_limits').payload)};
  S.client.rpc=async(name,args)=>{
   if(name!=='snote_prestock_total_update')return originalRpc(name,args);
   const q=__totalTest,row=__financeScope.rows.find(row=>row.company_id===args.p_company&&row.dataset==='finance_limits'&&row.owner_id==='00000000-0000-0000-0000-000000000000');
   q.calls.push(structuredClone(args));
   if(!row||args.p_expected!==row.revision)return{data:null,error:{code:'40001',message:'PRESTOCK_TOTAL_CONFLICT'}};
   if(q.mode==='hold'){q.waiting=true;await new Promise(resolve=>q.held.push(resolve));q.waiting=false;}
   if(q.mode==='fail')return{data:null,error:{code:'SYNTHETIC_WRITE_FAILED',message:'SYNTHETIC_WRITE_FAILED'}};
   const payload=structuredClone(row.payload);payload.find(item=>item?._snote203_meta)._snote203_meta.prestock.total=args.p_total;
   if(JSON.stringify(payload)!==JSON.stringify(row.payload)){row.payload=payload;row.revision++;}
   if(args.p_company!==S.company.id)q.detached.push(structuredClone(args));q.resolved++;
   if(q.mode==='lost')return{data:null,error:{code:'SYNTHETIC_RESPONSE_LOST',message:'SYNTHETIC_RESPONSE_LOST_AFTER_COMMIT'}};
   return{data:{ok:true,companyId:row.company_id,revision:row.revision,payload:structuredClone(row.payload)},error:null};
  };
 });
 return f;
}
async function open(p){await p.locator('#ps-bank-account').click();await p.locator('#snote-prestock-account[open]').waitFor();}
async function close(p){await p.getByRole('button',{name:'연결 계좌 닫기',exact:true}).click();}
async function amount(p,value){await p.locator('#ps-bank-total-input').fill(value);await p.locator('#ps-bank-total-save').click();}
async function status(p,tone){await p.waitForFunction(tone=>document.getElementById('ps-bank-total-status')?.dataset.tone===tone,tone);}
async function expectCards(p,total){assert.equal(await p.locator('#ps-bank-account').innerText(),total.toLocaleString('ko-KR')+'원');assert.equal(await p.locator('#ps-balance').innerText(),(total-1000000).toLocaleString('ko-KR')+'원');}
async function preserved(p,total){
 const state=await p.evaluate(()=>({row:__financeScope.rows.find(row=>row.dataset==='finance_limits').payload,initial:__totalTest.initial,ledger:__financeScope.rows.find(row=>row.dataset==='prestock').payload,genericWrites:__financeScope.writes.length,config:snote203PrestockConfig()}));
 state.initial.find(row=>row?._snote203_meta)._snote203_meta.prestock.total=total;
 assert.deepEqual(state.row,state.initial,'Only the bank total changes; lender tuples, account fields, opaque rows and unrelated metadata survive');
 assert.deepEqual(state.ledger,ledger,'Changing the account total leaves the prestock ledger untouched');
 assert.equal(state.genericWrites,0,'Accountants never gain generic finance_limits write authority');
 assert.deepEqual(state.config,{total,bank:saved.bank,account:saved.account,holder:saved.holder});
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);
 try{
  for(const width of[1440,390]){
   const f=await boot(width),p=f.page;
   try{
    assert.equal(await p.evaluate(()=>snotePrestockSettingsBridge.canWriteTotal()),true);
    assert.equal(await p.evaluate(()=>snote203WriteMeta({prestock:{total:1}})),false,'The generic settings writer remains admin-only');
    await open(p);assert.equal(await p.locator('#ps-bank-total-input').isDisabled(),false);assert.equal(await p.locator('#ps-bank-total-input').inputValue(),'8,500,000');
    assert.deepEqual(await p.locator('#snote-prestock-account [data-bank]').allTextContents(),[saved.bank,saved.account,saved.holder]);
    const beforeSame=await p.evaluate(()=>__financeScope.rows.find(row=>row.dataset==='finance_limits').revision);
    await p.locator('#ps-bank-total-save').click();await status(p,'success');assert.equal(await p.evaluate(()=>__financeScope.rows.find(row=>row.dataset==='finance_limits').revision),beforeSame,'Saving the confirmed total does not create a revision');await preserved(p,8500000);
    await p.evaluate(()=>__totalTest.mode='hold');await amount(p,'9000000');await p.waitForFunction(()=>__totalTest.waiting);
    assert.equal(await p.locator('#snote-prestock-account').evaluate(dialog=>dialog.open),true);assert.equal(await p.locator('#ps-bank-total-input').isDisabled(),true);assert.equal(await p.locator('#ps-bank-total-save').isDisabled(),true);
    await expectCards(p,8500000);await preserved(p,8500000);
    await p.evaluate(()=>{__totalTest.mode='ok';__totalTest.held.shift()();});await status(p,'success');await expectCards(p,9000000);await preserved(p,9000000);
    assert.equal(await p.locator('#snote-prestock-account').evaluate(dialog=>dialog.open),true);assert.equal(await p.locator('#ps-bank-total-input').inputValue(),'9,000,000');
    await close(p);await reload(f);await p.evaluate(()=>{closeDashboardGate();navigate('prestock');});await p.waitForFunction(()=>window.SnoteRouteTransition?.pending()!==true);await open(p);assert.equal(await p.locator('#ps-bank-total-input').inputValue(),'9,000,000');
    await p.evaluate(()=>__totalTest.mode='fail');await amount(p,'9100000');await status(p,'error');assert.equal(await p.locator('#ps-bank-total-input').inputValue(),'9,100,000');await expectCards(p,9000000);await preserved(p,9000000);
    await p.evaluate(()=>__totalTest.mode='ok');await p.locator('#ps-bank-total-save').click();await status(p,'success');await expectCards(p,9100000);await preserved(p,9100000);
    await p.evaluate(()=>__totalTest.mode='lost');await amount(p,'9200000');await status(p,'success');await expectCards(p,9200000);await preserved(p,9200000);await p.evaluate(()=>__totalTest.mode='ok');
    const calls=await p.evaluate(()=>__totalTest.calls.length);
    for(const value of['','-1','1.5','99999999999999']){await amount(p,value);assert.equal(await p.locator('#ps-bank-total-input').getAttribute('aria-invalid'),'true');assert.equal(await p.evaluate(()=>__totalTest.calls.length),calls);await expectCards(p,9200000);}
    if(width===1440){
     await amount(p,'9999999999999');await status(p,'success');assert.equal(await p.locator('#ps-bank-total-input').inputValue(),'9,999,999,999,999');await preserved(p,9999999999999);
     await amount(p,'0');await status(p,'success');await expectCards(p,0);await preserved(p,0);
    }
    const box=await p.locator('#snote-prestock-account').boundingBox();assert(box.x>=0&&box.x+box.width<=width+1,'Bank-total modal fits the viewport');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await p.screenshot({path:path.join(OUT,'prestock-total-'+width+'.png')});await close(p);
    const blocked=await p.evaluate(async()=>{const S=__encarFixtureState,member=S.members.find(row=>row.user_id===S.user.id),oldRole=member.role;member.role='dealer';currentUser.role='dealer';const count=__totalTest.calls.length,allowed=snotePrestockSettingsBridge.canWriteTotal();let refused=false;try{refused=(await snotePrestockSettingsBridge.updateTotal(1))?.saved!==true;}catch{refused=true;}snoteOpenPrestockAccount();const result={allowed,refused,called:__totalTest.calls.length-count,open:document.getElementById('snote-prestock-account').open};member.role=oldRole;currentUser.role=oldRole;return result;});
    assert.deepEqual(blocked,{allowed:false,refused:true,called:0,open:false});
    await finish(f);console.log('PASS '+width+'px accountant bank total: held ACK/no optimistic changes, failure/retry/reload, input limits, preserved settings/ledger, dealer/generic-write fences');
   }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png'),fullPage:true}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
  }
  {
   const f=await boot(),p=f.page;
   try{
    await open(p);await p.evaluate(()=>__totalTest.mode='hold');await amount(p,'9200000');await p.waitForFunction(()=>__totalTest.waiting);
    await p.evaluate(()=>{
     const S=__encarFixtureState,id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',nil='00000000-0000-0000-0000-000000000000';
     S.company={id,name:'가상 상사 B'};S.members=[{user_id:S.user.id,company_id:id,role:'accountant',active:true,display_name:'가상 B 경리'}];
     const payload=[['가상 B 금융',9000000,2],{_snote203_meta:{prestock:{total:27000000,bank:'가상 B 은행',account:'SYNTHETIC-B',holder:'가상 상사 B'}}}];
     __financeScope.rows=[{company_id:id,dataset:'finance_limits',owner_id:nil,payload,revision:2},{company_id:id,dataset:'finance',owner_id:nil,payload:[],revision:2},{company_id:id,dataset:'prestock',owner_id:nil,payload:[],revision:2}];
     __companyMock.data={companyId:id,datasets:[],owners:[]};__totalTest.nextInitial=JSON.stringify(payload);
    });
    await reload(f);await p.evaluate(()=>{closeDashboardGate();navigate('prestock');});await p.waitForFunction(()=>window.SnoteRouteTransition?.pending()!==true);
    assert.equal(await p.evaluate(()=>snote203PrestockConfig().total),27000000);
    await p.evaluate(()=>{__totalTest.mode='ok';__totalTest.held.shift()();});await p.waitForFunction(()=>__totalTest.resolved===1);await p.waitForTimeout(100);
    const result=await p.evaluate(()=>({total:snote203PrestockConfig().total,bank:snote203PrestockConfig().bank,same:JSON.stringify(__financeScope.rows.find(row=>row.dataset==='finance_limits').payload)===__totalTest.nextInitial,detached:__totalTest.detached.length,generic:__financeScope.writes.length,legacy:localStorage.getItem(ZC157_FINANCE_KEY)}));
    assert.equal(result.total,27000000);assert.equal(result.bank,'가상 B 은행');assert.equal(result.same,true);assert.equal(result.detached,1);assert.equal(result.generic,0);assert.equal(JSON.parse(result.legacy).find(row=>row?._snote203_meta)._snote203_meta.prestock.total,27000000);
    await finish(f);console.log('PASS an old-company bank-total ACK cannot replace the newly hydrated company settings or cache');
   }catch(error){await p.screenshot({path:path.join(OUT,'failure-company-switch.png'),fullPage:true}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error.message);process.exitCode=1;});
