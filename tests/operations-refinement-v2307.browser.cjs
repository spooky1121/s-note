'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser}=require('./encar/browser-smoke.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 setBrowser(browser);
 try{
  for(const width of [1440,390]){
   const f=await fixture(width,null,{paymentAccountsRegistered:true}),p=f.page;
   try{
    await p.locator('#design-vehicle-tab-basic').waitFor();
    const frame=await p.locator('.vehicle-detail-frame').boundingBox();
    assert(width<761?frame.x<2:frame.x>200,'Mobile remains full screen; desktop is a right panel');
    const more=p.getByRole('button',{name:'더보기',exact:true});
    await more.waitFor();assert.equal(await p.locator('#vehicle-header-delete').isVisible(),false);
    await more.click();assert.equal(await p.locator('#vehicle-header-delete').isVisible(),true);
    await more.click();assert.equal(await p.locator('#vehicle-header-delete').isVisible(),false);
    if(width>760){
     await p.evaluate(()=>closeVehicle({discard:true}));
     await p.locator('#vehicle-overlay.open').waitFor({state:'hidden'});
     await p.evaluate(()=>navigate('buy'));
     const presets=p.locator('#snote-inventory-presets');
     await presets.waitFor();await presets.getByRole('button',{name:'내 재고',exact:true}).click();
     assert.equal(await presets.getByRole('button',{name:'내 재고',exact:true}).getAttribute('aria-pressed'),'true');
     const plate=await p.evaluate(()=>cars[0].plate);
     await p.locator('#list-query').fill(plate);
     await p.locator((width>760?'#list-table':'#list-mobile')+' [data-registration-car-id]').first().press('Enter');
     await p.locator('#vehicle-overlay.open').waitFor();
     await p.evaluate(()=>closeVehicle({discard:true}));
     assert.equal(await p.locator('#list-query').inputValue(),plate);
     assert.equal(await presets.getByRole('button',{name:'내 재고',exact:true}).getAttribute('aria-pressed'),'true');
     await p.evaluate(()=>openVehicle(cars[0].id));
    }
    await p.evaluate(()=>openQuotePreview());await p.locator('#quote-overlay.open').waitFor();
    await p.locator('#quote-confirmed-panel summary').click();
    await p.locator('#quote-confirmed-acquisition').fill('0');
    await p.locator('#quote-confirmed-bond').fill('12,345');
    assert.equal(await p.locator('#quote-acquisition').textContent(),'0');
    assert.equal(await p.locator('#quote-bond').textContent(),'12,345');
    assert.equal(await p.locator('#quote-bank-transfer').textContent(),await p.locator('#quote-transfer-subtotal').textContent());
    await p.locator('#quote-confirmed-bond').fill('1.5');
    assert.equal(await p.locator('#quote-confirmed-bond').getAttribute('aria-invalid'),'true');
    await p.locator('#quote-confirmed-bond').fill('');
    assert.equal(await p.locator('#quote-confirmed-bond').getAttribute('aria-invalid'),null);
    if(width>760){
     await p.evaluate(()=>closeQuotePreview());
     await p.evaluate(()=>openQuotePreview());await p.locator('#quote-overlay.open').waitFor();
     assert.equal(await p.locator('#quote-confirmed-acquisition').inputValue(),'');
     assert.equal(await p.locator('#quote-confirmed-panel').getAttribute('open'),null);
    }
    assert.deepEqual(f.errors,[]);
    console.log('PASS '+width+'px detail position, delete disclosure, quote confirmed amounts'+(width>760?', filter/search restoration and quote reset':''));
   }finally{await f.context.close();}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
