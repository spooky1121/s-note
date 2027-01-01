'use strict';
// Run from the release root with node tests/registration-method-learning.browser.cjs
// Real Chromium, a fresh ephemeral profile, synthetic files and a local ACK stub.
const {chromium}=require('./encar/node_modules/playwright');
const source=require('node:fs').readFileSync(__dirname+'/../assets/registration-region-learning.js','utf8');
const assert=require('node:assert/strict');
const origin='https://offline.test';
const script='/assets/registration-region-learning.js';

async function fixture(browser,failures){
  const ctx=await browser.newContext({offline:true,serviceWorkers:'block',acceptDownloads:false});
  await ctx.route('**/*',route=>{
    const url=route.request().url();
    if(url===origin+'/')return route.fulfill({contentType:'text/html',body:
      '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script src="'+script+'"></script>'});
    if(url===origin+script)return route.fulfill({contentType:'application/javascript',body:source});
    failures.push('unexpected request');return route.abort();
  });
  const page=await ctx.newPage();
  page.on('pageerror',error=>failures.push(error.name));
  await page.goto(origin+'/');
  return page;
}

function install(){
  const ok=(value,message)=>{if(!value)throw new Error(message)};
  const company='10000000-1000-4000-9000-000000000001',user='20000000-2000-4000-9000-000000000002';
  const otherCompany='30000000-3000-4000-9000-000000000003',otherUser='40000000-4000-4000-9000-000000000004';
  let current,cloudWrites=0;
  const switchTo=(epoch,c=company,u=user)=>{current={key:c+':'+u+':'+epoch,company_id:c,user_id:u,canWrite:true}};
  switchTo(1);
  const bridge={context:()=>({...current}),regionStats:async()=>({}),
    observeRegions:async()=>{cloudWrites++;return {recorded:true}}};
  const open=(layout='legacy')=>window.SnoteRegistrationLearning.begin(layout,bridge);
  const vin=i=>'KMHAB1234RA'+String(i).padStart(6,'0');
  const plate=i=>'32가'+String(i+1000);
  function prepare(i,opts={},s=open()){
    const file=new File(['SYNTHETIC-RAW-PHOTO-'+(opts.photo??i)],'private-photo-'+i+'.jpg',{type:'image/jpeg'});
    const row={id:'synthetic-private-row-'+i,vin:vin(opts.vin??i),plate:plate(opts.plate??i),
      registrationEvidence:{seatingCapacity:opts.saved??5,assisted:true,reviewed:opts.reviewed??true}};
    const method={kind:'offset',vin:row.vin,plate:row.plate,seats:5,...opts.method};
    return s.prepareMethod(file,row,method,opts.confirmed??true);
  }
  async function submit(i,opts={}){
    const ack=prepare(i,opts);
    ok(typeof ack==='function','missing ACK handler for eligible sample '+i);
    await ack();
  }
  // A false result must remain false across the entire prefetch window.
  async function preference(expected,label,s=open()){
    ok(s&&typeof s.preferredMethod==='function','missing preferredMethod');
    const end=performance.now()+1000;
    for(;;){
      const actual=s.preferredMethod();
      if(expected&&actual===expected)return;
      ok(actual==='',label+' unexpected preference');
      if(performance.now()>=end)break;
      await new Promise(r=>setTimeout(r,20));
    }
    ok(expected==='',label+' missing preference');
  }
  async function storage(){
    const request=req=>new Promise((resolve,reject)=>{
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    let records=0;
    function inspect(item){
      if(item==null)return;
      if(typeof item==='string'){
        let text=item;
        try{text=decodeURIComponent(item)}catch{}
        ok(!/KMHAB1234RA\d{6}|32가\d{4}|private-photo-|synthetic-private-row-|SYNTHETIC-RAW-PHOTO-|data:image/i.test(text),
          'plain identifier, filename or photo found in browser storage');
        return;
      }
      if(typeof item!=='object')return;
      ok(!(item instanceof Blob||item instanceof ArrayBuffer||ArrayBuffer.isView(item)),
        'unexpected binary content in method history');
      if(item instanceof Map||item instanceof Set){for(const v of item)inspect(v);return}
      for(const [k,v] of Object.entries(item)){inspect(k);inspect(v)}
    }
    for(const {name} of await indexedDB.databases()){
      inspect(name);
      const db=await request(indexedDB.open(name));
      try{
        for(const store of db.objectStoreNames){
          inspect(store);
          const os=db.transaction(store,'readonly').objectStore(store);
          const [keys,rows]=await Promise.all([request(os.getAllKeys()),request(os.getAll())]);
          inspect(keys);inspect(rows);records+=rows.length;
        }
      }finally{db.close()}
    }
    for(const s of [localStorage,sessionStorage])for(let i=0;i<s.length;i++){
      const k=s.key(i);inspect(k);inspect(s.getItem(k));if(s===localStorage)records++;
    }
    ok(records>0,'no persistent browser records to inspect');
    return records;
  }
  window.qa={ok,company,user,otherCompany,otherUser,open,switchTo,prepare,submit,preference,storage,
    clean:()=>ok(cloudWrites===0,'method histories must stay local')};
}

(async()=>{
  const failures=[];
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,
    args:['--disable-background-networking','--disable-component-update','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    const page=await fixture(browser,failures);
    await page.evaluate(install);
    await page.evaluate(async()=>{
      const {ok,open,prepare,submit,switchTo,preference,clean}=qa;
      const s=open();
      ok(s&&typeof s.prepareMethod==='function','missing prepareMethod');
      ok(prepare(9,{reviewed:false})===undefined,'unreviewed save accepted');
      ok(prepare(10,{confirmed:false})===undefined,'unchecked review accepted');
      ok(prepare(11,{method:{vin:'KMHAB1234RA600011'}})===undefined,'different VIN accepted');
      ok(prepare(12,{method:{plate:'45가6012'}})===undefined,'different plate accepted');
      ok(prepare(13,{method:{kind:'unknown'}})===undefined,'unknown method accepted');
      for(let i=1;i<=4;i++)await submit(i);
      await preference('','only four vehicles');
      for(const [n,opts] of [[20,{photo:1}],[21,{vin:2}],[22,{plate:3}]]){
        const ack=prepare(n,opts);if(ack)await ack();
      }
      const stale=open(),pending=prepare(23,{},stale);
      ok(typeof pending==='function','missing pending callback');
      switchTo(2);
      ok(prepare(24,{},stale)===undefined,'stale session prepared a record');
      await pending();
      const fifth=prepare(5);
      ok(typeof fifth==='function','fifth callback missing');
      await preference('','duplicate, stale session or missing save ACK');
      await Promise.all([fifth(),fifth()]);
      await preference('offset','five confirmed vehicles');
      clean();
    });
    console.log('PASS 4 independent vehicles, duplicate photo/VIN/plate, stale ACK, no early write, 5 verified vehicles');
    await page.reload();
    await page.evaluate(install);
    const count=await page.evaluate(async()=>{
      const {ok,open,company,otherUser,otherCompany,switchTo,preference,storage,clean}=qa;
      switchTo(3);
      const learned=open();
      await preference('offset','reloaded profile',learned);
      const count=await storage();
      switchTo(4,company,otherUser);
      ok(learned.preferredMethod()==='','stale session still exposes a preference');
      const other=open();
      switchTo(5,otherCompany);
      // Check each scope while active, including the complete prefetch interval.
      await preference('','other company');
      switchTo(6,company,otherUser);
      await preference('','other user');
      ok(other.preferredMethod()==='','old profile reused');
      switchTo(7);
      await preference('','different layout',open('modern'));
      await preference('offset','reopened original profile');
      clean();return count;
    });
    const fresh=await fixture(browser,failures);
    await fresh.evaluate(install);
    await fresh.evaluate(()=>qa.preference('','second device'));
    await fresh.context().close();
    console.log('PASS reload, account/company/layout/device isolation and raw data audit ('+count+' records)');
    await page.evaluate(async()=>{
      const {submit,preference,storage,clean}=qa;
      await submit(6,{saved:7});
      await submit(7,{saved:4});
      await preference('','two human corrections, 5/7');
      await storage();clean();
    });
    assert.deepEqual(failures,[]);
    console.log('PASS preference revoked after 2 corrections, no cloud observations or unexpected requests');
  }finally{await browser.close()}
})().catch(error=>{console.error(error.message.slice(0,500));process.exitCode=1});
