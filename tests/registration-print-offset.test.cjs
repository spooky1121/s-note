'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

// Exercise the measured registration strip routine with synthetic strokes.
// No photo, real identifier or network access is needed.
const src=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const helper=src.slice(src.indexOf('  function offsetNumbers('),src.indexOf('  async function compose('));
function table(offset,visible=8,broken=false){
  const width=400,height=280,dividersY=[40,80,120,160,200];
  const rules=dividersY.flatMap(y=>[80,180,290].map(x=>[x,y,3,40]));
  if(broken)rules.pop();
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  function bar(x,y,w,h,ink){
    for(let i=y;i<y+h;i++)for(let j=x;j<x+w;j++){
      const p=4*(i*width+j);
      data.fill(ink,p,p+3);
    }
  }
  for(const y of dividersY)bar(0,y,400,2,152);
  for(let i=0;i<visible;i++){
    const left=i%2===0?105:315,top=dividersY[i>>1]+12+offset;
    for(let k=0;k<3;k++)bar(left+10*k,top,4,16,32);
  }
  const ctx={scale(){},getImageData(){return {data};},putImageData(){}};
  const document={createElement:()=>({getContext:()=>ctx})};
  const find=vm.runInNewContext(helper+';offsetNumbers',{document,paint:()=>true,balance:()=>{}});
  return {result:find(null,null,{width,height,dividersY,rules},1),data};
}

test('a common print displacement is detected in both directions, preserving ink on the line',()=>{
  for(const offset of [-14,14]){
    const {result,data}=table(offset);
    assert.ok(Math.abs(result.shift-offset/40)<.03);
    const y=offset>0?80:40;
    assert.equal(data[4*(400*y+98)],255);
    assert.ok(data[4*(400*y+106)]<155);
  }
});
test('centred, incomplete or inconsistent tables retain their original crops',()=>{
  assert.equal(table(0).result,null);
  assert.equal(table(14,4).result,null);
  assert.equal(table(-14,8,true).result,null);
});
