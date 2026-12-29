'use strict';
// Real registration handlers and image codecs. All media and network responses
// live in this fixture, including the authenticated media commit.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('./encar/node_modules/playwright');
const {fixture, setBrowser, finish, TOKEN} = require('./encar/browser-smoke.cjs');

async function interceptMedia({context, page}) {
  await context.route('https://synthetic.supabase.co/rest/v1/rpc/snote_recycle_media', async route => {
    const request = route.request(), headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, apikey, content-type, cache-control, pragma',
      'access-control-allow-methods': 'POST, OPTIONS'
    };
    if (request.method() === 'OPTIONS') return route.fulfill({status:204, headers});
    assert.equal(request.method(), 'POST');
    assert.equal(request.headers().authorization, 'Bearer ' + TOKEN);
    const receipt = await page.evaluate(args => __upload.commit(args), request.postDataJSON());
    return route.fulfill({headers, contentType:'application/json', body:JSON.stringify(receipt)});
  });

  await page.evaluate(async () => {
    await dbReady;
    const S = __encarFixtureState, carId = activeCarId;
    const from = S.client.from.bind(S.client), rpc = S.client.rpc.bind(S.client);
    const t = window.__upload = {rows:[], originals:new Map(), saves:[], removed:[], failed:false};
    S.client.storage = {from: () => ({
      async upload(path, file) {
        t.originals.set(path, file);
        return {data:{path}, error:null};
      },
      async download(path) { return {data:t.originals.get(path), error:null}; },
      async remove(paths) { t.removed.push(...paths); return {data:[], error:null}; }
    })};
    S.client.from = table => {
      if (table !== 'zc_media') return from(table);
      const filters = {}, query = {
        select(){return query;}, range(){return query;}, order(){return query;}, limit(){return query;},
        eq(key, value){ filters[key] = value; return query; },
        then(resolve, reject){
          const rows = t.rows.filter(row => Object.entries(filters).every(([k,v]) => row[k] === v));
          return Promise.resolve({data:structuredClone(rows), count:rows.length, error:null}).then(resolve, reject);
        }
      };
      return query;
    };
    t.commit = args => {
      if (args.p_company !== S.company.id || args.p_owner !== S.user.id || args.p_car_id !== carId) throw Error('Wrong commit scope');
      for (const row of args.p_records) {
        if (!t.originals.has(row.file_path)) throw Error('Missing original at commit');
        t.rows.push({...row, created_at:new Date().toISOString()});
      }
      return {
        ok:true, kind:'media', ownerId:S.user.id, carId,
        cars:{payload:structuredClone(__encarFixtureCars), revision:__encarFixtureRevision},
        covers:{payload:{}, revision:args.p_expected_covers}, customerChanged:false, mediaChanged:true
      };
    };
    S.client.rpc = async (name, args) => {
      if (name !== 'snote_vehicle_thumbnail_save') return rpc(name, args);
      const row = t.rows.find(item => item.id === args.p_id);
      t.saves.push({
        scoped:!!row && row.company_id === args.p_company && row.owner_id === args.p_owner &&
          row.file_path === args.p_path && row.group_name === 'photos',
        filename:row?.original_name, data:args.p_webp, failed:t.failed
      });
      if (t.failed) return {data:null, error:{code:'42501', message:'Synthetic thumbnail write denied'}};
      return {data:true, error:null};
    };

    // Distinct center colors identify swapped thumbnails in a multi-photo upload.
    t.picture = async (name, width, height, color, type) => {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#eee'; ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < 10000; i++) {
        ctx.fillStyle = 'hsl(' + i % 360 + ' 55% 60%)';
        ctx.fillRect(i * 29 % width, i * 47 % height, 18, 7);
      }
      ctx.fillStyle = color; ctx.fillRect(width / 4, height / 4, width / 2, height / 2);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, type, 0.92));
      return new File([blob], name, {type});
    };
    t.send = files => handleMediaFiles({target:{files, value:''}}, 'photos');
  });
}

async function check(width) {
  const f = await fixture(width, null, {lookupUnavailable:true}), p = f.page;
  await interceptMedia(f);
  await p.evaluate(async () => {
    const t = __upload;
    t.files = [
      await t.picture('wide.jpg', 2400, 1600, '#ec2810', 'image/jpeg'),
      await t.picture('tall.png', 1000, 1800, '#1030ec', 'image/png')
    ];
    await t.send(t.files);
  });
  await p.waitForFunction(() => __upload.saves.length >= 2);
  const samples = await p.evaluate(async () => {
    const t = __upload;
    return Promise.all(t.saves.map(async save => {
      const bytes = Uint8Array.from(atob(save.data), c => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], {type:'image/webp'}));
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
      const [red,,blue] = ctx.getImageData(0, 0, 1, 1).data;
      const row = t.rows.find(item => item.original_name === save.filename);
      const sample = {
        scoped:save.scoped, name:save.filename, header:atob(save.data).slice(8,12), red, blue,
        width:bitmap.width, height:bitmap.height, original:row.file_size, thumbnail:bytes.length,
        unchanged:t.originals.get(row.file_path) === t.files.find(file => file.name === save.filename)
      };
      bitmap.close();
      return sample;
    }));
  });
  assert.deepEqual(samples.map(s => s.name).sort(), ['tall.png', 'wide.jpg']);
  for (const sample of samples) {
    assert.equal(sample.scoped, true, 'Thumbnail save must follow the matching private media commit');
    assert.equal(sample.unchanged, true, 'Original uploaded File must be preserved');
    assert.deepEqual([sample.header, sample.width, sample.height], ['WEBP', 400, 250]);
    assert.ok(sample.thumbnail < sample.original && sample.thumbnail <= 65536);
    assert.ok(sample.name === 'wide.jpg' ? sample.red > 180 && sample.blue < 80 : sample.blue > 180 && sample.red < 80);
  }
  console.log('PASS', width, 'multi-photo upload, WebP decode, scope, color and original integrity', samples);

  await p.evaluate(async () => {
    const t = __upload;
    t.failed = true;
    await t.send([await t.picture('denied.webp', 1600, 1000, '#208028', 'image/webp')]);
  });
  await p.waitForFunction(() => __upload.saves.some(save => save.failed));
  const afterFailure = await p.evaluate(async () => {
    const t = __upload;
    const beforeDocs = carPhotos(activeCarId).map(row => row.filename).sort();
    // Directly use the same cloud write path to avoid launching registration OCR.
    await updateDB(['registration','inspection1','inspection2'].map(group => ({
      id:'test-' + group, carId:activeCarId, group, filename:group + '.jpg', blob:t.files[0]
    })));
    return {
      beforeDocs, removed:t.removed, uploads:t.originals.size, writes:t.saves.length,
      failed:t.saves.filter(s => s.failed).map(s => s.filename),
      groups:t.rows.map(r => r.group_name).sort()
    };
  });
  assert.deepEqual(afterFailure, {
    beforeDocs:['denied.webp','tall.png','wide.jpg'], removed:[], uploads:6, writes:3,
    failed:['denied.webp'], groups:['inspection1','inspection2','photos','photos','photos','registration']
  });
  await finish(f);
  console.log('PASS', width, 'failed thumbnail write preserves original, registration and inspections excluded');
}

(async () => {
  const executablePath = process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  const browser = await chromium.launch({headless:true, executablePath, args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  setBrowser(browser);
  try {
    for (const width of [1440, 390]) await check(width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
