'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {plan,mappedY}=require('../assets/registration-regions.js');

const retry={specsOnly:true,purchase:true,traceOnly:true};
// Two short vertical marks beside the printed management label are
// intentionally shorter than the table boundaries. No real documents.
function sheet({broken=-1,owner=true,columns=true,spec=true,noise=true}={}){
  const width=960,height=1344,data=new Uint8Array(width*height).fill(242);
  const put=(x,y)=>{data[width*y+x]=65;};
  function grid(x,y,w,rows,missing=-1){
    for(let k=0;k<=rows.length;k++){
      if(k!==missing)for(let u=0;u<=w;u++)put(x+u,y+k*32);
      if(k===rows.length)break;
      for(const t of [0,...rows[k],1]){
        for(let v=0;v<32;v++)put(x+Math.round(w*t),y+k*32+v);
      }
    }
  }
  const a=columns?[.16,.50,.66,.8,.89]:[.16,.66,.80,.89];
  grid(80,172,800,[a,[.16,.50,.66,.85],[.16,.50,.66],[.16],
    owner?[.06,.16,.50,.66]:[.06,.16],[.06,.16]],broken);
  if(spec)grid(80,472,400,[[.30],...Array(5).fill([.27,.50,.76])]);
  if(noise)for(let y=480;y<496;y++)for(let x of [300,315])put(x,y);
  return {width,height,data};
}
test('a single complete grid on a resampled sheet keeps all private cells outside the OCR strips',()=>{
  for(const inverse of [false,true]){
    const image=sheet();
    if(inverse)image.data.reverse();
    const copy=image.data.slice(),result=plan(image,retry);
    assert.equal(result?.boxes.length,4);
    assert.deepEqual(image.data,copy);
    assert.equal(result.angle,inverse?Math.PI:0);
    const [first,second,third,spec]=result.boxes;
    for(const box of [first,third]){
      assert.ok(box.numberCell.x+box.numberCell.width<=box.x-4);
      assert.ok(box.x>480);
    }
    assert.ok(first.date.y+first.date.height<172);
    assert.ok(second.y>204&&second.y+second.height<236);
    assert.ok(spec.x+spec.width<480);
    for(let x=third.x;x<third.x+third.width;x++)assert.ok(mappedY(third.map,x,third.y+third.height)<268);
    for(let x=spec.x;x<spec.x+spec.width;x++)assert.ok(mappedY(spec.map,x,spec.y)>472);
  }
});
test('recovery requires both purchase and specification mode and a complete, unambiguous sheet',()=>{
  const good=sheet();
  assert.equal(plan(good,{traceOnly:true,specsOnly:true}),null);
  assert.equal(plan(good,{traceOnly:true,purchase:true}),null);
  for(const option of [{owner:false},{spec:false},{columns:false},{broken:3},{broken:4},{broken:5},{broken:6}])
    assert.equal(plan(sheet(option),retry),null,JSON.stringify(option));
  const opposite=good.data.slice().reverse();
  for(let i=0;i<opposite.length;i++)good.data[i]=Math.min(opposite[i],good.data[i]);
  assert.equal(plan(good,retry),null);
});
