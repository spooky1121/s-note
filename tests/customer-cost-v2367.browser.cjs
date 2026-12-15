'use strict';
// Only local fixtures. Exercise customer trash through the real scoped bridge.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser}=require('./encar/browser-smoke.cjs');
const {setup,clickConfirm,confirm,clearNotices,finish,setTestBrowser}=require('./customer-trash.browser.cjs');

async function sales(width){
 const f=await setup(width),p=f.page;
 p.setDefaultTimeout(6000);
 try{
  assert.equal(await p.locator('#alt-title,#alt-copy').evaluateAll(nodes=>nodes.every(n=>!n.textContent&&!n.offsetHeight)),true);
  await p.evaluate(()=>{
   const t=__recycle,client=__encarFixtureState.client,original=client.rpc.bind(client);
   const saved=structuredClone(t.rows.get(t.carId));
   client.rpc=async(name,args)=>{
    if(name==='snote_recycle_list'&&args.p_query==='없음')return{data:{items:[],total:0},error:null};
    const result=await original(name,args);
    if(name==='snote_recycle_restore'&&result.data?.ok){
     result.data.id=args.p_entry;
     t.entries=[];t.rows.set(t.carId,saved);
    }
    return result;
   };
  });
  const toggle=p.locator('.snote-sales-trash-toggle'),row=p.locator('.sales-trash-row');
  await clickConfirm(f);await confirm(p);
  await p.waitForFunction(()=>__recycle.entries.length===1&&!document.querySelector('[data-customer-delete]'));
  await clearNotices(p);await toggle.click();await row.waitFor();
  assert.match(await row.innerText(),/합성 삭제 고객/);
  assert.equal(await p.locator('#snote-customer-empty').isVisible(),false);
  assert.equal(f.rpcRequests.at(-1).args.p_kind,'customer');
  await p.locator('.sales-trash-search input').fill('없음');
  await p.keyboard.press('Escape');
  await p.locator('.sales-trash-panel .empty').filter({hasText:'검색 결과가 없습니다'}).waitFor();
  await toggle.click();await toggle.click();await row.waitFor();
  const restore=row.locator('.sales-trash-restore');
  await restore.click();await confirm(p,false);await row.waitFor();
  assert.equal(f.rpcRequests.filter(x=>x.name==='snote_recycle_restore').length,0);
  await restore.click();await confirm(p);
  await p.locator('[data-customer-delete]').waitFor();
  assert.equal(await p.locator('#snote-sales-customers-title').innerText(),'판매 고객');
  assert.equal(f.rpcRequests.filter(x=>x.name==='snote_recycle_restore').length,1);
  await clearNotices(p);await toggle.click();
  await p.locator('.sales-trash-panel .empty').filter({hasText:'비어 있습니다'}).waitFor();
  await finish(f);
 }catch(e){console.error(await p.locator('.snote-customer-column-sales').innerText().catch(()=>''));await f.context.close();throw e;}
}
async function costs(width){
 const f=await fixture(width,null,{paymentAccountsRegistered:true}),p=f.page;
 try{
  await p.locator('#design-vehicle-tab-money').click();
  await p.locator('#detail-inventory-loan').waitFor();
  await p.locator('#detail-inventory-loan').fill('9000000');
  const hint=p.locator('#detail-interest-help');
  await hint.waitFor({timeout:3500});
  assert.equal(await hint.innerText(),await p.locator('#detail-inventory-interest').getAttribute('title'));
  assert(await hint.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1));
  assert(await hint.evaluate(e=>e.getBoundingClientRect().bottom<=document.querySelector('#detail-cost-fields input').getBoundingClientRect().top));
  if(width<560)assert(await hint.evaluate(e=>e.getBoundingClientRect().bottom<=document.querySelector('#detail-inventory-lender').getBoundingClientRect().top));
  await p.locator('#detail-inventory-loan').fill('0');
  await hint.waitFor({state:'hidden',timeout:2000});
  const prices=await p.evaluate(async()=>{
   const inputs=[...document.querySelectorAll('.vehicle-header-prices .detail-money-input')];
   for(const input of inputs)input.value='1,000,000,000,000';
   window.SnoteDesignVehicle.refresh();
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   return inputs.map(e=>e.scrollWidth-e.clientWidth);
  });
  assert.equal(prices.length,2);
  assert(prices.every(n=>n<=1),'Header prices fit '+width);
  const fields=await p.evaluate(()=>{
   const panel=document.querySelector('#car-cost-section');
   return [...panel.querySelectorAll('input.detail-money-input,select')].filter(e=>e.offsetWidth).map(e=>{
    if(e.tagName==='INPUT')e.value='1,000,000,000,000';
    const r=e.getBoundingClientRect();
    return {x:r.x,y:r.y,w:r.width,h:r.height,font:parseFloat(getComputedStyle(e).fontSize),overflow:e.scrollWidth-e.clientWidth,extra:!!e.closest('.detail-repair')};
   });
  });
  const columns=width>=560?3:2;
  assert(fields.length>=10);
  fields.forEach((v,i)=>{
   assert(v.h>=42&&v.font<=14&&v.x>=0&&v.x+v.w<=width&&v.overflow<=1,JSON.stringify([width,v]));
   if(v.extra)return;
   assert(Math.abs(v.w-fields[0].w)<1);
   assert(Math.abs(v.y-fields[i-i%columns].y)<1);
   assert(Math.abs(v.x-fields[i%columns].x)<1);
  });
 }finally{await f.context.close();}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 setBrowser(browser);setTestBrowser(browser);
 try{
  for(const width of [390,1440]){await sales(width);console.log('sales trash passed',width);}
  for(const width of [320,360,390,560,760]){await costs(width);console.log('cost fields passed',width);}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
