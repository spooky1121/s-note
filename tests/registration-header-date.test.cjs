'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

// Keep the production helpers private. Exercise only the synthetic shape
// reader here, separate from the purchase/verify tests for identifier cells.
const source=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8');
const functions=source.slice(source.indexOf('  function dateDigitShapes('),source.indexOf('  function readDraftDate('));
const {read,glyphs}=vm.runInNewContext(functions+';({read:overprintedDate,glyphs:dateDigitShapes()})');

function strip(date,{light=0,missing=-1,extra=false,shift=0,ambiguous=false,raised=false,partial=false}={}){
  const width=1220,height=100,data=new Uint8ClampedArray(width*height*4).fill(255);
  function pixel(x,y,v){
    const p=(y*width+x)*4;
    data.fill(Math.min(data[p],255-v*(255-light)),p,p+3);
  }
  // Symbolic header and three short unit marks over the final strokes.
  for(let y=40;y<78;y++){
    for(let x=270;x<490;x+=12)pixel(x,y,1);
    if(extra)pixel(558,y,1);
    if(raised){
      for(const x of [822,969,1119]){
        if(partial&&x===969)continue;
        pixel(x,y,1);pixel(x+15,y,1);pixel(x+30,y,1);
      }
      continue;
    }
    for(const x of [710,920,1070]){
      const edge=x+(x===710?97:42);
      pixel(edge+13,y,1);
      if(y===52||y===66)for(let k=0;k<=13;k++)pixel(edge+k,y,1);
    }
  }
  const starts=[710,734,758,782,920,944,1070,1094];
  for(let k=0;k<8;k++){
    if(k===missing)continue;
    const glyph=glyphs[date[k]];
    for(let j=0;j<640;j++){
      const value=ambiguous&&k===7?(glyphs[8][j]+glyphs[3][j])/2:glyph[j];
      pixel(starts[k]+j%20,45+Math.floor(j/20)+shift,value);
    }
  }
  return {data,width,height};
}

test('partial overprint can be read from eight measured synthetic digits',()=>{
  for(const shift of [-2,0,3])assert.equal(read(strip('20240229',{shift})),'2024-02-29');
  assert.equal(read(strip('20250229')),undefined);
  assert.equal(read(strip('20990228')),undefined);
  assert.equal(read(strip('20241325')),undefined);
});

test('a competing stroke, empty slot or additional column never completes a date',()=>{
  for(const opts of [{missing:1},{missing:6},{light:237},{extra:true},{ambiguous:true}]){
    assert.equal(read(strip('20230328',opts)),undefined);
  }
  assert.equal(read({width:1220,height:100,data:new Uint8ClampedArray(128)}),undefined);
});


test('three raised units need coherent heights and eight independently readable date digits',()=>{
  const shifted=(digits,changes={})=>read(strip(digits,{raised:true,shift:19,...changes}));
  assert.equal(shifted('20240229'),'2024-02-29');
  assert.equal(shifted('20250229'),undefined);
  for(const changes of [{partial:true},{shift:0},{extra:true},{missing:5},{ambiguous:true}]){
    assert.equal(shifted('20230328',changes),undefined);
  }
});
