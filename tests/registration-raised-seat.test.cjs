'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

// The synthetic table puts all three left measurements, two opposite
// dimensions and a short count across the upper rules of their cells.
const source=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const script=new vm.Script(source.replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'paint=draw;window.check=readBoundarySeat;window.SnoteRegistrationCrop=Object.freeze({choose,'));
async function run({offset=.4,unit='명',other='7',line='7',score=95,min=.98,kind='normal'}={}){
  const spec={x:10,y:250,width:320,height:145,dividersY:[25,45,65,85,105],
    rules:[25,45,65,85].flatMap(y=>[76,160,236].map(x=>[x,y,4,20]))};
  const sheet={boxes:[null,null,{y:60,height:25},spec],height:500,width:700};
  let index=0,zoom=0,tall=false,reads=0,units=0;
  function draw(ctx,b,plan,box,factor){
    assert.ok(box.y>=spec.y && box.y+box.height<=spec.y+spec.height);
    assert.ok(box.x>=spec.x && box.x+box.width<=spec.x+spec.width);
    tall=box.height>50;
    zoom=factor;
    return true;
  }
  const ctx={scale(){},fillRect(){},putImageData(){},drawImage(){},getImageData(x,y,w,h){
    const data=new Uint8ClampedArray(w*h*4).fill(255);
    if(!tall)return {data};
    const k=index++%6,step=20*zoom;
    if(kind==='missing'&&k===1)return {data};
    // Unit to the right of the numeric run, present in the luminance histogram.
    for(let j=Math.floor(h/2-step*.24);j<h/2+step*.24;j++)
      data.fill(30,4*(j*w+Math.ceil(w*.88)),4*(j*w+Math.ceil(w*.98)));
    const short=k===5?kind!=='wide':kind==='short'&&k===4;
    const cy=h/2+step*(k<2?-.5:kind==='drift'&&k===3?-.32:-.6);
    const right=Math.round(w*(kind==='misaligned'&&k===5?.45:.65));
    const left=right-Math.round(step*(short?.27:1.2));
    for(let j=Math.round(cy-step*.22);j<cy+step*.22;j++){
      for(let col=left;col<right;col++)if(short||(col-left)%5<3)data.fill(30,4*(j*w+col),4*(j*w+col)+3);
    }
    return {data};
  }};
  const window={addEventListener(){},SnoteLocalLine:{read:async()=>({text:++reads===1?'7':line,confidence:.99,minConfidence:min})}};
  const worker={recognize:async()=>{
    const k=units++;
    return {data:{text:k%2===0?unit:k===1?'7':other,confidence:score}};
  }};
  script.runInNewContext({window,document:{createElement:()=>({getContext:()=>ctx})},draw});
  return window.check(worker,{},sheet,()=>true,false,offset);
}
test('a count across the upper rule needs repeated units, aligned columns and two agreeing engines',async()=>{
  assert.equal(await run(),7);
  for(const kind of ['missing','wide','short','drift','misaligned'])
    assert.equal(await run({kind}),undefined,kind);
  for(const args of [{offset:0},{offset:.49},{unit:'kg'},{score:84},{min:.94},
    {line:'8'},{other:'8'},{line:'0'},{line:'O'}])
    assert.equal(await run(args),undefined,JSON.stringify(args));
});
