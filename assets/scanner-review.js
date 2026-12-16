/* Office-only. No local persistence of document text, originals or previews. */
(function(root){
 'use strict';
 if(root.SnoteScannerReview)return;
 const kinds={registration:'자동차등록증',performance:'성능지 앞장',performanceBack:'성능지 뒷장',insurance:'책임보험 확인서',terms:'보험 약관',receipt:'인수증',other:'기타'};
 const states={match:'번호 일치',order:'순서로 추정',review:'확인 필요',manual:'직접 배정'};
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const button=(label,action,cls)=>{const e=el('button',label,cls);e.type='button';e.onclick=action;return e;};
 const check=(label,checked=false)=>{
  const box=el('input'),wrap=el('label');box.type='checkbox';box.checked=checked;wrap.append(box,label);return {box,wrap};
 };
 const date=s=>new Date(s).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
 const base=new URL('/assets/scan-pdf/',location.href);
 const pdfMax=16*1024*1024;
 const problem=message=>{throw Object.assign(Error(),{hint:message});};
 const guidance={
  CONFLICT:'차량·문서가 변경됐습니다. 이력에서 다시 선택해 주세요.',
  NETWORK:'서버 응답을 확인하지 못했습니다. 이력에서 확정 상태를 다시 확인해 주세요.',
  OCR_RATE_LIMITED:'인식 요청이 많습니다. 잠시 후 이력에서 다시 시도해 주세요.',
  OCR_UPSTREAM:'문서 인식이 중단됐습니다. 이력에서 다시 시도해 주세요.',
  OCR_SETUP_REQUIRED:'문서 인식 설정을 확인해 주세요.',
  PAYLOAD_TOO_LARGE:'파일 크기를 확인해 주세요. PDF는 16MB까지 가능합니다.',
  FORBIDDEN:'접근 권한을 다시 확인해 주세요.'
 };

 async function pdfOpen(blob){
  if(!blob.size||blob.size>pdfMax)problem('PDF 한 개당 16MB까지 가능합니다.');
  const pdf=await import(new URL('pdf.min.mjs',base).href);
  pdf.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',base).href;
  const data=new Uint8Array(await blob.arrayBuffer());
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
  const task=pdf.getDocument({data,isEvalSupported:false,stopAtErrors:true,enableXfa:false,useWasm:false,maxImageSize:40000000});
  task.onPassword=()=>{void task.destroy();};
  try{return {doc:await task.promise,hash,task};}catch{await task.destroy();problem('암호가 없고 정상적으로 열리는 PDF를 선택해 주세요.');}
 }
 async function raster(doc,n){
  const page=await doc.getPage(n),size=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:2400/Math.max(size.width,size.height)});
  const canvas=el('canvas');canvas.width=Math.round(viewport.width);canvas.height=Math.round(viewport.height);
  try{
   if(!canvas.width||!canvas.height)problem('페이지 크기를 확인해 주세요.');
   await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport}).promise;
   const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.93));
   if(!jpeg||jpeg.size>5*1024*1024)problem('페이지 이미지를 만들 수 없습니다.');
   return jpeg;
  }finally{page.cleanup();canvas.width=canvas.height=0;}
 }
 async function pdfFiles(files){
  const output=[];
  let total=0;
  const add=blob=>{
   total+=blob.size;
   if(blob.size>pdfMax||total>128*1024*1024||output.length>=100)problem('PDF 한 개당 16MB, 한 번에 총 128MB·100개까지 가능합니다.');
   output.push(blob);
  };
  for(const f of files){
   if(/\.zip$/i.test(f.name)){
    if(f.size>128*1024*1024)problem('ZIP 파일을 128MB 이하로 나눠 주세요.');
    await root.SnoteFeatures.load('scanZip');
    const zip=new root.fflate.Unzip(entry=>{
     if(!/\.pdf$/i.test(entry.name)||/(^|\/)(__MACOSX\/|\._)/.test(entry.name))return;
     let size=0;const parts=[];
     entry.ondata=(err,chunk,last)=>{
      if(err)problem('ZIP 안의 PDF를 읽을 수 없습니다.');
      size+=chunk.length;
      if(size>pdfMax)problem('ZIP 안의 PDF 한 개당 16MB까지 가능합니다.');
      parts.push(chunk);if(last)add(new Blob(parts,{type:'application/pdf'}));
     };
     entry.start();
    });
    zip.register(root.fflate.UnzipInflate);
    const bytes=new Uint8Array(await f.arrayBuffer());
    for(let i=0;i<bytes.length;i+=8192)zip.push(bytes.subarray(i,i+8192),i+8192>=bytes.length);
   }else add(f.slice(0,f.size,'application/pdf'));
  }
  if(!output.length)problem('PDF를 찾을 수 없습니다.');
  return output;
 }
 function dialog(client,title,exit){
  const d=el('dialog',undefined,'sr-dialog'),head=el('header'),body=el('div',undefined,'sr-body'),bottom=el('footer');
  const notice=el('span');notice.setAttribute('role','status');
  const close=button('닫기',()=>d.close()),life=new AbortController(),urls=[];
  let busy=false,saving=false;
  head.append(el('h2',title),close);bottom.append(notice);d.append(head,body,bottom);document.body.append(d);
  const active=()=>d.open&&client.current();
  const assert=()=>{if(!active())throw Error();};
  const request=async(value,blob)=>{assert();const r=await client.request(value,blob,life.signal);assert();return r;};
  const reset=()=>{for(const url of urls.splice(0))URL.revokeObjectURL(url);body.replaceChildren();bottom.replaceChildren(notice);notice.textContent='';};
  const link=blob=>{const url=URL.createObjectURL(blob);urls.push(url);return url;};
  const run=async(fn,commit=false)=>{
   if(busy||!active())return;
   busy=true;saving=commit;close.disabled=commit;body.inert=true;bottom.inert=true;d.setAttribute('aria-busy','true');
   try{await fn();}
   catch(e){if(active())notice.textContent=e.hint||guidance[e.code]||'처리를 완료하지 못했습니다. 저장된 원본은 이력에서 다시 열 수 있습니다.';}
   finally{busy=saving=false;close.disabled=body.inert=bottom.inert=false;d.removeAttribute('aria-busy');}
  };
  const destroy=()=>{life.abort();clearInterval(timer);reset();d.remove();exit?.();};
  const timer=setInterval(()=>{if(!active())d.close();},500);
  d.oncancel=e=>{if(saving)e.preventDefault();};d.onclose=destroy;
  root.addEventListener('snote:auth-reset',()=>d.close(),{once:true,signal:life.signal});
  d.showModal();
  const view=(p,original=false)=>run(async()=>{
   const blob=await request({action:original?'original':'image',source:p.source,number:p.number});
   const url=link(blob);
   if(original){const a=el('a');a.href=url;a.download='scan-'+p.source.slice(0,8)+'.pdf';a.click();return;}
   const zoom=el('dialog',undefined,'sr-zoom'),img=el('img');
   img.src=url;img.alt=kinds[p.kind];img.onclick=()=>img.classList.toggle('full');
   zoom.append(button('닫기',()=>zoom.close()),img);d.append(zoom);zoom.onclose=()=>{URL.revokeObjectURL(url);zoom.remove();};zoom.showModal();
  });
  return {d,body,bottom,notice,request,reset,view,run,assert,link};
 }
 function attached(client,id){
  const ui=dialog(client,'차량 스캔 서류');
  ui.run(async()=>{
   const rows=await ui.request({action:'attached',id});
   if(!rows.length)ui.body.append(el('p','이 차량에 확정된 스캔 서류가 없습니다.'));
   for(const p of rows)ui.body.append(button(kinds[p.kind]+' · '+p.number+'쪽 · '+date(p.created)+' · '+states[p.method],()=>ui.view(p),'sr-attachment'));
   ui.notice.textContent='총 '+rows.length+'쪽';
  });
 }
 function mount(history,head,client,items,locked,batches=()=>[],keep){
  let ui;
  const open=()=>{
   if(locked()||!client.current()||ui?.d.open)return;
   const u=ui=dialog(client,'차량별 서류 분류 미리보기');
   const {body,bottom,notice,request,reset,view,run,assert}=u;
   let sources=[],unordered=[],names=new Map();
   async function start(message=''){
    reset();names=new Map();
    const input=el('input');input.type='file';input.multiple=true;input.accept='.pdf,.zip';input.hidden=true;
    const add=button('PDF · ZIP 추가',()=>input.click(),'sr-primary');
    const toolbar=el('div',undefined,'sr-tools');
    const pending=batches();
    if(pending.length){
     const block=el('section'),groups=[];
     block.append(el('strong','이번 스캔 · 선택한 이미지 '+pending.reduce((a,g)=>a+g.drafts.length,0)+'장'));
     for(const group of pending){
      const opts=check('이 묶음의 앞뒤 순서가 맞습니다',false);
      const line=el('div',undefined,'sr-source');
      line.append(el('b',(group.device?'연속 스캔':'이미지 파일')+' · '+group.drafts.length+'장'));
      if(group.drafts[0].capture.manifest)line.append(el('small','이전 묶음 보관 재시도'));
      else if(group.complete&&group.drafts.length>1)line.append(opts.wrap);
      else line.append(el('small','낱장 · 순서 추정 안 함'));
      const strip=el('div',undefined,'sr-strip');
      for(const d of group.drafts){
       const card=el('div'),img=el('img');
       img.src=u.link(d.file);img.alt=d.ordinal+'쪽';
       card.append(img,el('small',d.ordinal+'쪽'));strip.append(card);
      }
      groups.push({group,opts});block.append(line,strip);
     }
     const proceed=button('스캔 이력에 보관하고 분류',()=>run(async()=>{
      const records=[];
      for(const {group,opts} of groups){
       const capture=group.drafts[0].capture;
       const source=capture.manifest||crypto.randomUUID(),requests=group.drafts.map(d=>d.requestId);
       const ordered=group.complete&&requests.length>1&&opts.box.checked;
       if(!capture.manifest){
        await request({action:'batch',source,requests,ordered});
        capture.manifest=source;capture.requests=requests;capture.ordered=ordered;
       }
       if(requests.some(id=>!capture.requests.includes(id)))problem('선택한 이미지가 바뀌었습니다. 먼저 이전 묶음의 보관을 마쳐 주세요.');
       for(const d of group.drafts){
        assert();notice.textContent='원본 이미지 보관 중 · '+d.ordinal+'쪽';await keep(d);
       }
       names.set(source,'스캔 '+(records.length+1));records.push({source,pages:capture.requests.length,batch:true,ordered:capture.ordered});
      }
      await analyzeAll(records,false);
     }),'sr-primary');
     block.append(el('p','순서가 확실한 묶음만 체크하세요. 이 단계에서는 차량에 첨부하지 않습니다.'),proceed);
     body.append(block);
    }
    toolbar.append(el('strong','스캔 묶음 · PDF 이력'),add);body.append(toolbar);
    body.append(el('p','원본을 먼저 보관합니다. 미리보기에서 확정한 페이지만 차량 서류에 추가됩니다.'));
    const mixed=check('순서가 섞인 낱장 묶음입니다. 순서 추정을 끕니다.');
    body.append(mixed.wrap);
    const list=el('div'),loose=el('div'),chosen=new Map();
    const next=button('이전 이력 더 보기',()=>run(load));
    const analyze=button('선택한 문서 분류',()=>run(()=>analyzeAll([...chosen.values()],mixed.box.checked)),'sr-primary');
    const refresh=()=>{const count=[...chosen.values()].reduce((a,p)=>a+p.pages,0);analyze.disabled=!count||count>250;notice.textContent=count?count+'쪽 선택'+(count>250?' · 한 번에 250쪽까지':''):message;};
    const row=(host,record,label)=>{
     const line=el('div',undefined,'sr-source'),pick=check(label);
     pick.box.onchange=()=>{if(pick.box.checked)chosen.set(record.source,record);else chosen.delete(record.source);refresh();};
     line.append(pick.wrap);
     if(!record.revision&&!record.batch)line.append(button('원본 저장',()=>view(record,true)));
     host.append(line);names.set(record.source,label.split(' · ')[0]);
    };
    let offset=0;const included=new Set();
    async function load(){
     const records=await request({action:'history',offset});
     for(const p of records)for(const id of p.scanIds||[])included.add(id);
     for(const p of records)row(list,p,(p.batch?'스캔 ':'PDF ')+p.source.slice(0,8)+' · '+date(p.created)+' · '+p.pages+'쪽 · 확정 '+p.assigned+'쪽');
     offset+=records.length;next.hidden=records.length<50;
     if(!offset)list.append(el('p','연속 스캔 묶음이 없습니다. 스캐너에서 이미지를 스캔하거나 불러와 주세요.'));
    }
    body.append(list,next);
    await load();
    const scans=items().filter(s=>!included.has(s.id));
    if(scans.length){
     body.append(el('h3','불러온 스캔 낱장'),loose);
     for(const s of scans)row(loose,{source:s.id,revision:s.revision,pages:1},s.filename||'스캔 '+s.id.slice(0,8));
    }
    bottom.append(analyze);refresh();
    input.onchange=()=>run(async()=>{
     const files=await pdfFiles([...input.files]);input.value='';
     const records=[];let count=0;
     for(const file of files){
      assert();notice.textContent='원본 보관 중 '+(records.length+1)+' / '+files.length;
      const {doc,task}=await pdfOpen(file);
      try{
       if(!doc.numPages||count+doc.numPages>250)problem('한 번에 250쪽까지 가능합니다. 저장된 PDF는 이력에서 열어 주세요.');
       count+=doc.numPages;
       const info=await request({action:'import',pages:doc.numPages},file);
       names.set(info.source,'PDF '+(records.length+1)+' · '+info.source.slice(0,8));records.push({...info,file});
      }finally{await task.destroy();}
     }
     await analyzeAll(records,mixed.box.checked);
    });
    toolbar.append(input);
   }
   async function analyzeAll(records,mixed){
    sources=records.map(p=>p.source);unordered=mixed?sources:[];
    const total=records.reduce((s,p)=>s+p.pages,0);let done=0;
    for(const p of records){
     assert();
     if(p.ready===p.pages){done+=p.pages;continue;}
     if(p.batch){
      for(let n=1;n<=p.pages;n++){
       notice.textContent='스캔 이미지 인식 중 '+(++done)+' / '+total;
       await request({action:'analyze',source:p.source,number:n,batch:true});
      }
      continue;
     }
     if(p.revision){
      notice.textContent='낱장 인식 중 '+(++done)+' / '+total;
      await request({action:'analyze',source:p.source,revision:p.revision,number:1});continue;
     }
     const {doc,hash,task}=await pdfOpen(p.file||await request({action:'original',source:p.source}));
     try{
      if(doc.numPages!==p.pages)problem('원본 페이지 수를 확인해 주세요.');
      for(let n=1;n<=p.pages;n++){
       assert();notice.textContent='원본 보관 완료 · 페이지 인식 중 '+(++done)+' / '+total;
       await request({action:'analyze',source:p.source,number:n,originalHash:hash},await raster(doc,n));
      }
     }finally{await task.destroy();}
    }
    await preview();
   }
   async function preview(edits=new Map()){
    const {pages,cars,version}=await request({action:'preview',sources,unordered});
    reset();
    const back=button('이력으로',()=>run(()=>start()));
    const confirm=button('한 번에 확정',()=>run(save,true),'sr-primary');
    bottom.append(back,confirm);
    const main=el('div'),toolbar=el('div',undefined,'sr-tools');
    const ordered=check('순서가 확인된 묶음만 앞뒤 추정',!unordered.length);
    ordered.box.onchange=()=>{
     if(ordered.box.checked){unordered=[];run(()=>preview(edits));return;}
     unordered=sources;draw();
    };
    toolbar.append(el('strong','전체 '+pages.length+'쪽'),ordered.wrap);
    body.append(toolbar,el('p','번호가 다르거나 중복된 서류는 직접 배정할 때만 포함됩니다. 문서 이름을 누르면 원본 페이지를 볼 수 있습니다.'),main);
    const byKey=new Map(pages.map(p=>[p.key,p]));
    const candidates=cars.filter(c=>c.id&&cars.filter(x=>x.id===c.id).length===1)
     .sort((a,b)=>a.plate.localeCompare(b.plate,'ko'));
    const counts=new Map();for(const c of candidates)counts.set(c.plate,(counts.get(c.plate)||0)+1);
    const label=c=>[c.plate||'번호 없음',c.model,c.vin&&'VIN …'+c.vin.slice(-6),counts.get(c.plate)>1&&'계정 '+c.owner.slice(0,6)].filter(Boolean).join(' · ');
    function target(p){
     if(p.assigned)return cars.find(c=>c.id===p.assigned);
     if(edits.has(p.key))return candidates.find(c=>c.id===edits.get(p.key)?.id&&c.owner===edits.get(p.key)?.owner&&c.vin===edits.get(p.key)?.vin&&c.plate===edits.get(p.key)?.plate);
     if(p.duplicate || !p.car || p.anchor&&unordered.includes(p.source))return;
     if(p.anchor){
      const anchor=byKey.get(p.anchor);
      if(!anchor||target(anchor)?.id!==p.car.id)return;
     }
     return candidates.find(c=>c.id===p.car.id);
    }
    function draw(focus){
     const groups=new Map(),position=body.scrollTop;
     for(const p of pages){
      const car=target(p),key=car?.id||'';
      if(!groups.has(key))groups.set(key,{car,rows:[]});
      groups.get(key).rows.push(p);
     }
     main.replaceChildren();
     for(const {car,rows} of groups.values()){
      const section=el('section');section.append(el('h3',(car?label(car):'미배정 · 제외')+'  /  '+rows.length+'쪽'));
      for(const p of rows){
       const line=el('div',undefined,'sr-row'),title=el('div'),info=el('div');
       const manual=edits.has(p.key)&&!!car;
       const state=p.assigned?'확정 완료':manual?states.manual:edits.has(p.key)?'제외':!car?states.review:states[p.state];
       const badge=el('span',state,'sr-tag');badge.dataset.tone=state;
       title.append(button(kinds[p.kind]+'  ↗',()=>view(p),'sr-view'),el('small',(names.get(p.source)||'PDF')+' · '+p.number+'쪽'));
       info.append(badge);
       if(p.duplicate)info.append(el('span','중복 후보','sr-tag sr-warn'));
       const reason=p.anchor&&unordered.includes(p.source)?'순서 추정 안 함':p.anchor&&!car&&!edits.has(p.key)&&!p.duplicate?'앞장 배정 확인':p.reason;
       info.append(el('small',[reason,p.plate,p.vin&&'VIN …'+p.vin.slice(-6)].filter(Boolean).join(' · ')));
       line.append(title,info);
       if(!p.assigned){
        const select=el('select');select.setAttribute('aria-label',p.number+'쪽 '+kinds[p.kind]+' 배정');
        select.add(new Option('미배정 · 제외',''));
        for(const c of candidates)select.add(new Option(label(c),c.id));
        select.value=car?.id||'';
        select.onchange=()=>{
         const next=candidates.find(c=>c.id===select.value);
         edits.set(p.key,next||null);
         draw(p.key);
        };
        line.append(select);
        if(focus===p.key)queueMicrotask(()=>select.focus({preventScroll:true}));
       }
       section.append(line);
      }
      main.append(section);
     }
     const count=pages.filter(p=>!p.assigned&&target(p)).length;
     confirm.disabled=!count;
     notice.textContent='확정 대상 '+count+'쪽 · 미배정/제외 '+pages.filter(p=>!p.assigned&&!target(p)).length+'쪽';
     body.scrollTop=position;
    }
    async function save(){
     const choices=[];
     for(const p of pages){
      const c=target(p);if(!c||p.assigned)continue;
      choices.push({key:p.key,hash:p.hash,owner:c.owner,id:c.id,plate:c.plate,vin:c.vin,manual:edits.has(p.key)});
     }
     notice.textContent='회사와 차량을 다시 확인하는 중…';
     const result=await request({action:'confirm',sources,version,unordered,choices});
     await start(result.count+'쪽을 차량 스캔 서류에 추가했습니다.');
    }
    draw();
   }
   run(()=>start());
  };
  const tools=el('div',undefined,'sr-entry');
  tools.append(button('차량별 서류 분류 미리보기',open,'snote-scanner-button'),el('small','스캔 이미지 · PDF · ZIP'));
  head.after(tools);
  return {open,close:()=>ui?.d.close()};
 }
 root.SnoteScannerReview=Object.freeze({mount,attached});
})(window);
