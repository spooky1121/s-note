/* Dealer lookup shows verified S-NOTE vehicle fields; external services stay separate. */
(()=>{'use strict';
 if(window.SnoteDealerLookup)return;
 let active=null,serial=0;
 const plate=value=>String(value??'').normalize('NFKC').replace(/[\s-]/g,'').toUpperCase();
 const validPlate=value=>/^(?:[가-힣]{2})?[0-9]{2,3}[가-힣][0-9]{4}$/.test(value);
 const text=value=>typeof value==='string'||typeof value==='number'?String(value).slice(0,500):'';
 const node=(tag,copy,cls)=>{const element=document.createElement(tag);if(copy!=null)element.textContent=copy;if(cls)element.className=cls;return element;};
 function current(s){try{return active===s&&s.page.isConnected&&s.host.contains(s.page)&&s.bridge.current(s.context)===true;}catch{return false;}}
 function reset(){const s=active;active=null;if(!s)return;s.ticket++;clearTimeout(s.timer);clearInterval(s.guard);s.input.value='';s.results.replaceChildren();s.page.remove();}
 function message(s,copy,state='idle'){s.status.textContent=copy;s.status.dataset.state=state;s.status.hidden=!copy;}
 function invalidate(s){s.ticket++;clearTimeout(s.timer);s.timer=null;s.form.removeAttribute('aria-busy');s.submit.disabled=false;s.results.replaceChildren();message(s,'');}
 function render(s,rows,partial){
  s.results.replaceChildren();
  if(!rows.length){message(s,partial?'일부 공유 차량을 확인하지 못했습니다. 현재 확인된 S-NOTE 등록 차량에는 일치하는 차량이 없습니다. 다시 조회해 주세요.':'조회 가능한 S-NOTE 등록 차량이 없습니다. 차량번호를 확인해 주세요.');return;}
  message(s,partial?'일부 공유 차량을 확인하지 못했습니다. 아래는 현재 확인된 S-NOTE 등록정보입니다.':'S-NOTE 등록정보 '+rows.length+'건을 찾았습니다.','ready');
  for(const row of rows){
   const card=node('article',null,'snote-lookup-vehicle'),heading=node('div',null,'snote-lookup-vehicle-heading'),copy=node('div');
   copy.append(node('span','S-NOTE 등록정보','snote-lookup-source'),node('h3',text(row.model)||text(row.plate)||'차량'));
   heading.append(copy,node('span',row.shared===true?'공유 차량':text(row.status)||'등록 차량','snote-lookup-kind'));card.append(heading);
   const fields=node('dl');
   for(const [label,value]of [['차량번호',row.plate],['제조사',row.make||row.brand],['연식',window.SnoteVehicleYear?.label?.(row,{empty:'',yearSuffix:'년'})??(row.year?text(row.year)+'년':'')],['차대번호',row.vin]]){
    const group=node('div');group.append(node('dt',label),node('dd',text(value)||'미등록'));fields.append(group);
   }
   const open=node('button','차량 상세 보기','snote-lookup-detail');open.type='button';open.addEventListener('click',async()=>{
    if(!current(s))return reset();const ticket=s.ticket;open.disabled=true;
    try{const opened=await s.bridge.open({kind:'vehicle',id:String(row.id),ownerId:String(row.ownerId||''),shared:row.shared===true},s.context);if(opened===false&&current(s)&&ticket===s.ticket)message(s,'차량의 이용 권한이나 상태가 변경되었습니다. 다시 조회해 주세요.','error');}
    catch{if(current(s)&&ticket===s.ticket)message(s,'차량을 열지 못했습니다. 다시 조회해 주세요.','error');}
    finally{if(open.isConnected)open.disabled=false;}
   });card.append(fields,open);s.results.append(card);
  }
 }
 async function search(s,event){
  event?.preventDefault();if(!current(s))return reset();invalidate(s);
  const query=plate(s.input.value);if(!query){message(s,'차량번호를 입력해 주세요.','error');s.input.focus({preventScroll:true});return;}
  if(!validPlate(query)){message(s,'차량번호 형식을 확인해 주세요. 예: 47저8554','error');s.input.focus({preventScroll:true});return;}
  s.input.value=query;const ticket=++s.ticket;s.submit.disabled=true;s.form.setAttribute('aria-busy','true');message(s,'S-NOTE 등록정보를 확인하고 있습니다.');
  try{
   const data=await Promise.race([s.bridge.sources(s.context),new Promise((_,reject)=>{s.timer=setTimeout(()=>reject(Error('LOOKUP_TIMEOUT')),15000);})]);
   if(!current(s)||ticket!==s.ticket)return;
   if(!Array.isArray(data?.vehicles))throw Error('LOOKUP_INVALID_RESPONSE');
   const unique=new Map();for(const row of data.vehicles){if(!row||typeof row.id!=='string'||typeof row.ownerId!=='string'||plate(row.plate)!==query)continue;const key=JSON.stringify([row.ownerId,row.id]);if(!unique.has(key))unique.set(key,row);}
   render(s,[...unique.values()],data.partial===true);
  }catch{if(current(s)&&ticket===s.ticket)message(s,'S-NOTE 등록정보를 확인하지 못했습니다. 잠시 후 다시 조회해 주세요.','error');}
  finally{if(ticket===s.ticket){clearTimeout(s.timer);s.timer=null;if(current(s)){s.submit.disabled=false;s.form.removeAttribute('aria-busy');}}}
 }
 function mount(host,{bridge}={}){
  const context=bridge?.context?.();if(!(host instanceof Element)||!context||bridge.current?.(context)!==true)return false;
  if(active?.host===host&&active.bridge===bridge&&current(active))return true;
  reset();const page=node('section',null,'snote-dealer-lookup');page.id='snote-dealer-lookup';page.setAttribute('aria-label','통합 조회');
  const heading=node('header',null,'snote-lookup-heading');heading.append(node('span','VEHICLE LOOKUP','snote-lookup-eyebrow'),node('h2','통합 조회'),node('p','차량번호로 S-NOTE에 등록된 차량 기본정보를 확인하세요.'));
  const panel=node('section',null,'snote-lookup-search-panel'),form=node('form',null,'snote-lookup-form'),label=node('label','차량번호'),input=node('input'),submit=node('button','조회');
  input.id='snote-lookup-plate-'+(++serial);input.type='text';input.inputMode='text';input.maxLength=20;input.autocomplete='off';input.placeholder='예: 47저8554';input.setAttribute('aria-describedby',input.id+'-hint');label.htmlFor=input.id;submit.type='submit';
  const field=node('div',null,'snote-lookup-field');field.append(label,input);form.append(field,submit);
  const hint=node('p','내 차량과 조회 권한이 있는 공유 차량만 확인합니다.','snote-lookup-hint');hint.id=input.id+'-hint';panel.append(form,hint);
  const status=node('p','', 'snote-lookup-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.hidden=true;
  const results=node('div',null,'snote-lookup-results');results.setAttribute('aria-label','S-NOTE 차량 조회 결과');
  const external=node('section',null,'snote-lookup-services');external.setAttribute('aria-label','공식 조회 서비스');
  for(const [title,provider,description,url]of [['자동차 원부조회','국토교통부 · 자동차365','자동차 등록원부와 권리관계는 공식 서비스에서 확인할 수 있습니다.','https://www.car365.go.kr/'],['자동차 보험이력 조회','보험개발원 · 카히스토리','보험사고 이력은 공식 서비스에서 확인할 수 있습니다.','https://www.carhistory.or.kr/']]){
   const card=node('article',null,'snote-lookup-service'),top=node('div',null,'snote-lookup-service-top'),status=node('span','연동 준비 중','snote-lookup-pending');top.append(node('span',provider,'snote-lookup-provider'),status);
   const link=node('a','공식 서비스 열기');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label',provider+' 공식 서비스 새 창으로 열기');
   card.append(top,node('h3',title),node('p',description),link);external.append(card);
  }
  const notice=node('p','현재 표시되는 차량정보는 S-NOTE 등록정보입니다. 국토부·보험개발원 실시간 조회는 준비 중입니다. 원부·보험사고 내역은 공식 서비스를 이용해 주세요.','snote-lookup-notice');
  page.append(heading,panel,status,results,external,notice);host.replaceChildren(page);
  const s={host,page,bridge,context,form,input,submit,status,results,ticket:0,timer:null,guard:null};active=s;s.guard=setInterval(()=>{if(!current(s))reset();},300);
  form.addEventListener('submit',event=>void search(s,event));input.addEventListener('input',()=>{if(current(s))invalidate(s);else reset();});return true;
 }
 for(const name of ['snote:auth-reset','pagehide'])addEventListener(name,reset);
 addEventListener('snote:route-changed',()=>{if(active&&!current(active))reset();});
 window.SnoteDealerLookup=Object.freeze({mount,reset});
})();
