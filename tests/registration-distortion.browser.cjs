'use strict';
// Synthetic drawings only. No files, remote pages, OCR, network or image output.
const {chromium}=require('./encar/node_modules/playwright');
const assert=require('node:assert/strict');
const series=[
  {id:'print',scale:1.38,stroke:1.35,quality:.96},
  {id:'slanted',scale:1.18,angle:2.8,stroke:1.06,quality:.88},
  {id:'digital',scale:1.15,angle:-1.43,stroke:.84,quality:1},
  {id:'noise',scale:1.04,angle:-4.65,stroke:1.22,quality:.81,noise:7,shade:.34},
  {id:'lens',scale:1.28,angle:1.3,stroke:1.05,quality:.89,noise:4,px:.004,py:-.015},
  {id:'keystone',scale:1.31,angle:-2.3,stroke:1.44,quality:.90,noise:5,px:-.009,py:.025},
  {id:'dim',scale:1.28,angle:3.4,stroke:1.12,quality:.79,noise:8,shade:.41,faint:true},
  {id:'reduced',scale:.78,angle:-2.5,stroke:1.05,quality:.78,noise:4},
  {id:'desk',scale:1.3,angle:4,stroke:1.38,quality:.93,noise:3,desk:true},
];
async function fixture({form,opt,turn,seed}){
  const {scale,stroke,angle=0,noise=0,quality,px=0,py=0,shade=0,faint=false,desk=false}=opt;
  const modern=form!=='legacy', digital=form==='digital';
  const canvas=document.createElement('canvas');
  const w=1000,h=1414,stage=desk?1.32:1;
  canvas.width=Math.round((turn%2?h:w)*scale*stage);
  canvas.height=Math.round((turn%2?w:h)*scale*stage);
  const g=canvas.getContext('2d',{willReadFrequently:true});
  g.fillStyle=desk?'#615855':'#fcfcfc';g.fillRect(0,0,canvas.width,canvas.height);
  g.translate(canvas.width/2,canvas.height/2);
  g.rotate(turn*Math.PI/2+angle*Math.PI/180);
  g.scale(scale,scale);
  function project(x,y){
    const u=x-w/2,v=y-h/2,z=1+px*u/w+py*v/h;
    return [u/z,v/z];
  }
  function rectangle(x,y,width,height,color){
    g.fillStyle=color;
    g.beginPath();g.moveTo(...project(x,y));
    g.lineTo(...project(x+width,y));g.lineTo(...project(x+width,y+height));
    g.lineTo(...project(x,y+height));g.closePath();g.fill();
  }
  rectangle(0,0,w,h,'#fcfcfc');
  function line(x,y,u,v){
    g.beginPath();g.moveTo(...project(x,y));g.lineTo(...project(u,v));
    g.strokeStyle=faint?'#828282':digital?'#484848':'#575757';g.lineWidth=stroke;g.stroke();
  }
  function label(s,x,y,width,size=14){
    if(!s)return;
    const [u,v]=project(x,y),a=project(x+1,y),b=project(x,y+1);
    g.save();g.transform(a[0]-u,a[1]-v,b[0]-u,b[1]-v,u,v);
    g.textBaseline='middle';g.font=size+'px "Noto Sans CJK KR", sans-serif';
    g.fillStyle='#222';g.fillText(s,0,0,width);g.restore();
  }
  const colors={owner:'#ed0000',plate:'#00eeee',vin:'#0000ff',inspection:'#e800e8',battery:'#f2ed00',target:'#00ce00'};
  const x=57.2,span=885.6,y=digital?166.7:203.4, pitch=digital?26.8:32.5;
  const split=digital?.456:modern?.491:.498, label1=.151, label2=digital?.614:modern?.638:.659;
  const top=[
    [[label1,split,label2,.781,.887],['자동차등록번호','','② 차 종','중형 승용','③ 용도','자가용']],
    [[label1,split,label2,...(modern?[]:[.86])],['④ 차 명','합성 그림 에스',modern?'⑤ 형식 및 제작연월':'⑤ 형식 및 모델연도',modern?'예시형식   예시연월':'예시형식','예시연도']],
    [[label1,split,label2],['차대번호','','⑦ 원동기 형식','가상 동력']],
    [[label1],['사용본거지','']],
    [[.054,label1,split,label2],['소유자','성명','','생년월일','']],
    ...(!modern?[[[.054,label1],['','주소','']]]:[])
  ];
  function row(left,top,width,height,divs,text,indent=0,marker=false){
    line(left+indent,top,left+width,top);
    const stops=[0,...divs,1].map(t=>left+t*width);
    for(const [i,t] of stops.entries()){
      line(t,top,t,top+height);
      const room=stops[i+1]-t;
      if(i<stops.length-1)label(text[i],t+6,top+height/2,room-(marker&&i===stops.length-2?28:11),height<26?12:13.5);
    }
    if(marker)rectangle(left+width-17,top+height/2-3.8,9,7.6,colors.target);
  }
  label('자동차등록증   합성 시험용',330,100,330,28);
  label('최초등록일 : 연 월 일',620,y-20,280,15);
  rectangle(x+span-17,y-23,9,7.6,colors.target);
  rectangle(x+20,y-25,137,14,colors.owner);
  let cursor=y;
  for(const [i,[divs,text]] of top.entries()){
    const height=digital&&i===4?49:pitch+[0,1,-.4,0,.6,0][i];
    row(x,cursor,span,height,divs,text,i===5?.054*span:0,i<3);
    if(i===0||i===2)rectangle(x+span*split-107,cursor+height*.28,100,height*.44,i===0?colors.plate:colors.vin);
    if(i>=3)rectangle(x+span*label1+7,cursor+6,94,height*.42,colors.owner);
    if(i===4)rectangle(x+span*label2+7,cursor+6,104,height*.42,colors.owner);
    cursor+=height;
  }
  line(x,cursor,x+span,cursor);
  const gap=digital?187.5:modern?249.6:57.2;
  label('제원',x+3,cursor+gap-17,95,17);
  const heights=digital?[40,31,31,31,46,31,50,45]:modern?[27,23,23,23,36,24,55,26]:[30,28,28,28,29,40];
  const values=modern?[
    ['제원관리번호','가상 제원'],['길이','가상길이','총중량','중량 kg'],['너비','가상너비','승차정원','정원 명'],
    ['높이','가상높이','최대적재량','무게 kg'],['배기량 또는 구동축전지 용량','가상 배기량 cc, (Ah), [Ah]'],
    ['정격출력','가상 출력'],['기통수','가상 기통수'],['연료의 종류 및 에너지소비효율','하이브리드(휘발유+전기) 예시 km/L']
  ]:[
    ['제원관리번호','가상형식'],['길이','가상길이','너비','가상너비'],['높이','가상높이','총중량','중량 kg'],
    ['배기량','배기량 cc','정격출력','출력'],['승차정원','정원 명','최대적재량','적재량 kg'],['기통수','기통수','연료의 종류','가상연료']
  ];
  cursor+=gap;
  const sx=x+(digital?-6.5:1.8),edge=x+span*(digital?.513:modern?.472:.467);
  for(const [i,height] of heights.entries()){
    const divs=values[i].length===2?[modern?.259:.222]:modern?[.26,.485,.736]:[.222,.477,.74];
    row(sx,cursor,edge-sx,height,divs,values[i],0,true);
    row(edge,cursor,x+span-edge,height,[.272,.512,.79],['검사이력','','검사소','']);
    rectangle(edge+4,cursor+5,72,height-10,colors.inspection);
    cursor+=height;
  }
  if(modern){
    row(sx,cursor,edge-sx,31,[.259],['배터리','']);
    rectangle(sx+165,cursor+5,170,21,colors.battery);
    cursor+=31;
  }
  line(sx,cursor,x+span,cursor);
  if(shade){
    g.resetTransform();const fade=g.createLinearGradient(0,0,canvas.width,canvas.height*.23);
    fade.addColorStop(0,'rgba(0,0,0,'+shade+')');fade.addColorStop(.86,'rgba(0,0,0,0)');
    g.fillStyle=fade;g.fillRect(0,0,canvas.width,canvas.height);
  }
  if(noise){
    const img=g.getImageData(0,0,canvas.width,canvas.height),p=img.data;
    for(let i=0;i<p.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const delta=((seed>>>24)-127)*noise/128;
      p[i]+=delta;p[i+1]+=delta;p[i+2]+=delta;
    }
    g.putImageData(img,0,0);
  }
  const file=await new Promise(done=>canvas.toBlob(done,quality===1?'image/png':'image/jpeg',quality));
  const P=window.SnoteRegistrationCrop;
  const parts=await P.purchase(file,()=>true);
  if(!parts)return {status:'held',leaks:[]};
  const bitmap=await createImageBitmap(parts.blob);
  canvas.width=bitmap.width;canvas.height=bitmap.height;
  g.drawImage(bitmap,0,0);bitmap.close();
  const pixels=g.getImageData(0,0,canvas.width,canvas.height).data;
  const counts={owner:0,plate:0,vin:0,inspection:0,battery:0};
  let groups=0,last=-99;
  for(let j=0;j<canvas.height;j++){
    let marker=0;
    for(let i=0;i<canvas.width;i++){
      const k=(j*canvas.width+i)*4,r=pixels[k],g=pixels[k+1],b=pixels[k+2];
      if(r-Math.max(g,b)>96)counts.owner++;
      if(Math.min(g,b)-r>96)counts.plate++;
      if(b-Math.max(g,r)>96)counts.vin++;
      if(Math.min(r,b)-g>96)counts.inspection++;
      if(Math.min(r,g)-b>96)counts.battery++;
      if(g-Math.max(r,b)>96)marker++;
    }
    if(marker>=3){if(j-last>4)groups++;last=j;}
  }
  const expected=4+heights.length;
  const leaks=Object.keys(counts).filter(k=>counts[k]>0);
  return {status:!parts.hasSpecs?'partial':groups===expected?'all':'missing',groups,expected,leaks,counts};
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  try {
    const page=await browser.newPage();
    let requests=0;
    await page.route('**/*',r=>{requests++;return r.abort()});
    for(const path of ['assets/registration-regions.js','assets/registration-crop.js'])await page.addScriptTag({path});
    for(const form of ['legacy','modern','digital']){
      for(const opt of series){
        for(let turn=0;turn<4;turn++){
          const result=await page.evaluate(fixture,{form,opt,turn,seed:235+turn});
          const scenario=[form,opt.id,turn*90].join(' ');
          assert.deepEqual(result.leaks,[],scenario);
          assert.equal(result.status,'all',scenario);
        }
      }
    }
    assert.equal(requests,0);
    console.log('PASS 108 synthetic variants, no unexpected markers or network requests');
  } finally {await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
