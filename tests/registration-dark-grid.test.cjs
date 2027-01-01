'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {localDarkGrid}=require('../assets/registration-regions.js');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../assets/registration-crop.js'),'utf8').replace(
  'window.SnoteRegistrationCrop=Object.freeze({choose,','window.check=readDarkGrid;window.SnoteRegistrationCrop=Object.freeze({choose,');
function scan(fault=''){
  const width=690,height=1000,data=new Uint8Array(width*height).fill(fault==='bright'?251:160);
  const header={width,height,cx:width/2,cy:height/2,scale:1,angle:0,boxes:[
    {x:340,y:130,width:320,height:23,date:{},numberCell:{}},
    {x:11,y:158,width:664,height:23},
    {x:340,y:186,width:320,height:23,legacyHeader:true,numberCell:{}}
  ]};
  const ys=[510,538,558,578,598,618,655],xs=[78,160,243,333,349];
  for(const [i,y] of ys.entries()){
    if(i===4&&fault==='missing row')continue;
    data.fill(124,y*width+10,y*width+(i===2&&fault==='partial'?188:333));
  }
  for(const [i,x] of xs.entries()){
    if(i===4&&fault==='no gutter')continue;
    for(let y=(i===1||i===2)&&fault!=='divided code'?ys[1]:ys[0];y<=ys[6];y++){
      if(fault==='broken'&&i===2&&y>ys[3]&&y<ys[4])continue;
      data[y*width+x]=118;
    }
  }
  return {image:{data,width,height},header};
}
test('dark grid is local, requires one complete header and all measured boundaries',()=>{
  const {image,header}=scan(),pixels=image.data.slice(),before=structuredClone(header);
  assert.deepEqual(localDarkGrid(image,header).rows.map(r=>r.y),[510,538,558,578,598,618,655]);
  assert.deepEqual(image.data,pixels);assert.deepEqual(header,before);
  for(const fault of ['bright','missing row','partial','no gutter','divided code','broken']){
    const {image,header}=scan(fault);
    assert.equal(localDarkGrid(image,header),undefined,fault);
  }
  for(const edit of [{scale:1.5},{angle:.08},{cx:1},{localSheet:{}},{boxes:[...header.boxes,{}]}])
    assert.equal(localDarkGrid(image,{...header,...edit}),undefined);
  header.boxes[2].map=[70,128,156,184,212,240,268,296,466].map(y=>({y}));
  assert.equal(localDarkGrid(image,header).rows.length,7);
  header.boxes[2].map.at(-1).y=505;
  assert.equal(localDarkGrid(image,header),undefined);
  delete header.boxes[2].map;
  delete header.boxes[0].numberCell;
  assert.equal(localDarkGrid(image,header),undefined);
});
async function check({missing=false,shift=false,extra=false,weak=0,change=0,expire=0}={}){
  const {image,header}=scan(),grid=localDarkGrid(image,header);
  const {data,width}=image;
  function rect(x,y,w,h){
    for(let j=0;j<h;j++)data.fill(82,(y+j)*width+x,(y+j)*width+x+w);
  }
  rect(114,518,134,10);
  for(let j=0;j<3;j++){rect(110,544+j*20,26,8);rect(146,544+j*20,12,8);}
  rect(25,604,45,8);rect(190,604,44,8);
  rect(130,604,6,8);
  if(extra)rect(122,604,5,8);
  if(!missing)rect(151,shift?610:604,7,8);
  const context={
    drawImage(b,x,y,w,h){this.top=y;},
    getImageData(x,y,w,h){
      const out=this.createImageData(w,h);
      for(let j=0;j<h;j++)for(let i=0;i<w;i++)out.data.fill(data[(j+this.top)*width+i],(j*w+i)*4,(j*w+i+1)*4);
      return out;
    },
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},fillRect(){},putImageData(){}
  };
  const document={createElement:()=>({getContext:()=>context})};
  let reads=0;
  const responses=['승차정원','최대적재량','7','명'];
  const window={addEventListener(){},SnoteLocalLine:{async read(){
    const text=reads<4?'X02-1-21000-7234-1234':responses[(reads-4)%4];reads++;
    return {text:reads===change?(reads===4?'X02-1-21000-7234-1235':'6'):text,confidence:.999,minConfidence:reads===weak?.5:.999};
  }}};
  new Function('window','document',source)(window,document);
  return window.check(image,grid,()=>!expire||reads<expire);
}
test('a complete independently repeated line and two labels are mandatory before a draft count',async()=>{
  assert.equal((await check()).seatingCapacity,7);
  for(const options of [{change:4},{weak:3},{expire:1},{expire:12}])assert.equal(await check(options),undefined);
  for(const options of [{missing:true},{extra:true},{shift:true},{weak:5},{change:11},{weak:8}]){
    const item=await check(options);
    assert.equal(item.seatingCapacity,undefined);
    assert.equal(item.darkGrid,true);
    assert.equal(item.hint,options.weak===8?7:undefined);
  }
});
