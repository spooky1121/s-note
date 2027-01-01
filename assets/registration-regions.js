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
    const end = Math.ceil(h*(w>h?.74:.49)), offset = Math.ceil(w*(wide?(w>h?.24:.14):.024));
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
  // Trace long rules across short overlapping strips. A tilted or folded
  // page can have a different slope on every row. Only curve fits that
  // extend across both sides of the table are used as coordinate maps.
  function trace(ink,w,h,left,right,top,bottom,follow=false){
    const mid=Math.round((left+right)/2),half=Math.round((right-left)/2);
    const step=Math.max(9,Math.round(w/65)),n=Math.floor((half-step)/step);
    if(n<5)return [];
    function section(x){
      const points=[];
      let start=0,best=0,pos=0;
      for(let y=Math.max(1,top);y<Math.min(h-1,bottom);y++){
        let score=0;
        for(let i=y*w+x-step;i<y*w+x+step;i+=2)score+=ink[i]?3:ink[i-w]||ink[i+w]?2:0;
        if(score>=step*1.81){
          if(!start)start=y;
          if(score>best){pos=y;best=score;}
          else if(score===best)pos=(pos+y)/2;
        }else if(start){
          if(y-start<=Math.max(6,w*.009))points.push(pos);
          best=start=0;
        }
      }
      return points;
    }
    const samples=Array.from({length:2*n+1},(_,i)=>section(mid+step*(i-n)));
    const lines=[];
    for(const center of samples[n]){
      const pts=[[0,center]];
      for(const direction of [-1,1]){
        let last=0,previous=center,delta=0;
        for(let k=1;k<=n;k++){
          const distance=k-last;
          const estimate=previous+delta*distance;
          let error=last?1.75+step*.055*distance:1.6+step*.15*distance,next;
          for(const p of samples[n+k*direction]){
            if(Math.abs(p-estimate)<error){error=Math.abs(p-estimate);next=p;}
          }
          if(next==null){if(distance>3)break;continue;}
          delta=.35*delta+.65*(next-previous)/distance;
          previous=next;last=k;
          pts.push([k*direction/n,next]);
        }
      }
      if(pts.length<n*1.34||!pts.some(([x])=>x<-.55)||!pts.some(([x])=>x>.55))continue;
      // Least squares in normalized coordinates keeps the fit independent
      // of page resolution. Reject text fragments and jumps to another row.
      let a=0,b=0,c=0,d=0,p=0,q=0,r=0;
      for(const [x,y] of pts){
        a+=x;b+=x*x;c+=x*x*x;d+=x*x*x*x;p+=y;q+=x*y;r+=x*x*y;
      }
      const size=pts.length,B=b-a*a/size,C=c-a*b/size,D=d-b*b/size;
      const den=B*D-C*C;
      if(den<1e-5)continue;
      const m=((q-a*p/size)*D-(r-b*p/size)*C)/den;
      const k=((r-b*p/size)*B-(q-a*p/size)*C)/den;
      const base=(p-m*a-k*b)/size;
      if(Math.abs(m)>step*n*.18||Math.abs(k)>step*n*.12||
         pts.some(([x,y])=>Math.abs(base+x*(m+x*k)-y)>(follow?Math.max(3,w*.006):2)))continue;
      if(follow){
        // A phone lens or curled page may make the local slope change
        // near both edges. Interpolate only between measured segments
        // of the same long rule. Keep the polynomial for flatter scans.
        const xs=pts.map(([x,y])=>[Math.round(mid+x*n*step),y]).sort((a,b)=>a[0]-b[0]);
        if(xs.some(([x,y],i)=>i&&Math.abs(y-xs[i-1][1])>(x-xs[i-1][0])*.22))continue;
        const offsets=new Float32Array(w);
        for(let x=0,i=1;x<w;x++){
          if(i+1<xs.length&&xs[i][0]<x)i++;
          const [x0,y0]=xs[i-1],[x1,y1]=xs[i];
          offsets[x]=y0+(x-x0)*(y1-y0)/(x1-x0)-Math.round(center);
        }
        lines.push({y:Math.round(center),offsets});
        continue;
      }
      lines.push({y:Math.round(base),mid,drift:m/(step*n),bend:k/(step*n)**2});
    }
    return lines;
  }
  function offset(rule,x){
    if(rule.offsets){
      const i=Math.max(0,Math.min(Math.floor(x),rule.offsets.length-2));
      return rule.offsets[i]+(x-i)*(rule.offsets[i+1]-rule.offsets[i]);
    }
    const dx=x-rule.mid;
    return dx*(rule.drift+dx*rule.bend);
  }
  function mappedY(map,x,y){
    if(!map)return y;
    let i=0;
    while(i+1<map.length&&y>map[i+1].y)i++;
    const a=map[i],b=map[i+1];
    const start=offset(a,x);
    return y+(!b||y<=a.y?start:start+(offset(b,x)-start)*(y-a.y)/(b.y-a.y));
  }
  function find(ink,w,h,specsOnly,automatic=false,map=null,local=null,compact=false,recovery=false,fine=null,lower=false,track=false) {
    const {slope,rows} = map?{slope:0,rows:map.map(r=>r.y)}:inclination(ink,w,h);
    if (rows.length < 6) return [];
    const shifts = Int16Array.from({length:w},(_,x)=>Math.round(slope*(x/w-0.5)));
    const at = (x,y)=>ink[(map?Math.round(mappedY(map,x,y)):y+shifts[x])*w+x];
    // Longest nearly continuous run, ignoring page borders and short marks.
    function span(y) {
      let a = 0, b = 0, start = 0, last = -w;
      for (let x=0; x<w; x++) {
        if (!at(x,y) && !at(x,y-1) && !at(x,y+1) &&
            !(map?.[0]?.offsets&&(at(x,y-2)||at(x,y+2)))) continue;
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
        if (x > left+(automatic?.019:.03)*width && x < right-0.03*width) {
          for (let y=a; y<b; y++) if (at(x,y)||at(x-1,y)||at(x+1,y)) count++;
          // At small sizes a glyph may fill the shortened interior
          // without actually joining both horizontal rules.
          if(compact&&count>=(b-a)*.9){
            let direct=0,covered=0;
            for(let y=top+1;y<bottom;y++){
              if(at(x,y))direct++;
              if(at(x,y)||at(x-1,y)||at(x+1,y))covered++;
            }
            const height=bottom-top-1;
            if(direct<height*.56||covered<height*.96)count=0;
          }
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
      return {x:left+pad,y,width:right-left-2*pad,height:end-y,...(map?{map}:{})};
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
    function specifications(left,right,end,pitch,corrected=false,localCells=null,extra=null) {
      if(automatic){
        // Printed editions move the boundary between 제원 and 검사. Find
        // horizontal candidates in the common interior first, then require
        // both actual outside borders on every row. Never infer an edge
        // from the header midpoint or from the next inspection column.
        const width=right-left, last=end+width*.40;
        const leftMin=left-width*.075, leftMax=left+width*.05;
        const hist=new Uint16Array(corrected?0:Math.floor(Math.min(h*.90,last+pitch*12)));
        const stroke=(x,y)=>at(x,y)||at(x,y-1)||at(x,y+1)||corrected&&(at(x,y-2)||at(x,y+2));
        const start=Math.round(left+width*.03), stop=Math.round(left+width*.38);
        for(let y=Math.max(0,end-3);y<hist.length;y++){
          for(let x=start;x<stop;x+=2)if(stroke(x,y))hist[y]++;
        }
        const lines=corrected?map.map(r=>r.y):peaks(hist,Math.ceil((stop-start)/2)*.70,Math.max(4,w*.009)).map(p=>p.y);
        const rows=[];
        // A rule may be faint or interrupted, but each row must have
        // both borders and exactly the expected internal dividers.
        const vertical=(x,y)=>at(x,y)||extra?.[(map?Math.round(mappedY(map,x,y)):y+shifts[x])*w+x];
        function edges(i){
          if(rows[i])return rows[i];
          const a=lines[i],b=lines[i+1],inset=Math.max(2,Math.ceil((b-a)*.10));
          const out=rows[i]=[];
          let first=-1;
          for(let x=Math.max(1,Math.floor(left-width*.08));x<=Math.ceil(left+width*.61);x++){
            let n=0;
            for(let y=a+inset;y<b-inset;y++)if(vertical(x,y)||vertical(x-1,y)||vertical(x+1,y))n++;
            if(n>=(b-a-2*inset)*.84){if(first<0)first=x;continue;}
            if(first<0)continue;
            if(x-first>width*.022)break;
            out.push(Math.round((first+x-1)/2));
            first=-1;
          }
          // Small print can fill the inset and obscure the right border
          // among many short strokes. Scan to the end, then require each
          // candidate in a crowded row to span the full cell height.
          if(out.length>=10)return rows[i]=out.filter(x=>fullDivider(x,a,b));
          return out;
        }
        // Tall glyphs in the management number can run through the
        // inset region. Retain faint rules with isolated missing pixels.
        function fullDivider(x,top,bottom){
          let n=0,lastGap=-1,isolated=true;
          for(let y=top+1;y<bottom;y++){
            if(vertical(x,y)||vertical(x-1,y)||vertical(x+1,y))n++;
            else{
              if(lastGap===y-1)isolated=false;
              lastGap=y;
            }
          }
          return n>=(bottom-top-1)*(isolated?.88:.94);
        }
        // Local, full-frame opt-in only. Never return this partial table as
        // a specification box. The upload path still requires both borders.
        if(localCells&&!corrected&&left<=width*.035&&right>=w-width*.035){
          const tol=Math.max(2,Math.floor(width*.004));
          const full=i=>edges(i).filter(x=>fullDivider(x,lines[i],lines[i+1]));
          // x=0 must also be ink at the actual edge before deskewing.
          function reachesEdge(y){
            const rawY=Math.floor((.5-w/2)*Math.sin(local.tilt)+(y+shifts[0]+.5-h/2)*Math.cos(local.tilt)+h/2);
            return stroke(0,y)&&[-1,0,1].some(delta=>local.ink[(rawY+delta)*w]);
          }
          function covers(y,start,stop,min){
            let n=0;
            for(let x=start;x<stop;x++)if(stroke(x,y))n++;
            return n>=(stop-start)*min;
          }
          for(let i=0;i+6<lines.length&&lines[i]<=last;i++){
            const ys=lines.slice(i,i+7);
            if(ys[0]<end+width*.14||!ys.every(reachesEdge))continue;
            const unit=(ys[5]-ys[1])/4;
            if(unit<pitch*.6||unit>pitch*1.2||ys[1]-ys[0]<unit||ys[1]-ys[0]>1.7*unit||
              ys[6]-ys[5]<unit*1.15||ys[6]-ys[5]>2.1*unit||
              !ys.slice(2,6).every((y,j)=>Math.abs(y-ys[j+1]-unit)<unit*.15))continue;
            const rows=Array.from({length:6},(_,j)=>full(i+j));
            const corner=Math.ceil(width*.02),pad=Math.max(3,Math.ceil(width*.004));
            // Require one continuous border. A second vertical line beyond
            // a blank gutter cannot bound these same seven horizontal rules.
            const ends=rows[0].filter(x=>x>width*.42&&x<width*.57&&
              rows.every(row=>row.filter(u=>Math.abs(u-x)<=tol).length===1)&&
              ys.every(y=>covers(y,0,x,.91)&&covers(y,0,corner,.85)&&covers(y,x-corner,x,.85)));
            if(ends.length!==1)continue;
            const edge=ends[0];
            if(ys.some(y=>covers(y,edge+pad,edge+pad+corner,.25)))continue;
            const [code,...pairs]=rows.map(row=>row.filter(x=>x<edge-tol));
            if(code.length>1||pairs.some(row=>row.length!==3))continue;
            const [a,b,c]=pairs[0];
            if(a<edge*.16||a>edge*.28||b<edge*.40||b>edge*.53||c<edge*.66||c>edge*.81||
              (code.length&&Math.abs(code[0]-a)>tol)||
              !pairs.every(row=>row.every((x,k)=>Math.abs(x-pairs[0][k])<=tol)))continue;
            // The label may have no stroke on the management row. Use
            // the intersection of the five observed value-column starts.
            const start=Math.max(...pairs.map(row=>row[0]),...code);
            const stop=Math.min(...rows.map(row=>row.find(x=>Math.abs(x-edge)<=tol)));
            const specManagementNumber=crop(start,stop,ys[0],ys[1]);
            const seatingCapacity=crop(pairs[3][0],pairs[3][1],ys[4],ys[5]);
            if(specManagementNumber.height>=14&&seatingCapacity.height>=12)
              localCells.push({specManagementNumber,seatingCapacity});
          }
        }
        const options=[];
        // Management number, then five pairs on older forms. The newer
        // form uses three pairs followed by four wide fields. Stop at
        // the fuel/economy line even when battery rows follow.
        for(const pattern of [[1,3,3,3,3,3],[1,3,3,3,1,1,1,1]]){
         const count=pattern.length;
         for(let i=0;i+count<lines.length&&lines[i]<=last;i++){
          const group=lines.slice(i,i+count+1);
          if(group[0]<end||!group.slice(1).every((y,k)=>y-group[k]>=Math.max(8,pitch*.45)&&
            y-group[k]<=pitch*(k===count-1||k===6?2.4:1.9)))continue;
          if(count===8){
            // Consecutive single-split rows can have identical columns.
            // A missing line must not pull a battery row into the crop.
            // Rated output occupies one ordinary paired-row height. The
            // printed version has a tall cylinder row and short fuel row.
            const unit=(group[4]-group[1])/3, power=group[6]-group[5];
            if(power<unit*.65||power>unit*1.45||
              (group[7]-group[6]>unit*2.2&&group[8]-group[7]>unit*1.45))continue;
          }
          // Ignore margins and isolated strokes that are not repeated
          // column boundaries in adjacent rows.
          const rightEdge=edges(i).find(x=>x>=left+width*.40&&x<=left+width*.60&&
            pattern.every((_,j)=>near(edges(i+j),x,width*.019)));
          const leftEdge=edges(i).filter(x=>x>=leftMin&&x<=leftMax&&
            pattern.every((_,j)=>near(edges(i+j),x,width*.019))).at(-1);
          if(!rightEdge||leftEdge==null)continue;
          const bands=pattern.map((n,k)=>{
            const row=edges(i+k);
            const nearby=edges(i+(k===count-1?k-1:k+1));
            const border=x=>Math.abs(x-rightEdge)<width*.019;
            const end=row.find(x=>border(x)&&near(nearby,x,width*.009));
            if(!end)return [];
            const inside=row.filter(x=>x<end&&(k===0?
              Math.abs(x-leftEdge)<width*.019||fullDivider(x,group[k],group[k+1]):
              near(nearby,x,width*.009)));
            // A multi-column row next to a wide one also needs the other
            // paired neighbour to confirm its two internal dividers.
            const shared=n===3&&pattern[k+1]!==3?
              row.filter(x=>x<end&&near(edges(i+k-1),x,width*.009)):inside;
            const start=shared.find(x=>Math.abs(x-leftEdge)<width*.019);
            if(start==null)return [];
            return [start,...shared.filter(x=>x>start+(end-start)*.14),end];
          });
          // Some print runs have no line between 제원관리번호 and its
          // value. Only that first internal rule may be absent.
          if(bands.some((row,k)=>(!(k===0&&row.length===2)&&row.length!==pattern[k]+2)||row[0]<leftMin||row[0]>leftMax||
            row.at(-1)<left+width*.40||row.at(-1)>left+width*.60))continue;
          const starts=bands.map(row=>row[0]),ends=bands.map(row=>row.at(-1));
          // Perspective may shift the table between rows. Use their safe
          // intersection, never the widest projected outline.
          const x0=Math.max(...starts),x1=Math.min(...ends),drift=Math.max(2,width*.018);
          if(x0-Math.min(...starts)>drift||Math.max(...ends)-x1>drift)continue;
          // A page receding from the camera can place the lower grid
          // farther inside the header. Require the horizontal rules to
          // end at that measured edge, not cross it as at a cell divider.
          if(x0>left+width*.02&&!group.every((y,k)=>{
            const edge=Math.min(starts[k-1]??x0,starts[k]??x0);
            const stop=edge-Math.ceil(width*.006),span=Math.ceil(width*.013);
            if(stop<span)return false;
            let ink=0;
            for(let x=stop-span;x<stop;x++)if(stroke(x,y))ink++;
            return ink<span*.35;
          }))continue;
          const parts=bands.map(row=>row.slice(1,-1).map(x=>(x-x0)/(x1-x0)));
          if(!parts.every(([a,b,c],k)=>pattern[k]===1?(!k&&a==null||a>=.18&&a<=.41):
            a>=.17&&a<=.37&&b>=.43&&b<=.57&&c>=.65&&c<=.84&&b-a>.10&&c-b>.10))continue;
          // A short line on one side cannot stand in for a complete row.
          function supported(y){
            const covered=[0,0,0,0],corner=Math.max(5,Math.round((x1-x0)*.04));
            let leading=0,trailing=0;
            for(let x=x0;x<x1;x++)if(stroke(x,y)){
              covered[Math.floor(4*(x-x0)/(x1-x0))]++;
              if(x<x0+corner)leading++;
              if(x>=x1-corner)trailing++;
            }
            return Math.min(leading,trailing)>=corner*.55&&covered.every(n=>n>=(x1-x0)*.15);
          }
          // On a curled sheet the last three rules can share a small,
          // consistent slope. Require the same measured inward correction
          // on all three, with stricter support at both ends and throughout.
          let inset=0;
          if(!group.every(supported)){
            if(!extra||count!==8||!group.slice(0,-3).every(supported))continue;
            function slopes(y,l,r){
              const span=x1-x0,covered=[0,0,0,0],corner=Math.max(5,Math.round(span*.04));
              let leading=0,trailing=0,total=0;
              for(let x=x0;x<x1;x++){
                if(!stroke(x,y-Math.round(l+(r-l)*(x-x0)/span)))continue;
                covered[Math.floor(4*(x-x0)/span)]++;total++;
                if(x<x0+corner)leading++;
                if(x>=x1-corner)trailing++;
              }
              return Math.min(leading,trailing)>=corner*.75&&
                covered.every(n=>n>=span*.17)&&total>=span*.83;
            }
            const maximum=Math.min(3,Math.floor((x1-x0)*.012));
            for(let r=1;r<=maximum&&!inset;r++)for(let l=0;l<r;l++){
              if(group.slice(-3).every(y=>slopes(y,l,r))){inset=r;break;}
            }
            if(!inset)continue;
          }
          const box=crop(x0,x1-2,group[0],group[count]-inset);
          rules(box,x0,x1,group,parts);
          box.dividersY=group.slice(1,count).map(y=>y-box.y);
          // Preserve the label at the left edge of a trapezoidal table.
          // Never extend a row beyond its two measured outer rules.
          box.rowStarts=starts.map(x=>x+Math.max(2,Math.ceil(w*.003)));
          if(count===8)box.layout='modern';
          options.push(box);
         }
        }
        return options.length===1?options:[];
      }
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
        const box=crop(left,mid-3,group[specsOnly?0:4],group[6]);
        options.push(box);
      }
      return options.length===1 ? options : [];
    }
    const matches = [];
    let retryCompact=false;
    for (let i=0; i+5<rows.length; i++) {
      const lines = rows.slice(i,i+6);
      if(lower){
        if(!i||lines[0]<h*.30||lines[0]>h*.46)continue;
      }else if (lines[0] < h*0.035 || lines[0] > h*(automatic&&w>h ? .36 : recovery ? .29 : .25)) continue;
      let [left,right] = span(lines[0]), width = right-left;
      // A fold or shadow can extend a rule into either margin. Confirm
      // the same outside border through all three vehicle rows before
      // narrowing a span. No boundary is inferred from the page edge.
      let leftBorder=false,rightBorder=false;
      const vertical=(edge,top,bottom,tolerance=.012)=>{
        const delta=Math.ceil(width*tolerance);
        for(let x=Math.max(1,edge-delta);x<Math.min(w-1,edge+delta);x++){
          let n=0;
          for(let y=top+1;y<bottom;y++)if(at(x,y)||at(x-1,y)||at(x+1,y))n++;
          if(n>=(bottom-top-1)*.93)return true;
        }
        return false;
      };
      if(automatic&&map&&width>w*.75){
        const cuts=dividers(left,right,lines[0],lines[1]);
        const first=cuts[0]<.08,last=cuts.at(-1)>.92;
        if((first||last)&&cuts.length===5+Number(first)+Number(last)){
          const x0=first?left+Math.round(width*cuts[0]):left;
          const x1=last?left+Math.round(width*cuts.at(-1)):right;
          if([0,1,2].every(j=>(!first||vertical(x0,lines[j],lines[j+1]))&&
              (!last||vertical(x1,lines[j],lines[j+1])))){
            left=x0;right=x1;width=right-left;leftBorder=first;rightBorder=last;
          }
        }
      }
      if (width < w*0.55 || left > w*0.29 || right < w*0.71) continue;
      const pitch = (lines[3]-lines[0])/3;
      if (pitch < width*0.022 || pitch > width*0.066 || Math.abs(shifts[right]-shifts[left]) > pitch*0.43) continue;
      if(automatic&&map&&!compact&&pitch<=36)retryCompact=true;
      // Some forms insert a merged 사용본거지 row between the VIN and
      // owner. Exclude all personal rows and still require both guards.
      const merged=v=>v.length>0&&v.length<=2&&near(v,.16,.07)&&v.every(x=>x<=.25);
      const extra=automatic&&merged(dividers(left,right,lines[3],lines[4]));
      // In the revised form the owner is the final row. A missing
      // address line on an older form must not pass as the revised form.
      const revised=extra&&!(rows[i+6]-lines[5]<=pitch*1.33);
      if(extra&&!revised)lines.push(rows[i+6]);
      const ownerIndex=extra?4:3;
      let owner=dividers(left,right,lines[ownerIndex],lines[ownerIndex+1]);
      let address=revised?[]:dividers(left,right,lines[ownerIndex+1],lines[ownerIndex+2]);

      // A receding page can put the measured outer edge inside the
      // first-row span. Ignore *only* that edge, only for matching
      // owner/address rows with two other continuing left dividers.
      let insetPair=false;
      if(recovery&&extra&&!revised&&owner.length===5&&address.length===3&&
        owner[0]>.019&&owner[0]<.036&&owner[1]-owner[0]>.027&&owner[1]<.10&&
        owner[2]>.11&&owner[2]<.22&&address.every((x,j)=>Math.abs(owner[j]-x)<.012)){
        const edge=left+width*owner[0];
        insetPair=lines.slice(4).every(y=>Math.abs(span(y)[0]-edge)<width*.012)&&
          [4,5].every(k=>vertical(edge,lines[k],lines[k+1],.009));
        if(insetPair){owner=owner.slice(1);address=address.slice(1);}
      }
      // Tall strokes inside the two-line owner label can resemble rules.
      // Accept these only with both left dividers continuing
      // into the address row and the other three aligned to the VIN row.
      const splitOwner=automatic&&extra&&!revised&&owner.length>=5&&owner.length<=7&&address.length===2&&
        owner[0]<.10&&address.every((x,k)=>Math.abs(owner[k]-x)<.015)&&
        Math.abs(owner[2]-.50)<.065&&Math.abs(owner.at(-1)-.66)<.07&&
        owner.slice(3,-1).every(x=>x>owner[2]+.02&&x<owner.at(-1)-.02);
      // A double stroke beside the last owner label on revised forms
      // still needs all three corresponding vehicle dividers below.
      const doubleStroke=revised&&owner.length===5&&owner[4]-owner[3]<.018;
      if (owner.length<3 || (owner.length>4&&!splitOwner&&!doubleStroke) || !near(owner,0.50,0.07) || !near(owner,0.66,0.08)) continue;
      if (revised ? (owner.length!==4&&!doubleStroke)||owner[0]>.10 : !merged(address)) continue;
      // A page photographed from above can widen towards the bottom.
      // Require two independently tracked outer rules through all six
      // rows. Only the end of the final private row may be farther out.
      function wideningAddress(){
        if(!recovery||!map||!extra||revised||owner.length!==4||
           address.length!==1||owner[0]<.10||Math.abs(owner[0]-address[0])>.015)return false;
        const bounds=lines.map(span),[l,r]=bounds.at(-1);
        if(left-l<.025*width||left-l>.037*width||r-right<.025*width||
           r-right>.037*width||Math.abs(l+r-left-right)>.012*width)return false;
        return lines.slice(1).every((y,k)=>{
          const [a,b]=bounds[k],[c,d]=bounds[k+1];
          if(c>a+1||d<b-1||a-c>width*.011||d-b>width*.011)return false;
          const start=lines[k],delta=y-start;
          function present(x,v){
            return at(x,v)||at(x-1,v)||at(x+1,v)||at(x-2,v)||at(x+2,v);
          }
          let good=0;
          for(let v=start+1;v<y;v++){
            const t=(v-start)/delta;
            if(present(Math.round(a+(c-a)*t),v)&&present(Math.round(b+(d-b)*t),v))good++;
          }
          return good>=(delta-1)*.96;
        });
      }
      const widening=track&&wideningAddress();
      if (!lines.slice(1).every((y,k)=>{
        const [a,b] = span(y);
        // A merged left heading can interrupt just the internal owner rule.
        const inset=automatic&&k===ownerIndex&&(owner.length===4||splitOwner)&&address.length===2&&
          owner[0]<.1&&Math.abs(owner[0]-address[0])<.015&&Math.abs((a-left)/width-owner[0])<.015;
        return y-lines[k] >= pitch*0.70 && y-lines[k] <= pitch*(revised&&k===ownerIndex?2.25:1.33)
          && (inset||(widening&&k===5)||(insetPair&&k>=3)||Math.abs(a-left)<width*0.025||leftBorder&&a<=left)
          && (Math.abs(b-right)<width*0.025||widening&&k===5||rightBorder&&b>=right||
            automatic&&map&&b>right&&b-right<width*.05&&vertical(right,lines[k],y,.025));
      })) continue;
      const [first,modelRow,third] = lines.slice(1,4).map((y,k)=>dividers(left,right,lines[k],y));
      // In compact digital scans a tall glyph can span most of row ④.
      // Its only valid splits before ⑤ continue through rows ① and ⑥.
      const second=automatic&&modelRow.length>4?modelRow.filter(x=>x>.77||
        near(first,x,.014)&&near(third,x,.014)):modelRow;
      if (first.length!==5 || !near(first,0.80,0.06) || !near(first,0.89,0.05)) continue;
      if (second.length<3 || second.length>4 || third.length!==3) continue;
      // An older narrow model column must repeat in all three vehicle rows
      // and the owner row, with both address dividers independently aligned.
      const shifted=recovery&&extra&&!revised&&owner.length===4&&address.length===2&&
        second.length===3&&first[1]>.425&&first[1]<.45&&first[2]>.575&&first[2]<.60&&
        [first,second,third].every(row=>row[0]>.135&&row[0]<.18&&row.slice(0,3).every((x,j)=>Math.abs(x-owner[j+1])<.012))&&
        address.every((x,j)=>Math.abs(owner[j]-x)<.012)&&lines.every(y=>{const [a,b]=span(y);return Math.abs(a-left)<.06*width&&Math.abs(b-right)<.01*width;});
      if(!shifted&&![first,second,third].every(v=>near(v,0.16,0.065) && near(v,0.50,0.065) && near(v,0.66,0.07)))continue;
      if(widening&&![owner[0],owner[1],owner[3]].every((x,j)=>Math.abs(x-third[j])<.016))continue;
      if (!third.every(x=>near(first,x,0.025) && near(second,x,0.025))) continue;
      if((splitOwner||doubleStroke||insetPair)&&![owner[1],owner[2],owner.at(-1)].every((x,j)=>Math.abs(x-third[j])<.025))continue;
      // For audits exclude the registration number and VIN (left of the
      // actual middle rules) and keep the labelled specification table.
      const split=row=>Math.ceil(left+width*row[1]);
      const header=specsOnly||automatic?[
        crop(specsOnly?split(first):left,right,lines[0],lines[1]),
        crop(left,right,lines[1],lines[2]),
        crop(specsOnly?split(third):left,right,lines[2],lines[3])
      ]:[crop(left,right,lines[0],lines[3])];
      if(header.some(box=>box.height<8||box.width<16))continue;
      const digital=revised&&first[1]<.47&&pitch<width*.033;
      if(automatic){
        [first,second,third].forEach((row,i)=>rules(header[i],left,right,lines.slice(i,i+2),[row]));
        header[0].usageX=Math.round(left+first[3]*width);
        if(specsOnly){
          for(const [i,row] of [[0,first],[2,third]]){
            const start=Math.ceil(left+width*row[0]);
            header[i].numberCell=crop(start,split(row),lines[i],lines[i+1]);
          }
        }
        // Only the right-hand first-registration date line just above the
        // first rule. Do not include the document number on the left.
        const date=crop(digital?Math.round(left+width*.38):split(first),right,Math.max(0,lines[0]-Math.round(pitch*1.15)),lines[0]);
        if(date.y>=0&&date.height>=8)header[0].date=date;
      }
      const headMap=map;
      map=null;
      const localCells=local&&automatic&&specsOnly&&extra&&!revised&&h>w?[]:null;
      let specs=specifications(left,right,lines.at(-1),pitch,false,localCells);
      if(automatic&&!specs.length&&h>w){
        const y=lines.at(-1);
        map=trace(ink,w,h,Math.round(left+width*.035),Math.round(left+width*.395),
          Math.max(1,Math.round(y-pitch)),Math.min(h-1,Math.round(y+width*.78)));
        if(map.length>=7)specs=specifications(left,right,y,pitch,true);
        if(!specs.length){
          // A curled bottom rule may rise at the last corner. Follow
          // it to the edge, retaining both border and coverage checks.
          map=trace(ink,w,h,Math.max(0,Math.round(left-width*.01)),Math.round(left+width*.51),
            Math.max(1,Math.round(y-pitch)),Math.min(h-1,Math.round(y+width*.78)),true);
          if(map.length>=7)specs=specifications(left,right,y,pitch,true);
        }
      }
      // Only the internal vertical rules may receive a second look.
      // The entire header and both personal rows have already been checked.
      // Never change any horizontal rule or either exterior table border.
      if (revised && !specs.length && fine) {
        map=headMap;
        const measured=fine(left,right,lines.at(-1),pitch);
        if(measured)specs=specifications(left,right,lines.at(-1),pitch,false,null,measured);
      }
      map=headMap;
      if(revised&&specs[0]?.layout!=='modern')continue;
      if(lower){
        // A late header must include the separate usage row, both
        // personal rows and a measured title rule above the date.
        if(!extra||revised||owner.length!==4||address.length!==2||
          owner[0]>.10||!address.every((x,j)=>Math.abs(owner[j]-x)<.015)||
          !third.every((x,j)=>Math.abs(owner[j+1]-x)<.025)||
          lines[0]-rows[i-1]<pitch*1.65||lines[0]-rows[i-1]>pitch*3.2)continue;
      }else if(h>w&&lines[0]>h*.25&&!digital)continue;
      if(shifted&&specs.length!==1)continue;
      if(widening)header[2].trackedAddress=true;
      if(recovery&&extra&&!revised&&!specs.length&&owner.length>=4&&(address.length===2||widening))
        header[2].legacyHeader=true;
      if(!specs.length&&localCells?.length===1)header[2].localSpecs=localCells[0];
      matches.push([...header,...specs]);
    }
    if(!matches.length&&retryCompact)
      return find(ink,w,h,specsOnly,automatic,map,local,true,recovery,fine,lower,track);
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
  function adaptive(gray,w,h,contrast,r=Math.max(4,Math.round(w/145))){
    const stride=w+1, sums=new Uint32Array(stride*(h+1)), ink=new Uint8Array(gray.length);
    for(let y=0;y<h;y++){
      let line=0;
      for(let x=0;x<w;x++){
        line+=gray[y*w+x];
        sums[(y+1)*stride+x+1]=line+sums[y*stride+x+1];
      }
    }
    for(let y=0;y<h;y++){
      const t=Math.max(0,y-r), b=Math.min(h,y+r+1);
      for(let x=0;x<w;x++){
        const l=Math.max(0,x-r), right=Math.min(w,x+r+1);
        const sum=sums[b*stride+right]-sums[t*stride+right]-sums[b*stride+l]+sums[t*stride+l];
        ink[y*w+x]=(gray[y*w+x]+contrast)*(b-t)*(right-l)<sum?1:0;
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
  // Keep only existing ink supported by a long stroke in the same row
  // or column. Never extend a line across a blank or introduce new ink.
  function ruleInk(ink,w,h,fraction){
    const out=new Uint8Array(ink.length),minimum=Math.max(6,Math.round(w*fraction));
    for(const vertical of [false,true]){
      const count=vertical?w:h,steps=vertical?h:w;
      const dx=vertical?w:1,dy=vertical?1:w;
      for(let y=1;y<count-1;y++){
        let first=0,solid=0;
        const start=y*dy;
        for(let x=0;x<=steps;x++){
          const i=start+x*dx;
          if(x<steps&&(ink[i]||ink[i-dy]||ink[i+dy])){
            solid+=ink[i];continue;
          }
          if(x-first>=minimum&&solid>(x-first)*.25)
            for(let k=start+first*dx;k<i;k+=dx)out[k]=ink[k];
          first=x+1;solid=0;
        }
      }
    }
    return out;
  }
  // A second interpolation can separate thin borders from the nearby
  // labels. Trace on this single sheet directly, before rotating pixels.
  // The regular header, owner/address and complete spec checks all apply.
  function tracedGrid(data,w,h){
    let match=null,orientation;
    // The larger retry is only for fine, continuous rules. Limit it to a
    // single mask. Fainter lines are handled on the cheaper first pass.
    const settings=h>1300?[[9,.020]]:[[8,0],[9,.020],[6,.024],[5,.017,3],[4,0,6]];
    for(const [contrast,length,radius] of settings){
      const raw=adaptive(data,w,h,contrast,radius);
      let dark=0;
      for(let i=0;i<raw.length;i++)dark+=raw[i];
      if(dark<w*6||dark>raw.length*.35)continue;
      const ink=length?ruleInk(raw,w,h,length):raw;
      for(const reverse of [false,true]){
        if(reverse)ink.reverse();
        const map=trace(ink,w,h,Math.round(w*.02),Math.round(w*.98),
          Math.floor(h*.025),Math.ceil(h*.52),true);
        if(map.length<6)continue;
        const boxes=find(ink,w,h,true,true,map,null,false,true);
        if(!boxes.length)continue;
        if(orientation!==undefined&&orientation!==reverse)return null;
        orientation=reverse;
        if(boxes.length===4)match={width:w,height:h,angle:reverse?Math.PI:0,boxes};
      }
      if(match)return match;
    }
    return null;
  }
  // In a small scan the unit beside a rule can lower the local mean.
  // Compare with the two paper margins, retaining the original darker
  // pixels only on continuous strokes extending through several rows.
  function measureVertical(gray,w,h,tilt,left,right,end,pitch,soft){
    const span=right-left,start=Math.ceil(left+span*.18),stop=Math.floor(left+span*.29);
    const top=Math.ceil(end+2*pitch),bottom=Math.min(h,Math.floor(end+span*.68));
    if(pitch<16||pitch>42||top>=bottom)return null;
    const page=tilt?deskew(gray,w,h,tilt):gray;
    const strokes=new Uint8Array(w*h),out=new Uint8Array(w*h);
    for(let y=top;y<bottom;y++)for(let x=start;x<stop;x++){
      const i=y*w+x;
      let l=0,r=0;
      for(let d=1;d<=(soft?7:4);d++){
        l=Math.max(l,page[i-d]);
        r=Math.max(r,page[i+d]);
      }
      strokes[i]=page[i]+(soft?5:10)<Math.min(l,r)?1:0;
    }
    const min=Math.ceil(w*.053);
    for(let x=start;x<stop;x++){
      let first=top,solid=0,holes=0,recent=0;
      for(let y=top;y<=bottom;y++){
        const i=y*w+x;
        if(y<bottom&&(strokes[i]||strokes[i-1]||strokes[i+1])){
          solid+=strokes[i];recent=0;continue;
        }
        if(soft&&y<bottom&&++recent<=2){holes++;continue;}
        if(y-first>=min&&(holes-recent)<=.16*(y-first)&&solid>(y-first)*.35)
          for(let j=first*w+x;j<i;j+=w)out[j]=strokes[j];
        first=y+1;solid=holes=recent=0;
      }
    }
    return out;
  }
  function plan(image,{specsOnly=false,localOnly=false,purchase=false,traceOnly=false}={}){
    const recovery=purchase===true&&specsOnly===true;
    const {width,height,data}=image||{};
    const w=Math.min(width,height), h=Math.max(width,height);
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<360||h>1600||w/h<.45
        ||!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==w*h)return null;
    if(traceOnly)return recovery&&width<height?tracedGrid(data,w,h):null;
    // A folded certificate can fill a landscape frame. Try both
    // aspect ratios locally, regardless of EXIF orientation.
    let partial=null;
    for(const sideways of [width>height,width<=height]){
      const W=sideways?height:width, H=sideways?width:height;
      const gray=sideways?new Uint8Array(data.length):data;
      if(sideways)for(let y=0;y<H;y++)for(let x=0;x<W;x++)gray[y*W+x]=data[x*width+H-1-y];
      // When a thin rule is blurred, a nearby dark value can lower the
      // local paper estimate enough to break the rule. A final, narrower
      // window recovers faint strokes. All row and privacy guards still apply.
      const levels=[[11],[6],[21],[4,Math.max(3,Math.round(W/280))],[5,3]];
      if(W<H&&W<=1100)levels.push([4,6]);
      for(const [contrast,radius] of levels){
        const ink=adaptive(gray,W,H,contrast,radius);
        let dark=0;
        for(const v of ink)dark+=v;
        if(dark<W*6||dark>ink.length*.35)continue;
        const matches=[];
        for(const reverse of [false,true]){
          if(reverse)ink.reverse();
          const {slope,score}=inclination(ink,W,H,true);
          let tilt=score?Math.atan(slope/W):0;
          let inkPage=tilt?deskew(ink,W,H,tilt):ink;
          // The caller must explicitly pass the entire original frame.
          const local=localOnly===true&&specsOnly&&!sideways&&!reverse&&Math.abs(tilt)<.01?{ink,tilt}:null;
          let boxes=score?find(inkPage,W,H,specsOnly,true,null,local,false,recovery):[];
          if(!boxes.length){
            const rules=()=>trace(inkPage,W,H,Math.round(W*.08),Math.round(W*.92),
              Math.floor(H*.025),Math.ceil(H*(W>H?.75:.52)));
            let map=rules();
            if(!score&&map.length>=6){
              const sorted=map.map(r=>r.drift).sort((a,b)=>a-b);
              tilt=Math.atan(sorted[Math.floor(sorted.length/2)]);
              if(tilt){inkPage=deskew(ink,W,H,tilt);map=rules();}
            }
            if(map.length>=6)boxes=find(inkPage,W,H,specsOnly,true,map,score?local:null,false,recovery);
            const fine=recovery&&!sideways&&score&&W<H&&W<=1100&&(contrast===5||contrast===6)&&Math.abs(tilt)<.035?
              (left,right,end,pitch)=>measureVertical(reverse?gray.slice().reverse():gray,W,H,tilt,left,right,end,pitch,contrast===6):null;
            if(!boxes.length&&(radius===undefined&&contrast<=11||fine)){
              // The outer ends of a bowed rule can fall outside the global
              // fit. Re-read the wider span and retain the same row guards.
              const curves=trace(inkPage,W,H,Math.round(W*.02),Math.round(W*.98),
                Math.floor(H*.025),Math.ceil(H*(W>H?.75:.52)),true);
              if(curves.length>=6){
                const candidate=find(inkPage,W,H,specsOnly,true,curves,score?local:null,false,recovery,fine);
                if(contrast!==5||candidate[3]?.layout==='modern')boxes=candidate;
              }
            }
          }
          if(boxes.length)matches.push({width:W,height:H,angle:(sideways?-Math.PI/2:0)+(reverse?Math.PI:0)-tilt,boxes});
        }
        if(matches.length>1)return null;
        const match=matches[0];
        if(!match)continue;
        if(partial&&Math.cos(partial.angle-match.angle)<.995)return null;
        if(match.boxes.length===4)return match;
        partial??=match;
      }
      if(partial)return partial;
    }
    // A portrait photo may include a large blank margin above the
    // certificate. Keep all seven rules, including both personal rows.
    if(recovery&&width<height&&w/h>.63&&w/h<.86&&h>=880){
      let match=null;
      for(const lower of [true,false]){
        const ink=lower?adaptive(data,w,h,8):adaptive(data,w,h,5,3);
        for(const reverse of [false,true]){
          if(reverse)ink.reverse();
          const map=trace(ink,w,h,Math.round(w*.02),Math.round(w*.98),
            Math.floor(h*(lower?.17:.025)),Math.ceil(h*(lower?.68:.52)),true);
          if(map.length<8)continue;
          const boxes=find(ink,w,h,true,true,map,null,false,true,null,lower,!lower);
          if(!boxes.length||!lower&&!boxes[2].trackedAddress)continue;
          if(match)return null;
          match={width:w,height:h,angle:reverse?Math.PI:0,boxes};
        }
      }
      return match;
    }
    return null;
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
  // Legacy registration only. This lookup never returns an upload strip.
  // It uses the already confirmed header projected into the original image.
  function localLegacyCells(image,guide){
    const {width:w,height:h,data}=image||{}, {x,y,span,pitch}=guide||{};
    if(![w,h,x,y,span].every(Number.isInteger)||!Number.isFinite(pitch)||
       !(data instanceof Uint8Array)||w*h!==data.length||w<640||h>1600||
       w>=h||w/h<.6||w/h>.82||x<0||x>w*.16||x+span>w||span<w*.73||
       y<h*.08||y>h*.21||pitch<span*.033||pitch>span*.048)return;
    const inset=guide.inset===true;
    if(inset&&(span<w*.90||x>w*.07))return;
    // Follow the same sheet down from the address rows. Reject broad
    // dark gaps and sudden changes in background across the page.
    let prior=0;
    const step=Math.max(5,Math.round(span*.012)),stop=Math.floor(y+span*.50);
    for(let top=Math.ceil(y+6.5*pitch);top<stop;top+=step){
      let total=0,n=0;
      for(let v=top;v<top+step;v+=2)for(let i=x+step;i<x+span-step;i+=step){
        total+=data[v*w+i];n++;
      }
      const light=total/n;
      if(light<112||prior&&Math.abs(light-prior)>36)return;
      prior=light;
    }
    const ink=adaptive(data,w,h,9);
    const map=trace(ink,w,h,Math.round(x+span*.04),Math.round(x+span*(inset?.53:.42)),
      Math.round(y+.375*span),Math.min(h-1,Math.round(y+.9*span)),true);
    const hits=[];
    for(let k=0;k+6<map.length;k++){
      const rows=map.slice(k,k+7),lines=rows.map(r=>r.y),unit=(lines[5]-lines[1])/4;
      if(lines[0]-y<span*.51||lines[0]-y>span*.64||unit<pitch*.53||unit>pitch*.94||
        lines[1]-lines[0]<unit*1.09||lines[1]-lines[0]>unit*1.7||
        lines[6]-lines[5]<unit*1.15||lines[6]-lines[5]>unit*2.1||
        lines.slice(2,6).some((v,i)=>Math.abs(v-lines[i+1]-unit)>unit*.20))continue;
      const cuts=lines.slice(1).map((end,j)=>{
        const start=lines[j],out=[];
        let first=-1;
        for(let i=Math.max(1,Math.floor(x-.08*span));i<x+span*.565;i++){
          let hit=0;
          for(let v=start+1;v<end;v++){
            const n=Math.round(mappedY(rows,i,v))*w+i;
            if(ink[n]||ink[n-1]||ink[n+1])hit++;
          }
          if(hit>=(end-start-1)*.84){if(first<0)first=i;}
          else if(first>=0){
            if(i-first<span*.022)out.push(Math.round((i+first-1)/2));
            first=-1;
          }
        }
        return out;
      });
      // Three inner dividers must repeat over all five pairs. The two
      // outer borders and the gutter before inspection span all six rows.
      function chain(lo,hi,start,sloped=false){
        const candidates=[];
        for(const end of cuts.at(-1)){
          if(end<x+span*lo||end>x+span*hi)continue;
          const run=[end];
          for(let j=4;j>=start;j--){
            const options=cuts[j].filter(a=>Math.abs(a-run[0])<span*.010);
            if(options.length!==1)break;
            run.unshift(options[0]);
          }
          if(run.length===6-start&&(sloped||Math.max(...run)-Math.min(...run)<span*.022))candidates.push(run);
        }
        return candidates.length===1?candidates[0]:null;
      }
      function insetBorder(){
        // The left edge can lean inwards. Follow the measured stroke
        // from the code row through every pair. Reject ambiguous paths.
        let runs=cuts[0].filter(v=>v>x+.025*span&&v<x+.075*span).map(v=>[v]);
        for(let i=1;i<cuts.length;i++){
          runs=runs.flatMap(run=>cuts[i].filter(u=>Math.abs(u-run.at(-1))<span*.006)
            .map(u=>[...run,u]));
          if(runs.length>4)return;
        }
        return runs.length===1?runs[0]:null;
      }
      // The code row is taller. On a receding sheet its left stroke can
      // span several columns. Follow the slope of the five adjacent edges
      // and require the first boundary itself for the full row height.
      function recedingEdge(){
        const lower=chain(-.025,.025,1,true);
        if(!lower)return;
        const centers=lines.slice(1).map((t,i)=>(t+lines[i])/2);
        const slope=(lower[4]-lower[0])/(centers[5]-centers[1]);
        if(Math.abs(slope)<.09||Math.abs(slope)>.25||
          lower.some((u,i)=>Math.abs(u-lower[0]-slope*(centers[i+1]-centers[1]))>2))return;
        const candidates=[];
        const start=Math.round(lower[0]+slope*(centers[0]-centers[1]));
        for(let col=start-3;col<=start+3;col++){
          let count=0;
          for(let v=lines[0]+1;v<lines[1];v++){
            const i=Math.round(col+slope*(v-centers[0]));
            if(i<1||i>=w-1)return;
            const n=Math.round(mappedY(rows,i,v))*w+i;
            if(ink[n]||ink[n-1]||ink[n+1])count++;
          }
          if(count>=(lines[1]-lines[0]-1)*.93)candidates.push(col);
        }
        if(!candidates.length||candidates.at(-1)-candidates[0]!==candidates.length-1)return;
        return [candidates.at(-1),...lower];
      }
      let left=inset?insetBorder():chain(-.065,.025,0);
      const receding=!left&&!inset;
      if(receding)left=recedingEdge();
      const right=inset?chain(.495,.53,0):chain(.425,.485,0);
      const next=inset?chain(.53,.56,0):chain(.486,.54,0);
      const shift=inset?.04:0;
      const a=chain(.045+shift,.145+shift,1),b=chain(.17+shift,.26+shift,1),c=chain(.29+shift,.392+shift,1);
      if(!left||!right||!next||!a||!b||!c)continue;
      if(!right.every((r,i)=>next[i]-r>span*.016&&next[i]-r<span*.044&&
        r-left[i]>span*.44&&r-left[i]<span*.54))continue;
      if(!a.every((u,i)=>{
        const l=left[i+1],d=right[i+1]-l;
        return u>l+d*.16&&u<l+d*.33&&b[i]>l+d*.40&&b[i]<l+d*.56&&
          c[i]>l+d*.63&&c[i]<l+d*.81&&b[i]-u>d*.12&&c[i]-b[i]>d*.12;
      }))continue;
      if(cuts[0].some(u=>u>left[0]+span*.04&&u<right[0]-span*.02&&Math.abs(u-a[0])>span*.009))continue;
      if(!rows.every((r,i)=>{
        const from=left[Math.min(i,5)],to=right[Math.min(i,5)];
        const q=[0,0,0,0];
        for(let u=from;u<to;u++){
          const v=Math.round(mappedY(rows,u,r.y)),p=v*w+u;
          if(ink[p]||ink[p-w]||ink[p+w]||ink[p-2*w]||ink[p+2*w])
            q[Math.floor(4*(u-from)/(to-from))]++;
        }
        return Math.min(...q)>(to-from)*.15;
      }))continue;
      function cell(l,r,j,pad,dy){
        return {x:l+pad,y:lines[j]+dy,width:r-l-2*pad,height:lines[j+1]-lines[j]-2*dy,map:rows};
      }
      const specManagementNumber=cell(a[0],right[0],0,receding?3:4,Math.max(2,Math.floor((lines[1]-lines[0])*.12)));
      const seatingCapacity=cell(a[3],b[3],4,receding?3:4,receding?3:2);
      if(receding)seatingCapacity.receding=true;
      // Keep a one-pixel inset from all four measured rules for a local
      // retry when the standard margin clips a low-resolution count/unit.
      else if(unit<24)seatingCapacity.interior=cell(a[3],b[3],4,1,1);
      if(specManagementNumber.height>=14&&seatingCapacity.height>=12)
        hits.push({specManagementNumber,seatingCapacity});
    }
    if(hits.length===1)return hits[0];
  }
  // Local-only fallback for small, bright scans. Reuse the accepted
  // header's inclination, but measure every line on the native pixels.
  // Never append this table to the upload plan.
  function localLegacyGrid(image,plan){
    const {width:w,height:h,data}=image||{},boxes=plan?.boxes;
    if(!Array.isArray(boxes)||boxes.length!==3||!boxes[2]?.legacyHeader||
       !boxes[0]?.date||!boxes[0].numberCell||!boxes[2].numberCell||plan.localSheet||
       plan.width!==w||plan.height!==h||plan.scale!==1||plan.cx!==w/2||plan.cy!==h/2||
       !Number.isInteger(w)||!Number.isInteger(h)||w<470||w>630||h<=w||h>1000||
       !(data instanceof Uint8Array)||data.length!==w*h||!(Math.abs(plan.angle)<.016))return;
    const [first,second,third]=boxes,x=second.x,y=first.y,span=second.width,pitch=(third.y-y)/2;
    if(![x,y,span].every(Number.isInteger)||x<0||x>w*.055||span<w*.90||x+span>w||
       y<h*.09||y>h*.18||!(pitch>span*.037&&pitch<span*.05)||
       first.y+first.height>=second.y||second.y+second.height>=third.y||
       boxes.some(r=>r.map||!(r.height>=pitch*.70&&r.height<pitch)))return;
    const drift=-Math.tan(plan.angle),mid=Math.round(x+span*.24);
    const top=Math.round(y+span*.50),bottom=Math.round(y+span*.85);
    if(top<=third.y+third.height||bottom>=h-4)return;
    for(let t=Math.ceil(y+pitch*6);t<=bottom;t+=4){
      let bright=0;
      for(let j=t-1;j<=t+1;j++)for(let u=x+4;u<x+span-4;u++)if(data[j*w+u]>240)bright++;
      if(bright<span*1.12)return;
    }
    function peaks(a,b,score){
      const lines=[];
      for(let i=a;i<=b;i++){
        const strength=score(i);
        if(strength<.68)continue;
        let line=lines.at(-1);
        if(!line||i>line.end+1)lines.push(line={at:i,start:i,strength});
        line.end=i;
        if(strength>line.strength){line.at=i;line.strength=strength;}
      }
      return lines.filter(line=>line.end-line.start<=3).map(line=>line.at);
    }
    const index=(i,t)=>Math.round(t+(i-mid)*drift)*w+i;
    const from=x+Math.round(span*.02),to=x+Math.round(span*.465);
    const lines=peaks(top,bottom,t=>{
      let n=0;
      for(let i=from;i<to;i++)if(data[index(i,t)]<246)n++;
      return n/(to-from);
    });
    const hits=[];
    for(let start=0;start+6<lines.length;start++){
      const ys=lines.slice(start,start+7),unit=(ys[5]-ys[1])/4;
      if(ys[0]-y<span*.55||ys[0]-y>span*.61||unit<pitch*.59||unit>pitch*.76||
         ys[1]-ys[0]<unit*.98||ys[1]-ys[0]>unit*1.26||
         ys[6]-ys[5]<1.72*unit||ys[6]-ys[5]>2.15*unit||
         ys.slice(2,6).some((t,i)=>Math.abs(t-ys[i+1]-unit)>unit*.10))continue;
      const cy=(ys[1]+ys[6])/2;
      const vertical=(u,t)=>t*w+Math.round(u-(t-cy)*drift);
      const xs=peaks(Math.max(2,x-Math.ceil(span*.02)),Math.floor(x+span*.535),u=>{
        let n=0;
        for(let t=ys[1]+2;t<ys[6]-2;t++)if(data[vertical(u,t)]<246)n++;
        return n/(ys[6]-ys[1]-4);
      });
      if(xs.length!==6)continue;
      const [left,a,b,c,right,next]=xs,d=right-left;
      if(Math.abs(x-left)>span*.019||d<span*.46||d>span*.51||
         next-right<span*.014||next-right>span*.032||
         [a,b,c].some((v,i)=>Math.abs((v-left)/d-[.21,.47,.73][i])>.014))continue;
      // The middle dividers must stop at the taller, unsplit code row.
      function coverage(u,j){
        let n=0;
        for(let t=ys[j]+3;t<ys[j+1]-2;t++){
          const p=vertical(u,t);
          if(Math.min(data[p-1],data[p],data[p+1])<246)n++;
        }
        return n/(ys[j+1]-ys[j]-5);
      }
      if(coverage(a,0)<.72||[b,c].some(u=>coverage(u,0)>.28)||
         xs.some(u=>ys.slice(0,-1).some((_,j)=>(j||u!==a&&u!==b&&u!==c)&&coverage(u,j)<.87)))continue;
      if(ys.some(t=>{
        const counts=[0,0,0,0];
        for(let i=left;i<right;i++){
          const p=index(i,t);
          if(Math.min(data[p-w],data[p],data[p+w])<246)counts[Math.floor(4*(i-left)/d)]++;
        }
        return Math.min(...counts)<d*.21;
      }))continue;
      const dividersY=ys.slice(1,6).map(t=>t-ys[0]),rules=[];
      for(let j=1;j<6;j++)for(const u of [a,b,c]){
        const pos=Math.round(u-((ys[j]+ys[j+1])/2-cy)*drift);
        rules.push([pos-left-2,ys[j]-ys[0],3,ys[j+1]-ys[j]]);
      }
      hits.push({x:left+1,y:ys[0],width:d-2,height:ys[6]-ys[0],dividersY,rules,
        map:ys.map(t=>({y:t,mid,drift,bend:0}))});
    }
    if(hits.length===1)return hits[0];
  }
  // Dark legacy prints can retain every table rule but lose the absolute
  // luminance needed by the bright-page detector. No upload box is added.
  function localDarkGrid(image,plan){
    const {width:w,height:h,data}=image||{},boxes=plan?.boxes;
    if(!Array.isArray(boxes)||boxes.length!==3||!boxes[2]?.legacyHeader||
       !boxes[0]?.date||!boxes[0]?.numberCell||!boxes[2].numberCell||plan.localSheet||
       plan.width!==w||plan.height!==h||plan.scale!==1||plan.cx!==w/2||plan.cy!==h/2||
       !(w>=600&&w<=800&&h>w&&w/h>.62&&w/h<.76&&Math.abs(plan.angle)<.016)||
       !(data instanceof Uint8Array)||data.length!==w*h)return;
    const [first,second,third]=boxes,x=second.x,y=first.y,span=second.width,pitch=(third.y-y)/2;
    if(![x,y,span].every(Number.isInteger)||x<0||x>w*.04||span<w*.92||x+span>w||
       y<h*.10||y>h*.18||!(pitch>span*.037&&pitch<span*.05)||
       first.y+first.height>=second.y||second.y+second.height>=third.y||
       boxes.some(r=>!(r.height>=pitch*.70&&r.height<pitch)))return;
    // A traced header already carries the measured lower edge of the two
    // private rows. Never admit an earlier line or use that map for paint.
    const map=third.map;
    if(map&&(!Array.isArray(map)||map.length<8||
       map.some((r,i)=>!Number.isFinite(r.y)||i&&r.y<=map[i-1].y)))return;
    const from=x+Math.round(span*.014),step=Math.floor(span*.112),to=from+step*4;
    const start=Math.floor(y+span*.53),end=Math.ceil(y+span*.84);
    if(start<=third.y+third.height||end>=h-4)return;
    let light=0;
    for(let t=start;t<=end;t++)for(let i=from;i<to;i++)light+=data[t*w+i];
    light/=(end-start+1)*(to-from);
    if(light<90||light>197)return;
    function peaks(start,end,score){
      const lines=[];
      for(let i=start;i<=end;i++){
        const n=score(i);
        if(n<.78)continue;
        let line=lines.at(-1);
        if(!line||i>line.end+1)lines.push(line={start:i,at:i,n});
        line.end=i;
        if(n>line.n){line.at=i;line.n=n;}
      }
      return lines.filter(l=>l.end-l.start<=3).map(l=>l.at);
    }
    const bands=[];
    for(let lo=from;lo<to;lo+=step){
      bands.push(peaks(start,end,t=>{
        let n=0;
        for(let i=lo;i<lo+step;i++){
          const p=t*w+i;
          if(data[p-2*w]+data[p+2*w]-2*data[p]>6)n++;
        }
        return n/step;
      }));
    }
    const lines=[];
    for(const t of bands[0]){
      const hits=[t];
      for(const band of bands.slice(1)){
        const q=band.filter(u=>Math.abs(u-hits.at(-1))<=3);
        if(q.length!==1)break;
        hits.push(q[0]);
      }
      if(hits.length!==4)continue;
      const mid=from+2*step,drift=(hits[3]-t)/(3*step),cy=hits.reduce((a,b)=>a+b,0)/4;
      if(Math.abs(drift)<.02&&hits.every((v,j)=>Math.abs(v-cy-(j-1.5)*step*drift)<1.35))lines.push({y:cy,mid,drift});
    }
    const grids=[];
    for(let k=0;k+6<lines.length;k++){
      const rows=lines.slice(k,k+7),ys=rows.map(r=>r.y),dy=(ys[5]-ys[1])/4;
      if(map&&ys[0]<=map.at(-1).y+dy||ys[0]-y<span*.53||ys[0]-y>span*.625||dy<pitch*.60||dy>pitch*.78||
         ys[1]-ys[0]<dy*1.18||ys[1]-ys[0]>dy*1.6||ys[6]-ys[5]<dy*1.62||ys[6]-ys[5]>dy*2.1||
         ys.slice(2,6).some((t,i)=>Math.abs(t-ys[i+1]-dy)>dy*.09))continue;
      const first=Math.ceil(ys[1]+2),last=Math.floor(ys[6]-2);
      function stroke(t,i){
        const p=t*w+i;
        return data[p-2]+data[p+2]+data[p-3]+data[p+3]-4*data[p]>12;
      }
      const xs=peaks(4,Math.floor(x+span*.54),i=>{
        let n=0;
        for(let t=first;t<=last;t++)if(stroke(t,i))n++;
        return n/(last-first+1);
      });
      if(xs.length!==5)continue;
      const [a,b,c,d,g]=xs;
      if([a,b,c,d,g].some((u,i)=>Math.abs((u-x)/span-[.10,.225,.35,.485,.51][i])>.016)||
         g-d<span*.017||g-d>span*.038)continue;
      let good=true;
      for(let j=0;j<6;j++){
        const t0=Math.ceil(ys[j]+3),t1=Math.floor(ys[j+1]-3);
        for(const u of xs){
          let n=0;
          for(let t=t0;t<=t1;t++)if(stroke(t,u)||stroke(t,u-1)||stroke(t,u+1)||stroke(t-1,u)||stroke(t+1,u))n++;
          if(j===0&&(u===b||u===c)?n>(t1-t0+1)*.65:n<(t1-t0+1)*.60)good=false;
        }
      }
      if(good)grids.push({rows,xs});
    }
    if(grids.length===1)return grids[0];
  }
  return Object.freeze({localDarkGrid,detect,plan,paperFrames,mappedY,localLegacyCells,localLegacyGrid});
});
