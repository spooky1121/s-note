'use strict';
// Real Cloudflare runtime with synthetic image/annotation only. Every outbound
// request is intercepted, so no operating service or billed OCR is contacted.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {build}=require('esbuild'),{Miniflare,Response:RuntimeResponse,convertV4MiniflareOptions}=require('miniflare');
const ROOT=path.resolve(__dirname,'..'),SOURCE=path.join(ROOT,'functions/api/ocr.js'),OUT=process.env.REGISTRATION_FORMAT_RUNTIME_OUT||'/workspace/work/registration-format-v2334';
const ORIGIN='https://ocr-runtime.example',USER='11111111-1111-4111-8111-111111111111';
const ENV={SUPABASE_URL:'https://ocr-runtime.supabase.co',SUPABASE_PUBLISHABLE_KEY:'synthetic-ocr-public',GOOGLE_VISION_API_KEY:'synthetic-vision-key'};
const JWT='eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGljLXNpZ25hdHVyZQ',PNG=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]),results=[];
async function scenario(script,kind){
 const calls=[],text=kind==='encar-price'?'판매가 1,234만원':kind==='engine-only'?'차명 K5\n원동기 형식 G4KJ\n최초등록일 2024-01-01':'차명 쏘나타\n형식 및 제작연월 DN8N-J35 / 2020.03\n최초등록일 2021-04-05\n자동차등록번호 123가4567\n차대번호 KNALK412BFA123456\n소유자 PRIVATE_OWNER_TEXT';
 const options={modules:true,script,compatibilityDate:'2026-10-24',bindings:ENV,cf:false,outboundService:async request=>{
  const url=new URL(request.url);calls.push(url.origin+url.pathname);assert([ENV.SUPABASE_URL,'https://vision.googleapis.com'].includes(url.origin),'Live networking is disabled');
  if(url.pathname==='/auth/v1/user')return RuntimeResponse.json({id:USER});
  if(url.pathname==='/rest/v1/zc_members'){assert.equal(url.searchParams.get('active'),'eq.true');return RuntimeResponse.json([{user_id:USER}]);}
  assert.equal(url.origin,'https://vision.googleapis.com');const body=await request.json();assert.equal(body.requests.length,1);assert.deepEqual(body.requests[0].features,[{type:'DOCUMENT_TEXT_DETECTION'}]);return RuntimeResponse.json({responses:[{fullTextAnnotation:{text}}]});
 }};
 const settings=typeof convertV4MiniflareOptions==='function'?{...convertV4MiniflareOptions(options),telemetry:{enabled:false}}:options,runtime=new Miniflare(settings);
 try{
  const response=await runtime.dispatchFetch(ORIGIN+'/api/ocr'+(kind==='encar-price'?'?purpose=encar-price':''),{method:'POST',headers:{Origin:ORIGIN,Authorization:'Bearer '+JWT,'Content-Type':'image/png'},body:PNG}),data=await response.json();assert.equal(response.status,200,JSON.stringify(data));assert.equal(data.engine,'google-vision');assert(!JSON.stringify(data).includes('PRIVATE_OWNER_TEXT'));assert.equal(calls.length,3);assert.equal(calls.filter(url=>url.startsWith('https://vision.googleapis.com')).length,1);
  if(kind==='encar-price'){assert.equal(data.purpose,'encar-price');assert(!Object.hasOwn(data,'fields'));assert.equal(data.candidates[0].priceWon,12340000);}
  else{assert.deepEqual(Object.keys(data.fields).sort(),['manufactureYearMonth','model','plate','registrationFormat','vin','year']);assert.equal(data.fields.registrationFormat,kind==='engine-only'?'':'DN8N-J35');assert.equal(data.fields.year,kind==='engine-only'?'2024':'2021');assert.equal(data.fields.manufactureYearMonth,kind==='engine-only'?'':'2020-03');}
  results.push({kind,passed:true,mockedUpstreamCalls:calls.length});console.log('PASS actual workerd OCR '+kind);
 }finally{await runtime.dispose();}
}
(async()=>{const bundle=await build({stdin:{contents:'import {onRequestPost} from "./ocr.js"; export default {fetch(request,env){return onRequestPost({request,env});}};',resolveDir:path.dirname(SOURCE),sourcefile:'registration-format-runtime.js'},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',logLevel:'silent'});for(const kind of['registration-format','engine-only','encar-price'])await scenario(bundle.outputFiles[0].text,kind);fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,'workerd-receipt.json'),JSON.stringify({passed:true,actualRuntime:'workerd',actualSource:true,syntheticImagesOnly:true,realUpstreamNetworking:false,actualVisionCalls:0,productionReads:0,productionWrites:0,results},null,2)+'\n');})().catch(error=>{console.error(error.stack);process.exitCode=1;});
