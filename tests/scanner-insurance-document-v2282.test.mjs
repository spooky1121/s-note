import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { analyzeScannerDocument } from '../functions/_shared/scanner-ocr.mjs';
import { extractScannerDocumentPlate, extractScannerRegistration, scannerDocumentFilename } from '../functions/_shared/scanner-registration.mjs';
import { publicScannerDraftAnalysis, issueScannerDraftProof, verifyScannerDraftProof, SCANNER_DRAFT_TTL_MS } from '../functions/_shared/scanner-draft-proof.mjs';

const TYPE='performance-insurance',LABEL='성능기록부 보험확인서',PLATE='123가4567';
const REVIEW={plate:null,plateNeedsReview:true},CONFIRMED={plate:PLATE,plateNeedsReview:false};
const ID='44444444-4444-4444-8444-444444444444',ACTOR='11111111-1111-4111-8111-111111111111',SESSION='22222222-2222-4222-8222-222222222222',COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ENV={SUPABASE_URL:'https://insurance-fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-insurance-proof-secret'};
const SOURCE={sha256:'1'.repeat(64),width:1200,height:1600,mimeType:'image/png'};
const word=(text,x=70,y=80,width=260,confidence=.98)=>({confidence,symbols:[...text].map(text=>({text})),boundingBox:{vertices:[{x,y},{x:x+width,y},{x:x+width,y:y+30},{x,y:y+30}]}});
const point=({x,y},rotation,width,height)=>rotation===90?{x:height-y,y:x}:rotation===180?{x:width-x,y:height-y}:rotation===270?{x:y,y:width-x}:{x,y};
function annotation(words,rotation=0){const width=1200,height=1600;return{text:'PRIVATE_RAW_ANNOTATION 자동차등록번호99나9999',pages:[{width:rotation%180?height:width,height:rotation%180?width:height,blocks:[{paragraphs:[{words:structuredClone(words).map(raw=>({...raw,boundingBox:{vertices:raw.boundingBox.vertices.map(p=>point(p,rotation,width,height))}}))}]}]}]};}
const phrases=()=>[word('자동차 성능',70,50),word('상태·점검 책임보험',70,550,350),word('보험가입\n확인서',70,1000,300)];
const fields=(label='자동차등록번호')=>[word(label,70,700,210),word(PLATE,330,700,220)];
function read(source){const classification=analyzeScannerDocument(source);return{classification,plate:extractScannerDocumentPlate(source,{}, {documentType:classification.documentType,scope:'full-page',rotation:classification.rotation})};}
const ready=()=>({documentType:TYPE,label:LABEL,rotation:0,orientation:'portrait',needsReview:false,plate:PLATE,plateNeedsReview:false,plateStatus:'ready'});
function scope(patch={}){let checks=0;return{actorId:ACTOR,sessionId:SESSION,companyId:COMPANY,async check(){checks++;},checks:()=>checks,...patch};}
function legacyProof(payload,env=ENV){
 const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');
 const key=createHmac('sha256',env.SUPABASE_SERVICE_ROLE_KEY).update('snote-scanner-draft:v1:'+env.SUPABASE_URL.replace(/\/$/u,'')).digest();
 return encoded+'.'+createHmac('sha256',key).update(encoded).digest('base64url');
}
function payload(analysis,originalPlate=null){const issuedAt=Date.now();return{version:1,purpose:'snote-scanner-draft:v1',actorId:ACTOR,sessionId:SESSION,companyId:COMPANY,requestId:ID,source:{...SOURCE},analysis,originalPlate,issuedAt,expiresAt:issuedAt+SCANNER_DRAFT_TTL_MS};}

