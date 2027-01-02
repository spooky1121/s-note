'use strict';
// Repeatable before/after evaluation on the real purchase screen.
//   node tests/registration-eval.browser.cjs [--seed N] [--json FILE] [--verbose] [--arms] [--third-photo]
// Part A only: OCR text is simulated, then the production server parser, the
// production screen and its saved-vehicle comparison run unchanged. Scores say
// how much is recovered AFTER reading, not how well a photo is read.
// Synthetic data only. Every request is answered locally.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {setBrowser,finish}=require('./encar/browser-smoke.cjs');
const W=require('./registration-wizard.browser.cjs');
const E=require('./registration-eval-cases.cjs');
const source=fs.readFileSync(require.resolve('../assets/purchase-document.js'),'utf8');
const arg=name=>{const i=process.argv.indexOf('--'+name);return i<0?undefined:process.argv[i+1];};
// The same calls, in the same order, as functions/api/ocr.js after Vision answers.
async function reply(annotation){
  const {parseDocument}=await import('../functions/api/ocr.js');
  const {extractRegistrationReport,fillEmptyRegistrationFields}=await import('../functions/_shared/registration-extract.mjs');
  const fields=parseDocument(annotation),{extra,taxEvidence,cellCheck}=extractRegistrationReport(annotation,fields,true);
  fillEmptyRegistrationFields(fields,extra);
  return {ok:true,engine:'google-vision',fields:{...fields,plate:'',vin:''},extra,taxEvidence,...(cellCheck?{cellCheck}:{})};
}
// ---------- Separate arms, never mixed into the two scores above ----------
// Part A has no picture, so the device's second reading is SIMULATED here. The
// miss rates are those measured with the bundled model on 132 synthetic
// pictures (docs/registration-second-read-v2425.md). It reads what is printed;
// it does not know what the first reading said. A missing table stays missing.
// Cells that never missed there are still given 2%.
const MISS={model:.09,specManagementNumber:.05,fuelType:.03,maxPayloadKg:.13,grossWeightKg:.02,displacementCc:.02,registrationFormat:.02,
  seatingCapacity:.02,modelYear:.02,manufactureYearMonth:.02,firstRegistrationDate:.02};
