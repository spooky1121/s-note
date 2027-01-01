'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=new vm.Script(fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8')
  .replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
    'paint=draw;window.check=trailerSeatMark;window.SnoteRegistrationCrop=Object.freeze({choose,'));

async function read({raised=false,extra=false,weak=-1,override={},stop=9,layout='legacy'}={}){
  const cuts=[24,44,64,84,104],spec={layout,x:10,y:250,width:320,height:138,
    dividersY:cuts,rules:cuts.flatMap(y=>[65,149,235].map(x=>[x,y,4,20]))};
  const sheet={boxes:[null,null,{y:60,height:25},spec],height:500,width:700};
  const words=raised?['명','0','0명','0','0명']:['0 명','0명'];
  const frames=[];
  let count=0;
  function draw(ctx,bmp,plan,box,f){
    assert.equal(box.x,79);
    assert.equal(box.width,80);
    ctx.getImageData=(_x,_y,w,h)=>{
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      if(raised){
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const r=Math.hypot((x/f-53)/3,(y/f-7)/4);
          if(Math.abs(r-1)<.3||y===7*f||extra&&x===40*f&&y===5*f)
            data.fill(0,(y*w+x)*4,(y*w+x+1)*4);
        }
      }
      return {data};
    };
    return true;
  }
  const window={addEventListener(){},SnoteLocalLine:{async read(){
    const i=count++;
    return {text:override[i]??words[i],confidence:.999,minConfidence:i===weak?.33:.999};
  }}};
  script.runInNewContext({window,draw,document:{createElement(){
    const ctx={scale(){},fillRect(){},drawImage(){},putImageData(){}};
    const frame={getContext:()=>ctx};frames.push(frame);return frame;
  }}});
  const result=await window.check({},sheet,()=>count<stop);
  assert.ok(frames.every(a=>!a.width&&!a.height));
  return result;
}
test('trailer zero requires two complete readings in one measured column',async()=>{
  for(const raised of [true,false]){
    assert.equal(await read({raised}),true);
    for(let i=raised?1:0;i<(raised?5:2);i++){
      assert.equal(await read({raised,weak:i}),false);
      assert.equal(await read({raised,override:{[i]:'0kg'}}),false);
      assert.equal(await read({raised,stop:i+1}),false);
    }
  }
  assert.equal(await read({layout:'modern'}),false);
  assert.equal(await read({raised:true,extra:true}),false);
});
