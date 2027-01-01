import assert from 'node:assert/strict';
import test from 'node:test';

const NOW = Date.UTC(2027, 0, 8, 11);
const article = 'https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=';
const link = n => article + (95092824 + n);
function item(n, {
  title = '중고차 소식 ' + n, url = link(n) + '&amp;src=text&amp;kw=000004',
  date = new Date(NOW - n * 60000 + 9*3600000).toUTCString().replace(' GMT',' +0900')
} = {}) {
  return '<item><category><![CDATA[보도자료]]></category><title><![CDATA[' + title +
    ']]></title><link>' + url + '</link>' +
    '<description><![CDATA[<iframe src="https://example.org/"></iframe>]]></description>' +
    '<pubDate>' + date + '</pubDate></item>';
}
const feed = (...items) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<rss xmlns:media="http://search.yahoo.com/mrss/" version="2.0"><channel><title>자동차</title>' +
  items.join('') + '</channel></rss>';
const rss = (body, headers = {}) => new Response(body, {
  headers: {'Content-Type':'application/rss+xml; charset=UTF-8', ...headers}
});
let serial = 0;
async function setup(t, reply) {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:NOW});
  const requests = t.mock.method(globalThis, 'fetch', reply);
  const {automotiveHeadlines} = await import('../functions/_shared/automotive-headlines.mjs?case=' + serial++);
  return {read:automotiveHeadlines, requests:requests.mock};
}

test('only the fixed ministry RSS is requested, never an iframe or article', async t => {
  const {read, requests} = await setup(t, () => rss(feed(
    item(1, {title:'전기차 &amp; &#xC911;고차'}),
    item(2, {title:'자동차 안전 안내'}).replaceAll('link>', 'guid>')
  )));
  const rows = await read({company:'private',headers:{Authorization:'secret'}});
  assert.equal(requests.callCount(),1);
  const [input, init] = requests.calls[0].arguments;
  assert.equal(input,'https://www.molit.go.kr/dev/board/board_rss.jsp?rss_id=NEWS');
  assert.equal(init.method,'GET');
  assert.equal(init.redirect,'manual');
  assert.equal(init.credentials,'omit');
  assert.deepEqual([...new Headers(init.headers).keys()],['accept']);
  assert.equal(init.body,undefined);
  assert.deepEqual(rows[0],{title:'전기차 & 중고차',publisher:'국토교통부',
    url:article+'95092825',publishedAt:new Date(NOW-60000).toISOString()});
  assert.equal(rows[1].title,'자동차 안전 안내');
});

test('the ministry RSS clock and its dc:date fallback both use Korea time', async t=>{
  const xml=feed(
    item(1,{title:'[참고] 커넥티드자동차 안전 안내',date:'Wed, 30 Dec 2026 13:57:33 +0900'}),
    item(2,{title:'리콜 안내'}).replace(/<pubDate>.*?<\/pubDate>/,'<dc:date>2026-12-30 13:56:33</dc:date>')
      .replace(/<\/?link>/g,'\n')
  );
  const {read}=await setup(t,()=>rss(xml,{'Content-Type':'text/html;charset=UTF-8'}));
  assert.deepEqual((await read()).map(x=>[x.url,x.publishedAt]),[
    [link(1),'2026-12-30T04:57:33.000Z'],[link(2),'2026-12-30T04:56:33.000Z']
  ]);
});

test('legacy EUC-KR feeds retain Korean headlines', async t=>{
  const xml=feed(item(1,{title:'TITLE'})).replace('UTF-8','EUC-KR').replace('보도자료','NEWS').replace('자동차','vehicle');
  const [prefix,suffix]=xml.split('TITLE');
  const bytes=Buffer.concat([Buffer.from(prefix),Buffer.from('c0dab5bfc2f720b8aec4dd','hex'),Buffer.from(suffix)]);
  const {read}=await setup(t,()=>rss(bytes));
  assert.equal((await read())[0].title,'자동차 리콜');
});

test('only fresh, relevant, distinct news survives, newest first and capped at five', async t => {
  const {read} = await setup(t, () => rss(feed(
    item(7),item(3),item(2,{title:'중고차  소식 1'}),item(1),
    item(4,{url:link(3)}),item(5),item(6),item(8),
    item(0,{title:'오늘의 날씨'}),item(-1),
    item(0,{title:'전기차 시세',date:'Fri, 29 Feb 2027 10:00:00 GMT'}),
    item(0,{title:'중고차 시세',date:'not a date'})
  )));
  assert.deepEqual((await read()).map(x=>x.title),[1,3,5,6,7].map(n=>'중고차 소식 '+n));
});

