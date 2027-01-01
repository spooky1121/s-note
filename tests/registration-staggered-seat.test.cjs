'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const script=new vm.Script(source.replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'paint=draw;window.check=readStaggeredSeat;window.SnoteRegistrationCrop=Object.freeze({choose,'));

// Blank printed row, three long measurements above it and two displaced
// short overprints below. OCR responses describe only these synthetic blocks.
async function run({kind='',override={},weak=-1,expire=20,pair}={}){
  const cuts=[24,44,64,84,104],spec={x:10,y:250,width:320,height:138,map:[{}],dividersY:cuts,
    rules:cuts.flatMap(y=>[65,149,235].map(x=>[x,y,4,20]))};
  const sheet={boxes:[null,null,{y:60,height:25},spec],height:500,width:700};
  const cell={x:79,y:336,width:80,height:16,map:spec.map};
  if(kind==='modern')spec.layout='modern';
  if(kind==='bad divider')spec.rules[1][0]+=32;
  if(kind==='cropped')sheet.height=370;
  if(kind==='no map')delete spec.map;
  const zoom=[],frames=[];
  let n=0;
  function draw(ctx,bitmap,plan,box,f){
    assert.equal(box,spec);zoom.push(f);
    ctx.getImageData=(_x,_y,w,h)=>{
      const pixels=new Uint8ClampedArray(w*h*4).fill(255);
      function block(x0,t,x1,b){
        for(let j=Math.round(t*f);j<Math.round(b*f);j++)
          pixels.fill(30,4*(w*j+Math.round(x0*f)),4*(w*j+Math.round(x1*f)));
      }
      for(const end of [131,293]){
        block(end-23,25,end,32);
        if(kind!=='missing ruler'||end!==293)block(end-23,45,end,52);
      }
      block(115,71,131,80);
      if(kind==='printed')block(122,90,128,98);
      if(kind==='payload')block(271,90,280,98);
      if(kind==='split')block(112,108,116,116);
      if(kind==='lower')block(126,115,131,122);
      if(kind==='drift')block(113,108,118,116);
      else block(126,108,131,116);
      if(kind!=='alone')block(287,kind==='misaligned'?111:108,293,117);
      if(kind==='ring'){
        for(let j=110*f;j<115*f;j++)pixels.fill(255,4*(w*j+289*f),4*(w*j+291*f));
      }
      return {data:pixels};
    };
    return true;
  }
  const words=['승차정원','최대적재량','kg','연료의 종류','명','7','명','7'];
  if(pair&&kind==='ring'){words.splice(6,0,'0');words.push('0');}
  const window={addEventListener(){},SnoteLocalLine:{read:async()=>{
    const i=n++;
    return {text:override[i]??words[i],confidence:.999,minConfidence:i===weak?.4:.998};
  }}};
  script.runInNewContext({window,draw,document:{createElement(){
    const ctx={scale(){},fillRect(){},drawImage(){}};
    const frame={getContext:()=>ctx};
    frames.push(frame);
    return frame;
  }}});
  let result=await window.check({},sheet,cell,()=>n<expire,pair);
  assert.ok(frames.every(a=>!a.width&&!a.height));
  return {result,n,zoom};
}
test('two complete displaced pairs need a matching, printed single digit at both scales',async()=>{
  assert.deepEqual(await run(),{result:7,n:8,zoom:[3,4]});
  assert.equal((await run({override:{5:'3',7:'3'}})).result,3);
  for(const override of [{0:'승차'},{1:'차량중량'},{2:'mm'},{3:'출력'},{4:'인'},{6:''},
      {5:'8'},{7:'O'},{5:'0',7:'0'},{5:'15',7:'15'}]){
    assert.equal((await run({override})).result,undefined);
  }
  for(let i=0;i<8;i++)assert.equal((await run({weak:i})).result,undefined);
  for(const expire of [0,1,6,8])assert.equal((await run({expire})).result,undefined);
});
test('one displaced glyph, an occupied row, a neighboring digit or another grid cannot qualify',async()=>{
  for(const kind of ['modern','bad divider','no map','cropped','alone','printed','payload',
     'drift','missing ruler','misaligned','lower','split']){
    const {result,n}=await run({kind});
    assert.equal(result,undefined,kind);
    assert.equal(n,0,kind);
  }
});
test('only an observed closed zero confirmed twice can accompany the seat',async()=>{
  const pair={};
  assert.equal((await run({kind:'ring',pair})).result,7);
  assert.deepEqual(pair,{offset:true,maxPayloadKg:0});
  for(const options of [{kind:'solid'},{override:{6:'O'}},{override:{9:'8'}},{weak:9},
                         {expire:9},{expire:10},{override:{8:'3'}}]){
    const candidate={};
    await run({pair:candidate,kind:'ring',...options});
    assert.equal(candidate.maxPayloadKg,undefined);
  }
});
