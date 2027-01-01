'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const {detect,plan,paperFrames} = require('../assets/registration-regions.js');

// All samples are hand-drawn synthetic lines and anonymous rectangular marks.
const main = [[.16,.50,.66,.8,.89],[.16,.50,.66,.85],[.16,.50,.66],[.06,.16,.5,.66],[.06,.16]];
function synthetic({skew=0,rows=main,missing=-1,specs=false,scale=1}={}) {
  const width = 960*scale, height = 1344*scale, data = new Uint8Array(width*height).fill(245);
  const privatePixels = new Uint8Array(data.length);
  function mark(x,y,privateArea=false) {
    x = Math.round(x*scale); y = Math.round(y*scale)+Math.round(skew*(x/width-.5));
    if (x<0||x>=width||y<0||y>=height) return;
    const k = y*width+x;
    data[k] = 70;
    if (privateArea) privatePixels[k] = 1;
  }
  function draw(left,top,span,parts,skip=-1,personal=false) {
    for (let i=0;i<=parts.length;i++) {
      const y = top+32*i;
      if (i!==skip) for (let x=left;x<=left+span;x++) mark(x,y);
      if (i===parts.length) break;
      for (const r of [0,...parts[i],1]) for (let j=0;j<32;j++) mark(left+span*r,y+j);
      for (let x=left+6;x<left+span-8;x+=17) for (let j=10;j<22;j++) {
        for (let d=0;d<5;d++) mark(x+d,y+j,personal && i>=3);
      }
    }
  }
  draw(80,172,800,rows,missing,true);
  if (specs) draw(80,452,400,[[.30],...Array(5).fill([.27,.50,.76])]);
  return {width,height,data,privatePixels};
}
function rotate({width:w,height:h,data,privatePixels}) {
  const turn = input => Uint8Array.from({length:input.length},(_,i)=>input[(h-1-i%h)*w+Math.floor(i/h)]);
  return {width:h,height:w,data:turn(data),privatePixels:turn(privatePixels)};
}
function safe(image,boxes) {
  for (const box of boxes) {
    const {x,y,width,height} = box;
    assert.ok(x>=0 && y>=0 && width>0 && height>0 && x+width<=image.width && y+height<=image.height);
    for (let j=y;j<y+height;j++) for (let i=x;i<x+width;i++) {
      if (image.privatePixels[j*image.width+i]) assert.fail('crop includes a synthetic owner mark');
    }
  }
}

test('recognizes all four right-angle orientations and returns only the first three rows in original pixels', () => {
  let image = synthetic();
  for (let i=0;i<4;i++) {
    const before = image.data.slice(), boxes = detect(image);
    assert.equal(boxes.length,1);
    assert.deepEqual(image.data,before);
    safe(image,boxes);
    const {width,height} = boxes[0];
    assert.ok((i%2?height:width)>775 && (i%2?width:height)>=88);
    if (i===0) assert.ok(boxes[0].y>=172 && boxes[0].y+height<=268);
    image = rotate(image);
  }
});

test('small skew, thinner scans and different lighting keep the bottom edge inside the last vehicle row', () => {
  for (const skew of [0,7,-11]) {
    const image = synthetic({skew});
    for (let k=0;k<image.data.length;k++) image.data[k]-=Math.round(28*(k%image.width)/image.width);
    const boxes = detect(image);
    assert.equal(boxes.length,1);
    safe(image,boxes);
    assert.ok(boxes[0].y+boxes[0].height<=268-Math.floor(Math.abs(skew)*0.4));
  }
  const small = synthetic({scale:.5});
  assert.equal(detect(small).length,1);
  safe(small,detect(small));
});

test('only the final two left-side specification rows are proposed, never the adjacent inspection column', () => {
  let image = synthetic({specs:true});
  for (let i=0;i<4;i++) {
    const boxes = detect(image);
    assert.equal(boxes.length,2);
    safe(image,boxes);
    if (i===0) {
      const {x,y,width,height} = boxes[1];
      assert.ok(x>=80 && x+width<480 && y>=580 && y+height<=644);
    }
    image = rotate(image);
  }
});