test('ignore unsafe URLs, markup, bidi, stale reports and missing metadata', async t => {
  const invalid = [
    'javascript:alert(1)',link(1).replace('https:','http:'),link(2).replace('.kr/','.kr.example/'),
    link(3).replace('www.','user@www.'),link(4)+'#test',link(5)+'&url=foo',
    link(6)+'/anything',link(7)+'%2fexample',link(8)+'\\example',link(9).replace('USR/',''),
    article+'1234',article+'1234567a'
  ];
  const {read} = await setup(t,()=>rss(feed(
    ...invalid.map((url,i)=>item(i,{url})),
    item(21,{title:'자동차 &lt;img onerror=alert(1)&gt;'}),item(22,{title:'자동차 &#x202E;신문'}),
    item(23,{title:'전기차'+'가'.repeat(180)}),item(24,{title:''}),
    item(25,{title:'자동차<script>test</script>'}),item(31*24*60),
    item(27).replace(/<title>.*?<\/title>/,'').replace('<description>','<description><title>중고차</title>')
  )));
  assert.deepEqual(await read(),[]);
});

test('provider, XML and byte-limit failures stay empty, with a short retry window',async t=>{
  const xml = feed(item(1));
  const responses = [
    ()=>new Response(null,{status:302}),()=>new Response(null,{status:503}),
    ()=>rss(xml,{'Content-Type':'image/gif'}),()=>rss('not xml'),()=>rss(xml.slice(0,-6)),
    ()=>rss(xml.replace('<channel>','<channel><!DOCTYPE rss>')),
    ()=>rss(xml,{'Content-Length':'1048577'}),()=>rss(xml.replace('<channel>','<channel>'+'x'.repeat(1048577))),
    ()=>rss(new Uint8Array([0xff,0xfe])),()=>{throw Error('offline');},()=>rss(xml)
  ];
  const {read,requests}=await setup(t,()=>responses.shift()());
  while(responses.length>1) {
    const count=requests.callCount();
    assert.deepEqual(await read(),[]);
    assert.deepEqual(await read(),[]);
    assert.equal(requests.callCount(),count+1);
    t.mock.timers.tick(30000);
  }
  assert.equal((await read()).length,1);
});

test('concurrent reads share one call and later readers get isolated, expiring copies', async t=>{
  const {read,requests}=await setup(t,()=>rss(feed(item(1))));
  const [a,b]=await Promise.all([read(),read()]);
  a[0].title='changed';
  assert.equal(b[0].title,'중고차 소식 1');
  t.mock.timers.tick(599999);
  assert.equal((await read())[0].title,b[0].title);
  assert.equal(requests.callCount(),1);
  t.mock.timers.tick(1);
  await read();
  assert.equal(requests.callCount(),2);
});

test('a stalled fetch is aborted after 3500 ms and does not hold other readers', async t=>{
  const {read,requests}=await setup(t,()=>new Promise(()=>{}));
  const result=Promise.all([read(),read()]);
  const {signal}=requests.calls[0].arguments[1];
  t.mock.timers.tick(3499);
  assert.equal(signal.aborted,false);
  t.mock.timers.tick(1);
  assert.equal(signal.aborted,true);
  assert.deepEqual(await result,[[],[]]);
});

test('a stalled RSS body is cancelled even after headers arrive', async t=>{
  let cancelled=false;
  const {read}=await setup(t,()=>rss(new ReadableStream({cancel(){cancelled=true;}})));
  const result=read();
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(3500);
  assert.deepEqual(await result,[]);
  assert.equal(cancelled,true);
});

test('Korean midnight invalidates the ministry cache even before its normal expiry',async t=>{
  const {read,requests}=await setup(t,()=>rss(feed(...Array.from({length:9},(_,i)=>item(i+1)))));
  t.mock.timers.tick(4*3600000-500);
  const before=await read();
  t.mock.timers.tick(1000);
  const after=await read();
  assert.equal(requests.callCount(),2);
  assert.deepEqual(before.slice(0,2),after.slice(0,2));
  assert.notDeepEqual(before,after);
  assert.equal(after.length,5);
});
