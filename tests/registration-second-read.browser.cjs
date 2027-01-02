'use strict';
// The second reading on the real purchase screen. The line reader is replaced
// by fixed answers; the picture, parser reply and vehicles are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
const source=fs.readFileSync(require.resolve('../assets/purchase-document.js'),'utf8');
const TRUE={model:'Model Y Long Range',registrationFormat:'003',vehicleType:'중형 승용',usage:'자가용',origin:'외산',manufacturer:'테슬라',modelYear:'2024',
  firstRegistrationDate:'2024-05-02',engineType:'3D3',fuelType:'전기',seatingCapacity:5,maxPayloadKg:0,displacementCc:null,grossWeightKg:2354,specManagementNumber:'A08-1-00115-0237-1321'};
const PRINT={model:'Model Y Long Range',registrationFormat:'003',specManagementNumber:'A08-1-00115-0237-1321',seatingCapacity:'5 명',grossWeightKg:'2354 kg',fuelType:'전기',
  maxPayloadKg:'0 kg',modelYear:'2024',firstRegistrationDate:'2024년05월02일'};
async function run(width){
 const f=await W.setup(width),p=f.page,dir=fs.mkdtempSync(path.join(os.tmpdir(),'snote-second-')),file=path.join(dir,'page.png');
 let reply;p.setDefaultTimeout(20000);
 try{
  // Large enough to be sent without resizing, with print in every row.
  const size={width:1300,height:1900};
  fs.writeFileSync(file,Buffer.from(await p.evaluate(async({width,height})=>{
    const c=document.createElement('canvas');c.width=width;c.height=height;const g=c.getContext('2d');
    g.fillStyle='white';g.fillRect(0,0,width,height);g.fillStyle='black';g.font='30px sans-serif';
    for(let y=200;y<1100;y+=64)g.fillText('0000 kg',70,y+4);
    return Array.from(new Uint8Array(await (await new Promise(r=>c.toBlob(r))).arrayBuffer()));
  },size)));
  await p.route('**/api/ocr',route=>route.fulfill({json:reply}));
  await p.evaluate(source=>{
    SnotePurchaseDocument.stop();for(const id of ['purchase-doc','purchase-doc-facts'])document.getElementById(id).remove();
    const crop={...SnoteRegistrationCrop,masked:()=>true,purchase:async file=>({blob:file,hasSpecs:true,layout:'legacy',identifiers:async()=>({plate:'871가0348',vin:'5YJYGDEE0RF123451',directVin:true,...window.__ids})})};
    // Each cell lies at its own height. Answer by where the picture was cut.
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...at){if(at.length===8)window.__cellTop=at[1];return draw.call(this,image,...at);};
    window.SnoteLocalLine={read:async()=>{window.__reads=(window.__reads||0)+1;const key=Object.keys(__tops).find(k=>Math.abs(__tops[k]-__cellTop)<30),text=key&&__answers[key];
      return text?{text,confidence:.99,minConfidence:.99,scores:[...text].map(()=>.99)}:null;}};
    new Function('location','SnoteRegistrationCrop',source)({origin:'https://s-note.kr'},crop);
  },source);
  const tax=k=>p.locator('#purchase-doc-tax-'+k),checked=p.locator('#purchase-doc-reviewed'),status=p.locator('#purchase-doc [role=status]');
  const message=()=>p.evaluate(()=>SnotePurchaseDocument.validate()?.message||'');
  let serial=0;
  async function scan({evidence={},answers={},positions=true,reader=true,ids,retake=false}={}){
    // Every scan is another car unless the test photographs one again.
    serial++;ids??={plate:'87'+serial%10+'나'+(1000+serial),vin:'5YJYGDEE0RF2'+(10000+serial)};
    const taxEvidence={...TRUE,...evidence},cells={},blanks={},tops={};let y=170;
    for(const key of Object.keys(PRINT)){tops[key]=y;(taxEvidence[key]==null?blanks:cells)[key]=[60,y,820,44];y+=64;}
    for(const key of ['model','registrationFormat','modelYear','firstRegistrationDate'])delete blanks[key];
    reply={ok:true,engine:'google-vision',fields:{model:taxEvidence.model,registrationFormat:taxEvidence.registrationFormat},taxEvidence,...(positions?{cellCheck:{...size,cells,blanks}}:{})};
    await p.evaluate(({tops,answers,reader,ids,retake})=>{
      document.activeElement?.blur();if(!retake)SnotePurchaseDocument.stop();window.__ids=ids;window.__line??=window.SnoteLocalLine;window.SnoteLocalLine=reader?__line:undefined;
      window.__tops=tops;window.__answers=answers;window.__reads=0;if(retake)return;
      for(const id of ['new-plate','new-vin','new-registration-format','new-manufacture-year-month','new-year'])document.getElementById(id).value='';
      SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);
    },{tops,answers:{...PRINT,...answers},reader,ids,retake});
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.locator('#purchase-doc [data-doc=pick]').click()]);
    await chooser.setFiles(file);
    await p.waitForFunction(()=>['done','error'].includes(document.querySelector('#purchase-doc [role=status]').dataset.state)&&SnotePurchaseDocument.validate()?.message!=='등록증 분석이 끝나면 다음 단계로 진행하세요.');
    return status.textContent();
  }
  // Agreement needs no check, as before.
  let text=await scan();
  assert.doesNotMatch(text,/근거로 확인하지|다시 읽/,text);assert.equal(await message(),'');assert(await p.evaluate(()=>__reads>=8));
  // A believable wrong number is caught although this type was never saved.
  text=await scan({evidence:{seatingCapacity:6}});
  assert.match(text,/기기에서 다시 읽은 값과 다릅니다: 승차정원/);assert.equal(await tax('seatingCapacity').inputValue(),'6','Never replaced');
  assert.match(await message(),/원본과 대조/);assert.equal(await p.evaluate(()=>SnotePurchaseDocument.facts()),null);
  await tax('seatingCapacity').fill('5');await checked.check();assert.equal(await message(),'');
  const saved=await p.evaluate(()=>SnotePurchaseDocument.facts({forSave:true}));
  assert.equal(saved.seatingCapacity,5);assert.equal(saved.reviewed,true,'The corrected reading can teach the next one');assert.equal(saved.assisted,undefined);
  // An unclear second line is not a pass and names only that cell.
  text=await scan({answers:{grossWeightKg:null}});
  assert.match(text,/다른 근거로 확인하지 못했습니다: 총중량\./);assert.match(await message(),/원본과 대조/);
  // An empty cell is read twice, shown and held.
  text=await scan({evidence:{grossWeightKg:null,fuelType:null}});
  assert.equal(await tax('grossWeightKg').inputValue(),'2354');assert.equal(await tax('fuel').inputValue(),'전기');
  assert.match(text,/기기에서 다시 읽어 채운 값입니다: 총중량, 연료/);assert.doesNotMatch(text,/비워 둔 칸: [^.]*총중량/);assert.match(await message(),/원본과 대조/);
  text=await scan({evidence:{grossWeightKg:null},answers:{grossWeightKg:'2354'}});
  assert.equal(await tax('grossWeightKg').inputValue(),'','No unit, no value');assert.match(text,/비워 둔 칸: 총중량/);
  // Without the reader every value needs one look, not a retake or an error.
  text=await scan({reader:false});
  assert.match(text,/다른 근거로 확인하지 못했습니다: 차명, 형식, 제원관리번호, 승차정원, 총중량, 연료\./);
  await checked.check();assert.equal(await message(),'');
  // Three confirmed cars of the type make the reader unnecessary.
  const evidence=await p.evaluate(()=>SnotePurchaseDocument.facts({forSave:true}));
  await p.evaluate(e=>{for(let i=2;i<5;i++)cars.push({id:'known-'+i,ownerId:currentUser.username,plate:'87'+i+'가0348',vin:'5YJYGDEE0RF12345'+i,registrationFormat:'003',registrationEvidence:{...e,reviewed:true}});},evidence);
  text=await scan({reader:false});
  assert.doesNotMatch(text,/근거로 확인하지/);assert.equal(await message(),'');
  text=await scan({reader:false,evidence:{seatingCapacity:7}});
  assert.match(text,/승차정원 판독값은 7인데/);assert.match(await message(),/원본과 대조/);
  await p.evaluate(()=>{cars=cars.filter(c=>!/^known-/.test(c.id));});
  // A server answer without positions keeps the previous behaviour.
  text=await scan({positions:false,reader:false});
  assert.doesNotMatch(text,/근거로 확인하지/);assert.equal(await message(),'');
  await p.evaluate(()=>{document.getElementById('purchase-doc-facts').open=true;});
  // Another photo of the same car. The first one could not confirm the weight.
  const car=n=>({plate:'88'+n+'가0348',vin:'5YJYGDEE0RF12355'+n});
  text=await scan({ids:car(1),answers:{grossWeightKg:null}});assert.match(text,/확인하지 못했습니다: 총중량\./);
  text=await scan({ids:car(1),answers:{model:null,seatingCapacity:null},retake:true});
  assert.doesNotMatch(text,/근거로 확인하지/,text);assert.equal(await message(),'','Each cell was seen by both readers on one of the photos');
  // The same gaps on a different car stay open: nothing crosses over.
  text=await scan({ids:car(2),answers:{model:null,seatingCapacity:null},retake:true});
  assert.match(text,/확인하지 못했습니다: 차명, 승차정원\./);assert.equal(await p.locator('#new-plate').inputValue(),car(2).plate);
  // A cell that is empty on the new photo is not restored from the old one.
  text=await scan({ids:car(1),evidence:{grossWeightKg:null},answers:{grossWeightKg:null},retake:true});
  assert.equal(await tax('grossWeightKg').inputValue(),'');assert.match(text,/비워 둔 칸: 총중량/);
  // Both readers saw 5 before. A later agreed 6 is a contradiction, not news.
  text=await scan({ids:car(1),evidence:{seatingCapacity:6},answers:{seatingCapacity:'6명'},retake:true});
  assert.match(text,/같은 차의 다른 사진과 다르게 읽혔습니다: 승차정원/);assert.match(await message(),/원본과 대조/);
  // Held without positions, without a reader, and when both misread alike.
  for(const mode of [{positions:false,reader:false},{reader:false},{}])for(const [evidence,expected] of [
    [{modelYear:'2018'},/간격이 깁니다/],[{model:'쏠라티(SOLATI'},/차명의 괄호 짝이 맞지 않습니다/],
    [{model:'그랜저(GRANDEUR)',registrationFormat:'DN8N-J35'},/차명과 형식이 서로 다른 차종/]]){
    text=await scan({...mode,evidence,answers:evidence});
    assert.match(text,expected,JSON.stringify([mode,evidence]));assert.match(await message(),/원본과 대조/);
    assert.equal(await p.evaluate(()=>SnotePurchaseDocument.facts()),null);
    if(evidence.modelYear)assert.equal(await p.locator('#new-year').inputValue(),'2018','The year is asked about, not corrected');
  }
  // Typed values survive the retake and take no part in the comparison.
  await scan({ids:car(3),answers:{seatingCapacity:null}});
  await tax('seatingCapacity').fill('7');
  text=await scan({ids:car(3),retake:true});
  assert.equal(await tax('seatingCapacity').inputValue(),'7');assert.match(text,/직접 입력한 값을 유지했습니다.*승차정원 \(판독 5\)/);assert.match(await message(),/승차정원 값이 사진 판독과 다릅니다/);
  // Missing numbers and codes are named, with where to look, and stay empty.
  text=await scan({ids:{plate:'',vin:'5YJYGDEE0RF123459'},evidence:{registrationFormat:null}});
  assert.match(text,/읽지 못한 항목: 차량번호\(왼쪽 위 칸\), 형식\./,text);
  for(const id of ['new-plate','new-registration-format'])assert.equal(await p.locator('#'+id).inputValue(),'',id);
  assert.equal(await p.locator('#purchase-doc').evaluate(n=>n.scrollWidth<=n.clientWidth+2),true);
  console.log('PASS second reading on the device',width);
 }catch(e){console.log(await p.locator('#purchase-doc [role=status]').textContent().catch(()=>''),f.errors.slice(0,2));throw e;}
 finally{fs.rmSync(dir,{recursive:true,force:true});await finish(f);}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 setBrowser(browser);try{for(const w of [1440,390])await run(w);}finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,800));process.exitCode=1;});
