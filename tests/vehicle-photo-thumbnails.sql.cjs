'use strict';
// Local-only PGlite DB with the vehicle app's existing media/storage policies.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {createFixture, COMPANY, FOREIGN, OWNER, ADMIN, ACCOUNTANT, UPLOADER, OUTSIDER, INACTIVE} = require('./recycle-bin-db.cjs');
const migration = '20261229053117_vehicle_photo_thumbnails.sql';
const sql = (name, dir='migrations') => fs.readFileSync(path.join(__dirname, '../supabase', dir, name), 'utf8');

async function createThumbnailFixture() {
  const db = await createFixture();
  await db.exec(sql('20261106113557_scoped_recycle_bin.sql'));
  await db.exec(sql(migration));
  return db;
}

async function setActor(db, user) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
    [user || '', JSON.stringify(user ? {sub:user, role:'authenticated', is_anonymous:false} : {})]);
  if (user) await db.exec('set role authenticated');
}

module.exports = {createThumbnailFixture, setActor, COMPANY, FOREIGN, OWNER, ADMIN, ACCOUNTANT, UPLOADER, OUTSIDER, INACTIVE};

// Solid-color, synthetic WebP fixture bytes with each of the three canvas headers.
const lossless = 'UklGRiQAAABXRUJQVlA4TBgAAAAvj0E+EAcQEREQEiT+P28kov8Z//nP/ys=';
const opaque = 'UklGRuwAAABXRUJQVlA4IOAAAACwGACdASqQAfoAPpFIoU0lpCMiICgAsBIJaW7hd2EbQAnsA99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2ThQAD+/94IrxQAAAAAAAAAAAAAAA==';
const transparent = 'UklGRhoBAABXRUJQVlA4WAoAAAAQAAAAjwEA+QAAQUxQSBQAAAABBxARERASJP4/bySi/xn/+c//K1ZQOCDgAAAAsBgAnQEqkAH6AD6RSKFNJaQjIiAoALASCWlu4XdhG0AJ7APfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk4UAA/v/eCK8UAAAAAAAAAAAAAAA=';