test('returns no region on ambiguous or incomplete outlines, severe tilt, a uniform grid or blank paper', () => {
  for (const options of [{skew:32},{missing:2},{missing:3},{missing:5},
    {rows:main.slice(0,3)},{rows:Array(7).fill([.16,.50,.66,.8,.89])},
    {rows:[main[0],main[1],main[3],main[4],main[4]]}]) {
    assert.deepEqual(detect(synthetic(options)),[],JSON.stringify(options));
  }
  const image = synthetic();
  image.data.fill(255);
  assert.deepEqual(detect(image),[]);
  image.data.fill(20);
  assert.deepEqual(detect(image),[]);
});

test('ambiguous orientations fail closed and an incomplete specification table gets no second crop', () => {
  const ambiguous = synthetic(), rotated = ambiguous.data.slice().reverse();
  for (let i=0; i<rotated.length; i++) ambiguous.data[i]=Math.min(ambiguous.data[i],rotated[i]);
  assert.deepEqual(detect(ambiguous),[]);
  const image = synthetic({specs:true});
  for (let y=453; y<644; y++) image.data[y*image.width+480]=245;
  assert.deepEqual(detect(image),detect(synthetic()));
});

test('invalid or excessively large inputs fail closed and the browser API accepts grayscale only', () => {
  const image = synthetic();
  for (const value of [null,{}, {...image,width:500}, {...image,data:new Uint8Array(image.data.length*4)},
    {...image,data:new Float32Array(image.data.length)},{width:1200,height:1700,data:new Uint8Array(1200*1700)}])
    assert.deepEqual(detect(value),[]);
  const context = {window:{},Uint8Array,Uint8ClampedArray};
  vm.runInNewContext(readFileSync(require.resolve('../assets/registration-regions.js'),'utf8'),context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.window.SnoteRegistrationRegions.detect(image))),detect(image));
});

test('audit proposals exclude both identifiers, include specifications and stay clear of owner and inspection areas',()=>{
  for(const skew of [0,7,-11]){
    let image=synthetic({specs:true,skew});
    for(let y=0;y<image.height;y++)for(let x=80;x<=480;x++){
      const corrected=y-Math.round(skew*(x/image.width-.5));
      if((corrected>=172&&corrected<204)||(corrected>=236&&corrected<268))
        image.privatePixels[y*image.width+x]=1;
    }
    for(let turn=0;turn<4;turn++){
      const boxes=detect(image,{specsOnly:true});
      assert.equal(boxes.length,4);
      safe(image,boxes);
      if(!turn)assert.ok(boxes[3].x+boxes[3].width<480&&boxes[3].y<470);
      image=rotate(image);
    }
  }
  assert.deepEqual(detect(synthetic({missing:3}),{specsOnly:true}),[]);
});

test('automatic strips preserve the full labelled rows and the separate first-registration date',()=>{
  let image=synthetic({specs:true});
  for(let angle=0;angle<4;angle++){
    const before=image.data.slice(), result=plan(image), audit=plan(image,{specsOnly:true});
    assert.ok(result&&audit);
    assert.equal(result.boxes.length,4);
    assert.equal(audit.boxes.length,4);
    assert.ok(Math.cos(result.angle+angle*Math.PI/2)>.999);
    const [registration,model,vin,spec]=result.boxes;
    assert.ok(registration.date.x>480&&registration.date.y+registration.date.height<172);
    assert.ok(registration.x<90&&model.x<90&&vin.x<90);
    assert.ok(vin.y+vin.height<268&&spec.x+spec.width<480&&spec.y<465&&spec.y+spec.height>634);
    assert.ok(audit.boxes[0].x>480&&audit.boxes[2].x>480);
    assert.ok(spec.rules.length>=16);
    assert.deepEqual(image.data,before);
    image=rotate(image);
  }
});

