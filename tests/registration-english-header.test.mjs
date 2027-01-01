import assert from 'node:assert/strict';
import test from 'node:test';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

const evidence = input => extractRegistrationReport(typeof input==='string'?{text:input}:input,{},true).taxEvidence;
// Synthetic 20-pixel words in reverse OCR order. No images or stored identities.
function scan(cells,text='') {
  const words=cells.map(([s,x,end,y=10])=>({
    symbols:[...s].map(text=>({text})),confidence:.98,
    boundingBox:{vertices:[{x,y},{x:end,y},{x:end,y:y+20},{x,y:y+20}]}
  })).reverse();
  return {text,pages:[{blocks:[{paragraphs:[{words}]}]}]};
}

test('printed English hyphens and width variants retain the full badge and drivetrain',()=>{
  for(const mark of ['-',' -','- ',' - ',' ‐ ','‑','–','—',' − ','－']){
    const row=evidence('④차명 Mercedes'+mark+'Benz GLC300 e 4MATIC ⑤형식 및 모델연도 TEST1 2024');
    assert.equal(row.model,'Mercedes-Benz GLC300 e 4MATIC',mark);
    assert.equal(row.registrationFormat,'TEST1');
    assert.equal(row.modelYear,'2024');
  }
  const measured=evidence(scan([['④차',0,35],['명Ｍｅｒｃｅｄｅｓ',90,210],['-Benz',220,290],
    ['E 220 d',300,380],['AMG',395,437],['Line',449,498],['⑤형식 및 제작연월',560,735],['QA4',775,820],['2024-05',850,930]]));
  assert.equal(measured.model,'Mercedes-Benz E 220 d AMG Line');
  assert.equal(measured.manufactureYearMonth,'2024-05');
  assert.equal(evidence('제조사 Mercedes - Benz').manufacturer,'Mercedes-Benz');
  assert.equal(evidence('차명 Mercedes Benz E300d').model,'Mercedes Benz E300d');
  assert.equal(evidence('차명 E 300 AMG Line').manufacturer,null);
  assert.equal(evidence('형식 QA - ABC').registrationFormat,'QA - ABC');
});

test('label and format boundaries preserve real class or model digits',()=>{
  for(const caption of ['④차명','4차 명','［４］ 차 명','차명','자동차명']){
    for(const marker of ['⑤','⑸','［５］','[5]','(5)','❺']){
      const row=evidence(caption+'BMW X5'+marker+'형식 및 모델연도 QA3 2023');
      assert.equal(row.model,'BMW X5',caption+marker);
      assert.equal(row.registrationFormat,'QA3');
    }
  }
  const joined=evidence('④차명 Audi Q５형식 및 제작연월 CODE-01 2025-05');
  assert.equal(joined.model,'Audi Q5');
  assert.equal(joined.registrationFormat,'CODE-01');
  assert.equal(joined.manufactureYearMonth,'2025-05');
  assert.equal(evidence('차명 MAZDA CX - 5 ⑤형식 QA').model,'MAZDA CX-5');
  assert.equal(evidence('차명 MAZDA 5 형식 및 모델연도 QA1 2023').model,'MAZDA 5');
});

test('only a measured gap places detached 5 in the following caption',()=>{
  const label=[['④차명',0,65],['MAZDA',95,170],['5',174,186]];
  const tail=[['형식 및 모델연도',331,475],['QA1',500,560],['2024',600,645]];
  const text=cells=>evidence(scan(cells)).model;
  assert.equal(text([...label,['5',310,322],...tail]),'MAZDA 5');
  assert.equal(text([...label,...tail]),'MAZDA 5');
  assert.equal(text([...label,['5',240,252],...tail]),'MAZDA 5 5');
  assert.equal(text([...label,['5',310,322]]),'MAZDA 5 5');
});

