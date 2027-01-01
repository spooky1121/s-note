'use strict';
// Anonymous, approximate grid measurements only. Synthetic vehicle text
// and coloured exclusion zones replace every identifying mark.
const { chromium }=require('./encar/node_modules/playwright');
const assert=require('node:assert/strict');
// Image size, top edge, bottom edge, specification top edge and lower left.
// Extra flags denote digital, revised print, curved paper or a folded photo.
const examples=[
 [1058,1411,87,194,966,183,80,408,978,398,69,701,514,697,62,897],
 [1058,1411,109,259,955,254,109,472,955,467,98,749,516,749,93,934],
 [1058,1411,96,258,947,253,95,472,947,470,87,755,506,753,81,938],
 [1368,1824,79,258,1275,259,74,558,1276,560,59,950,645,953,66,1202],
 [1400,1050,110,291,1285,291,111,603,1285,599,0,0,0,0,0,0,'fold'],
 [1368,1824,67,269,1270,275,64,573,1269,580,56,973,643,975,57,1227],
 [1368,1824,55,264,1312,278,56,586,1301,600,52,995,658,999,51,1252],
 [1368,1824,81,244,1303,276,75,552,1297,578,73,953,655,964,72,1206],
 [1368,1824,104,308,1264,358,103,619,1264,641,101,998,662,1004,98,1240],
 [1050,1400,144,230,932,249,136,428,930,445,122,690,510,700,110,857],
 [1050,1400,123,233,964,249,127,447,948,466,111,717,511,729,99,893],
 [935,1340,37,188,875,177,31,395,878,387,17,669,436,669,9,850],
 [1050,1400,83,176,964,170,74,392,970,389,60,685,501,686,54,879],
 [1050,1400,96,253,885,265,99,457,896,458,100,720,491,721,92,889],
 [1050,1400,110,280,903,286,101,439,910,445,79,693,491,695,63,917,'new'],
 [1050,1400,92,179,947,239,89,365,947,407,73,648,511,659,60,884,'new'],
 [1312,1867,55,315,1243,291,51,496,1242,478,50,738,632,735,49,1059,'web'],
 [1311,1920,57,343,1267,340,55,522,1269,530,52,764,653,774,53,1093,'web'],
 [1312,1872,53,347,1244,326,54,531,1244,509,55,767,633,758,54,1081,'web'],
 [1311,1888,66,316,1261,314,64,498,1261,497,63,740,649,738,60,1063,'web'],
 [1368,1824,163,337,1285,332,156,615,1284,622,149,986,694,988,149,1222,'curve',7],
 [1058,1411,87,186,976,200,89,383,974,389,88,705,514,708,89,889],
 [1368,1824,48,232,1293,217,47,543,1292,532,46,943,639,944,45,1201],
 [1368,1824,72,289,1241,252,64,572,1272,533,43,961,649,949,40,1195],
 [1368,1824,94,306,1317,329,96,615,1305,636,101,1015,674,1024,98,1255],
 [1368,1824,45,248,1332,252,54,584,1324,582,58,999,667,998,61,1263],
 [1368,1824,18,303,1280,275,29,652,1267,609,43,1027,632,1017,54,1281],
 [1058,1411,74,331,944,312,91,552,938,533,31,826,489,827,26,1013],
 [968,1381,40,192,945,192,27,422,944,437,17,715,470,723,18,914],
 [1368,1824,76,217,1273,253,70,519,1273,546,45,913,634,924,33,1177],
 [1368,1824,104,245,1257,307,83,543,1268,584,63,948,663,960,40,1206,'curve',34],
 [1058,1411,84,136,1013,182,82,372,992,432,62,678,502,704,54,857],
 [1368,1824,136,255,1336,282,118,550,1331,590,91,935,681,957,64,1176]
];
async function trial({row,sample,exportImage,faint=false,blur=false}){
 const [width,height,l0,y0,r0,z0,l1,y1,r1,z1,sl,sy,sr,sz,el,ey,mode,bow=0]=row;
 const revised=mode==='new'||mode==='web',web=mode==='web',fold=mode==='fold';
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const g=canvas.getContext('2d');
 const bg=g.createLinearGradient(0,0,width,height);bg.addColorStop(0,'#ededed');bg.addColorStop(1,'#b2b2b2');
 g.fillStyle=web?'white':bg;g.fillRect(0,0,width,height);
 const mix=(a,b,p)=>a+(b-a)*p;
 const point=(u,v)=>[mix(mix(l0,l1,v),mix(r0,r1,v),u),mix(mix(y0,y1,v),mix(z0,z1,v),u)+4*bow*u*(1-u)*(1-v*.28)];
 const sp=(u,v)=>[mix(mix(sl,el,v),sr,u),mix(sy,sz,u)+(ey-sy)*v];
 const line=(a,b,thick=false)=>{
   g.strokeStyle=faint?'#aaa':web?'#111':'#555';g.lineWidth=web?2.6:thick?1.7:.78;
   g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();
 };
 function grid(at,rows,heights,words){
   const total=heights.reduce((a,b)=>a+b,0);
   let v=0;
   for(let i=0;i<=rows.length;i++){
     const x0=at===point&&i===5&&!revised?.034:0;
     let start=at(x0,v);
     g.beginPath();g.moveTo(...start);
     for(let k=1;k<=40;k++)g.lineTo(...at(mix(x0,1,k/40),v));
     g.strokeStyle=faint?'#aaa':web?'#111':'#666';g.lineWidth=web?2.5:.82;g.stroke();
     if(i===rows.length)break;
     const next=v+heights[i]/total;
     const edges=[0,...rows[i],1];
     for(let j=0;j<edges.length;j++){
       const a=edges[j],b=edges[j+1];
       line(at(a,v),at(a,next),a===0||a===1);
       const value=words[i]?.[j];if(!value)continue;
       const [x,y]=at(a+.009,v+(next-v)*.7);
       const size=Math.round((r0-l0)*(at===point?.017:.015));
       g.fillStyle='#363636';g.font=size+'px "Noto Serif CJK KR"';
       g.fillText(value,x,y,(b-a-.017)*(at===point?r0-l0:sr-sl));
     }
     v=next;
   }
 }
 function sentinel(at,a,b,v,w,color){
   g.fillStyle=color;g.beginPath();g.moveTo(...at(a,v));
   for(let k=1;k<=30;k++)g.lineTo(...at(mix(a,b,k/30),v));
   for(let k=30;k>=0;k--)g.lineTo(...at(mix(a,b,k/30),w));
   g.closePath();g.fill();
 }
 const t=web?.18:revised?.156:.143,m=web?.445:.482,a=web?.603:.641;
 const rows=[[t,m,a,.803,web?.887:.862],[t,m,a],[t,m,a],[t],[revised?.06:.034,t,m,a]];
 if(!revised)rows.push([.034,t]);
 const pitch=web||!revised?1/6:.2;
 grid(point,rows,[1,1,1,1,web?2:1,...revised?[]:[1]],[
   ['자동차등록번호','','차종',sample.vehicleType,'용도',sample.usage],
   ['차명',sample.model,'형식 및 '+(revised?'제작연월':'모델연도'),sample.registrationFormat+'       '+(sample.manufactureYearMonth||sample.modelYear)],
   ['차대번호','','원동기형식',sample.engineType]
 ]);
 g.fillText('최초등록일  '+sample.firstRegistrationDate.replace('-',' 년 ').replace('-',' 월 ')+' 일',...point(web?.41:.59,-pitch*.26));
 sentinel(point,.05,.30,-pitch*.78,-pitch*.19,'blue');
 for(const k of [0,2])sentinel(point,t+.04,m-.06,pitch*(k+.25),pitch*(k+.75),'blue');
 sentinel(point,t+.04,.52,pitch*3.15,pitch*3.72,'red');
 sentinel(point,t+.04,m-.04,pitch*4.24,pitch*4.75,'red');
 if(!fold){
   const pair=revised?[.26,.48,.735]:[.215,.47,.735],single=revised?[.26]:[.215];
   const pairs=[width%2?single:[],pair,pair,pair,...revised?[single,single,single,single]:[pair,pair]];
   grid(sp,pairs,web?[44,32,32,32,51,32,51,51]:revised?[26,21,21,21,34,21,58,22]:[37,26,26,26,26,47],[
    width%2?['제원관리번호',sample.specManagementNumber]:['제원관리번호     '+sample.specManagementNumber],['길이','4450 mm','너비','1750 mm'],['높이','1680 mm','총중량',sample.grossWeightKg+' kg'],
    ...revised?[['승차정원',sample.seatingCapacity+' 명','최대적재량',sample.maxPayloadKg+' kg'],['배기량',sample.displacementCc?sample.displacementCc+' cc':'236 Ah'],['정격출력','160/4100'],['기통수','4 기통'],['연료의 종류',sample.fuelType]]:
    [['배기량',sample.displacementCc?sample.displacementCc+' cc':'236 Ah','정격출력','160/4100'],['승차정원',sample.seatingCapacity+' 명','최대적재량',sample.maxPayloadKg+' kg'],['기통수','4 기통','연료의 종류',sample.fuelType]]
   ]);
   sentinel(point,a+.02,.87,pitch*4.24,pitch*4.75,'red');
   sentinel(sp,1.05,1.5,.03,.96,'red');
 }
 const output=document.createElement('canvas');output.width=fold?height:width;output.height=fold?width:height;
 const ctx=output.getContext('2d');if(fold){ctx.translate(height,0);ctx.rotate(Math.PI/2);}ctx.drawImage(canvas,0,0);
 if(blur){ctx.resetTransform();ctx.filter='blur(1.1px)';ctx.drawImage(output,0,0);ctx.filter='none';}
 const file=await new Promise(r=>output.toBlob(r,'image/jpeg',.91));
 const scan=await SnoteRegistrationCrop.purchase(file,()=>true);
 if(!scan)return 'miss';
 if(!SnoteRegistrationCrop.masked(scan.blob)||SnoteRegistrationCrop.masked(scan.blob)||SnoteRegistrationCrop.masked(file))return 'unsafe';
 const bitmap=await createImageBitmap(scan.blob);
 output.width=bitmap.width;output.height=bitmap.height;ctx.drawImage(bitmap,0,0);bitmap.close();
 const data=ctx.getImageData(0,0,output.width,output.height).data;
 for(let i=0;i<data.length;i+=4)if(Math.max(data[i],data[i+2])-data[i+1]>100)return 'unsafe';
 if(exportImage)return output.toDataURL('image/png').split(',')[1];
 return scan.hasSpecs?'full':'header';
}
// An optional offline benchmark varies printed fields without using any
// customer photographs, document identifiers or vehicle identifiers.
function sampleFor(item,index,varied=false,alternate=false){
 const revised=['web','new'].includes(item[16]);
 const data={model:'가상 테스트 차량',registrationFormat:'A22-B7',vehicleType:'중형 승용',usage:'자가용',
  engineType:'G4AB',grossWeightKg:1975,maxPayloadKg:0,displacementCc:1995,seatingCapacity:5,
  firstRegistrationDate:'2023-04-12',specManagementNumber:'A05-1-89012-0001-0023',fuelType:'휘발유'};
 if(varied){
   const variants=alternate?[
     ['투싼(TUCSON)','TL55GE-T-8','D4FD','경유',1685],
     ['BMW 530i xDrive','JD91','B46B20A','휘발유',1998],
     ['G80','RGCDGC-8G3A','G4KR','휘발유(무연)',2497,'대형 승용'],
     ['그랜저(GRANDEUR)','HGNB2-P','L6DB','엘피지',2999,'대형 승용'],
     ['Mercedes-Benz GLC300 e 4MATIC','253953','274920','하이브리드(휘발유+전기)',1991],
     ['E400 4Matic','213 066','276 823','휘발유',2996,'대형 승용'],
     ['A6 45 TFSI','F2','DPA','휘발유',1984],
     ['팰리세이드(PALISADE)','LX7EDC-52-G3A','G6DN','휘발유(무연)',3778,'대형 승용',7],
     ['BMW 320d Gran Turismo','8T31','B47D20A','경유',1995],
     ['짚 랭글러 루비콘','JL74','N','휘발유',1995],
     ['GV80','JX7BDLC-0G3A','G4KR','휘발유(무연)',2497,'대형 승용',7]
   ]:[
     ['BMW 520d xDrive','JC51','B47D20A','경유',1995],
     ['카니발 리무진','YP7ABD-T-O','D4HB','경유',2199,'대형 승용',7],
     ['GV70','JK1BDA-L9-G3A','G4KR','휘발유(무연)',2497,'대형 승용'],
     ['짚 랭글러 사하라','JL74','N','휘발유',1995],
     ['그랜드스타렉스','TQ-3JC4A8-1','D4CB','경유',2497,'소형 화물',3],
     ['Mercedes-Benz E250','213045','274920','휘발유',1991],
     ['Model 3 Long Range','003','3D3(전축) 3D5(후축)','전기',null],
     ['스포티지 하이브리드','NQ5H5GBA-T8DF-G5A','G4FT','하이브리드(휘발유+전기)',1598],
     ['카니발 하이리무진','YPHBA8C-S','D4HB','경유',2199,'중형 승합',11],
     ['짚 레니게이드 2.4','BU','6','휘발유(무연)',2360,'대형 승용']
   ];
   const [model,registrationFormat,engineType,fuelType,cc,vehicleType,seatingCapacity]=variants[index%variants.length];
   Object.assign(data,{model,registrationFormat,engineType,fuelType,displacementCc:cc,
     vehicleType:vehicleType||'중형 승용',seatingCapacity:seatingCapacity||5,
     maxPayloadKg:vehicleType==='소형 화물'?800:0,usage:index%5?'자가용':'영업용',
     grossWeightKg:1840+15*index,firstRegistrationDate:(2013+index%12)+'-07-14',
     specManagementNumber:(index%2?'A01':'012')+'-2-00012-00'+(40+index)+'-1220'});
 }
 const year=data.firstRegistrationDate.slice(0,4);
 if(revised)data.manufactureYearMonth=year+'-06';
 else data.modelYear=year;
 return data;
}
module.exports={examples,trial,sampleFor};
if(require.main===module)(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  const p=await browser.newPage();await p.route('**/*',route=>route.abort());
  for(const asset of ['registration-regions','registration-crop'])await p.addScriptTag({path:'assets/'+asset+'.js'});
  assert.equal(await p.evaluate(async()=>{
    const c=document.createElement('canvas');c.width=445;c.height=332;
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='black';ctx.font='bold 18px sans-serif';ctx.fillText('단순교환 무사고',16,30);
    ctx.strokeStyle='#abc';ctx.fillStyle='red';
    for(const x of [30,130,230,330]){
      ctx.strokeRect(x,110,73,170);ctx.strokeRect(x+9,143,55,99);
      for(const y of [147,245]){ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.stroke();}
      ctx.fillText('×',x+20,220);
    }
    const diagram=await new Promise(r=>c.toBlob(r,'image/png'));
    return !!await SnoteRegistrationCrop.purchase(diagram,()=>true);
  }),false,'inspection diagram is not a registration');
  const results=[];
  for(const [index,item] of examples.entries()){
   const result=await p.evaluate(trial,{row:item,sample:sampleFor(item,index)});
   if(result!==(item[16]==='fold'?'header':'full'))console.log(index+1,result);
   results.push(result);
  }
  console.log('synthetic layouts',results.length,results.filter(r=>r==='full').length,'full',results.filter(r=>r==='header').length,'header only');
  assert.deepEqual(results,examples.map(a=>a[16]==='fold'?'header':'full'));
  for(const [index,effect] of [[0,'blur'],[9,'blur'],[30,'blur'],[14,'blur'],[15,'blur'],[1,'faint'],[14,'faint'],[4,'faint'],[30,'faint']]){
   const row=examples[index];
   const result=await p.evaluate(trial,{row,sample:sampleFor(row,index),[effect]:true});
   assert.equal(result,row[16]==='fold'?'header':'full',effect+' layout '+(index+1));
  }
  console.log('PASS nine soft-focus or low-contrast layouts with excluded-area markers');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
