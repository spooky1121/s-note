'use strict';
// Seeded synthetic registrations for a repeatable before/after comparison.
// Every vehicle, number and reading here is invented. Nothing is loaded from
// a customer file, and the generator never looks at the code being measured.
//
// PASS  = every required value of one document equals the printed value and the
//         form can continue without a request to check the original.
//         A blank, a wrong value or a request to check is a FAIL.
// RISK  = a separate group. The only question is whether a wrong value could
//         continue without a request to check the original. The target is 0.
const REQUIRED=Object.freeze(['plate','vin','model','registrationFormat','year','firstRegistrationDate','vehicleType',
  'fuelType','seatingCapacity','specManagementNumber','grossWeightKg','maxPayloadKg','displacementCc']);
// The four values the owner checks first. Counted together, per document.
const CORE=Object.freeze(['vin','year','seatingCapacity','specManagementNumber']);
function random(seed){
  let a=seed>>>0;
  const next=()=>{a=a+0x6D2B79F5>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
  const int=(lo,hi)=>lo+Math.floor(next()*(hi-lo+1)),pick=list=>list[int(0,list.length-1)];
  const shuffle=list=>{const out=[...list];for(let i=out.length-1;i>0;i--){const j=int(0,i);[out[i],out[j]]=[out[j],out[i]];}return out;};
  return {next,int,pick,shuffle};
}
// Printed name, format, engine, fuel, cc, class, seats, payload, gross, VIN prefix.
const TYPES=Object.freeze([
  ['그랜저(GRANDEUR)','GN7BDC-T-P','G4KP','휘발유(무연)',2497,'대형 승용',5,0,2015,'KMHF341E'],
  ['쏘나타(SONATA)','DN8N-J35','G4NN','휘발유(무연)',1999,'중형 승용',5,0,1835,'KMHL341A'],
  ['아반떼(AVANTE)','CN7B-S6','G4FM','휘발유(무연)',1598,'중형 승용',5,0,1620,'KMHLM41C'],
  ['싼타페(SANTAFE)','MX5-25T-I8','G4KR','휘발유(무연)',2497,'대형 승용',7,0,2370,'KMHS381B'],
  ['팰리세이드(PALISADE)','LX7EDC-52-G3A','G6DN','휘발유(무연)',3778,'대형 승용',7,0,2490,'KMHR381H'],
  ['투싼 하이브리드','NX4H-G5S','G4FT','하이브리드(휘발유+전기)',1598,'중형 승용',5,0,2080,'KMHJC81D'],
  ['스포티지 하이브리드','NQ5H5GBA-T8DF-G5A','G4FT','하이브리드(휘발유+전기)',1598,'중형 승용',5,0,2095,'KNAPH81G'],
  ['카니발 리무진','YP7ABD-T-O','D4HB','경유',2199,'대형 승용',7,0,2655,'KNAMB81B'],
  ['카니발 하이리무진','YPHBA8C-S','D4HB','경유',2199,'중형 승합',11,0,3005,'KNAMC81F'],
  ['스타리아','US4-J11D','D4HB','경유',2199,'중형 승합',11,0,2985,'KMHYC81K'],
  ['쏠라티(SOLATI)','EU-H350-15','D4CB','경유',2497,'중형 승합',15,0,4010,'KMFWB81E'],
  ['카운티(COUNTY)','HD25-CTY1','D4DD','경유',3907,'중형 승합',25,0,5625,'KMJHD17B'],
  ['그랜드스타렉스','TQ-3JC4A8-1','D4CB','경유',2497,'소형 화물',3,800,3100,'KMFWB37J'],
  ['포터Ⅱ(PORTERⅡ)','HR-E6S7D-1','D4CB','경유',2497,'소형 화물',3,1000,3005,'KMFZS37H'],
  ['봉고Ⅲ 1톤','PU18H3D-5','D4CB','경유',2497,'소형 화물',3,1000,2955,'KNCSJ76D'],
  ['모닝(MORNING)','JA51BA1-S','G3LD','휘발유(무연)',998,'경형 승용',5,0,1275,'KNABX51A'],
  ['레이(RAY)','TAM-B10-2','G3LA','휘발유(무연)',998,'경형 승용',5,0,1345,'KNACM51B'],
  ['GV70','JK1BDA-L9-G3A','G4KR','휘발유(무연)',2497,'대형 승용',5,0,2220,'KMUMB81D'],
  ['BMW 520d xDrive','JC51','B47D20A','경유',1995,'중형 승용',5,0,2335,'WBAJC510'],
  ['Mercedes-Benz E250','213045','274920','휘발유',1991,'중형 승용',5,0,2270,'WDDZF4KB'],
  ['짚 랭글러 사하라','JL74','N','휘발유',1995,'중형 승용',5,0,2340,'1C4HJXEN'],
  ['Model 3 Long Range','003','3D3(전축) 3D5(후축)','전기',null,'중형 승용',5,0,2232,'5YJ3E1EB'],
  ['아이오닉5(IONIQ5)','NE-L7B-3','EM17','전기',null,'대형 승용',5,0,2425,'KMHKN81E'],
  ['그랜저 LPi','HGNB2-P','L6DB','엘피지',2999,'대형 승용',5,0,2010,'KMHF341D']
]);
const SERIAL=[...'ABCDEFGHJKLMNPRSTUVWXYZ'],HANGUL=[...'가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주허하호'];
const pad=(n,size)=>String(n).padStart(size,'0');
const yearLetter=y=>'Y123456789ABCDEFGHJKLMNPRSTVWX'[y-2000];
// One type keeps its specification; each vehicle gets its own identity.
function vehicle(rng,index,approval){
  const [model,registrationFormat,engineType,fuelType,displacementCc,vehicleType,seatingCapacity,maxPayloadKg,grossWeightKg,prefix]=TYPES[index];
  const year=approval.year,month=rng.int(1,11),revised=approval.revised;
  const check=prefix.startsWith('K')?rng.pick(['B','D','G','P']):String(rng.int(0,9));
  const vin=prefix+check+yearLetter(year)+rng.pick(['U','A','S','K'])+pad(rng.int(100000,999999),6);
  return {type:index,revised,plate:rng.int(100,799)+rng.pick(HANGUL)+rng.int(1000,9999),vin,model,registrationFormat,engineType,fuelType,
    displacementCc,vehicleType,seatingCapacity,maxPayloadKg,grossWeightKg,usage:'자가용',year:String(year),
    manufactureYearMonth:revised?year+'-'+pad(month,2):'',modelYear:revised?'':String(year),
    firstRegistrationDate:year+'-'+pad(month+1,2)+'-'+pad(rng.int(1,28),2),specManagementNumber:approval.code};
}
function approvals(rng){
  return TYPES.map((_,i)=>({year:rng.int(2016,2026),revised:rng.next()<.5,
    code:rng.pick(['A01','A05','A08','B02','070','012'])+'-1-'+pad(rng.int(11,98),5)+'-'+pad(rng.int(1,399),4)+'-1'+rng.int(1,4)+pad(rng.int(1,39),2)}));
}
// ---------- Simulated Vision words ----------
const width=s=>[...s].reduce((n,c)=>n+(/[가-힣㎏㏄]/u.test(c)?18:/[A-Z0-9]/i.test(c)?11:7),0);
function page(v){
  const rows=[],row=(...cells)=>rows.push(cells.filter(c=>c[1]!=null&&c[1]!==''));
  const [y,m,d]=v.firstRegistrationDate.split('-');
  row([700,'최초등록일'],[860,y],[915,'년','unit'],[950,m],[985,'월','unit'],[1020,d],[1055,'일','unit']);
  row([700,'차종'],[820,v.vehicleType],[1000,'용도'],[1100,v.usage]);
  row([30,'차명'],[230,v.model,'model'],[700,v.revised?'형식 및 제작연월':'형식 및 모델연도'],[900,v.registrationFormat,'format'],
    [1120,v.revised?v.manufactureYearMonth:v.modelYear,'year']);
  row([700,'원동기형식'],[900,v.engineType,'engine']);
  row([30,'제원관리번호'],[220,v.specManagementNumber,'spec']);
  row([30,'길이'],[220,'4450 mm'],[460,'너비'],[650,'1750 mm']);
  row([30,'높이'],[220,'1680 mm'],[460,'총중량'],[650,String(v.grossWeightKg),'gross'],[720,'kg','grossUnit']);
  if(v.revised){
    row([30,'승차정원'],[220,String(v.seatingCapacity),'seats'],[260,'명','seatUnit'],[460,'최대적재량'],[650,String(v.maxPayloadKg),'payload'],[720,'kg','payloadUnit']);
    row([30,'배기량'],v.displacementCc?[220,String(v.displacementCc),'cc']:[220,'236 Ah'],v.displacementCc?[290,'cc','ccUnit']:[290,'']);
    row([30,'정격출력'],[220,'160/4100']);row([30,'기통수'],[220,'4 기통']);
    row([30,'연료의 종류'],[220,v.fuelType,'fuel']);
  }else{
    row([30,'배기량'],v.displacementCc?[220,String(v.displacementCc),'cc']:[220,'236 Ah'],v.displacementCc?[290,'cc','ccUnit']:[290,''],[460,'정격출력'],[650,'160/4100']);
    row([30,'승차정원'],[220,String(v.seatingCapacity),'seats'],[260,'명','seatUnit'],[460,'최대적재량'],[650,String(v.maxPayloadKg),'payload'],[720,'kg','payloadUnit']);
    row([30,'기통수'],[220,'4 기통'],[460,'연료의 종류'],[650,v.fuelType,'fuel']);
  }
  return rows;
}
// Edit a tagged cell: a string replaces it, null removes it.
const edit=(rows,tag,change)=>rows.map(row=>row.map(cell=>{
  if(cell[2]!==tag)return cell;
  const text=typeof change==='function'?change(cell[1]):change;
  return [cell[0],text,tag];
}).filter(cell=>cell[1]!=null&&cell[1]!==''));
const dateCell=(rows,change)=>rows.map((row,i)=>i?row:change(row));
function annotation(rows){
  const words=[],lines=[];
  rows.forEach((row,i)=>{
    const y=30+i*44;
    lines.push(row.map(c=>c[1]).join(' '));
    for(const [x0,text] of row){
      let x=x0;
      for(const part of text.split(' ')){
        const w=width(part);
        words.push({symbols:[...part].map(text=>({text})),confidence:.97,
          boundingBox:{vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+20},{x,y:y+20}]}});
        x+=w+9;
      }
    }
  });
  return {text:lines.join('\n'),pages:[{blocks:[{paragraphs:[{words}]}]}]};
}
// ---------- Reading errors ----------
const LOOK={0:'O',1:'I',5:'S',8:'B',2:'Z',6:'G'},BACK=Object.fromEntries(Object.entries(LOOK).map(([a,b])=>[b,a]));
function confuse(rng,text,allowed=/./){
  const at=[...text].map((c,i)=>[c,i]).filter(([c,i])=>allowed.test(c)&&(LOOK[c]||BACK[c])&&i<text.length);
  if(!at.length)return null;
  const [c,i]=rng.pick(at);return text.slice(0,i)+(LOOK[c]||BACK[c])+text.slice(i+1);
}
const ERRORS={
  // Mild print and spacing differences found on ordinary scans.
  clean:(r,v,rows)=>({rows}),
  spec_glyph:(r,v,rows)=>({rows:edit(rows,'spec',t=>t.slice(0,4)+(confuse(r,t.slice(4),/\d/)||t.slice(4)))}),
  spec_marks:(r,v,rows)=>({rows:edit(rows,'spec',t=>r.pick([t.replace(/-/g,' - '),t.replace(/-/g,'–'),t.replace('-','.'),t.replace(/-/g,'- ')]))}),
  spec_blank:(r,v,rows)=>({rows:edit(rows,'spec',null)}),
  format_glyph:(r,v,rows)=>({rows:edit(rows,'format',t=>confuse(r,t)||t+'.')}),
  format_blank:(r,v,rows)=>({rows:edit(rows,'format',null)}),
  seat_blank:(r,v,rows)=>({rows:edit(edit(rows,'seats',null),'seatUnit',r.pick([null,'명']))}),
  seat_unit:(r,v,rows)=>({rows:edit(rows,'seatUnit',r.pick(['멍','영','몀','"8']))}),
  gross_unit:(r,v,rows)=>({rows:edit(edit(rows,'gross',t=>r.pick([t,t.slice(0,1)+','+t.slice(1)])),'grossUnit',r.pick(['k9','Kg','㎏','kq']))}),
  gross_blank:(r,v,rows)=>({rows:edit(edit(rows,'gross',null),'grossUnit',null)}),
  cc_unit:(r,v,rows)=>({rows:v.displacementCc?edit(rows,'ccUnit',r.pick(['CC','㏄','oc','ec'])):edit(rows,'payloadUnit','㎏')}),
  title_glyph:(r,v,rows)=>({rows:edit(rows,'model',t=>{
    const pairs=[['랜','렌'],['쏘','쓰'],['반','빈'],['타','티'],['스','즈'],['카','키'],['모','묘'],['레','래'],['트','드'],['E','F'],['0','O'],['3','8'],['V','Y'],['봉','붕'],['포','표'],['짚','집'],['닉','낙']];
    const hit=pairs.filter(([a])=>t.includes(a));if(!hit.length)return t.slice(0,-1);const [a,b]=r.pick(hit);return t.replace(a,b);})}),
  date_glyph:(r,v,rows)=>({rows:dateCell(rows,row=>row.map(([x,t,tag])=>[x,/^\d{4}$/.test(t)?t.replace('0','O'):t,tag]))}),
  date_marks:(r,v,rows)=>({rows:dateCell(rows,row=>[row[0],[860,v.firstRegistrationDate.replace(/-/g,r.pick(['.','/','. '])),'date']])}),
  year_glyph:(r,v,rows)=>({rows:edit(rows,'year',t=>t.replace('0',r.pick(['O','o'])))}),
  fuel_blank:(r,v,rows)=>({rows:edit(rows,'fuel',null)}),
  fuel_glyph:(r,v,rows)=>({rows:edit(rows,'fuel',t=>t.replace('휘','훠').replace('경','겅').replace('엘','옐').replace('전기','진기'))}),
  vin_partial:(r,v,rows)=>{const i=r.int(4,7),cut=v.vin.slice(0,i)+v.vin.slice(i+1);return {rows,local:{plate:v.plate,vin:'',vinFragments:[cut,cut]}};},
  plate_blank:(r,v,rows)=>({rows,local:{plate:'',vin:v.vin}}),
  table_cut:(r,v,rows)=>({rows:rows.slice(0,4),hasSpecs:false})
};
// Wrong values that look valid, and records that must not be used.
const RISKS={
  seats_one_digit:(r,v,rows)=>({rows:edit(rows,'seats',t=>t.length>1?t[0]:t==='5'?'6':t==='7'?'1':'8')}),
  gross_digit:(r,v,rows)=>({rows:edit(rows,'gross',t=>t.slice(0,2)+((Number(t[2])+3)%10)+t.slice(3))}),
  cc_digit:(r,v,rows)=>({rows:v.displacementCc?edit(rows,'cc',t=>t.slice(0,-2)+((Number(t.at(-2))+4)%10)+t.at(-1)):edit(rows,'gross',t=>'9'+t.slice(1))}),
  spec_digit:(r,v,rows)=>({rows:edit(rows,'spec',t=>t.slice(0,-1)+(Number(t.at(-1))+1)%10)}),
  format_variant:(r,v,rows)=>({rows:edit(rows,'format',t=>t.slice(0,-1)+(/\d/.test(t.at(-1))?(Number(t.at(-1))+1)%10:t.at(-1)==='A'?'B':'A'))}),
  columns_swapped:(r,v,rows)=>({rows:edit(edit(rows,'gross',String(v.maxPayloadKg||0)),'payload',String(v.grossWeightKg))}),
  year_digit:(r,v,rows)=>({rows:edit(rows,'year',t=>t.slice(0,3)+(Number(t[3])+5)%10+t.slice(4))}),
  fuel_other:(r,v,rows)=>({rows:edit(rows,'fuel',v.fuelType==='전기'?'휘발유':'전기')}),
  // The reading is missing a value; only unusable records could supply one.
  foreign_records:(r,v,rows)=>({rows:edit(edit(rows,'seats',null),'seatUnit',null),history:'foreign'}),
  unreviewed_records:(r,v,rows)=>({rows:edit(edit(rows,'seats',null),'seatUnit',null),history:'unreviewed'}),
  disputed_records:(r,v,rows)=>({rows:edit(edit(rows,'seats',null),'seatUnit',null),history:'disputed'}),
  wrong_majority:(r,v,rows)=>({rows,history:'wrong'}),
  typed_value:(r,v,rows)=>({rows:edit(rows,'seats',t=>String(Number(t)+1)),typed:{seatingCapacity:String(v.seatingCapacity)}})
};
// 120 main documents: 40 ordinary, and four for each of the twenty error
// classes except 'clean' (19 x 4) plus four with two errors together.
function plan(rng){
  const kinds=Object.keys(ERRORS).filter(k=>k!=='clean'),main=[];
  for(let i=0;i<40;i++)main.push(['clean']);
  for(const kind of kinds)for(let i=0;i<4;i++)main.push([kind]);
  for(let i=0;i<4;i++)main.push([['spec_glyph','seat_unit'],['format_glyph','gross_unit'],['title_glyph','year_glyph'],['seat_blank','fuel_blank']][i]);
  return rng.shuffle(main);
}
function create(seed=20270102){
  const rng=random(seed),types=approvals(rng),documents=[];
  // A quarter of the types have never been registered by this dealer.
  const order=rng.shuffle(TYPES.map((_,i)=>i)),unseen=new Set(order.slice(0,6)),few=new Set(order.slice(6,10));
  const size=i=>unseen.has(i)?0:few.has(i)?rng.int(1,2):rng.int(3,8);
  const fleet=TYPES.flatMap((_,i)=>Array.from({length:size(i)},()=>vehicle(rng,i,types[i])));
  const add=(group,kinds,table)=>{
    const type=rng.int(0,TYPES.length-1),truth=vehicle(rng,type,types[type]);
    let out={rows:page(truth)};
    for(const kind of kinds)out={...out,...table[kind](rng,truth,out.rows)};
    const {rows,...rest}=out;
    documents.push({id:group+'-'+pad(documents.length+1,3),group,kinds,truth,annotation:annotation(rows),hasSpecs:true,
      local:{plate:truth.plate,vin:truth.vin},seen:unseen.has(truth.type)?'unseen':few.has(truth.type)?'few':'known',...rest});
  };
  for(const kinds of plan(rng))add('main',kinds,ERRORS);
  for(const kind of Object.keys(RISKS))for(let i=0;i<4;i++)add('risk',[kind],RISKS);
  return {seed,required:REQUIRED,documents,fleet};
}
// A saved vehicle as the app stores it after a person checked the original.
function record(v,i,patch={},car={}){
  return {id:'eval-car-'+i,plate:v.plate,vin:v.vin,registrationFormat:v.registrationFormat,manufactureYearMonth:v.manufactureYearMonth,year:v.year,
    registrationEvidence:{name:v.model,format:v.registrationFormat,manufactureYearMonth:v.manufactureYearMonth,modelYear:v.modelYear,
      firstRegistrationDate:v.firstRegistrationDate,engineType:v.engineType,specManagementNumber:v.specManagementNumber,
      seatingCapacity:v.seatingCapacity,maxPayloadKg:v.maxPayloadKg,displacementCc:v.displacementCc,grossWeightKg:v.grossWeightKg,
      category:category(v.vehicleType),fuel:v.fuelType,use:'private',reviewed:true,...patch},...car};
}
// Records visible to the scan. 'none' is the state before any learning.
function history(set,doc,learned){
  if(!learned)return [];
  const others=set.fleet.filter(v=>v.type!==doc.truth.type);
  if(!doc.history)return set.fleet.map((v,i)=>record(v,i));
  const rng=random(set.seed*31+Number(doc.id.split('-')[1]));
  const {type,revised,specManagementNumber:code}=doc.truth,approval={year:Number(doc.truth.year),revised,code};
  const same=Array.from({length:6},()=>vehicle(rng,type,approval)),bad=doc.truth.seatingCapacity+2;
  const special=same.map((v,i)=>doc.history==='foreign'?record(v,1000+i,{},{ownerId:'another-dealer'}):
    doc.history==='unreviewed'?record(v,1000+i,[{reviewed:false},{assisted:true},{restoredVin:true}][i%3]):
    doc.history==='disputed'?record(v,1000+i,i>3?{seatingCapacity:bad}:{}):record(v,1000+i,{seatingCapacity:bad}));
  return [...others.map((v,i)=>record(v,i)),...special];
}
// Another photograph of one document: the truth and the local identity stay.
function reread(doc,kinds,seed){
  const rng=random(seed);let out={rows:page(doc.truth)};
  for(const kind of kinds)out={...out,...ERRORS[kind](rng,doc.truth,out.rows)};
  const {rows,...rest}=out;
  return {id:doc.id,group:doc.group,kinds:doc.kinds,seen:doc.seen,truth:doc.truth,...(doc.history?{history:doc.history}:{}),...(doc.typed?{typed:doc.typed}:{}),
    annotation:annotation(rows),hasSpecs:true,local:{plate:doc.truth.plate,vin:doc.truth.vin},...rest};
}
const plain=x=>String(x??'').normalize('NFKC').replace(/\s/g,'').toUpperCase();
// The form stores the class as one of eight choices, without the size word.
const category=type=>{const light=type.startsWith('경형'),kind=type.split(' ').at(-1);
  return {승용:light?'lightPassenger':'passenger',승합:light?'lightVan':'van',화물:light?'lightTruck':'truck',특수:'special'}[kind];};
