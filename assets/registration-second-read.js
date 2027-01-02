// Read each accepted cell once more on this device, from the same masked
// picture, and say whether the two readings agree. A second reading can confirm
// or question a value. It never replaces one and never fills a blank by itself.
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SnoteRegistrationSecondRead=api;
})(globalThis,function(root){
  'use strict';
  const captions={model:'차명',specManagementNumber:'제원관리번호',seatingCapacity:'승차정원',grossWeightKg:'총중량',
    maxPayloadKg:'최대적재량',displacementCc:'배기량',fuelType:'연료의종류',firstRegistrationDate:'최초등록일'};
  const units={seatingCapacity:/명$/u,grossWeightKg:/k[g9q]?$/iu,maxPayloadKg:/k[g9q]?$/iu,displacementCc:/[co]c?$/iu};
  const cells=['model','registrationFormat','specManagementNumber','seatingCapacity','grossWeightKg','maxPayloadKg','displacementCc','fuelType'];
  const flat=text=>String(text??'').normalize('NFKC').replace(/\s/gu,'').toUpperCase().replace(/[‐‑‒–—−﹣]/gu,'-');
  // 'agree', 'differ', or '' when the second reading is not a complete value.
  function judge(key,value,text){
    let seen=flat(text);
    const caption=captions[key];
    if(caption&&seen.startsWith(flat(caption)))seen=seen.slice(flat(caption).length);
    seen=seen.replace(/^[|:_.,]+|[|:_.,]+$/gu,'');
    if(!seen)return '';
    if(units[key]){
      const number=seen.replace(units[key],'');
      if(number===seen&&key!=='seatingCapacity')return ''; // No unit, so the cell may be cut.
      if(!/^(?:\d{1,5}|\d{1,2},\d{3})$/.test(number))return '';
      return Number(number.replace(',',''))===Number(value)?'agree':'differ';
    }
    if(key==='firstRegistrationDate'){
      const date=/^(\d{4})(?:년|[-./])(\d{1,2})(?:월|[-./])(\d{1,2})일?$/u.exec(seen);
      return !date?'':[date[1],date[2].padStart(2,'0'),date[3].padStart(2,'0')].join('-')===value?'agree':'differ';
    }
    if(key==='modelYear'||key==='manufactureYearMonth')return !/^\d{4}(?:-\d{2})?$/.test(seen)?'':seen===flat(value)?'agree':'differ';
    const printed=flat(value);
    // This reader can skip one of two equal digits or a closing bracket. A
    // shorter line that is otherwise in order says nothing about the value.
    return seen===printed?'agree':shortened(seen,printed)?'':'differ';
  }
  function shortened(seen,printed){
    if(seen.length>=printed.length)return false;
    let i=0;for(const c of printed)if(seen[i]===c)i++;
    return i===seen.length;
  }
  // Spaces carry no value and are always read weakly. Judge the glyphs only.
  function sure(line){
    if(!line?.text)return false;
    const glyphs=[...line.text],scores=line.scores||[];
    const list=scores.length===glyphs.length?scores.filter((_,i)=>glyphs[i]!==' '):scores.length?scores:[line.minConfidence];
    return list.length>0&&Math.min(...list)>=.6&&list.reduce((a,b)=>a+b,0)/list.length>=.88;
  }
  // Long names lose letters when a whole line is squeezed into one reading.
  // Overlapping parts confirm the value only if every part is clear and is
  // exactly the printed text at its place, and together they leave no gap.
  function cover(value,parts){
    const text=flat(value);
    let end=0;
    for(const [i,part] of parts.entries()){
      const seen=flat(part);
      if(seen.length<2)return false;
      if(i===0){if(!text.startsWith(seen))return false;end=seen.length;continue;}
      const at=i===parts.length-1?text.length-seen.length:text.indexOf(seen);
      if(at<0||text.slice(at,at+seen.length)!==seen||text.indexOf(seen)!==text.lastIndexOf(seen)||at>=end)return false;
      end=Math.max(end,at+seen.length);
    }
    return parts.length>1&&end===text.length;
  }
  async function check(blob,boxes,values,live=()=>true,reader=root.SnoteLocalLine,{first=[]}={}){
    const result={};
    if(!reader?.read||!boxes?.cells||!live())return result;
    let bitmap,canvas;
    try{
      bitmap=await root.createImageBitmap(blob);
      if(!live()||bitmap.width!==boxes.width||bitmap.height!==boxes.height||bitmap.width*bitmap.height>16000000)return {};
      canvas=root.document.createElement('canvas');
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      // Cells this user had to correct before are read first and need two equal
      // renderings. History only makes a reading stricter, never easier.
      const order=Object.entries(boxes.cells).sort(([a],[b])=>first.includes(b)-first.includes(a));
      for(const [key,box] of order){
        const value=values[key],strict=first.includes(key);
        if(value==null||value===''||!Array.isArray(box)||box.length!==4||!box.every(Number.isInteger))continue;
        const [x,y,w,h]=box;
        if(w<8||h<10||h>240||x<0||y<0||x+w>bitmap.width||y+h>bitmap.height)continue;
        // Level a sloping line by shearing the picture along its measured slope.
        const tilt=boxes.tilts?.[key],level=Array.isArray(tilt)&&tilt.length===3&&tilt.every(Number.isInteger)&&
          Math.abs(tilt[1])<=2000&&tilt[2]>=10&&tilt[2]<=h?{mid:y+tilt[0],slope:tilt[1]/10000,tall:tilt[2]}:null;
        const paint=(from,to,size,stretch)=>{
          const tall=level?.tall||h,scale=size/tall,pad=Math.round(size*.12),px=x+w*from,pw=w*(to-from);
          canvas.width=Math.min(5900,Math.ceil(pw*scale*stretch)+2*pad);canvas.height=size+2*pad;
          ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingQuality='high';
          if(!level)return ctx.drawImage(bitmap,px,y,pw,h,pad,pad,pw*scale*stretch,size);
          ctx.save();ctx.beginPath();ctx.rect(pad,pad,pw*scale*stretch,size);ctx.clip();
          ctx.setTransform(scale*stretch,-level.slope*scale,0,scale,pad-px*scale*stretch,pad+size/2-(level.mid-level.slope*x)*scale);
          ctx.drawImage(bitmap,0,0);ctx.restore();
        };
        // One size reads like the first pass, the other like a closer photo.
        const votes=[];
        // A second look is only needed when the first one is not conclusive.
        for(const [size,stretch] of [[48,1],[72,1.25]]){
          if(!live())return {};
          paint(0,1,size,stretch);
          const line=await reader.read(canvas);
          if(!live())return {};
          const vote=line?judge(key,value,line.text):'';
          // Reading the very same value again is evidence even in faint print.
          // Contradicting it needs a clear reading.
          votes.push(vote==='agree'||sure(line)?vote:'');
          if(vote==='agree'&&sure(line)&&!strict)break;
        }
        const agreed=votes.filter(v=>v==='agree').length;
        result[key]=votes.includes('differ')?'differ':agreed>=(strict?2:1)?'agree':'';
        // Nothing contradicted a long text, but no whole line was complete.
        if(!result[key]&&!strict&&/^(?:model|registrationFormat|specManagementNumber)$/.test(key)&&flat(value).length>=8){
          for(const windows of [[[0,.62],[.38,1]],[[0,.45],[.28,.72],[.55,1]]]){
            const parts=[];
            for(const [from,to] of windows){
              if(!live())return {};
              paint(from,to,64,1.15);
              const line=await reader.read(canvas);
              if(!live())return {};
              // A letter cut by the window's edge is dropped before comparing.
              const glyphs=[...flat(line?.text)];
              if(from>0)glyphs.shift();if(to<1)glyphs.pop();
              parts.push(sure(line)?glyphs.join(''):'');
            }
            if(cover(value,parts)){result[key]='agree';break;}
          }
        }
      }
      return result;
    }catch{return {};}
    finally{bitmap?.close();if(canvas)canvas.width=canvas.height=0;}
  }
  // An empty cell is filled only when two separate renderings give one clear and
  // complete value. The caller still asks for a comparison with the original.
  const shapes={seatingCapacity:[1,60],grossWeightKg:[300,60000],maxPayloadKg:[0,60000],displacementCc:[50,20000]};
  const fuels=/^(?:휘발유(?:\(무연\))?|경유|엘피지|LPG|하이브리드\((?:휘발유|경유|LPG|엘피지)\+전기\)|전기|수소)$/u;
  function value(key,text){
    let seen=flat(text).replace(/^[|:_.,]+|[|:_.,]+$/gu,'');
    if(shapes[key]){
      const m=/^(\d{1,5}|\d{1,2},\d{3})(명|KG|CC)$/u.exec(seen),unit={seatingCapacity:'명',displacementCc:'CC'}[key]||'KG';
      const n=m&&m[2]===unit?Number(m[1].replace(',','')):NaN,[low,high]=shapes[key];
      return n>=low&&n<=high?n:null;
    }
    if(key==='fuelType')return fuels.test(seen)?seen:null;
    if(key==='specManagementNumber')return /^(?:[A-Z]?\d{2,3}-\d-\d{5}-\d{4}-\d{4}|0\d[A-HJ-NPR-Z]-2-\d{5}-\d{4}-[1-4][1-4]\d{2})$/.test(seen)?seen:null;
    return null;
  }
  // The reader expects a line that fills its picture. Find the first group of
  // print in the cell and leave out empty space and the table's own rules.
  function printed(ctx,w,h){
    const {data}=ctx.getImageData(0,0,w,h),grey=new Uint8Array(w*h);
    let dark=255,light=0;
    for(let i=0;i<grey.length;i++){const v=grey[i]=.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2];dark=Math.min(dark,v);light=Math.max(light,v);}
    if(light-dark<60)return null;
    const cut=dark+(light-dark)*.55,rule=new Uint8Array(h);
    for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x++)if(grey[y*w+x]<cut)n++;if(n>w*.6)rule[y]=1;}
    const columns=[];
    for(let x=0;x<w;x++){let n=0;for(let y=0;y<h;y++)if(!rule[y]&&grey[y*w+x]<cut)n++;columns.push(n>h*.9?0:n);}
    let start=-1,last=-1,ink=0;
    for(let x=0;x<w;x++){
      if(!columns[x])continue;
      if(start<0||x-last>h*1.1){if(ink>h*.8)break;start=x;ink=0;}
      ink+=columns[x];last=x;
    }
    if(start<0||ink<=h*.8)return null;
    let top=h,bottom=0;
    for(let y=0;y<h;y++)if(!rule[y])for(let x=start;x<=last;x++)if(grey[y*w+x]<cut){top=Math.min(top,y);bottom=Math.max(bottom,y);break;}
    const pad=Math.max(2,Math.round(h*.08)),x0=Math.max(0,start-pad),y0=Math.max(0,top-pad);
    return bottom-top<h*.25?null:[x0,y0,Math.min(w,last+pad+1)-x0,Math.min(h,bottom+pad+1)-y0];
  }
  async function fill(blob,boxes,live=()=>true,reader=root.SnoteLocalLine){
    const result={},entries=Object.entries(boxes?.blanks||{});
    if(!reader?.read||!entries.length||!live())return result;
    let bitmap,canvas;
    try{
      bitmap=await root.createImageBitmap(blob);
      if(!live()||bitmap.width!==boxes.width||bitmap.height!==boxes.height||bitmap.width*bitmap.height>16000000)return {};
      canvas=root.document.createElement('canvas');
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      for(const [key,box] of entries){
        if(!Array.isArray(box)||box.length!==4||!box.every(Number.isInteger))continue;
        const [x,y,w,h]=box;
        if(w<8||h<10||h>240||x<0||y<0||x+w>bitmap.width||y+h>bitmap.height)continue;
        canvas.width=w;canvas.height=h;ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(bitmap,x,y,w,h,0,0,w,h);
        const area=printed(ctx,w,h);
        if(!area)continue;
        const [ax,ay,aw,ah]=area,seen=[];
        for(const [size,stretch] of [[48,1],[72,1.25]]){
          if(!live())return {};
          const scale=size/ah,pad=Math.round(size*.12);
          canvas.width=Math.min(5900,Math.ceil(aw*scale*stretch)+2*pad);canvas.height=size+2*pad;
          ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.imageSmoothingQuality='high';ctx.drawImage(bitmap,x+ax,y+ay,aw,ah,pad,pad,aw*scale*stretch,size);
          const line=await reader.read(canvas);
          if(!live())return {};
          seen.push(line?value(key,line.text):null);
        }
        if(seen[0]!=null&&seen[0]===seen[1])result[key]=seen[0];
      }
      return result;
    }catch{return {};}
    finally{bitmap?.close();if(canvas)canvas.width=canvas.height=0;}
  }
  // A second photograph of the same car may show a cell the first one did not.
  // Keep only salted digests of which value each reader saw, for this page and
  // this user, for half an hour. No value, number or picture can be recovered
  // or restored from it, and a cell empty on this photo stays empty.
  function createLedger(now=()=>Date.now()){
    const life=30*60*1000,cars=new Map(),salt=root.crypto.getRandomValues(new Uint8Array(32));
    let scope,epoch=0;
    const digest=async(...parts)=>{
      const text=new TextEncoder().encode(JSON.stringify(parts)),all=new Uint8Array(salt.length+text.length);
      all.set(salt);all.set(text,salt.length);
      return Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256',all)),n=>n.toString(16).padStart(2,'0')).join('');
    };
    const fresh=at=>at!==undefined&&now()>=at&&now()-at<life;
    // Every reading expires by itself. A later photo never renews an old one.
    function prune(){
      for(const [id,car] of cars){
        let left=0;
        for(const marks of [...Object.values(car.first),...Object.values(car.second)]){
          for(const [mark,at] of marks)if(!fresh(at))marks.delete(mark);
          left+=marks.size;
        }
        for(const [key,at] of car.clash)if(!fresh(at))car.clash.delete(key);
        if(!left&&!car.clash.size)cars.delete(id);
      }
    }
    // values: what is on the form from this photo. filled: keys only the device
    // read. Two different readers must have seen one value, on either photo.
    async function compare(context,ids,values,again={},filled=[],live=()=>true){
      const none={support:[],clash:[]};
      if(scope!==context){cars.clear();scope=context;epoch++;}
      if(!context||!ids?.vin||!ids?.plate)return none;
      const began=epoch,id=await digest('car',context,ids.vin,ids.plate),seen={};
      for(const key of cells){
        const value=values?.[key];
        if(value==null||value==='')continue;
        const mark=await digest(id,key,flat(value)),device=filled.includes(key);
        seen[key]={mark,first:!device,second:device||again[key]==='agree'};
      }
      // A sign-out while this photo was being read ends its part as well.
      if(!live()||epoch!==began)return none;
      prune();
      const car=cars.get(id)||{first:{},second:{},clash:new Map()},result={support:[],clash:[]},at=now();
      for(const [key,{mark,first,second}] of Object.entries(seen)){
        if(again[key]==='differ')continue;
        const one=car.first[key]??=new Map(),two=car.second[key]??=new Map();
        // Two agreed readings of one car cannot name two values, whether the
        // two came from one photo or were put together from several.
        if([...one.keys()].some(m=>m!==mark&&two.has(m))||car.clash.has(key)){
          car.clash.set(key,at);result.clash.push(key);continue;
        }
        if(first&&!second&&two.has(mark)||second&&!first&&one.has(mark))result.support.push(key);
        if(first)one.set(mark,at);
        if(second)two.set(mark,at);
      }
      cars.delete(id);cars.set(id,car);
      if(cars.size>64)cars.delete(cars.keys().next().value);
      return result;
    }
    return Object.freeze({compare,clear(){cars.clear();scope=undefined;epoch++;}});
  }
  return Object.freeze({judge,value,check,fill,cover,createLedger});
});
