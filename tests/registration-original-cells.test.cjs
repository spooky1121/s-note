'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');

test('original-size local cells require the same tracked frame and never extend the outgoing strips',()=>{
  const source=readFileSync(require.resolve('../assets/registration-crop.js'),'utf8')
    .replace('Object.freeze({choose,','Object.freeze({locate,choose,');
  function check({tracked=true,purchase=true,angle=0,accept=true}={}){
    const canvas={},bitmap={width:720,height:960},calls=[];
    const cells={specManagementNumber:{},seatingCapacity:{}};
    const boxes=[{y:117},{x:100,width:555},{y:163,trackedAddress:tracked,legacyHeader:true}];
    const noop=()=>{};
    const context={fillRect:noop,save:noop,translate:noop,rotate:noop,drawImage:noop,restore:noop,
      getImageData:()=>({data:new Uint8Array(canvas.width*canvas.height*4)})};
    const env={window:{addEventListener:noop},SnoteRegistrationRegions:{
      paperFrames:()=>[],
      plan:({width,height})=>width===bitmap.width?{width,height,angle,boxes}:null,
      localLegacyCells:(image,guide)=>{
        calls.push(image.width);
        if(image.width!==bitmap.width||!accept)return;
        assert.equal(guide.x,boxes[1].x);
        assert.equal(guide.span,boxes[1].width);
        assert.equal(guide.y,boxes[0].y);
        assert.equal(guide.pitch,23);
        return cells;
      }
    }};
    vm.runInNewContext(source,env);
    const result=env.window.SnoteRegistrationCrop.locate(bitmap,canvas,context,true,purchase);
    assert.equal(result.boxes,boxes);
    assert.equal(result.boxes.length,3);
    assert.equal(result.boxes[2].localSpecs,undefined);
    return {calls,found:result.localSheet?.boxes[2]?.localSpecs===cells};
  }
  assert.deepEqual(check(),{calls:[975,720],found:true});
  assert.deepEqual(check({accept:false}),{calls:[975,720],found:false});
  for(const options of [{tracked:false},{angle:.01},{purchase:false}]){
    const result=check(options);
    assert.ok(!result.found&&!result.calls.includes(720));
  }
});
