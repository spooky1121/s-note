// Local authenticated Cloud preview only. The portal supplies access control.
// No production app, Supabase session, provider credentials or OCR proxy.
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import summary from '../../assets/registration-summary.js';

const landing=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>S-NOTE 검사 통계</title><style>body{max-width:32rem;margin:10vh auto;padding:24px;font:16px/1.65 system-ui;color:#18324b}button{border:0;border-radius:10px;padding:12px 18px;font:inherit;background:#1859a5;color:white;cursor:pointer}output{display:block;margin-top:20px}</style>
<h1>등록증 검사 통계</h1><p>원본 열람과 분석은 운영 S-NOTE에서만 가능합니다. 이 창에서는 로그인하거나 등록증을 올리지 마세요.</p>
<p>공유는 기본으로 꺼져 있습니다. 운영 창에서 동의하면 검사가 끝난 뒤 건수와 항목별 판정 횟수만 이 비공개 작업환경에 한 번 저장합니다.</p>
<button id="launch">운영 S-NOTE 열기</button><output role="status"></output>
<script src="/summary.js"></script><script src="/receiver.js"></script></html>`;
export function handler(origin,save){
  let received=false;
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'");
    const end=(code,body)=>{res.writeHead(code);res.end(body);};
    try{
      if(req.method==='GET'){
        if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return end(200,landing);}
        const path=req.url==='/summary.js'?'../../assets/registration-summary.js':req.url==='/receiver.js'?'registration-batch.js':'';
        if(!path)return end(404);
        res.setHeader('Content-Type','text/javascript; charset=utf-8');
        return end(200,await readFile(new URL(path,import.meta.url)));
      }
      if(req.method!=='POST'||req.url!=='/batch-summary')return end(404);
      if(req.headers.origin!==origin||req.headers['sec-fetch-site']!=='same-origin'||req.headers.authorization)return end(403);
      if(req.headers['content-type']!=='application/json'||req.headers['content-encoding'])return end(415);
      if(received)return end(409);
      let raw='';
      for await(const chunk of req){raw+=chunk;if(raw.length>1500)return end(413);}
      let parsed;
      try{parsed=JSON.parse(raw);}catch{return end(400);}
      const clean=summary.aggregate(parsed);
      if(!clean)return end(400);
      if(received)return end(409);
      received=true;
      await save(JSON.stringify(clean));
      end(204);
    }catch{end(500);}
  };
}
export function start(){
  const host=process.env.CODEX_PREVIEW_HOST;
  if(!/^[a-f0-9]{32}--8788--preview\.chatgpt\.site$/.test(host||''))throw Error('비공개 미리보기 주소를 확인하세요.');
  const save=async text=>{
    const dir=await mkdtemp(join(tmpdir(),'snote-report-'));
    await writeFile(join(dir,'batch-summary.json'),text,{mode:0o600,flag:'wx'});
  };
  return createServer(handler('https://'+host,save)).listen(8788,'0.0.0.0');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)start();
