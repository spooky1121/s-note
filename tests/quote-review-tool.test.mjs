import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {openSync,closeSync,mkdtempSync,mkdirSync,readFileSync,writeFileSync,readdirSync,rmSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('현행 고시 및 별표 재검토 도구는 실패 시 이전 영수증을 보존한다',t=>{
  const root=mkdtempSync(join(tmpdir(),'quote-review-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const file=name=>join(root,name);
  const put=(name,data)=>writeFileSync(file(name),data);
  mkdirSync(file('assets/quote-rules'),{recursive:true});
  mkdirSync(file('scripts'));
  const csvPath='assets/quote-rules/environmental_vehicle_registry.csv';
  const catalogPath='assets/quote-ev-catalog.json';
  const output='assets/quote-rules/ev-renewal.json';
  const hash=x=>createHash('sha256').update(x).digest('hex');
  const rows=Array.from({length:883},(_,i)=>({make:'합성',model:'차,명',row:i+2,from:'2026-01-01',until:null}));
  const csv='\uFEFFsource_sheet_id,technology,maker,model,a,b,c,d,e,f,g,h,from,until,source_rows\r\n'+
    '2,BEV,합성,"차,명 ",,,,,,,,,2026-01-01,,'+rows.map(row=>row.row).join(';')+'\r\n';
  const workbook='synthetic workbook',officialSha256=hash(workbook),ecoVersion=hash(csv);
  // Only the private temporary copy trusts these synthetic byte digests.
  const cli='scripts/renew-quote-ev-review.mjs';
  const code=readFileSync(new URL('../'+cli,import.meta.url),'utf8');
  put(cli,code.replace('c43593a5ba28eb787181686a9bdbbcda2f80277a5df463d77ac0fdad9ef7e58d',officialSha256)
    .replace('ec215e99a11564f4a2b9ef12d80d1548a623fa2bbdb44dc804aba9975b53065b',ecoVersion));
  const source='https://www.law.go.kr/LSW/admRulInfoR.do?admRulSeq=2100000289946';
  const notice='2026-160',effectiveFrom='2026-12-18',verifiedThrough='2027-01-01';
  const catalog={notice,effectiveFrom,verifiedThrough,reviewed:true,powertrain:'BEV',sha256:officialSha256,rows,
    sheet:'별표 5의 제2호(전기자동차)',source:'https://www.motir.go.kr/kor/article/ATCL0c554f816/65136/view'};
  const list={notice,effectiveFrom,verifiedThrough,officialSha256,ecoVersion,source};
  function prepare(){
    put('annex.xlsx',workbook);
    put(csvPath,csv);
    put(catalogPath,JSON.stringify(catalog));
    put('assets/quote-rules/manifest.mjs','export default '+JSON.stringify({eco:ecoVersion}));
    put('assets/quote-ev-tax.mjs','export const EV_QUOTE_LIST='+JSON.stringify(list));
  }
  const html='<h2>환경친화적 자동차의 요건 등에 관한 규정</h2>[시행 2026. 12. 18.] [산업통상부고시 제2026-160호, 2026. 12. 18., 일부개정] 별표 5 전기자동차';
  const args=['--xlsx','annex.xlsx','--confirm-current-notice-and-annex'];
  const checkedAt='2027-01-02T15:01:00.000Z';
  function run({shell=null,cliArgs=args,document=html,current=source,status=200,age=0,offline=false}={}){
    const responses={shell,document,current,status,age,offline,source,checkedAt};
    put('offline.mjs','const cfg='+JSON.stringify(responses)+';\n'+
      'Date.now=()=>Date.parse(cfg.checkedAt);\n'+
      'globalThis.fetch=async(url,opt)=>{\n'+
      ' if(cfg.offline || url.origin!=="https://www.law.go.kr" || opt.redirect!=="manual")throw Error("offline");\n'+
      ' const h={date:new Date(Date.now()-cfg.age).toUTCString(),"content-type":"text/html"};\n'+
      ' if(decodeURI(url.pathname).startsWith("/행정규칙/"))return cfg.shell!==null?new Response(cfg.shell,{headers:h}):new Response(null,{status:302,headers:{...h,location:cfg.current}});\n'+
      ' if(url.href!==cfg.source)throw Error("unexpected URL");\n'+
      ' return new Response(cfg.document,{status:cfg.status,headers:h});};\n');
    const log=file('stderr.log'),fd=openSync(log,'w');
    try{
      const res=spawnSync(process.execPath,['--import','./offline.mjs',cli,...cliArgs],
        {cwd:root,stdio:['ignore','ignore',fd],timeout:10000});
      assert.ifError(res.error);
      return {status:res.status,stderr:readFileSync(log,'utf8')};
    }finally{closeSync(fd);}
  }
  prepare();
  assert.equal(run({cliArgs:['2027-12-31']}).status,1);
  assert.equal(run({cliArgs:args.slice(0,2)}).status,1);
  assert.equal(run({offline:true}).status,1);
  assert.equal(existsSync(file(output)),false);
  const ok=run();
  assert.equal(ok.status,0,ok.stderr);
  const good=readFileSync(file(output),'utf8');
  assert.deepEqual(JSON.parse(good),{schema:1,notice,effectiveFrom,source,officialSha256,ecoVersion,checkedAt,
    verifiedThrough:'2027-01-03',reviewed:true});
  // Real title shortcuts can show desktop, mobile and print headers while
  // the actual rule (including Annex 5) is loaded separately.
  const keys={admRulSeq:'2100000289946',frm_admRulSeq:'2100000289946',admRulId:'41919',
    prmlNo:'2026-160',prmlYd:'20261218',efYd:'20261218'};
  const shell=Object.entries(keys).map(([id,value])=>
    '<input type="hidden" name="'+id.replace(/^frm_/,'')+'" id="'+id+'" value="'+value+'" />'
  ).join('')+html.slice(0,html.indexOf(' 별표')).repeat(3);
  assert.equal(run({shell}).status,0);
  for(const [id,value] of Object.entries(keys)){
    const marker='id="'+id+'" value="'+value+'"';
    assert.equal(run({shell:shell.replace(marker,marker.replace(value,'0'))}).status,1,id);
  }
  for(const bad of [
    '<!--'+shell+'-->','<script>'+shell+'</script>',
    shell+shell.split('/>')[0]+'/>',shell.replace('2026. 12. 18.','2027. 1. 1.'),
    shell.replace('일부개정','전부개정'),shell+html,shell.replace('frm_admRulSeq','other')
  ])assert.equal(run({shell:bad}).status,1);
  assert.equal(run({shell,document:html.replace('별표 5','별표 4')}).status,1);
  assert.equal(readFileSync(file(output),'utf8'),good);
  for(const [name,mutate,options] of [
    ['원본 바이트',()=>put('annex.xlsx','changed')],
    ['CSV 바이트',()=>put(csvPath,csv+'\n')],
    ['제원표 버전',()=>put('assets/quote-rules/manifest.mjs','export default {eco:"changed"}')],
    ['앱 버전',()=>put('assets/quote-ev-tax.mjs','export const EV_QUOTE_LIST='+JSON.stringify({...list,ecoVersion:'wrong'}))],
    ['차명 불일치',()=>put(catalogPath,JSON.stringify(catalog).replace('차,명','변경'))],
    ['첨부 불일치',()=>put(catalogPath,JSON.stringify({...catalog,sheet:'기타'}))],
    ['다운로드 실패',null,{offline:true}],['서버 오류',null,{status:503}],
    ['날짜 경계',null,{age:120000}],['제목',null,{document:html.replace('요건','기준')}],
    ['고시 번호',null,{document:html.replace('2026-160','2027-101')}],
    ['시행일',null,{document:html.replace('18.','19.')}],
    ['첨부 언급 누락',null,{document:html.replace('별표 5','별표 4')}],
    ['다른 별표',null,{document:html.replace('별표 5','별표 50')}],
    ['날짜 인수 추가',null,{cliArgs:[...args,'--date','2027-12-31']}],
    ['상충하는 본문',null,{document:html+html.replace('2026-160','2027-001')}],
    ['새 고시',null,{current:source.replace('9946','9999')}],
    ['외부 주소',null,{current:source.replace('law.go.kr','law.go.kr.example')}]
  ]){
    prepare();
    mutate?.();
    const failed=run(options);
    assert.equal(failed.status,1,name);
    assert.match(failed.stderr,/검토 중단/,name);
    assert.equal(readFileSync(file(output),'utf8'),good,name);
    assert.equal(readdirSync(file('assets/quote-rules')).some(n=>n.endsWith('.tmp')),false);
  }
});
