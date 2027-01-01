'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {plan,mappedY}=require('../assets/registration-regions.js');

// Synthetic geometry only. The last three bands stand in for the
// address of use, the owner and the owner's address.
function sheet({bend=0,missing=-1,address=[.04,.15],noise=[.52,.58],revised=false}={}){
  const width=900,height=1250,data=new Uint8Array(width*height).fill(248);
  const rows=[[.15,.48,.64,.8,.865],[.15,.48,.64],[.15,.48,.64],
    [.15],[.04,.15,.48,...noise,.64],address];
  if(revised)rows.pop();
  const curve=x=>bend*Math.sin((x-450)/100);
  for(let j=0;j<=rows.length;j++){
    const y=190+34*j;
    if(j!==missing)for(let x=50;x<=850;x++)data[Math.round(y+curve(x))*width+x]=40;
    if(!rows[j])break;
    for(const ratio of [0,...rows[j],1]){
      const x=50+Math.round(800*ratio);
      for(let i=0;i<34;i++)data[Math.round(y+i+curve(x))*width+x]=40;
    }
  }
  return {image:{width,height,data},curve};
}

test('curved rules and tall strokes in the owner label preserve both masked cuts',()=>{
  for(const bend of [0,5,-5]){
    const {image,curve}=sheet({bend});
    const found=plan(image,{specsOnly:true});
    assert.ok(found);
    assert.equal(found.boxes.length,3);
    const [first,model,third]=found.boxes;
    for(const box of [first,third]){
      assert.ok(box.x>434);
      assert.ok(box.numberCell.x+box.numberCell.width<434);
    }
    assert.ok(model.x<60);
    // The renderer samples fractional columns, including at the ends.
    for(const [j,b] of found.boxes.entries()){
      for(let x=b.x+.3;x<b.x+b.width;x+=3){
        assert.ok(mappedY(b.map,x,b.y)>190+34*j+curve(x));
        assert.ok(mappedY(b.map,x,b.y+b.height)<190+34*(j+1)+curve(x));
      }
    }
  }
});

test('curvature cannot replace a missing boundary or an inconsistent address column',()=>{
  for(const options of [{missing:2},{missing:3},{missing:4},{missing:5},{missing:6},
    {address:[.04,.20]},{noise:[.32]}]){
    assert.equal(plan(sheet({bend:5,...options}).image,{specsOnly:true}),null);
  }
});

test('a folded form needs both outside borders even when rules extend into the margins',()=>{
  const width=1200,height=840;
  function folded(skip){
    const data=new Uint8Array(width*height).fill(248);
    const bands=[[.17,.5,.66,.81,.87],[.17,.5,.66],[.17,.5,.66],
      [.17],[.04,.17,.5,.66],[.04,.17]];
    for(let i=0;i<=bands.length;i++){
      const top=155+45*i;
      data.fill(30,top*width+6,top*width+1194);
      if(!bands[i])break;
      for(const ratio of [0,...bands[i],1]){
        if(i===1&&ratio===skip)continue;
        const x=75+Math.round(1050*ratio);
        for(let y=top;y<top+45;y++)data[y*width+x]=30;
      }
    }
    return plan({width,height,data},{specsOnly:true});
  }
  const result=folded();
  assert.ok(result);
  assert.equal(result.boxes.length,3);
  const [first,model,third]=result.boxes;
  assert.ok(model.x>75&&model.x+model.width<1125);
  assert.ok(first.x>600&&third.x>600);
  assert.ok(third.y+third.height<290);
  assert.equal(folded(0),null);
  assert.equal(folded(1),null);
});

test('a double stroke on a revised layout still requires the modern lower table',()=>{
  function revised(stroke){
    const {image}=sheet({revised:true,noise:[stroke]});
    const {data,width}=image;
    const heights=[26,21,21,21,34,21,58,22];
    let top=555;
    for(let j=0;j<=heights.length;j++){
      data.fill(28,top*width+50,top*width+451);
      if(j===heights.length)break;
      const parts=j>0&&j<4?[.26,.48,.735]:[.26];
      for(const ratio of [0,...parts,1]){
        const x=50+Math.round(400*ratio);
        for(let y=top;y<top+heights[j];y++)data[y*width+x]=28;
      }
      top+=heights[j];
    }
    return plan(image,{specsOnly:true});
  }
  const result=revised(.628);
  assert.equal(result?.boxes[3]?.layout,'modern');
  assert.ok(result.boxes[2].y+result.boxes[2].height<292);
  assert.equal(revised(.58),null);
  assert.equal(plan(sheet({revised:true,noise:[.628]}).image,{specsOnly:true}),null);
});

test('the curled lower edge stays inside the specification grid and needs the left border',()=>{
  const rise=x=>Math.max(0,x-370)*.08;
  function curved(missingLeft){
    const {image}=sheet();
    const {data,width}=image;
    for(let i=0;i<=6;i++){
      const top=500+36*i;
      for(let x=50;x<=450;x++)data[Math.round(top-(i===6?rise(x):0))*width+x]=35;
      if(i===6)break;
      for(const r of [0,...(i===0?[.28]:[.27,.5,.74]),1]){
        if(missingLeft&&r===0)continue;
        const x=50+Math.round(400*r);
        for(let j=0;j<36-(i===5?rise(x):0);j++)data[(top+j)*width+x]=35;
      }
    }
    return plan(image,{specsOnly:true});
  }
  const spec=curved(false)?.boxes[3];
  assert.ok(spec);
  assert.ok(spec.x>50&&spec.x+spec.width<450);
  for(let x=spec.x+.2;x<spec.x+spec.width;x+=.5){
    assert.ok(mappedY(spec.map,x,spec.y+spec.height)<716-rise(x));
  }
  assert.equal(curved(true)?.boxes.length,3);
});
