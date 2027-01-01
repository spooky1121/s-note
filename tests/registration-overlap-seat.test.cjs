'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8')
  .replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'paint=draw;window.check=readOverlapSeat;window.SnoteRegistrationCrop=Object.freeze({choose,'));

async function sample({kind,override={},weak=-1,stop=10}={}){
  const cuts=[24,44,64,84,104],spec={x:10,y:250,width:320,height:138,rowStarts:[10,10,10,10,10,10],
    dividersY:cuts,rules:cuts.flatMap(y=>[65,149,235].map(x=>[x,y,4,20]))};
  const sheet={boxes:[null,null,{y:60,height:25},spec],height:500,width:700};
  if(kind==='modern')spec.layout='modern';
  if(kind==='bad divider')spec.rules[4][0]+=20;
  if(kind==='cropped')sheet.height=370;
  if(kind==='map')spec.map=[{}];
  if(kind==='no anchors')delete spec.rowStarts;
  if(kind==='bad row')spec.rowStarts[1]+=15;
  if(kind==='out of bounds')spec.x=120;
  let n=0;
  const zoom=[],frames=[];
  function draw(ctx,bitmap,plan,box,f){
    assert.equal(box,spec);zoom.push(f);
    ctx.getImageData=(_x,_y,w,h)=>{
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      const block=(l,t,r,b)=>{
        for(let j=t*f;j<b*f;j++)data.fill(30,4*(w*j+l*f),4*(w*j+r*f));
      };
      block(10,8,60,18);
      // The measurements end low in each of the three preceding rows.
      for(const y of [24,44,64]){
        if(kind==='missing reference'&&y===44)continue;
        block(122,y+9,148,y+(kind==='high baseline'?16:18));
      }
      block(140,89,148,98); // unit
      if(kind!=='bare unit')block(140,93,145,101); // one lower, overlapping numeral
      if(kind==='extra digit')block(132,93,137,101);
      if(kind==='flat baseline')block(145,93,148,101);
      if(kind==='faint')data.fill(230);
      return {data};
    };
    return true;
  }
  const words=['승차정원','최대적재량','7','7'];
  const window={addEventListener(){},SnoteLocalLine:{read:async()=>{
    const i=n++;
    return {text:override[i]??words[i],confidence:.999,minConfidence:i===weak?.94:.998};
  }}};
  script.runInNewContext({window,draw,document:{createElement(){
    const ctx={scale(){},fillRect(){},drawImage(){}};
    const frame={getContext:()=>ctx};
    frames.push(frame);
    return frame;
  }}});
  const result=await window.check({},sheet,()=>n<stop);
  assert.ok(frames.every(a=>!a.width&&!a.height));
  return {result,n,zoom};
}
test('overprint requires two matching, confident numeral reads and both full titles',async()=>{
  assert.deepEqual(await sample(),{result:7,n:4,zoom:[3,4]});
  assert.equal((await sample({override:{2:'3',3:'3'}})).result,3);
  for(const override of [{0:'승차'},{1:'총중량'},{2:'0',3:'0'},{2:'11',3:'11'},{2:'5'},{3:'7명'}])
    assert.equal((await sample({override})).result,undefined);
  for(let i=0;i<4;i++)assert.equal((await sample({weak:i})).result,undefined);
  for(let stop=0;stop<=4;stop++)assert.equal((await sample({stop})).result,undefined);
});
test('a printed unit, other digits, unaligned rows or incomplete geometry stop before OCR',async()=>{
  for(const kind of ['modern','bad divider','cropped','map','no anchors','bad row','out of bounds',
    'missing reference','high baseline','bare unit','extra digit','flat baseline','faint']){
    const {result,n}=await sample({kind});
    assert.equal(result,undefined,kind);
    assert.equal(n,0,kind);
  }
});
