'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {plan}=require('../assets/registration-regions.js');

// Anonymous ruled lines only. The lower grid extends beyond the frame
// on the left. A second table begins across a blank gutter on the right.
function clipped({gap=false,left=20,omit=-1,second=false,missing=false,extra=false,noRule=false}={}){
  const width=900,height=1260,data=new Uint8Array(width*height).fill(249),right=880;
  const header=[[.16,.48,.64,.80,.87],[.16,.48,.64],[.16,.48,.64],
    [.16],[.04,.16,.48,.64],[.04,.16]];
  for(let i=0;i<=header.length;i++){
    const y=150+36*i;
    data.fill(25,y*width+left,y*width+right+1);
    if(!header[i])break;
    for(const ratio of [0,...header[i],1]){
      const x=left+Math.round((right-left)*ratio);
      for(let j=0;j<36;j++)data[(y+j)*width+x]=25;
    }
  }
  const ys=[640,675,702,729,756,783,827];
  for(const [i,y] of ys.entries()){
    if(omit!==i)data.fill(25,y*width+(gap&&i===3?3:0),y*width+(second?460:430)+1);
    if(i===6)break;
    for(const x of [430,460,...(i?[88,198,312]:[]),...(extra?[164]:[])]){
      if(missing&&i===1&&x===198||noRule&&i===1&&x===430)continue;
      for(let j=y;j<ys[i+1];j++)data[j*width+x]=25;
    }
  }
  return {width,height,data};
}

test('only explicit local analysis receives two inset cells, never an extra upload strip',()=>{
  const image=clipped();
  const online=plan(image,{specsOnly:true});
  const local=plan(image,{specsOnly:true,localOnly:true});
  assert.equal(online.boxes.length,3);
  assert.equal(local.boxes.length,3);
  assert.equal(online.boxes[2].localSpecs,undefined);
  assert.equal(plan(image,{localOnly:true}).boxes[2].localSpecs,undefined);
  const {specManagementNumber:code,seatingCapacity:seats}=local.boxes[2].localSpecs;
  assert.ok(code.x>88&&code.x+code.width<430&&code.y>640&&code.y+code.height<675);
  assert.ok(seats.x>88&&seats.x+seats.width<198&&seats.y>756&&seats.y+seats.height<783);
  delete local.boxes[2].localSpecs;
  assert.deepEqual(local,online);
});

test('ambiguous edges, missing strokes, irregular columns and an inset header fail closed',()=>{
  for(const options of [{gap:true},{left:70},{omit:1},{second:true},{missing:true},{extra:true},{noRule:true}]){
    const result=plan(clipped(options),{specsOnly:true,localOnly:true});
    assert.equal(result?.boxes[2]?.localSpecs,undefined,JSON.stringify(options));
    assert.equal(result?.boxes.length,3,JSON.stringify(options));
  }
});
