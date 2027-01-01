'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {plan,detect}=require('../assets/registration-regions.js');

// All source pixels are synthetic. No fonts, registration images or OCR.
function form({split=.5,inset=0,gap=120,heights=[32,32,32,32,32,32],faint=false,old=false,modern=false,
  missing='',repeat=false,extra=false,revised=false,inspection=false}={}){
  const width=960,height=1344,data=new Uint8Array(width*height).fill(242);
  const mark=(x,y,v=35)=>{data[y*width+x]=v;};
  const header=[[.16,.50,.66,.8,.89],[.16,.50,.66,.85],[.16,.50,.66],
    ...(extra||revised?[[.16]]:[]),[.06,.16,.5,.66],...(revised?[]:[[.06,.16]])];
  for(let i=0;i<=header.length;i++){
    const top=172+32*i;
    for(let x=80;x<=880;x++)mark(x,top);
    if(i<header.length)for(const r of [0,...header[i],1])
      for(let j=1;j<32;j++)mark(80+Math.round(800*r),top+j);
  }
  const end=172+header.length*32, left=80+inset, right=80+Math.round(800*split);
  const top=end+gap;
  function grid(y){
    const lines=[y],shade=faint?209:55;
    for(const h of heights)lines.push(lines.at(-1)+h);
    for(const [i,y] of lines.entries()){
      if(missing!=='h'+i)for(let x=left;x<=right;x++){
        if(!faint||x%11)mark(x,y,shade);
      }
      // The inspection table starts immediately to the right. Its rules
      // may align with the specifications or have a different row pitch.
      if(inspection)for(let x=right+1;x<=880;x++)mark(x,y);
      if(i===heights.length)continue;
      const ratios=modern?(!i||i>=4?[.26]:[.26,.48,.735]):
        i?(old?[.215,.47,.735]:[.27,.50,.76]):[old ? .215 : .30];
      for(let j=y+1;j<lines[i+1];j++){
        if(!faint||j%13){
          if(missing!=='left')mark(left,j,shade);
          if(missing!=='right'&&missing!=='right'+i)mark(right,j,shade);
          for(const [n,r] of ratios.entries())if(missing!=='cell'+i+'-'+n)
            mark(left+Math.round((right-left)*r),j,shade);
        }
        if(inspection)for(const r of [.22,.50,.78,1])mark(right+Math.round((880-right)*r),j);
      }
      for(let x=left+13;x<right-12;x+=31)for(let j=6;j<heights[i]-7;j+=2)
        mark(x,y+j,100);
    }
    return lines;
  }
  const lines=grid(top);
  if(repeat)grid(lines.at(-1)+14);
  return {width,height,data,left,right,end,lines};
}

test('locates measured left and right edges, a close or distant table and nonuniform row heights',()=>{
  for(const options of [
    {split:.40,gap:12,extra:true,inspection:true},
    {split:.45,inset:9,gap:34,heights:[18,21,19,22,20,31],old:true},
    {split:.48,gap:260,heights:[36,24,24,24,24,48],old:true,extra:true,faint:true},
    {split:.5,inset:-35,gap:288,heights:[36,24,24,24,24,48],old:true},
    {split:.52,inset:-8,gap:200,heights:[37,34,46,34,35,61],inspection:true},
    {split:.56,gap:28,extra:true,faint:true,inspection:true},
    {split:.60,gap:48,old:true,faint:true}
  ]){
    const image=form(options),before=image.data.slice();
    for(const specsOnly of [false,true]){
      const result=plan(image,{specsOnly});
      assert.equal(result?.boxes.length,4,JSON.stringify(options));
      const spec=result.boxes[3];
      assert.ok(spec.y>image.end&&spec.y>image.lines[0]&&spec.y+spec.height<image.lines[6]);
      assert.ok(spec.x>image.left&&spec.x+spec.width<image.right);
      assert.ok(spec.x+spec.width>=image.right-8,'does not lose the final value column');
      assert.equal(spec.rules.length,16);
      assert.deepEqual(spec.dividersY,image.lines.slice(1,6).map(y=>y-spec.y));
      assert.ok(spec.rules.every(([x,,w])=>x>0&&x+w<spec.width));
    }
    assert.deepEqual(image.data,before);
  }
});

