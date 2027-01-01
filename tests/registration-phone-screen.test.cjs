'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const regions=require('../assets/registration-regions.js');
const source=readFileSync(require.resolve('../assets/registration-crop.js'),'utf8')
  .replace('Object.freeze({choose,','Object.freeze({locate,choose,');
const noop=()=>{};
// Exclude paper-frame candidates to isolate the phone screen checks.
const env={window:{addEventListener:noop},Uint8Array,Uint8ClampedArray,
  SnoteRegistrationRegions:{...regions,paperFrames:()=>[]}};
vm.runInNewContext(source,env);
// All strokes are synthetic. The dark letterbox bars enclose a bright
// paper scan with a scanline shadow crossing its first address row.
function read({owner=true,broken=-1,spec=true,multiple=false,purchase=true,audit=true}={}){
  const width=500,height=1140,top=210;
  const data=new Uint8ClampedArray(width*height*4);
  data.fill(255,4*width*top,4*width*(top+690));
  function draw(x,y,w,h,level){
    for(let j=y+top;j<y+top+h;j++)data.fill(level,4*(j*width+x),4*(j*width+x+w));
  }
  function table(x,y,w,pitch,rows,missing=-1){
    for(let i=0;i<=rows.length;i++){
      if(i!==missing)draw(x,y+i*pitch,w+1,1,90);
      if(i===rows.length)break;
      for(const edge of [0,...rows[i],1])draw(x+Math.round(w*edge),y+i*pitch,1,pitch,90);
    }
  }
  table(15,94,470,19,[[.15,.50,.65,.80,.87],[.15,.50,.65],[.15,.50,.65],[.15],
    owner?[.04,.15,.50,.65]:[.04,.15],[.04,.15]],broken);
  draw(0,160,width,1,221);
  if(spec)table(15,353,225,15,[[.28],...Array(5).fill([.28,.50,.76])]);
  if(multiple)draw(0,258,width,55,0);
  const ctx={fillRect:noop,save:noop,translate:noop,rotate:noop,restore:noop,drawImage:noop,
    getImageData:()=>({data})};
  const copy=data.slice();
  const plan=env.window.SnoteRegistrationCrop.locate({width,height},{},ctx,audit,purchase);
  assert.deepEqual(data,copy);
  return plan;
}
test('a letterboxed scan uses all four independently measured strips',()=>{
  const plan=read();
  assert.equal(plan?.boxes.length,4);
  const [first,model,vin,spec]=plan.boxes;
  assert.equal(plan.scale,1.5);
  assert.equal(plan.angle,0);
  for(const row of [first,vin])assert.ok(row.x>375&&row.numberCell.x+row.numberCell.width<row.x);
  assert.ok(model.y>113*plan.scale&&model.y+model.height<132*plan.scale);
  assert.ok(vin.y+vin.height<151*plan.scale);
  assert.ok(spec.x+spec.width<240*plan.scale);
});
test('screen recovery rejects missing guards, extra bands and non-purchase flows',()=>{
  for(const option of [{purchase:false},{audit:false},{multiple:true},{owner:false},{spec:false},
    {broken:3},{broken:4},{broken:5},{broken:6}])assert.ok(!read(option),JSON.stringify(option));
});
