'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');

const source=readFileSync(require.resolve('../assets/registration-crop.js'),'utf8')
  .replace('Object.freeze({choose,','Object.freeze({retrySpecLine,choose,');
const crop=new vm.Script(source);
const full='8B4-2-00645-7777-4424',short=full.replace('7777','777');
const strong=text=>({text,confidence:.998,minConfidence:.99});
async function sample({lines=[strong(short),strong(full),strong(full)],stop=0,prior,modern=false}={}){
  const sheet={height:600,width:480,cx:240,cy:300,scale:1,angle:0,
    boxes:[null,null,{y:80,height:25},{dividersY:new Array(modern?7:5)}]};
  const cell={x:70,y:305,width:160,height:24};
  const noop=()=>{};
  const ctx={scale:noop,save:noop,restore:noop,translate:noop,rotate:noop,beginPath:noop,
    rect:noop,clip:noop,drawImage:noop,fillRect:noop,putImageData:noop,
    getImageData(x,y,w,h){
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      for(let i=0;i<21;i++){
        const a=Math.floor((.09+i*.037)*w);
        for(let j=Math.floor(h*.22);j<h*.7;j++)
          data.fill(50,4*(j*w+a),4*(j*w+a+Math.floor(w*.016)));
      }
      return {data};
    }};
  const widths=[];
  const window={addEventListener:noop,SnoteLocalLine:{async read(canvas){
    widths.push(canvas.width);return lines[widths.length-1];
  }}};
  crop.runInNewContext({window,document:{createElement:()=>({getContext:()=>ctx})}});
  const result=await window.SnoteRegistrationCrop.retrySpecLine({width:480,height:600},sheet,cell,true,
    prior,()=>!stop||widths.length<stop);
  return {result,widths};
}
test('whole readings at two scales must confirm every character of a special-vehicle code',async()=>{
  for(const initial of [short,full]){
    const {result,widths}=await sample({lines:[strong(initial),strong(full),strong(full)]});
    assert.equal(result,full);
    assert.equal(widths.length,3);
    assert.equal(widths[1],Math.round(widths[0]*1.5));
    assert.ok(widths[2]>widths[1]);
  }
});
test('no missing digit is supplied by a pattern, unsupported prefix or conflicting reading',async()=>{
  const other=full.replace('7777','7778');
  for(const lines of [
    [strong(short),strong(short),strong(short)],
    [strong(short),strong(full),strong(other)],
    [strong(short),strong(other),strong(other)],
    [strong(full),strong(other),strong(other)],
    [strong(short),strong(full)],
    [strong(short),strong(full),{...strong(full),minConfidence:.89}],
    [strong(short),{...strong(full),confidence:.979},strong(full)],
    [strong(short.replace('777','576')),strong(full),strong(full)]]){
    assert.equal((await sample({lines})).result,undefined);
  }
  for(const value of [full.replace('B','I'),full.replace('B','O'),full.replace('B','Q'),
    full.replace('8B','0B'),full.replace('-2-','-1-'),full.replace('4424','1424'),full.replace('4424','4524')]){
    assert.equal((await sample({lines:Array(3).fill(strong(value))})).result,undefined);
  }
  for(const options of [{stop:2},{stop:3},{modern:true},{prior:'A22-1-19482-7777-4123'}])
    assert.equal((await sample(options)).result,undefined);
});
