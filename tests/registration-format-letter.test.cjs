'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const wide=vm.runInNewContext(src.slice(src.indexOf('  function wideSuffix('),src.indexOf('  function draftFormatHint('))+';wideSuffix');

// Artificial ink runs for a seven-character format and a four-digit model year.
function row({width=33,fill=false,faint=false,extra=false,dash=true,year=true}={}){
  const w=1700,h=110,data=new Uint8ClampedArray(w*h*4).fill(255);
  function box(x,y,a,b,val=0){
    for(let j=y;j<y+b;j++)data.fill(val,(w*j+x)*4,(w*j+x+a)*4);
  }
  function ring(x,a,ink=0){
    box(x,30,a,40,ink);
    box(x+4,34,a-8,32,255);
  }
  for(let i=0;i<5;i++)box(1115+i*34,30,22,40);
  if(dash)box(1285,48,20,4);
  ring(1310,width,faint?135:0);
  if(fill)box(1310,48,width,4);
  if(extra)box(1400,35,5,9);
  box(1470,30,25,40);
  ring(1502,25);
  box(1535,30,14,40);
  if(year)box(1560,30,22,40);
  return {data,width:w,height:h};
}

test('only a distinct wide ring with a narrower reference zero supports a format hint',()=>{
  assert.equal(wide(row(),7),true);
  for(const options of [{width:25},{width:29},{fill:true},{faint:true},{extra:true},{dash:false},{year:false}]){
    assert.equal(wide(row(options),7),false,JSON.stringify(options));
  }
  assert.equal(wide(row(),8),false);
});