test('local threshold recovers a dark scan and never includes an unverified table',()=>{
  const image=synthetic({specs:true});
  for(let i=0;i<image.data.length;i++)image.data[i]=Math.round(image.data[i]*(.27+.23*(i%image.width)/image.width));
  assert.deepEqual(detect(image),[]);
  const found=plan(image);
  assert.equal(found.boxes.length,4);
  safe(image,found.boxes);
  assert.equal(plan(synthetic()).boxes.length,3);
  const ambiguous=synthetic(), reversed=ambiguous.data.slice().reverse();
  for(let i=0;i<reversed.length;i++)ambiguous.data[i]=Math.min(ambiguous.data[i],reversed[i]);
  for(const bad of [null,{},ambiguous,synthetic({missing:3}),synthetic({missing:5}),
    synthetic({rows:Array(7).fill(main[0])}),{...image,data:new Uint8Array(image.data.length)}])
    assert.equal(plan(bad),null);
});

test('a separate usage-address line and merged owner heading never enter the outgoing rows',()=>{
  const rows=[...main.slice(0,3),[.16],...main.slice(3)];
  for(const inset of [false,true]){
    let image=synthetic({rows,specs:true});
    if(inset)image.data.fill(245,332*image.width+81,332*image.width+128);
    for(let turn=0;turn<4;turn++){
      for(const specsOnly of [false,true]){
        const result=plan(image,{specsOnly});
        assert.ok(result);
        assert.equal(result.boxes.length,4);
        assert.ok(Math.cos(result.angle+turn*Math.PI/2)>.999);
        const [first,model,engine,spec]=result.boxes;
        assert.ok(first.date.y+first.date.height<=172);
        assert.ok(engine.y+engine.height<268&&spec.y>364);
        assert.equal(first.x>480,specsOnly);
        assert.equal(engine.x>480,specsOnly);
        assert.ok(model.x<90);
        if(!turn)safe(image,result.boxes);
      }
      image=rotate(image);
    }
  }
  for(const missing of [3,4,5,6]){
    assert.equal(plan(synthetic({rows,missing,specs:true})),null);
  }
  // No acceptance based on a guessed position of the address or the owner.
  for(const incomplete of [rows.slice(0,5),[...rows.slice(0,4),[.16],[.16]],
    [...rows.slice(0,5),[.16,.50,.66]]]){
    assert.equal(plan(synthetic({rows:incomplete,specs:true})),null);
  }
});

test('paper proposals locate the off-centre sheet and preserve source pixels',()=>{
  const sheet=synthetic({specs:true,scale:.5});
  const width=1550,height=1080;
  for(const shade of [43,220,245]){
    const data=new Uint8Array(width*height).fill(shade);
    for(let i=0;i<sheet.height;i++){
      data.set(sheet.data.subarray(i*sheet.width,(i+1)*sheet.width),(i+240)*width+920);
    }
    const before=data.slice();
    const scene={data,width,height},frames=paperFrames(scene);
    if(shade===245){
      assert.equal(frames.length,0);
      const bands=paperFrames(scene,true);
      // The paper edges are invisible. Require the printable area from
      // the date through the last specification row to fit in the proposal.
      assert.ok(bands.some(b=>b.cx-b.width/2<960&&b.cx+b.width/2>1360&&
        b.cy-b.height/2<310&&b.cy+b.height/2>562));
    }else{
      assert.equal(frames.length,1);
      const [r]=frames;
      assert.ok(Math.abs(r.cx-1160)<5&&Math.abs(r.cy-576)<5);
      assert.ok(Math.abs(r.width-480)<8&&Math.abs(r.height-672)<8);
    }
    assert.deepEqual(data,before);
  }
  for(const bad of [null,{}, {...sheet,data:new Uint8Array(8)}, {...sheet,data:new Uint8Array(sheet.data.length)}]){
    assert.deepEqual(paperFrames(bad),[]);
    assert.deepEqual(paperFrames(bad,true),[]);
  }
});

test('tall digits are not extra specification dividers and a complete second divider still fails closed',()=>{
  for(const full of [false,true]){
    const image=synthetic({specs:true});
    const inset=full?0:3;
    for(let y=452+inset;y<484-inset;y++)image.data[y*image.width+315]=70;
    const result=plan(image,{specsOnly:true});
    assert.equal(result.boxes.length,full?3:4);
    safe(image,result.boxes);
  }
});