test('modern printed and digital forms keep exactly three pairs and four wide fields, excluding battery rows',()=>{
  for(const [gap,heights] of [
    [248,[26,21,21,21,34,21,58,22]],
    [160,[45,34,34,34,53,33,54,54]]
  ]){
    const opts={modern:true,gap,heights:[...heights,28,32],inspection:true,split:.48,faint:true};
    const image=form(opts);
    for(const specsOnly of [false,true]){
      const spec=plan(image,{specsOnly})?.boxes[3];
      assert.equal(spec?.layout,'modern');
      assert.equal(spec.rules.length,14);
      assert.deepEqual(spec.dividersY,image.lines.slice(1,8).map(y=>y-spec.y));
      assert.ok(spec.x+spec.width<image.right);
      assert.ok(spec.y+spec.height>image.lines[7]&&spec.y+spec.height<image.lines[8]);
    }
    for(const missing of ['right5','cell3-2',...Array.from({length:9},(_,i)=>'h'+i)])
      assert.equal(plan(form({...opts,missing}),{specsOnly:true})?.boxes.length,3,missing);
  }
});

test('requires the full outline, genuine row pattern and a single unambiguous table',()=>{
  for(const options of [
    {missing:'left'},{missing:'right'},{missing:'right2',inspection:true},
    {missing:'h0'},{missing:'h3'},{missing:'h6'},{missing:'cell4-1'},
    {split:.38},{split:.63},{gap:12,repeat:true}
  ]){
    const image=form(options);
    for(const specsOnly of [true,false])
      assert.equal(plan(image,{specsOnly})?.boxes.length,3,JSON.stringify(options));
  }
  const detached=form({missing:'right'});
  for(let y=detached.lines[0];y<=detached.lines[6];y++)
    detached.data[y*detached.width+detached.right+22]=45;
  assert.equal(plan(detached,{specsOnly:true})?.boxes.length,3,'never substitute the next table edge');
});

test('a narrowing page still requires measured outer corners and keeps the vehicle rows',()=>{
  // Rows farther from the camera are narrower. Coordinates of the real
  // borders, including the inspection table, vary with every scanline.
  for(const [modern,heights] of [
    [false,[32,24,24,24,24,43]],
    [true,[26,21,21,21,34,21,58,22]],
    [true,[39,28,28,28,50,30,45,47]]
  ]){
    const image=form({extra:true,revised:modern,old:!modern,modern,heights,
      gap:modern?215:249,inspection:true,split:.48});
    const {width,height,left,right,lines}=image;
    const project=(x,y)=>x+Math.round((width/2-x)*(y-172)*.0001);
    const data=new Uint8Array(width*height).fill(242);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const value=image.data[y*width+x];
      if(value!==242)data[y*width+project(x,y)]=value;
    }
    for(const reverse of [false,true]){
      const result=plan({width,height,data:reverse?data.slice().reverse():data},{specsOnly:true});
      const spec=result?.boxes[3];
      assert.ok(spec,JSON.stringify({heights,reverse}));
      assert.equal(spec.layout==='modern',modern);
      assert.deepEqual(spec.dividersY,lines.slice(1,-1).map(y=>y-spec.y));
      assert.ok(spec.y>lines[0]&&spec.y+spec.height<lines.at(-1));
      assert.ok(spec.x+spec.width<project(right,lines[0]));
      for(const [i,x] of spec.rowStarts.entries()){
        assert.ok(x>project(left,lines[i+1])&&x<project(left,lines[i])+8);
      }
    }
  }
});

test('inset first divider cannot replace an absent or ambiguous left outline',()=>{
  const options={inset:32,split:.48,inspection:true};
  assert.equal(plan(form(options)).boxes.length,4);
  for(const missing of ['left','right','cell3-2'])
    assert.equal(plan(form({...options,missing})).boxes.length,3,missing);
  const image=form(options);
  for(const y of image.lines)image.data.fill(55,y*image.width+55,y*image.width+image.left);
  assert.equal(plan(image).boxes.length,3,'horizontal strokes continue across the apparent outline');
});

test('legacy proposal still selects only two bottom rows or the established full audit crop',()=>{
  const image=form();
  const legacy=detect(image),audit=detect(image,{specsOnly:true});
  assert.equal(legacy.length,2);
  assert.ok(legacy[1].y>image.lines[4]&&legacy[1].y+legacy[1].height<image.lines[6]);
  assert.equal(audit.length,4);
  assert.ok(audit[3].y<image.lines[1]&&audit[3].x+audit[3].width<image.right);
  assert.equal(detect(form({split:.60})).length,1);
});
