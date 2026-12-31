'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {verify,check} = require('../assets/registration-zero.js');
const {payloadGlyphs} = require('../functions/_shared/registration-zero.mjs');

function fixture() {
  const box = (x,y,w) => ({vertices:[{x,y},{x:x+w,y},{x:x+w,y:y+24},{x,y:y+24}]});
  const word = (text,x,y) => ({
    boundingBox:box(x,y,text.length*16), confidence:.99,
    symbols:[...text].map((text,i)=>({text,boundingBox:box(x+i*16,y,16),confidence:.99}))
  });
  const words = [
    word('제작연월',10,16),word('2024.12',130,16),
    word('최초등록일',10,60),word('2025-01-13',130,60),
    word('최대적재량',10,104),word('Okg',130,104)
  ];
  const annotation={pages:[{width:320,height:150,blocks:[{paragraphs:[{words}]}]}]};
  const evidence={maxPayloadKg:null, manufactureYearMonth:'2024-12',firstRegistrationDate:'2025-01-13'};
  return {annotation,words,evidence,word,get:()=>payloadGlyphs(annotation,evidence)};
}

test('isolated suspected payload emits just three numeric rectangles',()=>{
  const {get,words}=fixture();
  const expected={width:320,height:150,target:[130,104,16,24],references:[[146,16,16,24],[146,60,16,24]]};
  assert.deepEqual(get(),expected);
  words[5].symbols[0].text='o';
  assert.deepEqual(get(),expected);
});

test('wrong or duplicate label, noisy cell, weak or unrelated date, identifier, multiple pages all fail closed',()=>{
  for (const change of [
    f=>{f.evidence.maxPayloadKg=0;},
    f=>{f.words[4]=f.word('자동차등록번호',10,104);},
    f=>{f.words[4]=f.word('형식',10,104);},
    f=>{f.words[5]=f.word('O0kg',130,104);},
    f=>{f.words[5]=f.word('0kg',130,104);},
    f=>{f.words.push(f.word('최대적재량',10,140));},
    f=>{f.words.push(f.word('1',180,104));},
    f=>{f.words.push(f.word('주소',210,104));},
    f=>{f.words[3].symbols[1].confidence=.94;},
    f=>{f.words[1].symbols[1].boundingBox=f.words[3].symbols[1].boundingBox;},
    f=>{f.words[2]=f.word('생년월일',10,60);},
    f=>{f.evidence.firstRegistrationDate='2025-01-14';},
    f=>{f.annotation.pages.push({});}
  ]) {
    const f=fixture();
    change(f);
    assert.equal(f.get(),null,String(change));
  }
  assert.equal(payloadGlyphs(null,null),null);
});

function sample(target=[7,11],second=[7,11]) {
  const boxes=fixture().get();
  const {width,height}=boxes, data=new Uint8Array(width*height).fill(250);
  function ellipse([x,y],[rx,ry]) {
    for (let dy=-12;dy<=12;dy++) for (let dx=-10;dx<=10;dx++) {
      const r=(dx/rx)**2+(dy/ry)**2;
      if (r<=1 && r>.47) data[(y+12+dy)*width+x+8+dx]=20;
    }
  }
  ellipse(boxes.target,target);
  ellipse(boxes.references[0],[7,11]);
  ellipse(boxes.references[1],second);
  return {image:{width,height,data},boxes};
}

test('pixel comparison requires same-size ink and both agreeing reference templates',()=>{
  for(const [shape,reference,accepted] of [
    [[7,11],[7,11],true], [[9,11],[7,11],false], [[7,8],[7,11],false], [[7,11],[8,8],false]
  ]) {
    const {image,boxes}=sample(shape,reference);
    assert.equal(verify(image,boxes),accepted);
  }
  const {image,boxes}=sample();
  assert.equal(verify(image,{...boxes,width:321}),false);
  assert.equal(verify(image,{...boxes,target:boxes.references[0]}),false);
  assert.equal(verify(image,{...boxes,references:[boxes.references[0]]}),false);
  assert.equal(verify({...image,data:image.data.subarray(2)},boxes),false);
  image.data.fill(255);
  assert.equal(verify(image,boxes),false);
});

test('browser path reads only three small regions and releases the decoded bitmap',async t=>{
  const {image,boxes}=sample();
  const blob=new Blob(['synthetic']);
  let released=0,reads=0,view;
  const previous={document:globalThis.document,createImageBitmap:globalThis.createImageBitmap};
  t.after(()=>Object.assign(globalThis,previous));
  globalThis.createImageBitmap=async()=>({...image,close(){released++;}});
  const ctx={
    drawImage(bitmap,x,y,w,h) { view={x,y,w,h}; },
    fillRect() {},
    getImageData(x,y,w,h) {
      assert.ok(w<=40 && h<=40);
      reads++;
      const data=new Uint8ClampedArray(w*h*4);
      for(let i=0;i<w*h;i++) data.fill(image.data[(view.y+Math.floor(i/w))*image.width+view.x+i%w],4*i,4*i+3);
      return {data};
    }
  };
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  assert.equal(await check(blob,null),false);
  assert.equal(await check(blob,boxes),true);
  assert.equal(reads,3);
  assert.equal(released,1);
  ctx.getImageData=()=>{throw Error();};
  assert.equal(await check(blob,boxes),false);
  assert.equal(released,2);
});
