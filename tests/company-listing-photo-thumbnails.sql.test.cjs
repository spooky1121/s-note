'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createThumbnailFixture, COMPANY, OWNER, PEER, ADMIN, ACCOUNTANT, OUTSIDER, SESSION, CAR}
  = require('./company-listing-thumbnail.sql.test.cjs');
const migration = '20261229053125_company_listing_photo_thumbnails.sql';
const sql = (file,dir='migrations') => fs.readFileSync(path.join(__dirname,'../supabase',dir,file),'utf8');
const webp = 'UklGRiQAAABXRUJQVlA4TBgAAAAvj0E+EAcQEREQEiT+P28kov8Z//nP/ys=';

test('private company listing WebP uses the live authorized cover and keeps document APIs unchanged',async()=>{
  const h=await createThumbnailFixture(),{db}=h;
  async function thumbnail({actor=PEER,session=SESSION(actor),owner=OWNER,role='service_role'}={}) {
    await h.actor(null,{role,claims:{role}});
    const {rows}=await db.query('select public.snote_company_listing_photo_thumbnail($1,$2,$3,$4,$5) as value',
      [actor,session,COMPANY,owner,CAR]);
    return rows[0].value;
  }
  async function save(row) {
    await h.actor(row.uploader);
    const {rows}=await db.query('select public.snote_vehicle_thumbnail_save($1,$2,$3,$4,$5) as value',
      [COMPANY,row.uploader,row.id,row.path,webp]);
    return rows[0].value;
  }
  const denied=fn=>assert.rejects(fn,e=>e.code==='42501');
  try {
    await h.clear();
    const first=await h.media({id:'a-old'}),cover=await h.media({id:'b-cover',uploader:ADMIN});
    const doc=await h.media({id:'registration',group:'registration'});
    await h.cover(cover.id);
    await db.exec('reset role');
    await db.exec(sql('20261229053117_vehicle_photo_thumbnails.sql'));
    const protection=await h.protection();
    await db.exec(sql(migration));
    assert.deepEqual(await h.protection(),protection);
    const original=await h.pointer({actor:PEER});
    assert.equal(original.photo.mediaOwnerId,ADMIN);
    assert.deepEqual(await thumbnail(),{pointer:original,webp:null});
    assert.equal(await save(doc),false);
    assert.equal(await save(cover),true);
    const before=await h.snapshot();
    for (const actor of [OWNER,PEER,ADMIN,ACCOUNTANT]) {
      assert.deepEqual(await thumbnail({actor}),{pointer:original,webp});
    }
    assert.deepEqual(await h.pointer({actor:PEER}),original);
    const document=await h.documentPointer({actor:PEER});
    assert.equal(document.photo.mediaId,doc.id);
    assert.equal(Object.hasOwn(document,'webp'),false);
    assert.deepEqual(await h.snapshot(),before);
    for(const role of ['anon','authenticated'])await denied(()=>thumbnail({role}));
    await denied(()=>thumbnail({actor:OUTSIDER}));
    await denied(()=>thumbnail({session:SESSION(OWNER)}));
    await h.raw('update public.zc_members set active=false where user_id=$1',[PEER]);
    await denied(()=>thumbnail());
    await h.raw('update public.zc_members set active=true where user_id=$1',[PEER]);
    await h.cover(first.id);
    assert.equal((await thumbnail()).webp,null,'a different cover cannot inherit the previous thumbnail');
    await h.cover(cover.id);
    await h.raw('delete from storage.objects where name=$1',[cover.path]);
    assert.equal((await thumbnail()).webp,null,'the original still has to exist');
    await h.put(OWNER,[{id:CAR,status:'판매완료'}]);
    const hidden=await thumbnail();
    assert.equal(hidden.pointer.photo,null);
    assert.equal(hidden.webp,null);
    const finalState=await h.snapshot();
    await db.exec('reset role');
    await db.exec(sql(migration,'rollbacks'));
    assert.deepEqual(await h.snapshot(),finalState);
    assert.deepEqual(await h.protection(),protection);
    await assert.rejects(()=>thumbnail(),e=>e.code==='42883');
    assert.equal((await h.pointer({actor:PEER})).photo,null);
  } finally {
    await db.close();
  }
});
