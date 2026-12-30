'use strict';
// Actual application in independent browser contexts; all auth, data, private
// files and websocket notifications are synthetic. No production write occurs.
const assert=require('node:assert/strict');
const {chromium}=require('./encar/node_modules/playwright');
const {backend,boot,settlePage,deferred,started,constants:{USER,COMPANY}}=require('./normal-login.browser.cjs');
const clone=value=>JSON.parse(JSON.stringify(value));
const OWNER='cld_'+USER.replaceAll('-','').slice(0,18);
async function installSocket(f){await f.page.evaluate(()=>{
 const factory=window.__normalFactory;window.__testSockets=[];
 window.__normalFactory=(...args)=>{const client=factory(...args);client.channel=name=>{const channel={name,handlers:[],closed:false,on(type,filter,handler){this.handlers.push({type,filter,handler});return this;},subscribe(callback){this.status=callback;window.__testSockets.push(this);setTimeout(()=>callback?.('SUBSCRIBED'),0);return this;}};return channel;};client.removeChannel=async channel=>{channel.closed=true;};return client;};
 window.__testNotify=(table,payload={})=>{for(const socket of __testSockets)if(!socket.closed)for(const item of socket.handlers)if(item.filter.table===table)item.handler(payload);};
 window.__testVisibility=hidden=>{Object.defineProperty(document,'hidden',{configurable:true,value:hidden});document.dispatchEvent(new Event('visibilitychange'));};
});}
async function notify(fixtures,table){await Promise.all(fixtures.map(f=>f.page.evaluate(table=>__testNotify(table,{eventType:'UPDATE'}),table)));}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),state=backend(),originalFrom=state.from,originalRpc=state.rpc,fixtures=[];
 state.datasetRows=[{company_id:COMPANY,dataset:'cars',owner_id:USER,payload:[{id:'synthetic-car',ownerId:OWNER,model:'가상 차량',plate:'12가3456',buy:1000,sell:1200,status:'판매중',year:2024,km:'10,000',vehicleMemo:''}],revision:0},{company_id:COMPANY,dataset:'covers',owner_id:USER,payload:{},revision:0}];
 state.onRead=null;state.poison=false;
 state.from=async(label,input)=>{const normal=originalFrom(label,input);if(input.table!=='zc_datasets')return{...normal,...(input.table==='zc_media'?{count:state.mediaRows.length}:{})};
  let rows=clone(state.datasetRows).filter(row=>Object.entries(input.filters||{}).every(([key,value])=>Array.isArray(value)?value.includes(row[key]):row[key]===value));
  if(state.poison)rows=[{...rows[0],company_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',payload:[{id:'foreign',ownerId:OWNER,model:'OTHER COMPANY PRIVATE',status:'판매중'}]}];
  const result={data:input.single?(rows[0]||null):rows,error:null};if(state.onRead)await state.onRead(label,input,result);return result;
 };
 state.rpc=(label,input)=>{
  if(input.name==='zc_write_dataset'){assert(state.valid(input.token));state.rpcCalls.push({label,name:input.name});const a=input.args;assert.equal(a.p_company,COMPANY);assert.equal(a.p_owner,USER);const row=state.datasetRows.find(row=>row.dataset===a.p_dataset&&row.owner_id===a.p_owner);assert(row);if(row.revision!==a.p_expected)return{data:null,error:{message:'CONFLICT'}};row.payload=clone(a.p_payload);row.revision++;return{data:row.revision,error:null};}
  if(input.name==='snote_vehicle_share_badges'||input.name==='snote_vehicle_share_v2'&&input.args?.p_action==='incoming')return{data:[],error:null};
  return originalRpc(label,input);
 };
 try{
  const a=await boot(browser,state,'live-A'),b=await boot(browser,state,'live-B');fixtures.push(a,b);
  for(const f of fixtures){await installSocket(f);await f.login();await f.ready();await f.page.evaluate(()=>navigate('buy'));await f.page.waitForFunction(()=>route==='buy'&&!document.querySelector('.snote-received-list-pending'));}
  for(const f of fixtures)assert.deepEqual(await f.page.evaluate(()=>__testSockets.filter(socket=>socket.name.startsWith('snote-vehicles:')).flatMap(socket=>socket.handlers.map(item=>[item.filter.table,item.filter.filter]))),[['zc_datasets','company_id=eq.'+COMPANY],['zc_media','company_id=eq.'+COMPANY]]);
  await a.page.evaluate(async()=>{cars.push({...cars[0],id:'remote-added',model:'다른 기기 등록 차량',plate:'34나5678'});const persisted=persistCars();if(!persisted)throw Error('PERSIST_FAILED');const saved=await zc86Cloud.flush();if(!saved.ok)throw Error('FLUSH_FAILED');});
  await notify(fixtures,'zc_datasets');await b.page.waitForFunction(()=>cars.some(car=>car.id==='remote-added'));assert.match(await b.page.locator('#list-table').textContent(),/다른 기기 등록 차량/);
  console.log('PASS actual persisted vehicle from browser A appears in browser B after scoped realtime invalidation');

  await b.page.evaluate(()=>{openVehicle('synthetic-car');window.__liveMemo=document.getElementById('detail-memo');});
  await b.page.locator('#detail-memo').fill('저장하지 않은 메모 보존');await b.page.locator('#detail-memo').focus();await b.page.evaluate(()=>{__liveMemo.setSelectionRange(2,5);window.__liveCar=cars.find(car=>car.id===activeCarId);window.__liveList=document.querySelector('#list-table tr.vehicle-clickable');window.__liveHiddenTransitions=[];new MutationObserver(()=>{if(document.getElementById('list-screen').classList.contains('snote-received-list-pending'))__liveHiddenTransitions.push('hidden');}).observe(document.getElementById('list-screen'),{attributes:true,attributeFilter:['class']});__testVisibility(true);__testVisibility(false);});
  await b.page.waitForTimeout(700);await settlePage(b.page);
  assert.deepEqual(await b.page.evaluate(()=>({memo:__liveMemo.value,sameMemo:__liveMemo===document.getElementById('detail-memo'),sameCar:__liveCar===cars.find(car=>car.id===activeCarId),sameList:__liveList===document.querySelector('#list-table tr.vehicle-clickable'),focused:document.activeElement===__liveMemo,selection:[__liveMemo.selectionStart,__liveMemo.selectionEnd],hidden:__liveHiddenTransitions})),{memo:'저장하지 않은 메모 보존',sameMemo:true,sameCar:true,sameList:true,focused:true,selection:[2,5],hidden:[]});
  console.log('PASS returning to an unchanged tab preserves list/detail nodes, draft, focus and selection without loading veil');

  state.mediaRows=[{id:'remote-registration',company_id:COMPANY,owner_id:USER,car_id:'synthetic-car',file_path:'synthetic/registration.png',group_name:'registration',original_name:'다른 기기 등록증.png',created_at:'2026-12-08T00:00:00Z'}];
  await notify(fixtures,'zc_media');await b.page.waitForFunction(()=>mediaByCar['synthetic-car']?.some(row=>row.id==='remote-registration')&&!!document.querySelector('#doc-grid [data-snote-media-id="remote-registration"]'));
  assert.deepEqual(await b.page.evaluate(()=>({memo:__liveMemo.value,sameMemo:__liveMemo===document.getElementById('detail-memo'),focused:document.activeElement===__liveMemo,selection:[__liveMemo.selectionStart,__liveMemo.selectionEnd]})),{memo:'저장하지 않은 메모 보존',sameMemo:true,focused:true,selection:[2,5]});
  console.log('PASS remote registration appears in media-only detail update while dirty fields keep their nodes and selection');

  const downloadGate=deferred(),downloadBegan=deferred(),baseDownload=state.download;
  state.download=async(label,input)=>{const result=baseDownload(label,input);if(label==='live-B'&&input.filePath==='synthetic/slow-registration.png'){downloadBegan.resolve();await downloadGate.promise;}return result;};
  state.mediaRows=[{...state.mediaRows[0],id:'slow-registration',file_path:'synthetic/slow-registration.png',original_name:'지연 등록증.png'}];
  await notify(fixtures,'zc_media');await b.page.waitForFunction(()=>mediaByCar['synthetic-car']?.some(row=>row.id==='slow-registration'));await b.page.locator('#doc-grid').scrollIntoViewIfNeeded();await started(downloadBegan,'delayed registration download');
  await b.page.evaluate(()=>{window.__liveOpeningDone=false;window.__liveMedia=mediaByCar['synthetic-car'][0];window.__liveOpening=openZoom('slow-registration',document.querySelector('#doc-grid .doc-thumb')).then(()=>{__liveOpeningDone=true;});__testVisibility(true);__testVisibility(false);});
  await b.page.waitForTimeout(650);assert.deepEqual(await b.page.evaluate(()=>({same:__liveMedia===mediaByCar['synthetic-car'][0],done:__liveOpeningDone})),{same:true,done:false});
  downloadGate.resolve();await b.page.evaluate(()=>__liveOpening);await b.page.waitForFunction(()=>SnoteVehicleImageViewer.active());await b.page.waitForFunction(()=>document.querySelector('#doc-grid img')?.dataset.snoteMediaState==='ready');
  assert.equal(state.downloads.filter(read=>read.label==='live-B'&&read.filePath==='synthetic/slow-registration.png').length,1);assert.equal(await b.page.evaluate(()=>__liveMemo===document.getElementById('detail-memo')),true);await b.page.evaluate(()=>closeZoom({restoreFocus:false}));state.download=baseDownload;
  console.log('PASS delayed thumbnail and large viewer demand survive unchanged foreground media reads with one private download');

  const row=state.datasetRows.find(row=>row.dataset==='cars');row.payload[0].model='원격 수정 차량';row.revision++;
  await notify(fixtures,'zc_datasets');await b.page.waitForTimeout(500);assert.equal(await b.page.evaluate(()=>cars.find(car=>car.id==='synthetic-car').model),'가상 차량');assert.equal(await b.page.locator('#detail-memo').inputValue(),'저장하지 않은 메모 보존');
  await b.page.evaluate(()=>snoteVehicleCloseNow());await notify([b],'zc_datasets');await b.page.waitForFunction(()=>cars.find(car=>car.id==='synthetic-car').model==='원격 수정 차량');
  console.log('PASS dirty owner dataset is deferred without revision advance, then refreshed after draft closes');

  state.poison=true;await notify([b],'zc_datasets');await b.page.waitForTimeout(500);assert.equal(await b.page.evaluate(()=>cars.some(car=>car.id==='foreign')),false);assert.equal(await b.page.evaluate(()=>cars.find(car=>car.id==='synthetic-car').model),'원격 수정 차량');state.poison=false;
  console.log('PASS foreign-company server response is discarded');

  row.payload[0].model='재연결 복구 차량';row.revision++;
  await b.page.evaluate(()=>{for(const socket of __testSockets){socket.status('CHANNEL_ERROR');socket.status('SUBSCRIBED');}});await b.page.waitForFunction(()=>cars.find(car=>car.id==='synthetic-car').model==='재연결 복구 차량');
  console.log('PASS websocket reconnection catches up missed vehicle updates');

  row.payload[0].model='같은 브라우저의 새 캐시';row.revision++;
  await b.page.evaluate(raw=>localStorage.setItem('s-note-office-v12-cars-'+currentUser.username,raw),JSON.stringify(row.payload));
  // setItem from an external tab would bypass this page's queue instrumentation.
  await b.page.evaluate(()=>{__normalState.queue.clear();clearTimeout(__normalState.timer);});
  await notify([b],'zc_datasets');await b.page.waitForFunction(()=>cars.find(car=>car.id==='synthetic-car').model==='같은 브라우저의 새 캐시');
  console.log('PASS advanced revision refreshes in-memory cars even when another tab already updated localStorage');

  const readsBefore=state.reads.filter(read=>read.label==='live-B'&&read.table==='zc_datasets').length;
  await b.page.evaluate(()=>__testVisibility(true));row.payload[0].model='백그라운드 변경';row.revision++;
  await notify([b],'zc_datasets');await b.page.waitForTimeout(350);assert.equal(state.reads.filter(read=>read.label==='live-B'&&read.table==='zc_datasets').length,readsBefore);assert.notEqual(await b.page.evaluate(()=>cars[0].model),'백그라운드 변경');
  await b.page.evaluate(()=>__testVisibility(false));await b.page.waitForFunction(()=>cars.find(car=>car.id==='synthetic-car').model==='백그라운드 변경');
  console.log('PASS background notifications wait for visibility and catch up without background data or image downloads');

  await b.page.evaluate(()=>openVehicle('synthetic-car'));await b.page.locator('#detail-memo').fill('삭제되기 전 작성 중인 메모');
  const ownRowIndex=state.datasetRows.indexOf(row);state.datasetRows.splice(ownRowIndex,1);await notify([b],'zc_datasets');await b.page.waitForTimeout(400);assert.equal(await b.page.locator('#detail-memo').inputValue(),'삭제되기 전 작성 중인 메모');assert.equal(await b.page.evaluate(()=>cars.some(car=>car.id==='synthetic-car')),true);
  await b.page.evaluate(()=>snoteVehicleCloseNow());await notify([b],'zc_datasets');await b.page.waitForFunction(()=>cars.length===0&&!__normalState.revisions.has('cars:'+__normalState.user.id));
  state.datasetRows.push(row);await notify([b],'zc_datasets');await b.page.waitForFunction(()=>cars.some(car=>car.id==='synthetic-car'));
  console.log('PASS complete scoped missing dataset removes stale rows after retaining and closing a dirty draft');

  const began=deferred(),release=deferred();state.onRead=async(label)=>{if(label==='live-B'){began.resolve();await release.promise;}};
  row.payload[0].model='로그아웃 이후 금지';row.revision++;await notify([b],'zc_datasets');await started(began,'pending realtime dataset read');
  await b.page.evaluate(()=>{window.__testLogout=zc86Cloud.signOut();});const confirm=b.page.locator('#snote-message-dialog[open][data-message-kind="confirm"]');await confirm.waitFor({state:'visible'});await confirm.locator('[data-message-accept]').click();await b.page.waitForFunction(()=>!__normalState.ready);release.resolve();await b.page.evaluate(()=>__testLogout);await b.page.waitForTimeout(300);assert.deepEqual(await b.page.evaluate(()=>({cars:cars.length,media:Object.keys(mediaByCar).length,closed:__testSockets.every(socket=>socket.closed)})),{cars:0,media:0,closed:true});state.onRead=null;
  console.log('PASS a late realtime read after logout cannot restore private vehicles or images');

  for(const role of ['accountant','admin']){
   const companyState=backend(),baseFrom=companyState.from,baseRpc=companyState.rpc,other='22222222-2222-4222-8222-222222222222',otherAlias='cld_'+other.replaceAll('-','').slice(0,18);
   companyState.rows=[{company_id:COMPANY,dataset:'cars',owner_id:USER,payload:[],revision:0},{company_id:COMPANY,dataset:'covers',owner_id:USER,payload:{},revision:0},{company_id:COMPANY,dataset:'cars',owner_id:other,payload:[{id:'dealer-car',ownerId:otherAlias,model:'담당 딜러 차량',plate:'56다7890',buy:1000,sell:2000,status:'판매중',km:'5,000',year:2023}],revision:0},{company_id:COMPANY,dataset:'covers',owner_id:other,payload:{},revision:0}];
   companyState.from=(label,input)=>{const normal=baseFrom(label,input);let rows;
    if(input.table==='zc_members')rows=[{user_id:USER,company_id:COMPANY,active:true,role,display_name:'가상 '+role},{user_id:other,company_id:COMPANY,active:true,role:'dealer',display_name:'담당 딜러'}];
    if(input.table==='zc_datasets')rows=companyState.rows;
    if(!rows)return{...normal,...(input.table==='zc_media'?{count:companyState.mediaRows.length}:{})};rows=clone(rows).filter(row=>Object.entries(input.filters||{}).every(([key,value])=>Array.isArray(value)?value.includes(row[key]):row[key]===value));return{data:input.single?(rows[0]||null):rows,error:null};};
   companyState.rpc=(label,input)=>{if(input.name==='snote_company_purchase_rows'){assert.deepEqual(input.args,{p_company:COMPANY});return{data:{companyId:COMPANY,datasets:clone(companyState.rows).map(row=>({dataset:row.dataset,ownerId:row.owner_id,payload:row.payload,revision:row.revision})),owners:[{id:USER,name:'가상 '+role,active:true,memberExists:true},{id:other,name:'담당 딜러',active:true,memberExists:true}]},error:null};}if(input.name==='snote_vehicle_share_badges'||input.name==='snote_vehicle_share_v2'&&input.args?.p_action==='incoming')return{data:[],error:null};return baseRpc(label,input);};
   const f=await boot(browser,companyState,'live-'+role);fixtures.push(f);await installSocket(f);await f.login();await f.ready();await f.page.evaluate(role=>navigate(role==='accountant'?'buy':'companyBuy'),role);await f.page.waitForFunction(()=>window.snoteCompanyPurchaseIsReady?.()===true);
   const remote=companyState.rows.find(row=>row.dataset==='cars'&&row.owner_id===other);remote.payload[0].model='실시간 담당 딜러 차량';remote.revision++;await notify([f],'zc_datasets');await f.page.waitForFunction(()=>cars.find(car=>car.id==='dealer-car')?.model==='실시간 담당 딜러 차량');
   assert.match(await f.page.locator('#list-table').textContent(),/실시간 담당 딜러 차량/);assert.equal(await f.page.evaluate(()=>snoteCompanyPurchaseBridge.carAllowed(cars.find(car=>car.id==='dealer-car'))),true);
   if(role==='accountant'){
    await f.page.evaluate(()=>{openVehicle('dealer-car');window.__liveLoan=document.getElementById('acct-edit-loan');});await f.page.locator('#acct-edit-loan').fill('12,345');await f.page.locator('#acct-edit-loan').focus();
    companyState.mediaRows=[{id:'accounting-registration',company_id:COMPANY,owner_id:other,car_id:'dealer-car',file_path:'synthetic/accounting.png',group_name:'registration',original_name:'담당 딜러 등록증.png',created_at:'2026-12-08T00:00:00Z'}];await notify([f],'zc_media');await f.page.waitForFunction(()=>mediaByCar['dealer-car']?.some(row=>row.id==='accounting-registration'));await f.page.waitForTimeout(300);
    assert.deepEqual(await f.page.evaluate(()=>({same:__liveLoan===document.getElementById('acct-edit-loan'),value:__liveLoan.value,focused:document.activeElement===__liveLoan})),{same:true,value:'12,345',focused:true});
    await f.page.locator('#acct-registration-preview img').waitFor({state:'visible'});await f.page.locator('#acct-registration-preview img').click();await f.page.waitForFunction(()=>SnoteVehicleImageViewer.active());await f.page.evaluate(()=>{window.__accountingPreview=document.querySelector('#acct-registration-preview img');});
    companyState.mediaRows.push({...companyState.mediaRows[0],id:'unrelated-photo',car_id:'different-car',group_name:'photos',file_path:'synthetic/unrelated.png'});await notify([f],'zc_media');await f.page.waitForFunction(()=>mediaByCar['different-car']?.some(row=>row.id==='unrelated-photo'));assert.deepEqual(await f.page.evaluate(()=>({same:__accountingPreview===document.querySelector('#acct-registration-preview img'),viewer:SnoteVehicleImageViewer.active()})),{same:true,viewer:true});await f.page.evaluate(()=>closeZoom({restoreFocus:false}));
   }
   console.log('PASS '+role+' realtime uses authoritative company RPC, preserves owner fences'+(role==='accountant'?' and dirty finance inputs during registration arrival':''));
  }
 }finally{for(const f of fixtures)await f.finish();await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