test('a split owner caption requires a matching address and aligned vehicle columns',()=>{
  const owner=[.06,.16,.5,.58,.66], address=[.06,.16];
  const make=(row=owner,addr=address)=>synthetic({specs:true,rows:[...main.slice(0,3),[.16],row,addr]});
  for(const inset of [false,true]){
    const image=make();
    if(inset)image.data.fill(245,332*image.width+81,332*image.width+128);
    const result=plan(image,{specsOnly:true});
    assert.equal(result.boxes.length,4);
    safe(image,result.boxes);
    assert.ok(result.boxes[2].y+result.boxes[2].height<268);
    assert.ok(result.boxes[0].x>480&&result.boxes[2].x>480);
  }
  for(const image of [make(owner,[.16]),make(owner,[.06,.20]),
      make([.06,.16,.50,.58,.70]),make([.06,.16,.50,.66,.80])]){
    assert.equal(plan(image,{specsOnly:true}),null);
  }
});

test('crowded specification rows must still have the two outer borders and all measured dividers',()=>{
  for(const missing of [0,80,280,480]){
    const image=synthetic({specs:true});
    // Short repeated glyphs exceed the initial ten line candidates.
    for(let y=484;y<516;y++){
      if(y>=488&&y<=512)for(const x of [105,119,137,150,166,212,228,246,263,330,351]){
        image.data[y*image.width+x]=70;
      }
      if(missing)image.data[y*image.width+missing]=245;
    }
    const found=plan(image,{specsOnly:true});
    assert.equal(found.boxes.length,missing?3:4);
    safe(image,found.boxes);
    if(!missing)assert.ok(found.boxes[3].x+found.boxes[3].width<480);
  }
});

test('narrow legacy columns require a separate purchase request, two matching left rules, and complete specs',()=>{
  const first=[.15,.44,.59,.80,.89], an=[.15,.44,.59];
  const sheet=(owner=[.06,...an],address=[.06,.15],specs=true)=>synthetic({specs,rows:[first,an,an,[.15],owner,address]});
  const image=sheet(),options={specsOnly:true,purchase:true};
  assert.equal(plan(image,{specsOnly:true}),null);
  assert.equal(plan(image,{purchase:true}),null);
  const found=plan(image,options);
  assert.equal(found?.boxes.length,4);
  safe(image,found.boxes);
  for(const box of [found.boxes[0],found.boxes[2]]){
    assert.ok(box.x>430);
    assert.ok(box.numberCell.x+box.numberCell.width<=box.x-4);
  }
  assert.ok(found.boxes[2].y+found.boxes[2].height<268);
  for(const wrong of [sheet(undefined,undefined,false),sheet(undefined,[.06,.20]),sheet([.06,.15,.46,.59])]){
    assert.equal(plan(wrong,options),null);
  }
});

test('a receding outer border is distinct from an extra internal divider',()=>{
  const sheet=(end,extra=true)=>{
    const image=synthetic({specs:true,rows:[...main.slice(0,3),[.16],[.06,.16,.50,.66],[.06,.16]]});
    for(let y=300;y<=364;y++){
      if(extra)image.data[y*image.width+80]=245;
      if(extra&&[300,332,364].includes(y))image.data.fill(245,y*image.width+80,y*image.width+100);
      if(y<=end)image.data[y*image.width+100]=70;
    }
    return image;
  };
  const good=sheet(364),options={specsOnly:true,purchase:true};
  const found=plan(good,options);
  assert.equal(found?.boxes.length,4);
  safe(good,found.boxes);
  assert.equal(plan(sheet(364,false),options),null);
});

