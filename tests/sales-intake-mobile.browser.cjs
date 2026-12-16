'use strict';
const assert=require('node:assert/strict'),{chromium}=require('./encar/node_modules/playwright'),fs=require('fs'),path=require('path');
(async()=>{
 const root=path.resolve(__dirname,'..'), b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
 const errors=[];
 try{
 const p=await b.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
 p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('Failed to load resource'))errors.push(m.text().slice(0,120))});
 const base='https://s-note.example';
 let submit,refuse,photoHeader;
 const synthetic=await p.evaluate(()=>{
   const c=document.createElement('canvas');c.width=920;c.height=700;
   const ctx=c.getContext('2d'),pixels=ctx.createImageData(c.width,c.height);
   for(let i=0;i<pixels.data.length;i+=4){
     const shade=Math.floor(Math.random()*192)+60;
     pixels.data.set([shade,shade,shade,255],i);
   }
   ctx.putImageData(pixels,0,0);
   return c.toDataURL('image/jpeg',0.83).split(',')[1];
 });
 const file={name:'fixture.jpg',mimeType:'image/jpeg',buffer:Buffer.from(synthetic,'base64')};
 const attach=async slot=>{
   await p.locator('#photo-'+slot).setInputFiles(file);
   await p.locator('[data-photo-slot='+slot+'] img:not([hidden])').waitFor();
 };
 const header=fs.readFileSync(path.join(root,'_headers'),'utf8').split('/customer*')[1].match(/Content-Security-Policy: (.*)/)[1];
 await p.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==base)return route.abort();
  if(u.pathname==='/api/customer-intake'){
   const d=req.postDataJSON(), data={ok:true,flowVersion:'wizard-v1',status:'pending'};
   if(d.action==='info')Object.assign(data,{companyName:'한빛모터스',rrnEnabled:true,phoneMasked:'010-****-0000',car:{model:'아르덴 S5 하이브리드',plate:'123예 4567',color:'미스트 블루',year:2023,km:42180,sellWon:24800000},expiresAt:'2099-12-16T00:00:00Z'});
   if(d.action==='send-code')Object.assign(data,{challengeId:'fixture',expiresAt:'2099-12-16T00:00:00Z'});
   if(d.action==='verify')Object.assign(data,{session:'b'.repeat(64),phone:'01000000000'});
   if(d.action==='submit'){submit=d;photoHeader=req.headers()['x-snote-photos'];if(refuse){refuse=false;return route.fulfill({status:413,body:'Too large'})}data.submittedAt='2026-12-16T00:00:00Z'}
   return route.fulfill({json:data})
  }
  if(u.pathname==='/customer.html'||u.pathname.startsWith('/assets/'))return route.fulfill({path:root+u.pathname,headers:{'content-security-policy':header}});
  return route.abort()
 });
 const l=s=>p.locator(s),cl=s=>l(s).first().click(),fill=(s,t)=>l('#'+s).fill(t),snap=async (id,w)=>{if(process.env.ARTIFACTS)await p.screenshot({path:path.join(process.env.ARTIFACTS,id+w+'.png'),mask:[l('#rrn-front'),l('#rrn-back')]});let overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.equal(overflow,0,id+w)};
 for(const [width,height] of [[390,844],[320,640],[360,740],[430,932],[768,1024]]){
  await p.setViewportSize({width,height});await p.goto('about:blank');await p.goto(base+'/customer.html#'+'a'.repeat(64));await l('#stage-car').waitFor();await p.evaluate(()=>document.fonts.ready);
  await snap('first',width);
  const r=await l('#vehicle-next').boundingBox();console.log(width,Math.ceil(r.y+r.height),'of',height);
  await cl('#vehicle-confirmed');await cl('#vehicle-next');await snap('entry',width);
  await fill('customer-name','김가상');await fill('rrn-front','900101');await fill('rrn-back','1'+'0'.repeat(6));await fill('address-base','가상시 예시로');await fill('customer-phone','01000000000');await cl('#request-code');await cl('#snote-message-dialog[open] [data-message-accept]');await fill('verification-code','123456');await cl('#verify-button');await l('#verified-note').waitFor();
  const cash=width===320,documents=width===390 || width===360;
  assert.equal(await l('#business-photo-row').isVisible(),false);
  await cl('[name=receipt-business][value=invoice]');
  await l('#business-photo-row').waitFor();
  if(cash || documents){
    await attach('business');
    await cl('[name=receipt-business][value=cash]');
    assert.equal(await l('#business-photo-row').isVisible(),false);
    assert.equal(await l('#business-photo-row img').getAttribute('src'),null);
    if(documents){
      await cl('[name=receipt-business][value=invoice]');await attach('business');
      if(width===390){await attach('owner');await attach('joint');}
    }
  }
  await l('[name=receipt-business][value=invoice]').evaluate(e=>e.closest('fieldset').scrollIntoView({block:'start'}));await snap('attach',width);
  await cl('#wizard-next');await snap('reviewP',width);
  assert.equal(await l('.sale-clause').count(),11);
  assert.equal(await l('.sale-clause p').first().evaluate(e=>getComputedStyle(e).fontSize),'12px');
  console.log('Contract height',width,await l('.sale-terms').evaluate(e=>e.offsetHeight));
  await l('.agreement-heading').evaluate(e=>e.scrollIntoView({block:'start'}));await cl('#receipt-privacy-consent');await snap('agree',width);
  assert.equal(await l('#receipt-cash-confirmed').isChecked(),cash);assert.equal(await l('#id-consent').isChecked(),documents);assert.equal(await l('#joint-permission').isChecked(),width===390);assert.equal(await l('#refund-consent').isChecked(),false);
  assert.equal(await l('[data-wizard-step=consent] input[type=checkbox]:visible:not(:checked)').count(),0);
  await cl('#wizard-prev');await fill('address-detail','201호');await cl('#wizard-next');assert.equal(await l('[data-wizard-step=consent] input:checked').count(),0);
  await cl('#receipt-privacy-consent');await l('canvas').scrollIntoViewIfNeeded();const a=await l('canvas').boundingBox();
  await p.mouse.move(a.x+10,a.y+20);await p.mouse.down();await p.mouse.move(a.x+95,a.y+72,{steps:8});await p.mouse.up();await snap('signP',width);
  refuse=width===390;
  await cl('#submit-customer');
  if(width===390){
    await l('#snote-message-dialog[open]').waitFor();
    assert.match(await l('#snote-message-dialog').innerText(),/첨부 용량/);
    await cl('#snote-message-dialog[open] [data-message-accept]');
    assert.equal(await l('#customer-name').inputValue(),'김가상');
    const previous=submit;
    await cl('#submit-customer');await l('#stage-success').waitFor();
    assert.ok(JSON.stringify(previous)===JSON.stringify(submit),'same complete submission on retry');
  }
  await l('#stage-success').waitFor();
  assert.equal(submit.customer.receiptDetails.cashConfirmed,cash);
  if(documents){
    assert.equal(photoHeader,'1');
    assert.ok(Buffer.byteLength(JSON.stringify(submit))>65536);
    assert.equal(submit.photoNotice,'sales-docs-v2'+(width===390?':joint-permission':''));
    assert.deepEqual(Object.keys(submit.photos).sort(),width===390?['business','joint','owner']:['business']);
  }else{
    assert.ok(!submit.photos && !submit.photoNotice && !photoHeader);
  }
 }
 assert.deepEqual(errors,[]);console.log('UI PASS')
 }catch(e){console.error(e.message,errors.slice(0,2));process.exitCode=1}finally{await b.close()}
})()
