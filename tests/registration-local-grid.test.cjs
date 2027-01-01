'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {localLegacyGrid}=require('../assets/registration-regions.js');

function scan({fault,dx=0,dy=0}={}){
  const width=560,height=790,data=new Uint8Array(width*height).fill(255);
  const header={width,height,cx:width/2,cy:height/2,scale:1,angle:0,boxes:[
    {x:284+dx,y:96+dy,width:264,height:19,date:{},numberCell:{}},
    {x:12+dx,y:118+dy,width:536,height:19},
    {x:284+dx,y:140+dy,width:264,height:19,legacyHeader:true,numberCell:{}}
  ]};
  const ys=[400,417,432,447,462,477,507].map(y=>y+dy);
  const xs=[12,67,135,202,272,283].map(x=>x+dx);
  for(let j=0;j<ys.length;j++){
    if(fault==='missing row'&&j===3)continue;
    for(let x=xs[0];x<=xs[4];x++){
      if(fault==='fragment'&&j===2&&x>xs[3])continue;
      data[ys[j]*width+x]=220;
    }
  }
  for(let j=0;j<xs.length;j++){
    if(fault==='no gutter'&&j===5)continue;
    const start=(j===2||j===3)&&fault!=='paired first'?ys[1]:ys[0];
    for(let y=start;y<=ys[6];y++){
      if(fault==='broken divider'&&j===1&&y>ys[3]&&y<ys[4])continue;
      data[y*width+xs[j]]=219;
    }
  }
  if(fault==='gap')data.fill(50,width*302,width*320);
  if(fault==='another divider')for(let y=ys[1];y<ys[6];y++)data[y*width+175]=220;
  return {image:{data,width,height},header};
}
test('local legacy table measures all six rows without modifying the approved header or pixels',()=>{
  for(const [dx,dy] of [[0,0],[4,8]]){
    const {image,header}=scan({dx,dy}),before=structuredClone(header),pixels=image.data.slice();
    const grid=localLegacyGrid(image,header);
    assert.equal(grid.x,13+dx);assert.equal(grid.y,400+dy);
    assert.equal(grid.width,258);assert.equal(grid.height,107);
    assert.deepEqual(grid.dividersY,[17,32,47,62,77]);
    assert.equal(grid.rules.length,15);
    assert.equal(grid.map.length,7);
    assert.deepEqual(header,before);
    assert.deepEqual(image.data,pixels);
  }
});
test('ambiguous, partial, unanchored or previously measured sheets remain unavailable',()=>{
  for(const fault of ['missing row','fragment','no gutter','paired first','broken divider','gap','another divider']){
    const {image,header}=scan({fault});
    assert.equal(localLegacyGrid(image,header),undefined,fault);
  }
  const {image,header}=scan();
  for(const change of [{localSheet:{}},{angle:.03},{scale:1.5},{cx:0},{boxes:[...header.boxes,{}]}])
    assert.equal(localLegacyGrid(image,{...header,...change}),undefined);
  delete header.boxes[2].legacyHeader;
  assert.equal(localLegacyGrid(image,header),undefined);
});
