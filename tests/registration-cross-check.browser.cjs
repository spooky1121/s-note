'use strict';
// Exercise the real purchase controls with an isolated dealer and fictitious records.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
async function draftFromPhoto(p){
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'draft-'));
 try{
  await require('./registration-synthetic.cjs').attach(p,'upright',null,true);
  const sample=path.join(dir,'synthetic.png');
  fs.writeFileSync(sample,Buffer.from(await p.evaluate(async()=>Array.from(new Uint8Array(await syntheticDocument.arrayBuffer())))));
  await p.evaluate(source=>{
   SnotePurchaseDocument.stop();
   for(const id of ['purchase-doc','purchase-doc-facts'])document.getElementById(id).remove();
   for(const id of ['new-vin','new-plate','new-registration-format','new-make','new-group'])document.getElementById(id).value='';
   const vin='WDDTEST12RA100000',plate='998가1230',model='Mercedes-Benz E 300',registrationFormat='213 048';
   cars.push({id:'test-record',ownerId:currentUser.username,vin,plate,registrationFormat,registrationEvidence:{reviewed:true,name:model,format:registrationFormat}});
   // Stub only the OCR boundary. Neither this suggestion nor a failed
   // independent verification may queue the selected image or cast a vote.
   const scan={purchase:async file=>({blob:file,hasSpecs:false,
     identifiers:async()=>({plate,vinFragments:[vin.slice(0,5)+vin.slice(6),vin.slice(0,6)+vin.slice(8)]}),
     verify:async()=>{window.crossVerified=true;return 'unknown';}}),masked:()=>true};
   const read=async()=>({model,registrationFormat});
   window.crossVotes=0;
   const ctx=snoteVehicleTaxonomyBridge.context();
   window.snoteVehicleTaxonomyBridge={context:()=>ctx,
    format:async(_,args)=>{if(args.p_vin_key||args.p_plate_key)window.crossVotes++;return {sampleCount:0,topCount:0};}};
   new Function('location','SnoteRegistrationCrop','snote334RecognizeVisionFields',source)({origin:'https://s-note.kr'},scan,read);
   SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);
  },fs.readFileSync(require.resolve('../assets/purchase-document.js'),'utf8'));
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.locator('#purchase-doc [data-doc=pick]').click()]);
  await chooser.setFiles(sample);
  await p.waitForFunction(()=>['error','done'].includes(document.querySelector('#purchase-doc [role=status]').dataset.state));
  assert.match(await p.locator('#purchase-doc [role=status]').textContent(),/차대번호 보완/);
  assert.equal(await p.locator('#new-vin').inputValue(),'WDDTEST12RA100000');
  await p.locator('#purchase-doc [data-doc=attach]').click();
  assert.deepEqual(await p.evaluate(()=>[window.crossVerified,!!zcAutoRegPendingFile,window.crossVotes,SnotePurchaseDocument.independent({})]),[true,false,0,false]);
  await p.locator('#new-registration-format').fill('213045');
  assert.equal(await p.locator('#new-vin').inputValue(),'');
  assert.equal(await p.locator('#new-registration-format').inputValue(),'213045');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
async function run(width){
 const f=await W.setup(width),p=f.page;
 try{
  const result=await p.evaluate(async()=>{
   const by=id=>document.getElementById(id),model=by('purchase-doc-model'),
     vin=by('new-vin'),format=by('new-registration-format'),facts=by('purchase-doc-facts');
   const match=facts.querySelector('button'),status=document.querySelector('#purchase-doc [role=status]');
   const rows=Array.from({length:5},(_,i)=>({
    id:'example-'+i,ownerId:currentUser.username,vin:'WDDTEST12RA10000'+i,plate:'998가123'+i,
    registrationFormat:'213 048',registrationEvidence:{reviewed:true,name:'Mercedes-Benz E 300',format:'213 048'}
   }));
   const exercise=async()=>{
    await match.onclick();
    return [model.value,format.value,vin.value,by('new-make').value,by('new-group').value];
   };
   const other={...rows[4],ownerId:'other'};
   cars.push(...rows.slice(0,4),other);
   const original=cars.length;
   const save=window.snoteVehicleTaxonomyBridge;
   const calls=[];
   window.snoteVehicleTaxonomyBridge={...save,
    format:async(_,args)=>{calls.push(args);return {sampleCount:0,topCount:0};}};
   try{
    facts.open=true;
    vin.value='WDDTEST19RA654321';format.value='213048';
    const hidden=await exercise();
    cars.pop();cars.push(rows[4]);
    const restored=await exercise(),hint=status.textContent;
    const gated=SnotePurchaseDocument.facts()===null&&SnotePurchaseDocument.validate()?.field===by('purchase-doc-reviewed');
    by('purchase-doc-reviewed').click();
    const assisted=gated&&SnotePurchaseDocument.facts()?.assisted;
    format.value='213049';format.dispatchEvent(new Event('input',{bubbles:true}));
    const afterEdit=[format.value,model.value,by('new-group').value];
    model.value='벤츠 E300';format.value='';
    const reversed=await exercise();
    model.value='벤츠 E350';format.value='002';vin.value=rows[1].vin;
    const different=await exercise(),blocked=status.dataset.state;
    model.value='';format.value='';
    const exact=await exercise();
    const noWrites=calls.every(row=>!row.p_vin_key&&!row.p_plate_key)&&cars.length===original;
    return {hidden,restored,hint,assisted,afterEdit,reversed,different,blocked,exact,noWrites};
   }finally{window.snoteVehicleTaxonomyBridge=save;cars.splice(original-5,5);}
  });
  assert.equal(result.hidden[0],'');
  assert.deepEqual(result.restored,['Mercedes-Benz E 300','213048','WDDTEST19RA654321','벤츠','E-클래스']);
  assert.match(result.hint,/5대 일치/);
  assert.equal(result.assisted,true);
  assert.deepEqual(result.afterEdit,['213049','','']);
  assert.deepEqual(result.reversed.slice(0,3),['벤츠 E300','213 048','WDDTEST19RA654321']);
  assert.deepEqual(result.different.slice(0,2),['벤츠 E350','002']);
  assert.equal(result.blocked,'error');
  assert.deepEqual(result.exact.slice(0,2),['Mercedes-Benz E 300','213 048']);
  assert(result.noWrites);
  await draftFromPhoto(p);
  console.log('PASS registration cross-check',width);
 }finally{await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
   args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);
 try{for(const w of [1440,390])await run(w);}finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,800));process.exitCode=1;});
