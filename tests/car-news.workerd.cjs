'use strict';
// Run with the index.js from wrangler pages functions build --outdir.
// Node fetch accepts redirect: "error" but workerd rejects it before sending a request.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Miniflare, Response: WorkerResponse, convertV4MiniflareOptions } = require('miniflare');

const origin = 'https://s-note.example';
const bindings = {
  SUPABASE_URL: 'https://synthetic.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'synthetic-pub',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service'
};
const user = '11111111-1111-4111-8111-111111111111';
const company = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const article = 'https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092825';
const image = fs.readFileSync(require.resolve('../assets/news/inspection.webp'));
let reads = 0, metadataReads = 0, imageReads = 0;
async function outboundService(request) {
  const url = new URL(request.url);
  assert.equal(request.method, 'GET');
  if (url.href === 'https://www.molit.go.kr/dev/board/board_rss.jsp?rss_id=NEWS') {
    reads++;
    for (const key of ['authorization', 'apikey', 'cookie']) assert(!request.headers.has(key));
    const published = new Date(Date.now() - 10000).toUTCString();
    return new WorkerResponse('<rss version="2.0"><channel><item><title><![CDATA[자동차 안전 안내]]></title>' +
      '<link>' + article + '&amp;src=text</link><pubDate>' + published + '</pubDate></item></channel></rss>',
      { headers: { 'Content-Type': 'text/xml; charset=utf-8' } });
  }
  if (url.href === article || url.href === 'https://www.molit.go.kr/newsthum/95092825.jpg') {
    for (const key of ['authorization', 'apikey', 'cookie', 'referer']) assert(!request.headers.has(key));
    if (url.href === article) {
      metadataReads++;
      return new WorkerResponse('<head><meta property="og:image" content="https://www.molit.go.kr/newsthum/95092825.jpg"></head>',
        { headers: { 'Content-Type': 'text/html' } });
    }
    imageReads++;
    return new WorkerResponse(image, {headers:{'Content-Type':'image/webp'}});
  }
  assert.equal(url.origin, bindings.SUPABASE_URL);
  if (url.pathname === '/auth/v1/user') return WorkerResponse.json({id:user});
  if (url.pathname === '/rest/v1/zc_members') {
    return WorkerResponse.json([{user_id:user, company_id:company, role:'dealer', active:true}]);
  }
  assert(url.pathname.startsWith('/storage/v1/object/'));
  return WorkerResponse.json({statusCode:'404', error:'not_found', message:'Object not found'}, {status:400});
}

async function check() {
  const options = {
    modules:true, script:fs.readFileSync(process.argv[2], 'utf8'),
    compatibilityDate:'2026-10-19', compatibilityFlags:['nodejs_compat'],
    bindings, cf:false, serviceBindings:{ ASSETS:() => new WorkerResponse('asset') }, outboundService
  };
  const runtime = new Miniflare(typeof convertV4MiniflareOptions === 'function'
    ? {...convertV4MiniflareOptions(options), telemetry:{enabled:false}} : options);
  try {
    for (let i = 0; i < 2; i++) {
      const response = await runtime.dispatchFetch(origin + '/api/news.json', {
        headers: {Origin:origin, Authorization:'Bearer synthetic.user.token', Accept:'application/json'}
      });
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.deepEqual(data.items, []);
      assert.equal(data.headlines?.[0]?.publisher, '국토교통부');
      assert.equal(data.headlines[0].url, article);
    }
    assert.equal(reads, 1);
    assert.deepEqual([metadataReads,imageReads], [0,0]);
    const photo = origin + '/api/news-photo?molit=95092825';
    assert.equal((await runtime.dispatchFetch(photo,{ headers:{ 'Sec-Fetch-Site':'cross-site' } })).status, 403);
    assert.equal((await runtime.dispatchFetch(photo+'&extra=true')).status, 400);
    for (let i = 0; i < 2; i++) {
      const response = await runtime.dispatchFetch(photo, {headers:{Authorization:'Bearer synthetic.user.token'}});
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Content-Type'), 'image/webp');
      assert.equal(response.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), image);
    }
    assert.deepEqual([metadataReads,imageReads], [1,1]);
    console.log('PASS compiled Pages dashboard route with cached ministry RSS and separate article images');
  } finally {
    await runtime.dispose();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
