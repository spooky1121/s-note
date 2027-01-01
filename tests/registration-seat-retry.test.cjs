'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

// Test the private count verifier with synthetic measurements only. The
// crop's public methods and available identifiers remain unchanged.
const source=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const script=new vm.Script(source.replace('window.SnoteRegistrationCrop=Object.freeze({choose,',
  'offsetNumbers=measure;paint=draw;window.check=fullLegacySeat;window.SnoteRegistrationCrop=Object.freeze({choose,'));
const good={text:'7명',confidence:.99,minConfidence:.98};
async function run({prior,shift,offsets,reads,stopAfter=6,modern=false}){
  const samples=[],canvas={getContext:()=>({fillRect(){},scale(){}})};
  const window={addEventListener(){},SnoteLocalLine:{read:async()=>reads.shift()}};
  const spec={y:150,height:200,dividersY:Array(modern?7:5)};
  const sheet={boxes:[null,null,null,spec],height:500};
  const cell={x:120,y:260,width:99,height:20};
  const measure=(_b,_s,_spec,zoom)=>{
    const value=offsets?.shift();
    return value&&{shift:value,step:24*zoom,canvas:{}};
  };
  script.runInNewContext({window,document:{createElement:()=>canvas},measure,
    draw(_ctx,_bitmap,_sheet,box,zoom){
      assert.equal(box.x,cell.x);
      assert.equal(box.width,cell.width);
      assert.equal(box.y,cell.y);
      samples.push([zoom,box.height]);
      return true;
    }});
  const count=await window.check({},sheet,cell,()=>samples.length<stopAfter,prior,shift);
  assert.equal(canvas.width||0,0);
  return {count,samples};
}
test('restoring one pixel inside the rule still needs a matching unit and two clear counts',async()=>{
  const same=(change={},more={})=>run({prior:'7명',reads:[good,{...good,...change}],...more});
  assert.deepEqual(await same(),{count:7,samples:[[2,21],[3,21]]});
  for(const read of [{text:'7'},{text:'8명'},{text:'67명'},{text:'오명'},{confidence:.979},{minConfidence:.949}])
    assert.equal((await same(read)).count,undefined);
  for(const more of [{modern:true},{prior:'5명'},{offsets:[.31]},{reads:[good]},{stopAfter:1}])
    assert.equal((await same({},more)).count,undefined);
});
test('a measured shift needs four matching counts before and after extending the lower edge',async()=>{
  const shifted=(options={})=>run({shift:.3,offsets:[.3,.31],reads:Array(4).fill(good),...options});
  assert.deepEqual(await shifted(),{count:7,samples:[[2,20],[2,26],[3,20],[3,26]]});
  for(const options of [{offsets:[.3]},{offsets:[.3,.35]},{offsets:[.3,-.31]},{offsets:[.25,.3]},
      {reads:[good,good,good,{...good,text:'5명'}]},{stopAfter:4}])
    assert.equal((await shifted(options)).count,undefined);
});
