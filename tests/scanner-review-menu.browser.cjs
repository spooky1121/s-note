'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {setup,backend}=require('./accountant-scanner-v2247.browser.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  for(const width of [390,1440]){
 const state=backend(),rpc=state.rpc,model=require('../assets/dealer-scheduler-store.js').model;
 state.rpc=async(label,input)=>{
  if(input.name!=='snote_schedule_list_v3')return rpc(label,input);
  const result=await rpc(label,{...input,name:'snote_schedule_list_v2'});if(result.error)return result;
  const data=result.data;data.schemaVersion=3;data.instanceState={pending:false,rangeStart:data.rangeStart,rangeEnd:data.rangeEnd};data.businessOverlays=[];
  for(const key of['events','todayEvents','upcomingEvents','overdueEvents'])data[key]=data[key].map(event=>({...event,extended:model.defaultExtended()}));return result;
 };
   const f=await setup(browser,width,undefined,state),p=f.page;
   try{
    await p.route('**/api/scanner-review',route=>route.fulfill({status:200,json:{ok:true,companyId:route.request().postDataJSON().companyId,result:[]}}));
    assert.equal(await p.locator('#mobile-drawer-nav [data-page=acctScanner]').count(),0);
    assert.equal(await p.locator('#desktop-nav [data-page=acctScanner]').count(),width===390?0:1);
    assert.equal(await p.evaluate(()=>snotePageAllowed('acctScanner')),width===1440);
    if(width===390){
     await p.evaluate(()=>navigate('acctScanner'));
     assert.equal(await p.locator('#snote-scanner').count(),0);
     await p.setViewportSize({width:1440,height:900});
     await p.locator('#desktop-nav [data-page=acctScanner]').waitFor({state:'attached',timeout:5000});
    }else{
     await p.evaluate(()=>navigate('acctScanner'));
     await p.locator('#snote-scanner .sr-entry button').click({timeout:8000});
     await p.locator('.sr-dialog input[type=file]').waitFor({state:'attached',timeout:5000});
     await p.locator('.sr-dialog header button').click();
    }
    console.log('OK',width);
   }finally{await f.context.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1;});
