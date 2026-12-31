// Local grayscale table detection. The legacy preview works in source pixels.
// The purchase flow composes vehicle rows in deskewed page coordinates.
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SnoteRegistrationRegions = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  // Project thin horizontal strokes at several slight inclinations. Thick
  // shadows and isolated text will not make a sequence of narrow peaks.
  function peaks(hist, threshold, maxThickness) {
    const lines = [];
    for (let y=0; y<hist.length; y++) {
      if (hist[y] < threshold) continue;
      const first = y;
      let strength = hist[y];
      while (hist[y+1] >= threshold) strength = Math.max(strength,hist[++y]);
      if (y-first < maxThickness) lines.push({y:Math.round((first+y)/2),strength});
    }
    return lines;
  }
  function inclination(ink,w,h,wide=false) {
    const end = Math.ceil(h*0.47), offset = Math.ceil(w*(wide?0.14:0.024));
    const step = Math.max(3,Math.floor(w/96)), columns = [];
    for (let x=0; x<w; x+=step) {
      const ys = [];
      for (let y=0; y<end; y++) if (ink[y*w+x]) ys.push(y);
      columns.push({x,ys});
    }
    let best = 0, slope = 0, rows = [];
    const hist = new Uint16Array(end);
    for (let drift=-offset; drift<=offset; drift++) {
      hist.fill(0);
      for (const {x,ys} of columns) {
        const shift = Math.round(drift*(x/w-0.5));
        for (const y of ys) if (y >= shift && y-shift < end) hist[y-shift]++;
      }
      const lines = peaks(hist,columns.length*0.48,w*0.009);
      if (lines.length < 6) continue;
      const score = lines.reduce((sum,v)=>sum+v.strength*v.strength,0);
      if (score > best || (score === best && Math.abs(drift) < Math.abs(slope))) {
        best = score; slope = drift; rows = lines.map(line=>line.y);
      }
    }
    return {slope,rows,score:best};
  }
  function find(ink,w,h,specsOnly,automatic=false) {
    const {slope,rows} = inclination(ink,w,h);
    if (rows.length < 6) return [];
    const shifts = Int16Array.from({length:w},(_,x)=>Math.round(slope*(x/w-0.5)));
    const at = (x,y)=>ink[(y+shifts[x])*w+x];
    // Longest nearly continuous run, ignoring page borders and short marks.
    function span(y) {
      let a = 0, b = 0, start = 0, last = -w;
      for (let x=0; x<w; x++) {
        if (!at(x,y) && !at(x,y-1) && !at(x,y+1)) continue;
        if (x-last > w*0.018) start = x;
        if (x-start > b-a) { a=start; b=x; }
        last = x;
      }
      return [a,b];
    }
    // Check vertical rules through the interior of each row, suppressing
    // glyphs, thick bands and short vertical strokes. Return relative x.
    function dividers(left,right,top,bottom) {
      const width = right-left, inset = Math.max(2,Math.round((bottom-top)*0.09));
      const a = top+inset, b = bottom-inset, out = [];
      let start = -1;
      for (let x=left; x<=right; x++) {
        let count = 0;
        if (x > left+0.03*width && x < right-0.03*width) {
          for (let y=a; y<b; y++) if (at(x,y)||at(x-1,y)||at(x+1,y)) count++;
        }
        if (count >= (b-a)*0.9) { if (start < 0) start = x; }
        else if (start >= 0) {
          if (x-start > width*0.04) return [];
          out.push(((x+start-1)/2-left)/width); start = -1;
        }
      }
      return out;
    }
    function crop(left,right,top,bottom) {
      // Intersect the row interiors at both ends. Never extend a sloping
      // lower edge into the next row to recover clipped text.
      const pad = Math.max(2,Math.ceil(w*0.003));
      const y = top+Math.max(shifts[left],shifts[right])+pad;
      const end = bottom+Math.min(shifts[left],shifts[right])-pad;
      return {x:left+pad,y,width:right-left-2*pad,height:end-y};
    }
    // Only erase dividers already validated by the row pattern. Vision may
    // otherwise read a rule next to "5명" as a leading digit 1.
    function rules(box,left,right,lines,parts) {
      const half=Math.max(1.5,w*.0022);
      box.rules=[];
      for(const [i,row] of parts.entries()){
        for(const ratio of row){
          const x=left+ratio*(right-left);
          box.rules.push([x-box.x-half,lines[i]-box.y,2*half,lines[i+1]-lines[i]]);
        }
      }
    }
    function specifications(left,right,end,pitch) {
      // Only a distinct left half-table with a single management-number
      // row followed by paired columns for dimensions, seats and fuel.
      const width = right-left, mid = Math.round((left+right)/2);
      const hist = new Uint16Array(Math.floor(Math.min(h*0.78,end+width*0.53)));
      for (let y=Math.ceil(end+width*0.07); y<hist.length; y++) {
        for (let x=left; x<mid; x+=3) if (at(x,y)) hist[y]++;
      }
      const lines = peaks(hist,(mid-left)/3*0.84,w*0.009).map(v=>v.y);
      const options = [];
      for (let i=0; i+6<lines.length; i++) {
        const group = lines.slice(i,i+7);
        if (group[0]-end > width*0.24) break;
        if (!group.slice(1).every((y,k)=>y-group[k] >= 0.72*pitch && y-group[k] <= pitch*(k===5?1.9:1.35))) continue;
        const parts = group.slice(1).map((y,k)=>dividers(left,mid,group[k],y));
        if (parts[0].length!==1 || !near(parts[0],0.30,0.10)) continue;
        if (!parts.slice(1).every(v=>v.length===3 && near(v,0.28,0.09) && near(v,0.50,0.05) && near(v,0.75,0.08))) continue;
        let border = 0;
        for (let y=group[0]; y<group[6]; y++) {
          for (let x=mid-3; x<=mid+3; x++) if (at(x,y)) { border++; break; }
        }
        if (border < (group[6]-group[0])*0.93) continue;
        const box=crop(left,mid-3,group[specsOnly||automatic?0:4],group[6]);
        if(automatic)rules(box,left,mid,group,parts);
        options.push(box);
      }
      return options.length===1 ? options : [];
    }
    const matches = [];
    for (let i=0; i+5<rows.length; i++) {
      const lines = rows.slice(i,i+6);
      if (lines[0] < h*0.035 || lines[0] > h*0.25) continue;
      const [left,right] = span(lines[0]), width = right-left;
      if (width < w*0.55 || left > w*0.29 || right < w*0.71) continue;
      const pitch = (lines[3]-lines[0])/3;
      if (pitch < width*0.022 || pitch > width*0.066 || Math.abs(shifts[right]-shifts[left]) > pitch*0.43) continue;
      // Some forms insert a merged 사용본거지 row between the VIN and
      // owner. Exclude all personal rows and still require both guards.
      const merged=v=>v.length>0&&v.length<=2&&near(v,.16,.07)&&v.every(x=>x<=.25);
      const extra=automatic&&merged(dividers(left,right,lines[3],lines[4]));
      if(extra){
        if(i+6>=rows.length)continue;
        lines.push(rows[i+6]);
      }
      const ownerIndex=extra?4:3;
      const owner=dividers(left,right,lines[ownerIndex],lines[ownerIndex+1]);
      const address=dividers(left,right,lines[ownerIndex+1],lines[ownerIndex+2]);
      if (owner.length<3 || owner.length>4 || !near(owner,0.50,0.07) || !near(owner,0.66,0.08)) continue;
      if (!merged(address)) continue;
      if (!lines.slice(1).every((y,k)=>{
        const [a,b] = span(y);
        // A merged left heading can interrupt just the internal owner rule.
        const inset=automatic&&k===ownerIndex&&owner.length===4&&address.length===2&&
          owner[0]<.1&&Math.abs(owner[0]-address[0])<.015&&Math.abs((a-left)/width-owner[0])<.015;
        return y-lines[k] >= pitch*0.70 && y-lines[k] <= pitch*1.33
          && (inset||Math.abs(a-left)<width*0.025) && Math.abs(b-right)<width*0.025;
      })) continue;
      const [first,second,third] = lines.slice(1,4).map((y,k)=>dividers(left,right,lines[k],y));
      if (first.length!==5 || !near(first,0.80,0.06) || !near(first,0.89,0.05)) continue;
      if (second.length<3 || second.length>4 || third.length!==3) continue;
      if (![first,second,third].every(v=>near(v,0.16,0.065) && near(v,0.50,0.065) && near(v,0.66,0.07))) continue;
      if (!third.every(x=>near(first,x,0.025) && near(second,x,0.025))) continue;
      // For audits exclude the registration number and VIN (left of the
      // actual middle rules) and keep the labelled specification table.
      const split=row=>Math.ceil(left+width*row[1]);
      const header=specsOnly||automatic?[
        crop(specsOnly?split(first):left,right,lines[0],lines[1]),
        crop(left,right,lines[1],lines[2]),
        crop(specsOnly?split(third):left,right,lines[2],lines[3])
      ]:[crop(left,right,lines[0],lines[3])];
      if(header.some(box=>box.height<8||box.width<16))continue;
      if(automatic){
        [first,second,third].forEach((row,i)=>rules(header[i],left,right,lines.slice(i,i+2),[row]));
        // Only the right-hand first-registration date line just above the
        // first rule. Do not include the document number on the left.
        const date=crop(split(first),right,Math.max(0,lines[0]-Math.round(pitch*1.15)),lines[0]);
        if(date.y>=0&&date.height>=8)header[0].date=date;
      }
      matches.push([...header,...specifications(left,right,lines.at(-1),pitch)]);
    }
    return matches.length===1 ? matches[0] : [];
  }
  function near(points,expected,tolerance) {
    return points.some(x=>Math.abs(x-expected)<=tolerance);
  }
  function detect(image,{specsOnly=false}={}) {
    const {width,height,data} = image || {};
    if (!Number.isInteger(width) || !Number.isInteger(height) || !(data instanceof Uint8Array || data instanceof Uint8ClampedArray)
        || width*height!==data.length) return [];
    const w = Math.min(width,height), h = Math.max(width,height);
    if (w < 360 || h > 1600 || w/h < 0.48 || w/h > 0.94) return [];
    const histogram = new Uint32Array(256);
    for (let i=0; i<data.length; i+=3) histogram[data[i]]++;
    let paper = 255, count = 0;
    while (paper > 0 && (count+=histogram[paper]) < data.length/15) paper--;
    if (paper<145) return [];
    const ink = new Uint8Array(data.length);
    const sideways = width > height;
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const index = sideways ? x*width+(h-1-y) : y*w+x;
      ink[y*w+x] = data[index] < paper-52 ? 1 : 0;
    }
    const normal = find(ink,w,h,specsOnly), reversed = find(ink.reverse(),w,h,specsOnly);
    if (!!normal.length === !!reversed.length) return [];
    return (normal.length?normal:reversed).map(rect=>{
      const x = normal.length ? rect.x : w-rect.x-rect.width;
      const y = normal.length ? rect.y : h-rect.y-rect.height;
      return sideways ? {x:h-y-rect.height,y:x,width:rect.height,height:rect.width} : {...rect,x,y};
    });
  }
  // Local mean on a small window keeps thin, faint rulings through a shadow.
  // This mask is used for geometry only, never sent to the OCR service.
  function adaptive(gray,w,h){
    const stride=w+1, sums=new Uint32Array(stride*(h+1)), ink=new Uint8Array(gray.length);
    for(let y=0;y<h;y++){
      let line=0;
      for(let x=0;x<w;x++){
        line+=gray[y*w+x];
        sums[(y+1)*stride+x+1]=line+sums[y*stride+x+1];
      }
    }
    const r=Math.max(4,Math.round(w/145));
    for(let y=0;y<h;y++){
      const t=Math.max(0,y-r), b=Math.min(h,y+r+1);
      for(let x=0;x<w;x++){
        const l=Math.max(0,x-r), right=Math.min(w,x+r+1);
        const sum=sums[b*stride+right]-sums[t*stride+right]-sums[b*stride+l]+sums[t*stride+l];
        ink[y*w+x]=(gray[y*w+x]+11)*(b-t)*(right-l)<sum?1:0;
      }
    }
    return ink;
  }
  function deskew(ink,w,h,angle){
    const out=new Uint8Array(ink.length), c=Math.cos(angle), s=Math.sin(angle);
    for(let y=0;y<h;y++){
      const dy=y+0.5-h/2;
      for(let x=0;x<w;x++){
        const dx=x+0.5-w/2;
        const i=Math.floor(dx*c-dy*s+w/2), j=Math.floor(dx*s+dy*c+h/2);
        if(i>=0&&i<w&&j>=0&&j<h)out[y*w+x]=ink[j*w+i];
      }
    }
    return out;
  }
  function plan(image,{specsOnly=false}={}){
    const {width,height,data}=image||{};
    const w=Math.min(width,height), h=Math.max(width,height);
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<360||h>1600||w/h<.45
        ||!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==w*h)return null;
    const sideways=width>height;
    const gray=sideways?new Uint8Array(data.length):data;
    if(sideways)for(let y=0;y<h;y++)for(let x=0;x<w;x++)gray[y*w+x]=data[x*width+h-1-y];
    const ink=adaptive(gray,w,h);
    let dark=0;
    for(const v of ink)dark+=v;
    if(dark<w*6||dark>ink.length*.35)return null;
    const matches=[];
    for(const reverse of [false,true]){
      if(reverse)ink.reverse();
      const {slope,score}=inclination(ink,w,h,true);
      if(!score)continue;
      const tilt=Math.atan(slope/w);
      const boxes=find(slope?deskew(ink,w,h,tilt):ink,w,h,specsOnly,true);
      if(boxes.length)matches.push({width:w,height:h,angle:(sideways?-Math.PI/2:0)+(reverse?Math.PI:0)-tilt,boxes});
    }
    return matches.length===1?matches[0]:null;
  }
  // Search on a coarse copy only. A rectangle is a proposal, never authority
  // to send an image. The full registration table guards in plan() still apply.
  function paperFrames(image,table=false){
    const {width,height,data}=image||{};
    if(!Number.isInteger(width)||!Number.isInteger(height)||Math.min(width,height)<64||
       Math.max(width,height)>1600||!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||
       data.length!==width*height)return [];
    const step=Math.max(3,Math.ceil(Math.max(width,height)/400));
    const w=Math.floor(width/step),h=Math.floor(height/step);
    const pixels=new Uint8Array(w*h),hist=new Uint32Array(256);
    let sum=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      // Bright samples bridge the printed rules inside a sheet. On a white
      // desk the second pass uses the dark rules as the connected component.
      let light=table?255:0;
      for(let j=0;j<step;j++){
        const offset=(y*step+j)*width+x*step;
        for(let i=0;i<step;i++)light=table?Math.min(light,data[offset+i]):Math.max(light,data[offset+i]);
      }
      pixels[y*w+x]=light;hist[light]++;sum+=light;
    }
    // Otsu class separation, using the midpoint of the two brightness
    // means to avoid treating minor JPEG noise as the paper edge.
    const n=pixels.length;
    let count=0,total=0,best=0,threshold=0;
    for(let i=0;i<255;i++){
      count+=hist[i];total+=hist[i]*i;
      if(count<n*.02||n-count<n*.02)continue;
      const lo=total/count,hi=(sum-total)/(n-count);
      const score=count*(n-count)*(hi-lo)**2;
      if(hi-lo>=10&&score>best){best=score;threshold=(lo+hi)/2;}
    }
    if(table){
      if(sum/n<205)return [];
      threshold=Math.min(205,sum/n-38);
    }else if(!best)return [];
    const seen=new Uint8Array(n),queue=new Int32Array(n);
    const frames=[];
    for(let k=0;k<n;k++){
      if(seen[k])continue;
      const bright=pixels[k]>=threshold;
      let size=0;
      function visit(i){
        if(!seen[i]&&(pixels[i]>=threshold)===bright){
          seen[i]=1;queue[size++]=i;
        }
      }
      visit(k);
      for(let head=0;head<size;head++){
        const i=queue[head],x=i%w;
        if(x)visit(i-1);
        if(x<w-1)visit(i+1);
        if(i>=w)visit(i-w);
        if(i<n-w)visit(i+w);
      }
      if(table){
        if(bright||size<100)continue;
      }else if(size<Math.max(800,n*.02)||size>n*.94)continue;
      const left=new Int16Array(h).fill(w),right=new Int16Array(h).fill(-1);
      for(let i=0;i<size;i++){
        const x=queue[i]%w,y=(queue[i]/w)|0;
        left[y]=Math.min(left[y],x);right[y]=Math.max(right[y],x);
      }
      // The extreme projections of each row occur at its two endpoints.
      // Fit a rotated rectangle without retaining the full contour.
      let rect=null;
      for(let deg=-45;deg<45;deg++){
        const tilt=deg*Math.PI/180,c=Math.cos(tilt),s=Math.sin(tilt);
        let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
        for(let y=0;y<h;y++){
          if(right[y]<0)continue;
          const l=left[y],r=right[y];
          x0=Math.min(x0,l*c+y*s);x1=Math.max(x1,r*c+y*s);
          y0=Math.min(y0,y*c-l*s,y*c-r*s);y1=Math.max(y1,y*c-l*s,y*c-r*s);
        }
        const a=x1-x0+1,b=y1-y0+1;
        if(!rect||a*b<rect.area)rect={area:a*b,tilt,width:a*step,height:b*step,
          cx:((x0+x1)*c-(y0+y1)*s+1)*step/2,cy:((x0+x1)*s+(y0+y1)*c+1)*step/2};
      }
      const ratio=Math.min(rect.width,rect.height)/Math.max(rect.width,rect.height);
      if(table){
        // The first five registration rows form one wide band. Leave
        // enough space above it for the date and below for the specs.
        const span=Math.max(rect.width,rect.height);
        if(ratio<.10||ratio>.38||span<step*40||size<rect.area*.10)continue;
        const tilt=rect.tilt+(rect.height>rect.width?Math.PI/2:0);
        for(const offset of [.42*span,-.42*span]){
          frames.push({width:span*1.18,height:span*1.46,tilt,
            cx:rect.cx-Math.sin(tilt)*offset,cy:rect.cy+Math.cos(tilt)*offset});
        }
        continue;
      }
      if(size<rect.area*.72||rect.area>n*.96||ratio<.49||ratio>.9)continue;
      frames.push(rect);
    }
    return frames;
  }
  return Object.freeze({detect,plan,paperFrames});
});
