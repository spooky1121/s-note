'use strict';
// Synthetic catalog and images, local PostgreSQL only.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const migration=file=>fs.readFileSync(path.join(__dirname,'..','supabase','migrations',file),'utf8');

const host={addEventListener(){}};
require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/vehicle-model-images.js'),'utf8'),{window:host,TextEncoder});
const spec=car=>JSON.parse(host.SnoteModelImages.key(car)||'null');

test('facelift references stay within the same generation and body',()=>{
 const early={make:'테슬라',group:'Model Y',generation:'Model Y',year:2021,grade:'Long Range',taxonomyCatalogRef:{researchId:'old'}};
 assert.equal(spec(early).variant,'juniper');
 assert.deepEqual(spec({...early,generation:'YL AWD'}),{fallback:'0034'});
 assert.deepEqual(spec({...early,grade:'L 프리미엄 AWD'}),{fallback:'0034'});
 assert.deepEqual(spec({...early,generation:'Model Y 2세대'}),{fallback:'0034'});
 assert.equal(spec({model:'테슬라 모델3 RWD',year:2020}).variant,'highland');
 assert.equal(spec({make:'기아',generation:'레이 EV (2026-11 공식 가격표)',grade:'4인승 승용 에어'}).variant,'tam-car');
 assert.equal(spec({make:'기아',generation:'레이 EV',grade:'밴'}).variant,undefined);
 assert.equal(spec({make:'기아',generation:'스포티지 4세대'}).variant,undefined);
 assert.equal(spec({make:'벤츠',generation:'E클래스 W213',grade:'E300 쿠페'}).variant,undefined);
 assert.equal(spec({make:'포르쉐',generation:'Taycan',grade:'크로스 투리스모'}).variant,undefined);
 assert.deepEqual(spec({model:'수동 차량 12가3456'}),{fallback:'0005'});
 assert.deepEqual(spec({model:'벤츠 S클래스'}),{fallback:'0024'});
 assert.equal(spec({make:'BYD',group:'씰',generation:'SEAL'}).fallback,'0726');
 assert.equal(spec({make:'닛산',generation:'캐시카이 2세대'}).fallback,'0864');
});

test('model thumbnails require membership and agreement across all candidate bodies',async t=>{
 const db=new PGlite('memory://');
 t.after(()=>db.close());
 await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema snote_catalog_private;
  grant usage on schema snote_catalog_private to authenticated;
  create schema snote_taxonomy_private;
  create function snote_taxonomy_private.member(boolean) returns int language plpgsql as $m$
  begin
   if current_setting('test.member',true) is distinct from 'active' then raise insufficient_privilege; end if;
   return 1;
  end;$m$;
  create table snote_catalog_private.catalog_entries(
   dataset_version text, research_id text, payload jsonb, primary key(dataset_version,research_id));
  create table snote_catalog_private.active_dataset(dataset_version text,singleton boolean,activated_at timestamptz);
  insert into snote_catalog_private.active_dataset values ('v1',true,now());
 `);
 await db.exec(migration('20261228124114_vehicle_model_images.sql'));
 await db.exec(migration('20261228130703_vehicle_model_image_lookup.sql'));
 await db.exec(migration('20261228133903_model_image_legacy_lookup.sql'));
 const brand='테스트',generation='시험차 3세대';
 for(const [id,grade,detail,kind] of [['a','쿠페','일반','matched'],['b','쿠페','기타',null],['c','SUV','','conditional']]){
  await db.query("insert into snote_catalog_private.catalog_entries values ('v1',$1,$2::jsonb)",[id,JSON.stringify({
   manufacturer_value:brand,model_group_value:'시험차',model_value:generation,badge_value:grade,badge_detail_value:detail
  })]);
  if(!kind)continue;
  const header=Buffer.from('5249464600000000574542505650385800000000000000008f0100f90000'+Buffer.from(id).toString('hex'),'hex');
  const hash=require('node:crypto').createHash('sha256').update(header).digest('hex');
  await db.query("insert into snote_catalog_private.model_images values ($1,$2,$3,array['001'],$4,$5,'test')",[hash,id==='a'?'0005_test.webp':id+'.webp',brand,generation,kind]);
  await db.query('insert into snote_catalog_private.model_image_webp values ($1,$2)',[hash,header]);
  await db.query("insert into snote_catalog_private.model_image_entries values ('v1',$1,$2)",[id,hash]);
 }
 const query=async models=>(await db.query('select public.snote_vehicle_model_images($1) as results',[JSON.stringify(models)])).rows[0].results;
 const car={make:brand,generation,grade:'쿠페'},exact={...car,id:'a',version:'v1'};
 await db.exec('set role anon');
 await assert.rejects(query([exact]),{code:'42501'});
 await db.exec('set role authenticated');
 await assert.rejects(query([exact]),{code:'42501'});
 await db.exec("set test.member='active'");
 await assert.rejects(db.query('select * from snote_catalog_private.model_image_webp'),{code:'42501'});
 await assert.rejects(query(Array(17).fill(exact)),{code:'22023'});
 const data=await query([car,exact,{...car,subgrade:'일반'},{...exact,version:'v0'},
  {...exact,grade:'SUV'},{...car,grade:'SUV'},{...car,make:'다른회사'}]);
 assert.deepEqual(data.map(r=>r.idx),[1,2]);
 assert.equal(data[0].webp,data[1].webp);
 const {fallback,...legacy}=spec({...car,generation:'시험차(3세대)',subgrade:'일반',taxonomyCatalogRef:{researchId:'old'}});
 assert.deepEqual((await query([legacy,{...legacy,subgrade:''},{...legacy,generation:'시험차 2세대'},
  {...legacy,grade:'알수없음'},{...legacy,id:'invalid'}])).map(r=>r.idx),[0]);
 const refs=await query([{...legacy,fallback},{...legacy,generation:'시험차 2세대',family:'시험차',fallback},
  {fallback},{...car,grade:'SUV',fallback},{}]);
 assert.deepEqual(refs.map(r=>[r.idx,r.similar]),[[0,false],[1,true],[2,true],[3,true]]);
 assert(refs.every(r=>r.webp===data[0].webp));
 await db.exec("reset role; update snote_catalog_private.active_dataset set dataset_version='v2';set role authenticated");
 assert.deepEqual(await query([exact,car,{fallback}]),[]);
});