test('a spelled trim joining to 17 letters does not authorize a VIN or private text',()=>{
  assert.equal(evidence('차명 TOYOTA CAMRY HYBRID').model,'TOYOTA CAMRY HYBRID');
  assert.equal(evidence('차명 Honda Accord Hybrid').model,'Honda Accord Hybrid');
  for(const name of ['MINI Cooper Clubman','Land Rover Defender','Volkswagen Touareg','Polestar Polestar 4',
    'Mercedes-Benz C450 AMG 4MATIC','Mercedes-Benz CLS400 AMG Line','Mercedes-Benz GLS550 4MATIC',
    'Mercedes-Benz GLC300 4MATIC AMG Line','Mercedes-Benz E250 CDI 4MATIC',
    'Lamborghini LP610-4','Ferrari 12 Cilindri','BMW xDrive 30d xLine']){
    assert.equal(evidence('차명 '+name).model,name);
  }
  const token='X'.repeat(13)+'1234';
  for(const s of [token,token.slice(0,8)+' '+token.slice(8),[...token].join(' '),
      'Mercedes - Benz '+token,'BMW'+token,'BMW X5 '+token,token.slice(0,9)+'-'+token.slice(9),'BMW 520d 연락처','소유자 TEST','A'.repeat(17)]){
    assert.equal(evidence('④차명'+s+' ⑤형식 및 모델연도 QA4 2024').model,null);
  }
  assert.equal(evidence('차명\nMercedes - Benz GLC 300').model,null);
  assert.equal(evidence(scan([['④차명',0,55],['⑤형식',300,380],['QA1',400,440],
    ['UNRELATED',115,230,55]],'차명 BMW X5')).model,null);
  const conflict=evidence('차명Mercedes - Benz E200\n차명 Mercedes-Benz E220 d');
  assert.equal(conflict.model,null);
  assert.ok(conflict.conflicts.includes('model'));
});

test('a Korean name fused to the split fourth caption needs a measured fifth caption',()=>{
  const title=['명레이',100,170,7], format=['5형식 및 모델연도',400,570];
  const read=(name=title,heading=format)=>evidence(scan([
    ['④차',8,58],name,heading,['TEST3',635,705],['2022',780,838]
  ]));
  assert.equal(read().model,'레이');
  assert.equal(read().registrationFormat,'TEST3');
  assert.equal(read().modelYear,'2022');
  const formatPieces=evidence(scan([['④차',8,58],title,format,['QA',630,655],['-',657,663],['1',664,674],['2020',750,810]]));
  assert.equal(formatPieces.model,'레이');
  assert.equal(formatPieces.registrationFormat,'QA-1');
  assert.equal(read(['명예시차',98,180]).model,'예시차');
  assert.equal(read(['명레이',59,171]).model,null);
  assert.equal(read(title,['⑤형식 및 모델연도',171,345]).model,null);
  assert.equal(read(title,['형식 및 모델연도',400,565]).model,null);
  assert.equal(read(['명소유자',100,195]).model,null);
  assert.equal(evidence('④차 명레이 5형식 및 모델연도 TEST3 2022').model,null);
});

test('a printed electric badge and a leading rule stay inside the measured model cell',()=>{
  const left=['④차',8,58],right=['⑤형식 및 모델연도',400,570];
  const read=(cells,caption=right)=>evidence(scan([...cells,caption,['QA',635,675],['2021',780,838]]));
  for(const suffix of ['EV','HEV','PHEV','BEV','FCEV']){
    const row=read([left,['명쏘울'+suffix,100,230]]);
    assert.equal(row.model,'쏘울'+suffix);
    assert.equal(row.registrationFormat,'QA');
    assert.equal(row.modelYear,'2021');
  }
  for(const cells of [
    [left,['명__스포티지',100,265]],
    [left,['명',100,118],['__스포티지',122,265]],
    [['④차명',8,75],['__',110,135],['스포티지',145,265]]
  ]) assert.equal(read(cells).model,'스포티지');
  for(const name of ['명쏘울E','명쏘울EV1','명쏘울ABC','명_스포티지','명스포__티지','명__소유자','명__스포티지_']){
    assert.equal(read([left,[name,100,260]]).model,null);
  }
  assert.equal(read([left,['명__스포티지',100,260]],['형식 및 모델연도',400,570]).model,null);
  assert.equal(read([left,['명__스포티지',100,260]],['⑤형식 및 모델연도',262,432]).model,null);
  assert.equal(read([left,['명쏘울EV',100,260,20]]).model,null);
  assert.equal(evidence('④차 명__스포티지 ⑤형식 및 모델연도 QA 2021').model,null);
  assert.equal(evidence('④차 명쏘울EV ⑤형식 및 모델연도 QA 2021').model,null);
  assert.equal(evidence('형식 AB__X').registrationFormat,'AB__X');
});