function secondRead(set,doc,attempt){
  const rng=E.random(set.seed*977+Number(doc.id.split('-')[1])*13+attempt),t=doc.truth,out={};
  const printed={...t,fuelType:t.fuelType};
  for(const key of Object.keys(MISS)){
    const miss=rng.next()<MISS[key],table=!['model','registrationFormat','modelYear','manufactureYearMonth','firstRegistrationDate'].includes(key);
    if(printed[key]==null||printed[key]===''||miss||table&&!doc.hasSpecs)continue;
    out[key]=printed[key];
  }
  return out;
}
// One more photograph of the same certificate: same truth, its errors drawn
// again from the main mix of ordinary and damaged readings.
function retake(set,doc){
  const other=E.create(set.seed+500000).documents.filter(d=>d.group==='main');
  const kinds=other[(Number(doc.id.split('-')[1])*7)%other.length].kinds;
  return E.reread(doc,kinds,set.seed*7+Number(doc.id.split('-')[1]));
}
// Only with --third-photo: what one more photograph could still add. It never
// changes the arms above. Each photo starts on a newly created panel, so no
// value or identifier of an earlier photo is available, and nothing is resent
// by itself. Two assumptions are reported because photographs of one paper are
// not independent: 'fresh' draws every error again, while 'repeat' lets a cell
// the device could not read on the first photo fail on every later photo.
function thirdPhoto(set,doc){
  const other=E.create(set.seed+900000).documents.filter(d=>d.group==='main'),n=Number(doc.id.split('-')[1]);
  return E.reread(doc,other[(n*11)%other.length].kinds,set.seed*11+n);
}
async function install(p){
  await p.evaluate(source=>{
    SnotePurchaseDocument.stop();
    for(const id of ['purchase-doc','purchase-doc-facts'])document.getElementById(id).remove();
    const real=SnoteRegistrationCrop;
    const crop={...real,masked:()=>true,purchase:async file=>({blob:file,hasSpecs:evalDoc.hasSpecs,layout:evalDoc.truth.revised?'modern':'legacy',
      identifiers:async()=>({directVin:!!evalDoc.local.vin,...evalDoc.local})})};
    new Function('location','SnoteRegistrationCrop',source)({origin:'https://s-note.kr'},crop);
  },source);
}
async function one(p,doc,records,file){
  await p.evaluate(({doc,records})=>{
    window.evalDoc=doc;
    // The bundled reader needs a picture. Without one it confirms nothing.
    const real=window.__evalReader??=window.SnoteRegistrationSecondRead||null;
    if(real)window.SnoteRegistrationSecondRead=!doc.second?real:{...real,
      check:async(_b,_c,values)=>Object.fromEntries(Object.entries(doc.second).filter(([k])=>values[k]!=null&&values[k]!=='').map(([k,v])=>[k,real.judge(k,values[k],String(v)+({seatingCapacity:'명',grossWeightKg:'kg',maxPayloadKg:'kg',displacementCc:'cc'}[k]||''))])),
      fill:async()=>Object.fromEntries(['grossWeightKg','maxPayloadKg','displacementCc','fuelType','seatingCapacity','specManagementNumber'].filter(k=>doc.second[k]!=null&&evalBlank(k)).map(k=>[k,doc.second[k]]))};
    window.evalBlank=()=>true;
    SnotePurchaseDocument.stop();
    for(const id of ['new-plate','new-vin','new-registration-format','new-manufacture-year-month','new-year'])document.getElementById(id).value='';
    for(const id of ['make','group','generation','grade'])document.getElementById('new-'+id).value='';
    cars=records.map(r=>({ownerId:currentUser.username,...r}));
    SnotePurchaseDocument.start(document.querySelector('#purchase-registration-step-1'),true);
    for(const [key,value] of Object.entries(doc.typed||{})){
      const input=document.getElementById('purchase-doc-tax-'+key);input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));
    }
  },{doc,records});
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.locator('#purchase-doc [data-doc=pick]').click()]);
  await chooser.setFiles(file);
  await p.waitForFunction(()=>['done','error'].includes(document.querySelector('#purchase-doc [role=status]').dataset.state)&&
    SnotePurchaseDocument.validate()?.message!=='등록증 분석이 끝나면 다음 단계로 진행하세요.');
  return p.evaluate(()=>{
    const v=id=>document.getElementById(id).value,t=k=>v('purchase-doc-tax-'+k);
    return {plate:v('new-plate'),vin:v('new-vin'),model:v('purchase-doc-model'),registrationFormat:v('new-registration-format'),
      year:evalDoc.truth.revised?v('new-manufacture-year-month'):t('modelYear'),firstRegistrationDate:t('firstRegistrationDate'),
      vehicleType:t('category'),fuelType:t('fuel'),seatingCapacity:t('seatingCapacity'),specManagementNumber:t('specManagementNumber'),
      grossWeightKg:t('grossWeightKg'),maxPayloadKg:t('maxPayloadKg'),displacementCc:t('displacementCc'),
      hold:SnotePurchaseDocument.validate()?.message||'',status:document.querySelector('#purchase-doc [role=status]').textContent};
  });
}
async function evaluate(set,extraArms=false,third=false){
  const f=await W.setup(1440),p=f.page,dir=fs.mkdtempSync(path.join(os.tmpdir(),'snote-eval-')),out={};
  const file=path.join(dir,'page.png');
  fs.writeFileSync(file,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'));
  try{
    p.setDefaultTimeout(20000);await install(p);
    let current;
    await p.route('**/api/ocr',async route=>route.fulfill({json:await reply(current.annotation)}));
    for(const learned of [false,true]){
      const results=[];
      for(const doc of set.documents){
        current=doc;
        const {annotation,...sent}=doc,got=await one(p,sent,E.history(set,doc,learned),file);
        results.push({...E.grade(doc,got),got});
      }
      out[learned?'after':'before']={summary:E.summary(results),results};
    }
    // The same documents with the simulated second reading, then one retake of
    // those that still need something. Typed corrections are never simulated.
    if(extraArms){
      const results=[],again=[];
      for(const doc of set.documents){
        const records=E.history(set,doc,true),step=async(d,attempt)=>{
          current=d;const {annotation,...sent}={...d,second:secondRead(set,d,attempt)};
          const got=await one(p,sent,records,file);return {...E.grade(d,got),got};
        };
        const first=await step(doc,1);results.push(first);
        again.push(first.auto||doc.group==='risk'&&!first.hold&&!first.blank.length?first:await step(retake(set,doc),2));
      }
      out.reader={summary:E.summary(results),results};out.retake={summary:E.summary(again),results:again};
      if(third){
        const fresh=[],repeat2=[],repeat3=[],open=r=>!r.auto&&(r.group==='main'||r.hold||r.blank.length);
        for(const [i,doc] of set.documents.entries()){
          const records=E.history(set,doc,true),photo=async(d,attempt)=>{
            await install(p);current=d;const {annotation,...sent}={...d,second:secondRead(set,d,attempt)};
            const got=await one(p,sent,records,file);return {...E.grade(d,got),got};
          };
          fresh.push(open(again[i])?await photo(thirdPhoto(set,doc),3):again[i]);
          const second=open(results[i])?await photo(retake(set,doc),1):results[i];
          repeat2.push(second);repeat3.push(open(second)?await photo(thirdPhoto(set,doc),1):second);
        }
        out.third={fresh:E.summary(fresh),repeat2:E.summary(repeat2),repeat3:E.summary(repeat3),results:{before:again,fresh,repeat2,repeat3}};
      }
    }
    await p.evaluate(()=>SnotePurchaseDocument.stop());
  }finally{fs.rmSync(dir,{recursive:true,force:true});await finish(f).catch(error=>{out.external=String(error.message).slice(0,200);});}
  return out;
}
function printThird({fresh,repeat2,repeat3,results}){
  const left=list=>{const rest=list.filter(r=>r.group==='main'&&!r.auto),n=f=>rest.filter(f).length;
    return '남은 '+rest.length+'건: 값은 맞고 확인 필요 '+n(r=>r.checked)+', 번호판·차대번호 누락 '+n(r=>r.blank.some(k=>k==='plate'||k==='vin'))+
      ', 그 밖의 빈칸·오답 '+n(r=>!r.checked&&!r.blank.some(k=>k==='plate'||k==='vin'));};
  console.log('[별도·가정] 두 번째 재촬영 (--third-photo). 위 점수에 합치지 않음');
  for(const [title,s,list] of [['매번 새로 읽힘 · 재촬영 2회',fresh,results.fresh],['기기가 못 읽은 칸은 계속 못 읽음 · 재촬영 1회',repeat2,results.repeat2],['기기가 못 읽은 칸은 계속 못 읽음 · 재촬영 2회',repeat3,results.repeat3]])
    console.log('  '+title+'\n    보류 없이 합격 '+percent(s.main.auto,s.main.total)+' · 13칸 일치 '+percent(s.main.checked,s.main.total)+
      ' · 오답 자동 통과 본 시험 '+s.main.unsafe+', 위험군 '+s.risk.unsafe+'\n    '+left(list));
}
const percent=(n,total)=>n+'/'+total+' ('+(100*n/total).toFixed(1)+'%)';
function print(set,out){
  console.log('seed '+set.seed+' · cases '+crypto.createHash('sha256').update(JSON.stringify(set)).digest('hex').slice(0,16));
  for(const [name,title] of [['before','학습 전 (저장 차량 없음)'],['after','학습 후 (확인된 저장 차량 있음)'],
      ['reader','[별도·가정] 학습 후 + 기기 재판독 모의'],['retake','[별도·가정] 위 결과에서 미해결 건만 재촬영 1회']]){
    if(!out[name])continue;
    const {main,risk}=out[name].summary;
    console.log(title+'\n  합격(보류=실패) '+percent(main.auto,main.total)+' · 원본 1회 확인 후 전부 일치 '+percent(main.checked,main.total)+
      '\n  핵심 4개(차대번호·연식·정원·제원관리번호) 동시 일치 '+percent(main.core,main.total)+' · 보류 없이 '+percent(main.coreAuto,main.total)+
      '\n  본 시험 오답 자동 통과 '+main.unsafe+' · 위험군 오답 자동 통과 '+percent(risk.unsafe,risk.total));
  }
  const {byKind,bySeen,byRisk}=out.after.summary,was=out.before.summary;
  const cell=(a,b,k)=>a[k]+'→'+b[k];
  console.log('유형별 [합격 전→후 | 확인 후 일치 전→후 | 오답 통과 전→후] / 건수');
  for(const [now,old] of [[byKind,was.byKind],[bySeen,was.bySeen],[byRisk,was.byRisk]])for(const k of Object.keys(now).sort())
    console.log('  '+k.padEnd(20)+cell(old[k],now[k],'auto').padEnd(8)+cell(old[k],now[k],'checked').padEnd(8)+cell(old[k],now[k],'unsafe').padEnd(6)+'/ '+now[k].total);
}
module.exports={evaluate,reply,one,install};
if(require.main===module)(async()=>{
  const set=E.create(Number(arg('seed'))||undefined),third=process.argv.includes('--third-photo');
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
  setBrowser(browser);
  try{
    const out=await evaluate(set,third||process.argv.includes('--arms'),third);print(set,out);
    if(out.third)printThird(out.third);
    if(out.external)console.log('CHECK',out.external);
    if(process.argv.includes('--verbose'))for(const arm of ['before','after','reader','retake'])for(const r of out[arm]?.results||[])
      if(r.group==='main'?!r.auto:r.unsafe)console.log(arm,r.id,r.seen,r.kinds.join('+'),'blank='+r.blank,'wrong='+r.wrong.map(k=>k+':'+r.got[k]),r.hold?'HOLD '+r.got.hold:'');
    if(arg('json'))fs.writeFileSync(arg('json'),JSON.stringify({seed:set.seed,...out},null,1));
  }finally{await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,900));process.exitCode=1;});