test('purchase-only faint centre rule still requires both privacy guards and complete modern borders',()=>{
  function sample({missing=-1,gap=0,broken=false}={}){
    const rows=[...main.slice(0,3),[.16],main[3]];
    const image=synthetic({rows,missing}),{data,width}=image;
    const ink=(x,y,v=70)=>{data[y*width+x]=v;};
    for(let k=0;k<8;k++){
      const paired=k>=1&&k<=3;
      for(let j=1;j<24;j++){
        const y=450+k*24+j;
        if(paired){
          // Pale printed rule beside two brighter paper bands.
          data.fill(228,y*width+81,y*width+480);
          if(k!==gap){ink(276,y,245);ink(280,y,227);ink(284,y,245);}
          ink(380,y);
        }
        ink(80,y);ink(180,y);
        if(!broken||k!==5)ink(480,y);
      }
    }
    for(let k=0;k<=8;k++)for(let x=80;x<=480;x++)ink(x,450+k*24);
    for(const y of [498,522]){ink(276,y,245);ink(284,y,245);}
    for(let y=172;y<268;y++)if(y<204||y>=236)
      image.privatePixels.fill(1,y*width+80,y*width+481);
    return image;
  }
  const image=sample(),before=image.data.slice(),options={specsOnly:true,purchase:true};
  assert.ok(!plan(image,{specsOnly:true}));
  const match=plan(image,options);
  assert.equal(match?.boxes[3]?.layout,'modern');
  assert.ok(image.data.every((v,i)=>v===before[i]));
  safe(image,match.boxes);
  const spec=match.boxes[3];
  assert.ok(spec.x>=80&&spec.x+spec.width<480&&spec.y>450&&spec.y+spec.height<642);
  for(const invalid of [{missing:3},{missing:4},{gap:2},{broken:true}])
    assert.ok(!plan(sample(invalid),options),JSON.stringify(invalid));
});

test('late portrait header requires title, address and both owner rules; no lower table may be inferred',()=>{
  const rows=[...main.slice(0,3),[.16],...main.slice(3)];
  function page(missing=-1,title=true){
    const image=synthetic({rows,missing});
    const {width,privatePixels,data}=image,offset=width*332;
    data.copyWithin(offset,0);data.fill(245,0,offset);
    privatePixels.copyWithin(offset,0);privatePixels.fill(0,0,offset);
    if(title)data.fill(70,width*432+80,width*432+881);
    for(let y=504;y<600;y++)if(y<536||y>=568)
      privatePixels.fill(1,y*width+80,y*width+481);
    return image;
  }
  const options={purchase:true,specsOnly:true},image=page();
  const result=plan(image,options);
  assert.equal(result?.boxes.length,3);
  assert.ok(result.boxes[2].legacyHeader);
  assert.equal(result.boxes[2].localSpecs,undefined);
  assert.ok(result.boxes[2].y+result.boxes[2].height<600);
  safe(image,result.boxes);
  assert.ok(!plan(image,{specsOnly:true}));
  for(const bad of [page(-1,false),page(3),page(4),page(5),page(6)])
    assert.ok(!plan(bad,options));
});

test('tracking a widening address needs two complete outer strokes and aligned owner columns',()=>{
  function page({gap=false,displaced=false,uneven=false}={}){
    const rows=[...main.slice(0,3),[.16],[.16,displaced?.46:.5,.575,.66],[.16]];
    const image=synthetic({rows}),{width,data,privatePixels}=image;
    data.fill(70,width*100+80,width*100+881);
    const shifts=[0,4,8,12,16,19,24];
    for(let j=0;j<=192;j++){
      const row=Math.floor(j/32),pos=(172+j)*width;
      const shift=j===192?24:Math.round(shifts[row]+(shifts[row+1]-shifts[row])*(j%32)/32);
      if(j%32===0)data.fill(70,pos+80-shift,pos+881+(uneven?0:shift));
      else{
        data[pos+80]=data[pos+880]=245;
        if(!gap||row!==5)data[pos+80-shift]=70;
        data[pos+880+(uneven?0:shift)]=70;
      }
      if(j<32||j>=64&&j<96)privatePixels.fill(1,pos+80-shift,pos+481);
    }
    return image;
  }
  const image=page(),options={purchase:true,specsOnly:true};
  const found=plan(image,options);
  assert.ok(found?.boxes[2]?.trackedAddress);
  assert.equal(found.boxes.length,3);
  safe(image,found.boxes);
  for(const invalid of [{displaced:true},{gap:true},{uneven:true}])
    assert.ok(!plan(page(invalid),options),JSON.stringify(invalid));
});
