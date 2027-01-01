'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8')
  .replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'paint=draw;window.check=readSeparatedSeat;window.SnoteRegistrationCrop=Object.freeze({choose,'));

async function sample({kind,override={},stop=5,count='12'}={}){
  const cuts=[24,44,64,84,104],spec={x:10,y:245,width:320,height:138,dividersY:cuts,
    rules:cuts.flatMap(y=>[65,149,235].map(x=>[x,y,4,20]))};
  const sheet={boxes:[null,null,{y:70,height:25},spec],height:500,width:700};
  if(kind==='modern')spec.layout='modern';
  if(kind==='missing column')spec.rules.splice(2,1);
  if(kind==='misaligned')spec.rules[4][0]+=20;
  if(kind==='cropped')sheet.height=340;
  if(kind==='map')spec.map=[{}];
  if(kind==='outside')spec.x=300;
  let n=0;
  const zoom=[],frames=[];
  function draw(ctx,bitmap,plan,cell,f){
    assert.deepEqual([cell.x,cell.y,cell.width,cell.height],[79,331,80,16]);
    zoom.push(f);
    ctx.getImageData=(_x,_y,w,h)=>{
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      const block=(l,t,r,b)=>{
        for(let j=t*f;j<b*f;j++)data.fill(30,4*(w*j+l*f),4*(w*j+r*f));
      };
      if(kind!=='absent')block(71,3,79,13);
      if(kind!=='unit only'){
        block(43,kind==='clipped'?0:4,46,13);
        if(kind!=='single')block(49,4,52,kind==='offset'?10:13);
        if(kind==='third')block(38,4,41,13);
      }
      if(kind==='faint')data.fill(230);
      return {data};
    };
    return true;
  }
  const words=[count+' 명',count,count+'명',count];
  const window={addEventListener(){},SnoteLocalLine:{read:async()=>{
    const i=n++;
    return {text:words[i],confidence:.999,minConfidence:.998,
      scores:i===0?[.999,.999,.55,.94]:[.999,.999,.948],...override[i]};
  }}};
  script.runInNewContext({window,draw,document:{createElement(){
    const ctx={scale(){},fillRect(){},drawImage(){},putImageData(){}};
    const frame={getContext:()=>ctx};
    frames.push(frame);
    return frame;
  }}});
  const result=await window.check({},sheet,()=>n<stop);
  assert.ok(frames.every(a=>!a.width&&!a.height));
  return {result,n,zoom};
}

test('distant units need two full readings and both isolated counts from the same measured cell',async()=>{
  for(const count of ['12','23','60'])assert.deepEqual(await sample({count}),{result:Number(count),n:4,zoom:[2,3]});
  for(const count of ['00','09','61','93'])assert.equal((await sample({count})).result,undefined);
  for(const stop of [0,1,2,3,4])assert.equal((await sample({stop})).result,undefined);
});

test('conflicts, missing unit, weak glyphs and unaligned score lists remain unresolved',async()=>{
  for(const override of [
    {0:{text:'12°명'}},{0:{text:'12'}},{0:{text:'12명'}},{0:{scores:null}},
    {0:{scores:[.99,.99,.8,.899]}},{0:{scores:[.99,.93,.8,.95]}},
    {1:{text:'13'}},{1:{confidence:.96}},{2:{text:'18명'},3:{text:'18'}},
    {2:{scores:[NaN,.99,.99]}},{3:{text:'1'}},{3:{minConfidence:.94}}])
    assert.equal((await sample({override})).result,undefined);
});

test('the wrong row, unsafe bounds and irregular ink are rejected before recognition',async()=>{
  for(const kind of ['modern','missing column','misaligned','cropped','map','outside',
    'absent','unit only','clipped','single','offset','third','faint']){
    const {result,n}=await sample({kind});
    assert.equal(result,undefined,kind);assert.equal(n,0,kind);
  }
});
