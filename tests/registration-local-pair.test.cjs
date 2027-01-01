'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {localLegacyCells,mappedY}=require('../assets/registration-regions.js');

const header={x:54,y:180,span:850,pitch:35};
function paper({cut=-1,missing=-1,border=0,gap=false,shift=0,split=false}={}){
  const width=960,height=1320,data=new Uint8Array(width*height).fill(220);
  const put=(x,y)=>{data[y*width+x+shift]=40;};
  const ys=[665,700,725,750,775,800,845];
  for(const [j,y] of ys.entries()){
    if(j!==missing)for(let i=46;i<=454;i++)put(i,y);
    if(j>=6)break;
    const columns=[46,454,479,...(j?[140,250,346]:[])];
    for(const x of columns){
      if(x===border||j===cut&&x===250)continue;
      for(let v=y;v<=ys[j+1];v++)put(x,v);
    }
    if(split&&j)for(let v=y;v<=ys[j+1];v++)put(266,v);
  }
  if(gap)data.fill(28,500*width,530*width);
  return {width,height,data};
}

test('only the two value cells below the measured legacy header are returned',()=>{
  const image=paper(),before=image.data.slice();
  const cells=localLegacyCells(image,header);
  assert.deepEqual(Object.keys(cells).sort(),['seatingCapacity','specManagementNumber']);
  for(const [cell,left,right,top,bottom] of [[cells.specManagementNumber,140,454,665,700],
      [cells.seatingCapacity,140,250,775,800]]){
    assert.ok(cell.x>left&&cell.x+cell.width<right);
    for(let x=cell.x;x<cell.x+cell.width;x++){
      assert.ok(mappedY(cell.map,x,cell.y)>top);
      assert.ok(mappedY(cell.map,x,cell.y+cell.height)<bottom);
    }
  }
  assert.deepEqual(image.data,before);
});
test('a missing ruling, ambiguous column, separate sheet, or displaced grid fails closed',()=>{
  for(const opts of [{cut:2},{missing:3},{border:46},{border:454},{border:479},{gap:true},{shift:80},{split:true}])
    assert.equal(localLegacyCells(paper(opts),header),undefined,JSON.stringify(opts));
  for(const guide of [null,{...header,y:340},{...header,pitch:21},{...header,span:500}])
    assert.equal(localLegacyCells(paper(),guide),undefined);
});

test('a receding sheet needs the measured inset border, both complete grids and a narrow gutter',()=>{
  const width=975,height=1300,guide={x:26,y:200,span:940,pitch:43,inset:true};
  const ys=[761,798,826,853,881,909,958];
  function sample(missing=-1,ambiguous=false){
    const data=new Uint8Array(width*height).fill(230);
    const mark=(x,y)=>{data[width*y+x]=56;};
    for(const [j,y] of ys.entries()){
      for(let i=70;i<=508;i++)mark(i,y);
      if(j===6)break;
      for(const x of [70,508,532,...(j?[159,272,386]:[])]){
        if(j===missing&&x===70)continue;
        for(let v=y;v<ys[j+1];v++)mark(x,v);
      }
      if(ambiguous)for(let v=y;v<ys[j+1];v++)mark(84,v);
    }
    return {width,height,data};
  }
  const cells=localLegacyCells(sample(),guide);
  assert.ok(cells?.specManagementNumber.x>159&&cells?.seatingCapacity.y>881);
  assert.equal(localLegacyCells(sample(4),guide),undefined);
  assert.equal(localLegacyCells(sample(-1,true),guide),undefined);
  assert.equal(localLegacyCells(sample(),{...guide,inset:false}),undefined);
});

test('a tilted outer line is remeasured through the tall code row, never extrapolated alone',()=>{
  const width=960,height=1300,guide={x:110,y:190,span:760,pitch:32};
  const ys=[618,646,667,688,709,730,766];
  function sample(broken=false){
    const data=new Uint8Array(width*height).fill(226);
    const mark=(x,y)=>{data[y*width+x]=45;};
    const left=y=>Math.round(78+(y-618)*.2);
    for(const [j,y] of ys.entries()){
      for(let x=left(y);x<=475;x++)mark(x,y);
      if(j===6)break;
      for(let v=y;v<ys[j+1];v++){
        if(!broken||j){
          const radius=j===0?0:j===5?2:1;
          for(let dx=-radius;dx<=radius;dx++)mark(left(v)+dx,v);
        }
        for(const x of [475,499,...(j?[176,274,371]:[])])mark(x,v);
      }
    }
    return {width,height,data};
  }
  const cells=localLegacyCells(sample(),guide);
  assert.equal(cells?.seatingCapacity.receding,true);
  assert.equal(localLegacyCells(sample(true),guide),undefined);
});