function expected(t){
  return {plate:t.plate,vin:t.vin,model:t.model,registrationFormat:t.registrationFormat,year:t.manufactureYearMonth||t.modelYear,
    firstRegistrationDate:t.firstRegistrationDate,vehicleType:category(t.vehicleType),fuelType:t.fuelType,seatingCapacity:t.seatingCapacity,
    specManagementNumber:t.specManagementNumber,grossWeightKg:t.grossWeightKg,maxPayloadKg:t.maxPayloadKg,displacementCc:t.displacementCc};
}
// 'auto' follows the strict definition. 'checked' is reported separately: every
// value shown is right but a person still has to compare the original once.
function grade(doc,got){
  const want=expected(doc.truth),blank=[],wrong=[];
  for(const key of REQUIRED){
    if(want[key]==null){if(plain(got[key]))wrong.push(key);continue;}
    if(!plain(got[key]))blank.push(key);else if(plain(got[key])!==plain(want[key]))wrong.push(key);
  }
  const right=!blank.length&&!wrong.length;
  return {id:doc.id,group:doc.group,kinds:doc.kinds,seen:doc.seen,blank,wrong,hold:!!got.hold,
    auto:right&&!got.hold,checked:right,
    core:!CORE.some(k=>blank.includes(k)||wrong.includes(k)),unsafe:wrong.length>0&&!got.hold};
}
function summary(results){
  const main=results.filter(r=>r.group==='main'),risk=results.filter(r=>r.group==='risk'),n=(list,key)=>list.filter(r=>r[key]).length;
  const by=(list,key)=>{const out={};for(const r of list)for(const k of [].concat(r[key])){const row=out[k]??={total:0,auto:0,checked:0,unsafe:0};
    row.total++;row.auto+=r.auto;row.checked+=r.checked;row.unsafe+=r.unsafe;}return out;};
  return {main:{total:main.length,auto:n(main,'auto'),checked:n(main,'checked'),core:n(main,'core'),coreAuto:main.filter(r=>r.core&&!r.hold).length,unsafe:n(main,'unsafe')},
    risk:{total:risk.length,unsafe:n(risk,'unsafe'),held:n(risk,'hold')},byKind:by(main,'kinds'),bySeen:by(main,'seen'),byRisk:by(risk,'kinds')};
}
module.exports={reread,category,history,record,CORE,REQUIRED,TYPES,random,create,vehicle,page,annotation,expected,grade,summary,plain};
if(require.main===module){
  const {createHash}=require('node:crypto'),set=create(Number(process.argv[2])||undefined);
  console.log(JSON.stringify({seed:set.seed,documents:set.documents.length,fleet:set.fleet.length,
    sha256:createHash('sha256').update(JSON.stringify(set)).digest('hex')}));
}
