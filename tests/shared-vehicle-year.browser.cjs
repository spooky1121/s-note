'use strict';
// Real shared drawer and scoped RPC lifecycle with synthetic accounts/data only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const {setup,open,grant,unchanged}=require('./shared-detail-v2166.browser.cjs');
const OWNER='33333333-3333-4333-8333-333333333333',OTHER='44444444-4444-4444-8444-444444444444';
const OUT=process.env.SHARED_YEAR_ARTIFACT_DIR||'/workspace/work/vehicle-year-v2306/shared-browser';
const WIDTHS=(process.env.SHARED_YEAR_WIDTHS||'1440,390').split(',').map(Number),results=[];
fs.mkdirSync(OUT,{recursive:true});
const year=p=>p.locator('#detail-year');
const sourceYear=(p,owner=OWNER)=>p.evaluate(owner=>__sharedDetail.raw[owner+'/encar-car-1'].year,owner);
const lastPatch=p=>p.evaluate(()=>__sharedDetail.calls.filter(call=>call.p_action==='update').at(-1)?.p_patch);
const save=p=>p.evaluate(()=>saveVehicleCosts({closeAfterSave:false}));
async function close(p){await p.evaluate(()=>closeVehicle({discard:true}));await p.locator('#vehicle-overlay').waitFor({state:'hidden'});}
async function basicTab(p){const tab=p.locator('#design-vehicle-tab-basic');if(await tab.isVisible())await tab.click();}
async function show(p,owner=OWNER){await open(p,owner);await basicTab(p);await year(p).waitFor({state:'visible'});}
async function installTextContract(p){await p.evaluate(()=>{
  const original=snoteVehicleShareBridge;window.__sharedYearRpcAttempts=0;
  window.snoteVehicleShareBridge={...original,async rpc(context,args){
    if(args.p_action==='update'){
      window.__sharedYearRpcAttempts++;
      // Existing vehicle_share_v2 accepts text for year; it does not accept
      // the numeric/null shape used by the owner's generic cars dataset.
      if(Object.hasOwn(args.p_patch||{},'year')&&(typeof args.p_patch.year!=='string'||args.p_patch.year.length>200))
        throw Object.assign(Error('INVALID_TEXT'),{code:'22023'});
    }
    return original.rpc(context,args);
  }};
});}
async function scenario(width){
  const f=await setup(width),p=f.page;
  try{
    await installTextContract(p);await show(p);
    assert.equal(await year(p).inputValue(),'2025');
    assert.equal(await year(p).isEditable(),false,'A read-only share cannot edit the vehicle year');
    await year(p).evaluate(el=>{el.value='2024';el.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(await save(p),false);
    assert.equal(await sourceYear(p),2025);
    assert.equal(await p.evaluate(()=>__sharedYearRpcAttempts),0,'Read-only access must not issue an update RPC');
    await close(p);await grant(p,'edit');await show(p);
    assert.equal(await year(p).isEditable(),true);
    assert.equal(await year(p).getAttribute('inputmode'),'numeric');

    // A new year uses the existing source revision/access and stays a string.
    await year(p).fill('2024');
    assert.equal(await p.evaluate(()=>SnoteSharedVehicleDetail.presentation().dirty),true);
    await p.evaluate(()=>{__sharedDetail.holdUpdate=true;window.__sharedYearSave=saveVehicleCosts({closeAfterSave:false});});
    await p.waitForFunction(()=>__sharedDetail.waitingUpdate);
    assert.equal(await sourceYear(p),2025,'Submitting a year is not a server acknowledgement');
    assert.equal(await p.locator('#vehicle-overlay').getAttribute('aria-hidden'),'false');
    const sent=await p.evaluate(()=>__sharedDetail.calls.filter(call=>call.p_action==='update').at(-1));
    assert.equal(sent.p_owner,OWNER);assert.equal(sent.p_car,'encar-car-1');assert.equal(sent.p_expected,7);
    assert.equal(sent.p_patch.year,'2024');assert.equal(typeof sent.p_patch.year,'string');
    assert.equal(sent.p_access.version,2);
    await p.evaluate(()=>{__sharedDetail.holdUpdate=false;__sharedDetail.releaseUpdate();});
    assert.equal(await p.evaluate(()=>__sharedYearSave),true);
    assert.equal(await sourceYear(p),'2024');assert.equal(await year(p).inputValue(),'2024');
    assert.match(await p.locator('#vehicle-meta').textContent(),/2024년식/);
    assert.equal(await p.evaluate(()=>SnoteSharedVehicleDetail.presentation().dirty),false);
    await close(p);await show(p);assert.equal(await year(p).inputValue(),'2024');

    // Exercise the visible drawer action, which delegates to the existing
    // hidden legacy save button rather than requiring a direct function call.
    await year(p).fill('2023');
    const primarySave=p.locator('#design-vehicle-primary[data-action="save"]');
    await primarySave.waitFor({state:'visible'});
    await p.waitForFunction(()=>{const button=document.querySelector('#design-vehicle-primary[data-action="save"]');return button&&!button.disabled;});
    await primarySave.click();await p.locator('#vehicle-overlay').waitFor({state:'hidden'});
    assert.equal(await sourceYear(p),'2023');assert.equal((await lastPatch(p)).year,'2023');
    await show(p);assert.equal(await year(p).inputValue(),'2023');
    assert.match(await p.locator('#vehicle-meta').textContent(),/2023년식/);

    // Saving another field must not rewrite a source's numeric or legacy year.
    await close(p);await grant(p,'edit',OTHER);await show(p,OTHER);
    await p.locator('#detail-memo').fill('연식 숫자 형식 보존');assert.equal(await save(p),true);
    assert.equal(Object.hasOwn(await lastPatch(p),'year'),false);
    assert.equal(await sourceYear(p,OTHER),2025);
    await close(p);await p.evaluate(()=>{__sharedDetail.raw['33333333-3333-4333-8333-333333333333/encar-car-1'].year='2020.05';});
    await show(p);assert.equal(await year(p).inputValue(),'2020.05');
    await p.locator('#detail-memo').fill('기존 연식 표기 보존');assert.equal(await save(p),true);
    assert.equal(Object.hasOwn(await lastPatch(p),'year'),false);
    assert.equal(await sourceYear(p),'2020.05');

    await year(p).fill('2030');assert.equal(await save(p),true);assert.equal((await lastPatch(p)).year,'2030');
    await year(p).fill('');assert.equal(await save(p),true);
    assert.equal((await lastPatch(p)).year,'','Clearing a shared year uses the existing text RPC contract');
    assert.equal(await sourceYear(p),'');
    await close(p);await show(p);assert.equal(await year(p).inputValue(),'');
    assert(!((await p.locator('#vehicle-meta').textContent()).includes('2030년식')));

    const attempts=await p.evaluate(()=>__sharedYearRpcAttempts);
    for(const value of ['1969','2036','202','20e3','2020.5','２０２６','2025x']){
      await year(p).evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
      assert.equal(await save(p),false,'Invalid shared year must fail before the RPC: '+value);
      assert.equal(await p.evaluate(()=>__sharedYearRpcAttempts),attempts);
      assert.equal(await sourceYear(p),'');assert.equal(await year(p).inputValue(),value);
      assert(f.notifications.some(item=>item.tone==='error'&&/연식/.test(item.message)),'Invalid year is explained through the existing error notification');
    }
    for(const value of ['1970','2035']){
      await year(p).fill(value);assert.equal(await save(p),true);assert.equal((await lastPatch(p)).year,value);
      assert.equal(await sourceYear(p),value);
    }

    // Closing with discard preserves the acknowledged source value.
    await year(p).fill('2029');f.answerConfirm(false);
    await p.locator('#vehicle-overlay .detail-close').click();await p.locator('#vehicle-overlay').waitFor({state:'hidden'});
    assert.equal(await sourceYear(p),'2035');await show(p);assert.equal(await year(p).inputValue(),'2035');

    // A response for a submitted year must not discard a newer edit.
    await year(p).fill('2028');
    await p.evaluate(()=>{__sharedDetail.holdUpdate=true;window.__sharedYearSave=saveVehicleCosts({closeAfterSave:false});});
    await p.waitForFunction(()=>__sharedDetail.waitingUpdate);await year(p).fill('2027');
    await p.evaluate(()=>{__sharedDetail.holdUpdate=false;__sharedDetail.releaseUpdate();});
    assert.equal(await p.evaluate(()=>__sharedYearSave),false);
    assert.equal(await sourceYear(p),'2028');assert.equal(await year(p).inputValue(),'2027');
    assert.equal(await p.evaluate(()=>SnoteSharedVehicleDetail.presentation().dirty),true);
    assert.equal(await save(p),true);assert.equal(await sourceYear(p),'2027');
    await close(p);await show(p);assert.match(await p.locator('#vehicle-meta').textContent(),/2027년식/);

    await year(p).scrollIntoViewIfNeeded();
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await p.screenshot({path:path.join(OUT,'shared-year-'+width+'.png')});
    await close(p);await p.evaluate(()=>openVehicle('encar-car-1'));
    await p.locator('#vehicle-overlay.open').waitFor();await basicTab(p);
    assert.equal(await year(p).isEditable(),true,'Closing a shared drawer must restore owner field permissions');
    assert.equal(await year(p).inputValue(),'2026');await close(p);
    await unchanged(p);await finish(f);
    results.push({width,passed:true,cases:['read-only permission','text RPC year with revision/access','ACK/reopen/header','visible primary save click','unchanged number and legacy year omitted','blank deletion','invalid before RPC','1970/2035 bounds','dirty discard','new edit during ACK','owned-cache isolation']});
    console.log('PASS '+width+' shared vehicle year text RPC, permissions, validation, draft lifecycle and owned-cache isolation');
  }catch(error){await p.screenshot({path:path.join(OUT,'failure-'+width+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function main(){
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);
  try{for(const width of WIDTHS)await scenario(width);}
  finally{await browser.close();fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({syntheticOnly:true,productionReads:0,productionWrites:0,results},null,2)+'\n');}
}
if(require.main===module)main().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
