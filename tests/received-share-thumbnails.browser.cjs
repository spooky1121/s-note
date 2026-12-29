'use strict';
// Synthetic accepted grants and images only. The shared fixture intercepts outbound requests.
const assert = require('node:assert/strict');
const { chromium } = require('./encar/node_modules/playwright');
const { fixture, setBrowser, finish } = require('./encar/browser-smoke.cjs');
async function check(width) {
  const f = await fixture(width, null, {lookupUnavailable:true}), page=f.page;
  try {
    const isCnote=await page.evaluate(async()=>{
      await closeVehicle({discard:true});
      const client=__encarFixtureState.client, bridge=snoteVehicleShareBridge;
      const t=window.__receivedThumb={reads:[],files:[],mediaCalls:[],enabled:true,mode:'small',revoked:[]};
      const revoke=URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL=url=>{t.revoked.push(url);revoke(url);};
      const companyId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', ownerId='33333333-3333-4333-8333-333333333333';
      const uploader='44444444-4444-4444-8444-444444444444',carId='shared-car-1';
      const access={apiVersion:2,state:'accepted',nativeAccess:false,permission:'read',canRead:true,canEdit:false,canDelete:false,version:3,invitationId:'55555555-5555-4555-8555-555555555555'};
      t.item={companyId,ownerId,carId,ownerName:'합성 딜러',...access};
      t.file={id:'photo-1',group:'photos',path:[companyId,uploader,carId,'photo-1.png'].join('/'),name:'shared.png'};
      const canvas=document.createElement('canvas');canvas.width=400;canvas.height=250;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#7b1515';ctx.fillRect(0,0,400,250);
      t.thumb=canvas.toDataURL('image/webp').split(',')[1];
      canvas.width=1600;canvas.height=900;ctx.fillStyle='#15527b';ctx.fillRect(0,0,1600,900);
      t.full=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      const rpc=client.rpc.bind(client);
      client.rpc=async(name,args)=>{
        if(name!=='snote_vehicle_thumbnail_read')return rpc(name,args);
        t.reads.push(args);
        if(t.mode==='hold')await new Promise(resolve=>t.release=resolve);
        return {data:t.mode==='missing'?null:t.mode==='broken'?'aW52YWxpZA==':t.thumb,error:null};
      };
      window.snoteVehicleShareBridge={...bridge,
        async rpc(c,args){
          if(!bridge.current(c))throw Error('CONTEXT_CHANGED');
          if(args.p_action==='incoming')return t.enabled?[structuredClone(t.item)]:[];
          if(!t.enabled||args.p_company!==companyId||args.p_owner!==ownerId||args.p_car!==carId)throw Error('FORBIDDEN');
          if(args.p_action==='read')return {...access,revision:7,car:{id:carId,model:'합성 공유 차량',make:'현대',plate:'98나7654',year:2025,status:'판매중',mileage:12345,buy:1200,sell:1500}};
          if(args.p_action==='media'){
            t.mediaCalls.push(args);
            if(args.p_access?.version!==3||args.p_access?.invitationId!==access.invitationId)throw Error('SHARE_ACCESS_CHANGED');
            return [{...t.file}];
          }
          throw Error('Unexpected share action');
        },
        async file(c,path){
          if(!bridge.current(c)||!t.enabled||path!==t.file.path)throw Error('FORBIDDEN');
          t.files.push(path);
          return t.full;
        }
      };
      navigate('buy');await SnoteReceivedVehicleList.refresh();return !!window.CnoteUI;
    });
    const selector=(isCnote?'#cn-page':'#list-screen')+' img[data-received-share-photo]';
    async function loaded(width){
      await page.waitForFunction(({selector,width})=>[...document.querySelectorAll(selector)].some(img=>img.getClientRects().length&&img.src.startsWith('blob:')&&img.naturalWidth===width),{selector,width},{timeout:9000});
    }
    await loaded(400);
    const initial=await page.evaluate(()=>({calls:__receivedThumb.mediaCalls.length,reads:__receivedThumb.reads,files:__receivedThumb.files}));
    assert.ok(initial.calls>=1);assert.deepEqual(initial.files,[]);
    assert.deepEqual(initial.reads,[{p_id:'photo-1',p_company:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',p_owner:'44444444-4444-4444-8444-444444444444',p_path:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/44444444-4444-4444-8444-444444444444/shared-car-1/photo-1.png'}]);
    if(!isCnote){
      await page.locator('[data-snote-list-photo^="snote-shared:"]:visible').first().click();
      await page.waitForFunction(()=>document.querySelector('#zoom-overlay').dataset.imageState==='ready');
      assert.equal(await page.locator('#zoom-image').evaluate(img=>img.naturalWidth),1600);
      const downloaded=await page.evaluate(()=>{
        let href; const click=HTMLAnchorElement.prototype.click;
        try{
          HTMLAnchorElement.prototype.click=function(){href=this.href;};
          document.querySelector('#zoom-download').click();
          return {actual:href,expected:document.querySelector('#zoom-image').src};
        }finally{HTMLAnchorElement.prototype.click=click;}
      });
      assert.equal(downloaded.actual,downloaded.expected);
      await page.locator('#zoom-close').click();
      await page.locator('#zoom-overlay').waitFor({state:'hidden'});
    }
    const large=await page.evaluate(async()=>{
      const row=SnoteReceivedVehicleList.rows()[0];
      const [a,b]=await Promise.all([SnoteReceivedVehicleList.original(row),SnoteReceivedVehicleList.original(row)]);
      if(!a?.current()||a.src!==b?.src)throw Error('Full photo missing');
      const img=new Image();img.src=a.src;await img.decode();
      return {width:img.naturalWidth,src:a.src,files:__receivedThumb.files.length};
    });
    assert.equal(large.width,1600);assert.equal(large.files,1);
    await loaded(400);
    await page.evaluate(()=>SnoteReceivedVehicleList.open(SnoteReceivedVehicleList.rows()[0].id));
    await page.waitForFunction(()=>SnoteSharedVehicleDetail.active()&&document.querySelector('#photo-grid img')?.naturalWidth===1600,null,{timeout:8000});
    await page.evaluate(()=>closeVehicle({discard:true}));
    for(const mode of ['missing','broken']){
      await page.evaluate(async mode=>{__receivedThumb.mode=mode;await SnoteReceivedVehicleList.refresh();},mode);
      await loaded(1600);
    }
    assert(await page.evaluate(src=>__receivedThumb.revoked.includes(src),large.src));
    await page.evaluate(async()=>{__receivedThumb.mode='hold';await SnoteReceivedVehicleList.refresh();});
    await page.waitForFunction(()=>!!__receivedThumb.release);
    const count=await page.evaluate(async()=>{
      const t=__receivedThumb;t.enabled=false;
      await SnoteReceivedVehicleList.refresh();t.release();return t.files.length;
    });
    await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(()=>[SnoteReceivedVehicleList.rows().length,__receivedThumb.files.length]),[0,count]);
    await finish(f);
    console.log('PASS',isCnote?'CNOTE':'S-NOTE',width,'accepted shared list thumbnail, original, fallback and revocation');
  }catch(error){
    console.error(f.errors,await page.evaluate(()=>({reads:__receivedThumb?.reads,files:__receivedThumb?.files,rows:SnoteReceivedVehicleList.rows().length,images:[...document.querySelectorAll('img[data-received-share-photo],#photo-grid img')].map(img=>[img.naturalWidth,img.getClientRects().length]),route})).catch(()=>null));
    await f.context.close();throw error;
  }
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  setBrowser(browser);
  try{for(const width of [1440,390])await check(width);}finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
