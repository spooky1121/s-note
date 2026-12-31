'use strict';
// This test connects ONLY to a standalone embedded PostgreSQL database.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {seed,manifest}=require('../scripts/load-vehicle-prices-2027.cjs');
const lookup=require('../assets/vehicle-price-lookup.js');
const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261231130000_vehicle_price_2027.sql'),'utf8');
async function database(){
  const db=new PGlite(process.env.SNOTE_FIXTURE_DB || 'memory://');
  if(!(await db.query("select to_regclass('snote_valuation_private.prices') as id")).rows[0].id){
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create schema snote_taxonomy_private;
      create function auth.uid() returns uuid language sql as
      $$ select case when current_setting('fixture.session',true)='active' then '11111111-1111-4111-8111-111111111111'::uuid end $$;
      create function snote_taxonomy_private.member(w boolean) returns integer language plpgsql as $$
      begin if current_setting('fixture.actor',true) not in ('admin','dealer') then raise insufficient_privilege; end if; return 1; end $$;`);
    await db.exec(sql);
    for(const cmd of seed())await db.exec(cmd);
  }
  return db;
}
const read=db=>async q=>(await db.query('select public.snote_vehicle_price_lookup($1) as result',[JSON.stringify(q)])).rows[0].result;
const tesla={year:2027,origin:'imported',category:'passenger',make:'TESLA',name:'Model Y Long Range',format:'3',fuel:'전기'};
async function check(db){
  const counts=(await db.query(`select count(*)::int as rows,count(distinct sheet)::int as sheets,
    count(*) filter(where item->>'kind'='modification')::int as mods from snote_valuation_private.prices`)).rows[0];
  assert.deepEqual(counts,{rows:108126,sheets:43,mods:540});
  const stats=(await db.query(`select count(*)::int as groups, sum(cardinality(array_remove(private_won,null))+cardinality(array_remove(business_won,null)))::int as valuations from snote_valuation_private.standards`)).rows[0];
  console.log('DB',counts,stats);
  const search=q=>lookup.search({...tesla,...q},read(db));
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    await assert.rejects(db.query('select * from snote_valuation_private.prices limit 1'),{code:'42501'});
    await assert.rejects(search({}),{code:'42501'});
    await db.exec('reset role');
  }
  await db.exec("set role authenticated; set fixture.session='none'; set fixture.actor='dealer'");
  await assert.rejects(search({}),{code:'42501'});
  await db.exec("set fixture.session='active'; set fixture.actor='accountant'");
  await assert.rejects(search({}),{code:'42501'});
  await db.exec("set fixture.actor='dealer'");
  const {match,candidates,total}=await search({});
  assert.equal(match.priceWon,68000000);assert.equal(match.standards.private[3],34000000);
  assert.equal((await search({name:'Model Y RWD'})).match.priceWon,53030000);
  assert.equal((await search({name:''})).match,null);
  assert.equal((await search({fuel:'경유'})).match,null);
  assert.equal((await search({make:'테슬라'})).match,null);
  assert.equal((await search({year:2026})).total,0);
  assert.equal((await search({format:'',name:'%%'})).total,0);
  assert.ok((await search({format:'',name:'Model Y'})).total>1);
  assert.equal((await search({format:'',name:'',model:'Model Y'})).match,null);
  assert.ok(candidates.every(r=>r.kind==='format' && r.format==='3'));
  assert.equal(manifest.source.sha256,lookup.source.sha256);
  await db.exec("set fixture.actor='admin'");
  assert.equal((await search({})).match.row,495);
  await assert.rejects(read(db)({year:2026,formatKey:'3'}),{code:'22023'});
  console.log('PASS: access, dates, search, duplicate format',total,'candidates, #495 and #497');
}
module.exports={database,read,tesla};
if(require.main===module)database().then(async db=>{try{await check(db);}finally{await db.close();}}).catch(e=>{console.error(e.message,e.stack?.slice(0,500));process.exitCode=1;});