test('all three normalized phrases identify insurance before the generic performance title in every orientation',()=>{
 for(const rotation of [0,90,180,270]){
  const source=annotation([...phrases(),...fields()],rotation),before=structuredClone(source),result=read(source);
  assert.equal(result.classification.documentType,TYPE);assert.equal(result.classification.label,LABEL);assert.equal(result.classification.rotation,(360-rotation)%360);assert.equal(result.classification.needsReview,false);assert.deepEqual(result.plate,CONFIRMED);assert.deepEqual(source,before);assert.deepEqual(Object.keys(result.classification),['documentType','label','rotation','orientation','needsReview']);
 }
});
test('spacing, paragraph breaks, punctuation and invisible separators retain the three-phrase rule',()=>{
 const source=annotation([word('자동차',70,50,100),word('성능',180,50,80),word('상태\u200b점검',70,550,130),word('책임보험',215,550,130),word('보험가입',70,1000,130),word('확인서',215,1000,100),...fields()]);
 assert.equal(read(source).classification.documentType,TYPE);
 for(let missing=0;missing<3;missing++)assert.notEqual(analyzeScannerDocument(annotation(phrases().filter((_,index)=>index!==missing))).documentType,TYPE);
 assert.equal(analyzeScannerDocument(annotation([word('자동차성능')])).documentType,'performance-1');
});
test('the specific insurance signature wins even when the confirmation mentions a registration certificate or performance footer',()=>{
 assert.equal(analyzeScannerDocument(annotation([word('자동차등록증',70,10),...phrases()])).documentType,TYPE);
 assert.equal(analyzeScannerDocument(annotation([...phrases(),word('상태고지자',70,1300)])).documentType,TYPE);
 assert.equal(analyzeScannerDocument(annotation([word('자동차등록증',70,10),word('자동차성능',70,100)])).documentType,'registration');
});
test('raw text, low-confidence words and ambiguous geometry never establish confirmed insurance plate metadata',()=>{
 assert.equal(analyzeScannerDocument({text:'자동차성능 상태점검책임보험 보험가입 확인서'}).documentType,'unclassified');
 const low=phrases();low[1].confidence=.1;assert.notEqual(analyzeScannerDocument(annotation(low)).documentType,TYPE);
 const source=annotation([...phrases(),...fields()]);for(const raw of source.pages[0].blocks[0].paragraphs[0].words)delete raw.boundingBox;
 const result=read(source);assert.equal(result.classification.documentType,TYPE);assert.equal(result.classification.needsReview,true);assert.deepEqual(result.plate,REVIEW);assert(!JSON.stringify(result).includes('PRIVATE_RAW_ANNOTATION'));
});
test('insurance reuses the three conservative performance field anchors across the full original image',()=>{
 for(const label of ['자동차등록번호','차량번호','등록번호'])assert.deepEqual(read(annotation([...phrases(),...fields(label)])).plate,CONFIRMED);
 const source=annotation([...phrases(),word('자동차',70,700,75),word('등록',155,700,55),word('번호',220,700,55),word('123',330,700,60),word('가',400,700,30),word('4567',440,700,90)]);
 assert.deepEqual(read(source).plate,CONFIRMED);
});
test('competing anchors or values, unrelated labels, another field and weak Hangul remain in review',()=>{
 const weak=fields();weak[1].symbols[3].confidence=.3;
 const cases=[[],[word(PLATE,330,700)],fields('사업자등록번호'),[...fields(),word('45나6789',580,700,200)],[...fields(),word('차량번호',70,1100),word('45나6789',330,1100)],[word('자동차등록번호',70,700,210),word('차명',300,700,70),word(PLATE,400,700)],weak];
 for(const words of cases){const result=read(annotation([...phrases(),...words]));assert.equal(result.classification.documentType,TYPE);assert.deepEqual(result.plate,REVIEW);}
});
test('insurance has no registration-crop phase and does not widen the old registration boundary',()=>{
 const source=annotation([...phrases(),...fields()]);
 assert.deepEqual(extractScannerDocumentPlate(source,{}, {documentType:TYPE,scope:'upper30-crop',rotation:0}),REVIEW);
 assert.deepEqual(extractScannerDocumentPlate(source,{}, {documentType:'registration',scope:'full-page',rotation:0}),REVIEW);
 const header=annotation(fields().map(raw=>({...raw,boundingBox:{vertices:raw.boundingBox.vertices.map(p=>({...p,y:p.y-600}))}})));
 assert.deepEqual(extractScannerRegistration(header),CONFIRMED);
 assert.deepEqual(extractScannerDocumentPlate(header,{}, {documentType:TYPE,scope:'full-page',rotation:45}),REVIEW);
});
test('a ready insurance draft keeps the typed eight-key proof contract bound to original image source',async()=>{
 const current=scope(),analysis=ready(),issued=await issueScannerDraftProof(ENV,current,{requestId:ID,source:SOURCE,analysis});
 assert(issued.proof.length<=4096);const verified=await verifyScannerDraftProof(ENV,current,issued.proof,{requestId:ID,...SOURCE});
 assert.deepEqual(verified.analysis,analysis);assert.equal(verified.originalPlate,null);assert.deepEqual(verified.source,SOURCE);assert.equal(current.checks(),1);assert(Object.isFrozen(verified.analysis));assert(Object.isFrozen(verified.source));assert.deepEqual(Object.keys(verified.analysis),['documentType','label','rotation','orientation','needsReview','plate','plateNeedsReview','plateStatus']);assert(!JSON.stringify(verified).includes('PRIVATE'));
});
test('review/error insurance drafts never contain a guessed plate and pending remains registration-only',async()=>{
 for(const plateStatus of ['review','error']){
  const value={...ready(),plate:null,plateNeedsReview:true,plateStatus};assert.deepEqual(publicScannerDraftAnalysis(value),value);
  const current=scope(),issued=await issueScannerDraftProof(ENV,current,{requestId:ID,source:SOURCE,analysis:value});assert.deepEqual((await verifyScannerDraftProof(ENV,current,issued.proof)).analysis,value);
 }
 for(const patch of [{plateStatus:'pending',plate:null,plateNeedsReview:true},{plateStatus:'not-applicable',plate:null,plateNeedsReview:false},{needsReview:true},{orientation:'unknown'},{plateNeedsReview:true},{plate:null},{filename:'unexpected.png'},{label:'보험확인서'},{rawText:'PRIVATE'}])assert.throws(()=>publicScannerDraftAnalysis({...ready(),...patch}),{code:'INVALID_REQUEST'});
});
test('independently signed old v1 proofs for all four original classifications still verify',async()=>{
 const labels={registration:'자동차 등록증','performance-1':'자동차 성능지 1장','performance-2':'자동차 성능지 2장',unclassified:'미분류'};
 for(const [documentType,label]of Object.entries(labels)){
  const analysis={...ready(),documentType,label,...(documentType==='unclassified'?{plate:null,plateNeedsReview:false,plateStatus:'not-applicable'}:{})};
  const token=legacyProof(payload(analysis,documentType==='registration'?PLATE:null));
  const verified=await verifyScannerDraftProof(ENV,scope(),token,{requestId:ID,...SOURCE});assert.deepEqual(verified.analysis,analysis);
 }
});
test('insurance signatures cannot be edited or reused with another service key or origin',async()=>{
 const current=scope(),issued=await issueScannerDraftProof(ENV,current,{requestId:ID,source:SOURCE,analysis:ready()}),[encoded,signature]=issued.proof.split('.'),changed=JSON.parse(Buffer.from(encoded,'base64url').toString());changed.analysis.plate='45나6789';
 await assert.rejects(()=>verifyScannerDraftProof(ENV,current,Buffer.from(JSON.stringify(changed)).toString('base64url')+'.'+signature),{code:'FORBIDDEN'});
 for(const env of [{...ENV,SUPABASE_SERVICE_ROLE_KEY:'different-secret'},{...ENV,SUPABASE_URL:'https://other-fixture.supabase.co'}])await assert.rejects(()=>verifyScannerDraftProof(env,current,issued.proof),{code:'FORBIDDEN'});
});
test('insurance proof checks preserve actor/company/session and request/hash/dimension/MIME boundaries',async()=>{
 const current=scope(),issued=await issueScannerDraftProof(ENV,current,{requestId:ID,source:SOURCE,analysis:ready()});
 for(const patch of [{actorId:SESSION},{sessionId:ACTOR},{companyId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}])await assert.rejects(()=>verifyScannerDraftProof(ENV,scope(patch),issued.proof),{code:'FORBIDDEN'});
 for(const expected of [{requestId:ACTOR},{sha256:'2'.repeat(64)},{width:1201},{height:1599},{mimeType:'image/jpeg'}])await assert.rejects(()=>verifyScannerDraftProof(ENV,current,issued.proof,expected),{code:'CONFLICT'});
 assert.equal(current.checks(),0);await verifyScannerDraftProof(ENV,current,issued.proof);assert.equal(current.checks(),1);
});
test('insurance cannot claim the independent registration crop corroboration field',async()=>{
 const current=scope();await assert.rejects(()=>issueScannerDraftProof(ENV,current,{requestId:ID,source:SOURCE,analysis:ready(),originalPlate:PLATE}),{code:'INVALID_REQUEST'});
 await assert.rejects(()=>verifyScannerDraftProof(ENV,current,legacyProof(payload(ready(),PLATE))),{code:'FORBIDDEN'});
});
test('source bounds and expiry remain enforced for new insurance attestations',async()=>{
 for(const patch of [{width:0},{width:16385},{width:16384,height:16384},{sha256:'x'.repeat(64)},{mimeType:'application/pdf'},{filename:'PRIVATE'}])await assert.rejects(()=>issueScannerDraftProof(ENV,scope(),{requestId:ID,source:{...SOURCE,...patch},analysis:ready()}),{code:'INVALID_REQUEST'});
 const expired=payload(ready());expired.issuedAt=Date.now()-SCANNER_DRAFT_TTL_MS-1000;expired.expiresAt=expired.issuedAt+SCANNER_DRAFT_TTL_MS;
 await assert.rejects(()=>verifyScannerDraftProof(ENV,scope(),legacyProof(expired)),{code:'DRAFT_EXPIRED'});
});
test('insurance does not acquire a new generated file naming rule',()=>{
 for(const mime of ['image/jpeg','image/png','image/webp'])assert.equal(scannerDocumentFilename('2026-11-30T00:00:00Z',PLATE,TYPE,mime),null);
});
