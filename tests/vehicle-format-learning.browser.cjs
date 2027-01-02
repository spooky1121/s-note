'use strict';
// Native file input + app + local Postgres migration. Documents, local OCR
// and Vision replies are synthetic. No production service is contacted.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const {setup:screen}=require('./registration-wizard.browser.cjs');
const {setup,hashKey}=require('./vehicle-format-learning.sql.cjs');
const {attach}=require('./registration-synthetic.cjs');
const snapshot=require('../assets/vehicle-catalog.json');
const source=fs.readFileSync(require.resolve('../assets/purchase-document.js'),'utf8');
async function run(width,scope){
  const f=await screen(width),p=f.page,el=id=>p.locator('#'+id);
  const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'snote-format-ui-'));
  const calls=[],responses=[];
  const saved=[];
  let model,format='003';
  try{
    await p.exposeFunction('formatDb',async args=>{
      calls.push(args);
      const data=await scope.compare(args);
      responses.push(data);
      return data;
    });
    await p.evaluate(source=>{
      window.Tesseract={createWorker:async()=>{
        let vin=false;
        return {setParameters:async opts=>{vin=!!opts.tessedit_char_whitelist;},
          recognize:async()=>({data:{text:vin?'KMHTEST12RA'+(123450+window.__formatIndex):'872가'+(6000+window.__formatIndex),confidence:99}}),
          terminate:async()=>{}};
      }};
      const client=__encarFixtureState.client,other=client.rpc.bind(client);
      client.rpc=async(name,args)=>{
        if(name==='snote_vehicle_format_compare')return {data:await formatDb(args),error:null};
        if(name==='snote_vehicle_price_lookup')return {data:null,error:{code:'PGRST202'}};
        return other(name,args);
      };
      SnotePurchaseDocument.stop();
      document.getElementById('purchase-doc').remove();
      document.getElementById('purchase-doc-facts').remove();
      new Function('location',source)({origin:'https://s-note.kr'});
      SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);
    },source);
    await p.route('**/api/ocr',route=>route.fulfill({json:{ok:true,engine:'google-vision',
      fields:{model,registrationFormat:format,year:'2025'}}}));
    await attach(p,'upright',undefined,true);
    const sample=path.join(scratch,'sample.png');
    fs.writeFileSync(sample,Buffer.from(await p.evaluate(async()=>Array.from(new Uint8Array(await syntheticDocument.arrayBuffer())))));
    async function scan(index,title,n,group){
      if(calls.length)await p.locator('#purchase-doc [data-doc=remove]').click();
      await p.evaluate(i=>{window.__formatIndex=i;},index);
      model=title;
      const before=calls.length;
      const [picker]=await Promise.all([p.waitForEvent('filechooser'),p.locator('#purchase-doc [data-doc=pick]').click()]);
      await picker.setFiles(sample);
      await p.waitForFunction(()=>['done','error'].includes(document.querySelector('#purchase-doc [role=status]').dataset.state));
      const message=await p.locator('#purchase-doc [role=status]').textContent();
      assert.equal(calls.length,before+1,message);
      const q=calls.at(-1);
      assert.equal(q.p_expected_company_id,scope.constants.COMPANY);
      assert.equal(q.p_format,format);
      assert.equal(q.p_vin_key,hashKey(scope.constants.COMPANY,'KMHTEST12RA'+(123450+index)));
      assert.equal(q.p_plate_key,hashKey(scope.constants.COMPANY,'872가'+(6000+index)));
      assert(!/KMHTEST|872가/.test(JSON.stringify(q)));
      assert.equal(responses.at(-1).sampleCount,n,message);
      assert.equal(await el('purchase-doc-model').inputValue(),title);
      assert.equal(await el('new-group').inputValue(),group,message);
      assert.equal(await p.evaluate(()=>!!zcAutoRegPendingFile),false);
      return message;
    }
    const a='모델 Y',b='5시리즈',makers={[a]:'테슬라',[b]:'BMW'};
    // Save the vehicle, then confirm it through the app and the database rule.
    async function confirm(index,group,evidence={reviewed:true}){
      const car={id:'synthetic-'+index,make:makers[group],group,registrationFormat:format,vin:'KMHTEST12RA'+(123450+index),plate:'872가'+(6000+index)};
      if(!saved.some(c=>c.id===car.id)){saved.push(car);await scope.putCars(saved);}
      const before=calls.length,done=await p.evaluate(car=>SnoteRegistrationCatalog.confirmFormat(car,snoteVehicleTaxonomyBridge.context()),{...car,registrationEvidence:evidence});
      if(evidence.reviewed!==true||evidence.assisted){assert.equal(done,false);assert.equal(calls.length,before,'An unreviewed or suggested car is never sent');return;}
      assert.equal(done,true);assert.equal(calls.length,before+1);assert.equal(calls.at(-1).p_car_id,car.id);
    }
    await scan(1,'Model Y',1,a);
    await scan(1,'Tesla Model Y',1,a);
    assert.equal(responses.at(-1).recorded,false);
    await scan(2,'BMW 520d',2,b);
    await scan(3,'BMW 530i',3,b);
    await scan(4,'Model Y',4,a);
    await scan(6,'',4,'');
    assert.equal(responses.at(-1).familyCode,null);
    await scan(5,'Model Y Long Range',5,a);
    assert.equal(responses.at(-1).familyCode,'087/004');
    // Several lines share a short number. It selects nothing by itself, not
    // even when the original of all five vehicles was confirmed.
    const ambiguous=async()=>{
      assert.match(await scan(6,'',5,''),/짧은 숫자 형식은 차명과 제조사를 먼저 대조하세요/);
      assert.equal(calls.at(-1).p_family_code,null);
      assert.equal(responses.at(-1).familyCode,'087/004');
    };
    await ambiguous();
    for(const [i,group] of [a,b,b,a,a].entries())await confirm(i+1,group);
    await ambiguous();
    assert.equal(responses.at(-1).confirmedCount,5);
    await scan(7,'Model Y',6,a);
    assert.match(await scan(8,'BMW 520d',7,''),/자동 선택을 보류/);
    assert.equal(responses.at(-1).topCount,4);
    // A distinctive code may fill a missing name, but only from five vehicles
    // whose originals were confirmed. Other cars, the same 3:2 split.
    format='SYN-101';
    await scan(11,'Model Y',1,a);
    await scan(12,'BMW 520d',2,b);
    await scan(13,'BMW 530i',3,b);
    await scan(14,'Model Y',4,a);
    await scan(16,'',4,'');
    await scan(15,'Model Y Long Range',5,a);
    await scan(16,'',5,'');
    assert.equal(responses.at(-1).familyCode,'087/004');
    assert.equal(responses.at(-1).confirmedCount,0,'Five readings nobody confirmed fill nothing');
    await confirm(11,a,{reviewed:false});await confirm(11,a,{reviewed:true,assisted:true});
    for(const [i,group] of [a,b,b,a].entries())await confirm(11+i,group);
    await scan(16,'',5,'');
    assert.equal(responses.at(-1).confirmedCount,4);
    await confirm(15,a);
    assert.match(await scan(16,'',5,a),/누적 형식 대조/);
    assert.equal(responses.at(-1).confirmedCount,5);
    assert.equal(calls.at(-1).p_family_code,null);
    assert.equal(await el('new-grade').inputValue(),'');
    assert.equal(await p.evaluate(()=>SnotePurchaseDocument.independent({make:'테슬라',group:'모델 Y'})),false);
    // The learned answer did not become a vote for itself.
    await scan(16,'',5,a);
    assert.deepEqual([responses.at(-1).recorded,responses.at(-1).topCount],[false,3]);
    await scan(17,'Model Y',6,a);
    assert.match(await scan(18,'BMW 520d',7,''),/자동 선택을 보류/);
    assert.equal(responses.at(-1).topCount,4);
    // Without the unconfirmed votes the majority is gone, so nothing is filled.
    await scan(19,'',7,'');
    // Even five of five readings wait while only four originals are confirmed.
    format='SYN-202';
    for(let i=1;i<=5;i++)await scan(20+i,'Model Y',i,a);
    for(let i=1;i<=4;i++)await confirm(20+i,a);
    await scan(26,'',5,'');
    assert.deepEqual([responses.at(-1).topCount,responses.at(-1).confirmedCount],[5,4]);
    await confirm(25,a);
    assert.match(await scan(26,'',5,a),/누적 형식 대조/);
    assert.equal(f.errors.length,0);
    console.log('PASS file picker / sample 1–5 / same vehicle / 3:2 / short number unselected / confirmed code / no feedback / conflict',width);
  }finally{
    fs.rmSync(scratch,{recursive:true,force:true});
    await finish(f);
  }
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
  setBrowser(browser);
  const records=snapshot.records.filter(r=>['087/004','012/003'].includes(r.manufacturer_code+'/'+r.model_group_code));
  try{
    for(const width of [1440,390]){
      const scope=await setup({records,version:snapshot.catalogVersion});
      try{await run(width,scope);}finally{await scope.db.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,700));process.exitCode=1;});