async function run() {
  const db = await createThumbnailFixture();
  const query = (query, args=[]) => db.query(query, args);
  const one = async (queryText,args) => Object.values((await query(queryText, args)).rows[0])[0];
  const actor = user => setActor(db,user);
  const car = 'synthetic-car';
  function photo(id, group='photos', owner=OWNER) {
    return {company_id:COMPANY, owner_id:owner, id, car_id:car,
      file_path:[COMPANY,owner,car,id+'.png'].join('/'), original_name:id+'.png', mime_type:'image/png',
      file_size:810000, group_name:group, meta:{}};
  }
  const key = row => [row.company_id,row.owner_id,row.id,row.file_path];
  const save = (row,data=opaque) => one('select public.snote_vehicle_thumbnail_save($1,$2,$3,$4,$5)',[...key(row),data]);
  const read = row => one('select public.snote_vehicle_thumbnail_read($1,$2,$3,$4)', key(row));
  const ready = row => one('select thumbnail_ready from public.zc_media where company_id=$1 and owner_id=$2 and id=$3 and file_path=$4', key(row));
  const upload = row => query("insert into storage.objects(bucket_id,name) values('zc-vehicle-private',$1)",[row.file_path]);
  const media = (add, remove=[]) => one('select public.snote_recycle_media($1,$2,$3,$4,$5,1,0,$6)',
    [COMPANY,OWNER,car,JSON.stringify(remove.map(row=>({id:row.id, ownerId:row.owner_id, filePath:row.file_path}))),
      JSON.stringify(add),randomUUID()]);
  const first = photo('first'), next = photo('next'), third = photo('third');
  const documents = ['registration','inspection1','inspection2'].map(group => photo(group,group));
  try {
    await db.exec(`alter table auth.users add column deleted_at timestamptz;
      create function auth.jwt() returns jsonb language sql stable as
        $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
      grant execute on function auth.jwt() to authenticated;`);
    await db.exec(sql('20261107041621_vehicle_share_acceptance.sql'));
    await query("insert into public.zc_datasets(company_id,owner_id,dataset,payload,revision,updated_by) values($1,$2,'cars',$3,1,$2)",
      [COMPANY,OWNER,JSON.stringify([{id:car,status:'판매중',model:'Synthetic'}])]);
    await actor(OWNER);
    for (const row of [first, ...documents]) await upload(row);
    assert.equal(await save(first),false, 'Storage without a committed photo is insufficient');
    await media([first,...documents]);
    assert.equal(await read(first),null);
    assert.equal(await ready(first),false);
    for (const doc of documents) {
      assert.equal(await save(doc),false);
      assert.equal(await read(doc),null);
      assert.equal(await ready(doc),false);
    }
    const invalidSize = Buffer.from(opaque,'base64');
    invalidSize.writeUInt16LE(401,26);
    for (const bad of [null,'', 'x'.repeat(87385),'!'.repeat(100),Buffer.alloc(65537).toString('base64'),
      Buffer.alloc(1100).toString('base64'),invalidSize.toString('base64'),opaque.slice(0,-4)]) {
      assert.equal(await save(first,bad),false, 'reject invalid, oversized or incorrectly sized WebP');
      assert.equal(await ready(first),false);
    }
    assert.equal(await save(first),true);
    assert.equal(await ready(first),true);
    assert.equal(await save(first),true,'retry with the same bytes is idempotent');
    assert.equal(await save(first,transparent),false,'no overwrite of an existing thumbnail');
    assert.equal(await read(first),opaque);
    for (const mismatch of [{company_id:FOREIGN},{owner_id:ADMIN},{id:next.id},{file_path:next.file_path}]) {
      assert.equal(await read({...first,...mismatch}),null);
      assert.equal(await save({...first,...mismatch}),false);
    }
    assert.equal(await one('select count(*) from public.zc_media'),4);
    assert.equal(await one("select count(*) from storage.objects where bucket_id='zc-vehicle-private'"),4);
    assert.ok(!JSON.stringify((await query('select * from public.zc_media')).rows).includes('UklGR'));
    console.log('PASS private 400×250 WebP, idempotence, wrong keys, document exclusion, unchanged attachment counts');

    for (const user of [INACTIVE, OUTSIDER, ACCOUNTANT, ADMIN, UPLOADER]) {
      await actor(user);
      const canView = await one('select exists(select 1 from public.zc_media where company_id=$1 and owner_id=$2 and id=$3 and file_path=$4)',key(first));
      assert.equal(canView, [ADMIN,ACCOUNTANT].includes(user));
      assert.equal(await read(first),canView ? opaque : null);
      assert.equal(await save(first),false, 'only the uploader can write');
      await assert.rejects(query('delete from snote_private.vehicle_photo_thumbnails'),/permission denied/);
      await assert.rejects(query('update snote_private.vehicle_photo_thumbnails set webp=null'),/permission denied/);
    }
    await actor(null);
    await query(`insert into snote_private.vehicle_shares(company_id,owner_id,car_id,recipient_id,recipient_company_id,created_by)
      values ($1,$2,$3,$4,$1,$2)`,[COMPANY,OWNER,car,UPLOADER]);
    for (const state of ['pending','accepted','rejected']) {
      await actor(null);
      await query('update snote_private.vehicle_shares set state=$1 where recipient_id=$2',[state,UPLOADER]);
      await actor(UPLOADER);
      assert.equal(await read(first),state==='accepted'?opaque:null);
      assert.equal(await save(first),false);
    }
    await actor(null);
    await db.exec('set role anon');
    await assert.rejects(read(first),/permission denied/);
    await assert.rejects(save(first),/permission denied/);
    // Simulate a session / sharing policy tightening on either side of the original file.
    for (const table of ['storage.objects','public.zc_media']) {
      await actor(null);
      await db.exec('create policy test_hidden_original on '+table+' as restrictive for select to authenticated using(false)');
      await actor(OWNER);
      assert.equal(await read(first),null);
      assert.equal(await save(first),false);
      await actor(null);
      await db.exec('drop policy test_hidden_original on '+table);
    }
    console.log('PASS uploader scope, anonymous/inactive/foreign access, vehicle share consent, original media and Storage policies');

    await actor(OWNER);
    await upload(next);
    const receipt = await media([next],[first]);
    assert.equal(await read(first),null);
    assert.equal(await save(first),false,'late upload cannot recreate deleted derivative');
    assert.equal(await ready(next),false);
    await actor(null);
    await query("update public.zc_members set role='accountant' where user_id=$1",[OWNER]);
    await actor(OWNER);
    assert.equal(await save(next),false,'a former dealer cannot create a new thumbnail as accountant');
    await actor(null);
    await query("update public.zc_members set role='dealer' where user_id=$1",[OWNER]);
    await actor(OWNER);
    assert.equal(await save(next,transparent),true);
    assert.equal(await read(next),transparent);
    await actor(null);
    assert.equal(await one('select count(*) from snote_private.vehicle_photo_thumbnails'),1);
    assert.equal(await one("select count(*) from storage.objects where name=$1",[first.file_path]),1);
    assert.equal(await one("select snapshot#>>'{media,thumbnail_ready}' from snote_private.recycle_bin where id=$1", [receipt.ids[0]]),'true');
    await actor(OWNER);
    await one('select public.snote_recycle_restore($1,$2)',[COMPANY,receipt.ids[0]]);
    assert.equal(await read(first),null);
    assert.equal(await ready(first),false);
    assert.equal(await save(first,lossless),true);
    assert.equal(await read(first),lossless);

    await actor(null);
    await upload(third);
    await query('insert into public.zc_media select (jsonb_populate_record(null::public.zc_media,$1)).*',
      [JSON.stringify({...third,created_at:new Date().toISOString()})]);
    assert.equal(await ready(third),false, 'pre-migration snapshot can still be inserted');
    await actor(OWNER);
    assert.equal(await save(third),true);
    await actor(null);
    await query('update public.zc_media set file_path=file_path||$1 where id=$2',['.moved',third.id]);
    assert.equal(await one('select thumbnail_ready from public.zc_media where id=$1',[third.id]),false);
    await query('update public.zc_media set file_path=$1 where id=$2',[third.file_path,third.id]);
    await actor(OWNER);
    assert.equal(await read(third),null,'a path reused later must not expose its previous image');
    assert.equal(await one('select count(*) from snote_private.vehicle_photo_thumbnails where id=$1',[third.id]),0);
    assert.equal(await save(third,lossless),true);
    assert.equal(await read(third),lossless);
    await actor(null);
    console.log('PASS real recycle RPC, replacement, late completion, cascaded cleanup, old and new restore snapshots, path change');

    const before = await one('select count(*) from public.zc_media');
    await db.exec(sql(migration,'rollbacks'));
    assert.equal(await one('select count(*) from public.zc_media'),before);
    assert.equal(await one("select to_regclass('snote_private.vehicle_photo_thumbnails')"),null);
    await db.exec(sql(migration));
    assert.equal(await one('select count(*) from public.zc_media where thumbnail_ready'),0);
    console.log('PASS rollback and reinstall keep original records');
  } finally {
    await db.close();
  }
}

if (require.main===module) run().catch(error=>{console.error(error.stack,error.where,error.detail);process.exitCode=1;});
