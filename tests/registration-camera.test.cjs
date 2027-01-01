'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {plan,mappedY}=require('../assets/registration-regions.js');

// Synthetic rules and marks only. The first three rows are vehicle cells,
// with the two identifier values to the left of the middle divider.
function paper({compact=false,landscape=false,extend=false,overhang=false,broken=false,missing=-1}={}){
  const width=compact?580:960,height=compact?820:landscape?700:1230;
  const left=compact?30:70,right=width-left,top=compact?142:160,pitch=compact?16:35;
  const data=new Uint8Array(width*height).fill(242);
  const bands=[[.15,.48,.64,.80,.87],[.15,.48,.64],[.15,.48,.64],[.15],[.04,.15,.48,.64],[.04,.15]];
  for(let j=0;j<=bands.length;j++){
    const y=top+j*pitch;
    if(missing!==j)data.fill(36,y*width+left-(extend?25:0),y*width+right+1+(overhang&&j===3?30:0));
    if(!bands[j])break;
    for(const r of [0,...bands[j],1]){
      if(broken&&(overhang?j===2&&r===1:j===1&&r===0))continue;
      const x=left+Math.round((right-left)*r);
      for(let t=0;t<pitch;t++)data[(y+t)*width+x]=36;
    }
    if(compact){
      for(const r of [.08,.31,.58,.73]){
        const x=left+Math.round((right-left)*r);
        for(let t=2;t<pitch-2;t++)data[(y+t)*width+x]=65;
      }
    }
  }
  return {image:{width,height,data},left,right,top,pitch};
}

function turn({width,height,data},degrees){
  const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const result=new Uint8Array(width*height).fill(242);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const dx=x-width/2,dy=y-height/2;
    const u=Math.round(width/2+c*dx+s*dy),v=Math.round(height/2-s*dx+c*dy);
    if(u>=0&&v>=0&&u<width&&v<height)result[y*width+x]=data[v*width+u];
  }
  return {width,height,data:result};
}

function verify(sheet,degrees=0){
  const {image,left,right,top,pitch}=sheet;
  const result=plan(degrees?turn(image,degrees):image,{specsOnly:true});
  assert.equal(result?.boxes.length,3);
  const [first,model,third]=result.boxes;
  assert.ok(Math.abs(result.angle+degrees*Math.PI/180)<.01);
  assert.ok(model.x>left&&model.x+model.width<right);
  const middle=left+(right-left)*.48;
  for(const b of [first,third]){
    assert.ok(b.x>middle);
    assert.ok(b.numberCell.x+b.numberCell.width<middle);
  }
  for(let x=third.x+.5;x<third.x+third.width;x+=3)
    assert.ok(mappedY(third.map,x,third.y+third.height)<top+3*pitch);
}

test('a compressed grid distinguishes full dividers from near-height glyphs',()=>{
  verify(paper({compact:true}));
  for(const missing of [1,3,5])
    assert.equal(plan(paper({compact:true,missing}).image,{specsOnly:true}),null);
});

test('an extension in a single margin needs a measured outer border on every vehicle row',()=>{
  verify(paper({extend:true}));
  assert.equal(plan(paper({extend:true,broken:true}).image,{specsOnly:true}),null);
});

test('an overhanging stroke needs a continuous divider at the end of the vehicle row',()=>{
  verify(paper({overhang:true}));
  assert.equal(plan(paper({overhang:true,broken:true}).image,{specsOnly:true}),null);
});

test('folded photos at phone angles retain both identifier cuts and exclude owner rows',()=>{
  for(const degrees of [-10.5,10.5]){
    verify(paper({landscape:true}),degrees);
    assert.equal(plan(turn(paper({landscape:true,missing:3}).image,degrees),{specsOnly:true}),null);
  }
});
