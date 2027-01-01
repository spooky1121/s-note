'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const script=new vm.Script(source.replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'paint=draw;window.check=readBoundarySeat;window.SnoteRegistrationCrop=Object.freeze({choose,'));

// Only synthetic ink, empty paper and a thin rule through six cells.
async function run({mode='',score=91,min=.98,unit='명',other='7',second='7',stop=9}={}){
  const spec={x:10,y:250,width:320,height:150,layout:'modern',dividersY:[20,36,52,68,88,105,123],
    rules:[20,36,52].flatMap(y=>[76,160,236].map(x=>[x,y,4,16]))};
  const sheet={boxes:[null,null,{y:60,height:25},spec],height:480,width:680};
  let k,right,step,reads=0,calls=0;
  function draw(ctx,b,plan,box,factor){
    assert.ok(box.y>=spec.y&&box.y+box.height<=spec.y+spec.height);
    assert.ok(box.x>=spec.x&&box.x+box.width<=spec.x+spec.width);
    right=box.x>spec.x+160;
    k=(box.y+9-spec.y-4)/16;
    step=16*factor;
    return true;
  }
  const ctx={scale(){},fillRect(){},putImageData(){},drawImage(){},getImageData(x,y,w,h){
    const data=new Uint8ClampedArray(w*h*4).fill(255);
    const border=(h+step)/2;
    const short=k===3&&!(right&&mode==='long');
    const span=Math.round(step*(short?.27:1.28));
    const center=Math.round(w*(right?.56:mode==='edge'&&k===3?.62:.45));
    const left=center-Math.floor(span/2);
    const cy=border+Math.round(step*(mode==='offset'&&right&&k===2?.12:k===3?-.055:.045));
    data.fill(135,4*(border*w),4*((border+1)*w));
    if(k===1)for(let j=border+2;j<=border+3;j++)data.fill(30,4*(j*w+1),4*(j*w+10));
    if(!(mode==='empty'&&k===1&&right)&&!(mode==='rule'&&k===3&&!right))
      for(let j=cy-Math.floor(step*.25);j<cy+Math.ceil(step*.25);j++){
        for(let col=left;col<left+span;col++)
          if(short||(col-left)%6<4)data.fill(30,4*(j*w+col),4*(j*w+col)+3);
        if(mode==='second'&&k===3&&!right)data.fill(30,4*(j*w+center+step*.6),4*(j*w+center+step*.8));
      }
    return {data};
  }};
  const window={addEventListener(){},SnoteLocalLine:{read:async()=>({
    text:['명','7',unit,second][reads++],confidence:.99,minConfidence:min
  })}};
  const worker={recognize:async()=>({data:{text:['명','7','명',other][calls++],confidence:score}})};
  script.runInNewContext({window,document:{createElement:()=>({getContext:()=>ctx})},draw});
  return window.check(worker,{},sheet,()=>reads<stop);
}
test('a short value crossing a level divider needs all six cells and two matching units and digits on both engines',async()=>{
  assert.equal(await run(),7);
  for(const mode of ['long','edge','offset','empty','rule','second'])
    assert.equal(await run({mode}),undefined,mode);
  for(const args of [{score:84},{min:.94},{unit:'kg'},{other:'8'},{second:'8'},
    {other:'0',second:'0'},{other:'17',second:'17'},{stop:4}])
    assert.equal(await run(args),undefined,JSON.stringify(args));
});
