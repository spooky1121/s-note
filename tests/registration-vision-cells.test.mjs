import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDocument} from '../functions/api/ocr.js';
import {extractRegistrationReport} from '../functions/_shared/registration-extract.mjs';

// All examples are synthetic. Vision can supply the page block order,
// logical line order and individual character boxes independently.
const code = 'A08-1-00115-0237-1321';
function page(lines) {
  const blocks = lines.map((parts,i) => {
    let x = 15;
    const words = parts.map(part => {
      const [value,shift=0] = Array.isArray(part) ? part : [part];
      const y = 80*i + shift, start = x;
      const symbols = [...value].map(text => {
        const w = /[가-힣]/u.test(text) ? 18 : 11;
        const vertices = box(x,x+w,y);
        x += w;
        return {text,boundingBox:{vertices}};
      });
      const vertices = box(start,x,y);
      x+=6;
      return {symbols,boundingBox:{vertices},confidence:.98};
    });
    return {paragraphs:[{words:words.reverse()}]};
  });
  return {blocks:blocks.reverse()};
}
function box(a,b,y) {
  return [{x:a,y},{x:b,y},{x:b,y:y+20},{x:a,y:y+20}];
}
function read(annotation) {
  const fields = parseDocument(annotation);
  const {extra,taxEvidence:e} = extractRegistrationReport(annotation,fields,true);
  return {fields,extra,e};
}

test('a shuffled Vision grid retains split digits, full-width date punctuation and printed code characters',()=>{
  const lines = [
    ['⑤','형','식','및','제','작','연','월','ＤＮ8-A','2','0','2','4','년','1','1','월'],
    ['⑫','제','원','관리','번호','A','0','8','–','1','‐','0','01','1','5','−','0','23','7','－','13','2','1'],
    ['⑲','승','차','정','원','1','2','명','20','최대적재량','0','kg']
  ];
  const annotation = {pages:[page(lines)],text:'제원관리번호\n⑤형식 및 제작연월\n⑲승차정원\n1 2 명\n'+code};
  const {fields,e,extra} = read(annotation);
  assert.equal(fields.manufactureYearMonth,'2024-11');
  assert.equal(fields.registrationFormat,'ＤＮ8-A');
  assert.equal(e.registrationFormat,'ＤＮ8-A');
  assert.equal(e.manufactureYearMonth,'2024-11');
  assert.equal(e.modelYear,null);
  for (const result of [e,extra]) {
    assert.equal(result.specManagementNumber,code);
    assert.equal(result.seatingCapacity,12);
  }
  assert.equal(e.maxPayloadKg,0);
});

test('legacy approval captions, isolated value rows and attached labels have closed shapes',()=>{
  const annotation = {pages:[page([
    ['⑤형식및제작연월',...['ABC-7','20','2','4','년','0','3','월'].map(s=>[s,13])],
    ['⑪제원관리번호','(형식승인번호)',...[...code].map(s=>[s,-13])],
    ['⑯승차정원',['7',12],['명',12]],
    ['모델연도','2025']
  ])]};
  const {e,extra} = read(annotation);
  assert.equal(e.manufactureYearMonth,'2024-03');
  assert.equal(e.registrationFormat,'ABC-7');
  assert.equal(e.modelYear,'2025');
  for (const result of [extra,e]) {
    assert.equal(result.specManagementNumber,code);
    assert.equal(result.seatingCapacity,7);
  }
  const attached = read({text:'제작년월２０２４．０ ３\n승차정원(명) 7\n제원관리번호A 08-1-00115-0237-1321'});
  assert.equal(attached.e.manufactureYearMonth,'2024-03');
  assert.equal(attached.e.seatingCapacity,7);
  assert.equal(attached.e.specManagementNumber,code);
});

test('a partial word grid reads only complete same-line fixed values from the original text',()=>{
  const pages = [page([['차명','Example'],['형식','KL-1']])];
  const text = '차명 Other\n형식 및 제작연월 WRONG 2 0 2 4 년 0 3 월 1 1 일\n승차정원 5 명\n제원 관리 번호 '+code;
  const {e,extra,fields} = read({text,pages});
  assert.equal(e.model,'Example');
  assert.equal(e.registrationFormat,'KL-1');
  assert.equal(e.manufactureYearMonth,'2024-03');
  assert.equal(fields.manufactureYearMonth,'2024-03');
  for (const result of [extra,e]) {
    assert.equal(result.seatingCapacity,5);
    assert.equal(result.specManagementNumber,code);
  }
  assert.equal(extra.meta.source.seatingCapacity,'textLine');
  const second = read({pages:[...pages,page([['자동차등록증'],['최초등록일','2020-01-01']])],text});
  for (const result of [second.e,second.extra]) {
    assert.equal(result.seatingCapacity,null);
    assert.equal(result.specManagementNumber,null);
  }
  assert.equal(second.e.manufactureYearMonth,null);
  assert.equal(second.fields.manufactureYearMonth,'');
});

test('ordinary and opt-in answers both withhold contradictory fixed values',()=>{
  const annotation = {
    pages:[page([['제작연월','2024.05'],['승차정원','5명'],['제원관리번호',code]])],
    text:'제작연월 2 0 2 4 년 0 3 월\n승차정원 7명\n제원관리번호 '+code.replace('1321','1322')+'\n승차정원 5명'
  };
  const {fields,e,extra}=read(annotation);
  assert.equal(fields.manufactureYearMonth,'');
  assert.equal(e.manufactureYearMonth,null);
  for (const result of [e,extra]) {
    assert.equal(result.seatingCapacity,null);
    assert.equal(result.specManagementNumber,null);
  }
  assert.deepEqual([...e.conflicts].sort(),['manufactureYearMonth','seatingCapacity','specManagementNumber']);
  assert.deepEqual(extractRegistrationReport(annotation).extra,extra);
});

test('personal rows, detached values, invalid dates and neighbouring field numbers never fill an empty cell',()=>{
  for (const text of [
    '제원관리번호\n'+code, '제원관리번호 '+code+' 이름', '소유자 제원관리번호 '+code,
    '제원관리번호 '+code.replace('1321','15∠1'), '제원관리번호 '+code.replace('00115','OO115'),
    '승차정원\n7명', '승차정원 20 최대적재량 0kg', '승차정원 9 kg','승차정원 1 2','승차정원 6 1 명',
    '승차정원 7명 연락처 010-0000-0000','주 소 승차정원 5명','제작연월 생년월일 2 0 2 4 . 1 2 . 1 1',
    '제작연월 2 0 2 3 년 0 2 월 2 9 일', '제작연월 2023.1 3','소유자 제작연월 2024.03',
    '형식 및 제작연월 F2 2024.03 2024.04',
    '형식 및 제작연월 AB-2024-07','형식 및 연식 DL3 2024년형\n최초등록일 2024-05-09'
  ]) {
    for (const pages of [undefined,[page([['차종','소형승용']])]]) {
      const {fields,extra,e} = read({text,pages});
      assert.equal(fields.manufactureYearMonth,'',text);
      assert.equal(e.manufactureYearMonth,null,text);
      for (const result of [extra,e]) {
        assert.equal(result.seatingCapacity,null,text);
        assert.equal(result.specManagementNumber,null,text);
      }
    }
  }
});

test('a displaced passenger count must sit directly between the label and a measured unit',()=>{
  for (const shift of [-13,13,45]) {
    for (const unit of ['명','kg','']) {
      const row=['⑲승차정원',['7',shift],...(unit ? [unit] : []),'⑳','최대적재량','0kg'];
      const {extra,e} = read({pages:[page([row])]});
      const seats = unit === '명' && Math.abs(shift) === 13 ? 7 : null;
      assert.equal(e.seatingCapacity,seats);
      assert.equal(extra.seatingCapacity,seats);
    }
  }
});

test('an apparent text fallback cannot override a rejected contact row',()=>{
  const pages=[page([['승차정원','7명','연락처'],['제원관리번호',code,'소유자']])];
  const {e,extra}=read({pages,text:'승차정원 7명\n제원관리번호 '+code});
  for (const result of [e,extra]) {
    assert.equal(result.seatingCapacity,null);
    assert.equal(result.specManagementNumber,null);
  }
});

test('the two positioned lines of the approval label share a single complete code',()=>{
  const grid = (top,lower,values,dy=-58) => read({pages:[page([[top],[[lower,dy],...values.map(v=>[v,dy])]])]});
  for(const top of ['⑫제원관리번호','①2제원관리번호','11제원관리번호','제원관리번호']){
    const {e,extra}=grid(top,'(형식승인번호)',[code]);
    assert.equal(e.specManagementNumber,code);
    assert.equal(extra.specManagementNumber,code);
  }
  for(const [top,caption,values,dy] of [
    ['제원관리번호','(형식승인번호)',[code],0],
    ['제원관리번호','(형식승인번호)',[code,code]],
    ['제원관리번호','(형식승인번호)',[code.slice(1,12)]],
    ['제원관리번호','(형식승인번호)',[code,'소유자']],
    ['제원관리번호','(형식승인번호)',[code,'대표자']],
    ['제원관리번호','(기타)',[code]],
    ['소유자 제원관리번호','(형식승인번호)',[code]]
  ]){
    const {e,extra}=grid(top,caption,values,dy);
    assert.equal(e.specManagementNumber,null);
    assert.equal(extra.specManagementNumber,null);
  }
  assert.equal(read({text:'제원관리번호\n(형식승인번호) '+code}).e.specManagementNumber,null);
});

test('a crowded payload caption does not donate digits to the seat count',()=>{
  for(const marker of ['17','①7','②0','20','7','⑳']){
    const {e,extra}=read({text:'⑲승차정원 11명'+marker+'최대적재량 0 kg'});
    assert.equal(e.seatingCapacity,11);
    assert.equal(extra.seatingCapacity,11);
    assert.equal(e.maxPayloadKg,0);
  }
  assert.equal(read({text:'승차정원 5명39최대적재량 0 kg'}).e.seatingCapacity,null);
  assert.equal(read({text:'S형식 및 제작연월 ZX-5 2024-03'}).e.manufactureYearMonth,'2024-03');
  assert.equal(read({text:'S형식 및 제작연월 ZX-5 2024-13'}).e.manufactureYearMonth,null);
});

test('a displaced seat count and a payload on a second baseline keep their own columns',()=>{
  for(const dy of [14,-14]){
    for(const marker of ['명②최대적재량','명최대적재량']){
      const row = ['19승차정원',['7',dy],marker,['9',dy],'kg'];
      const {e,extra} = read({pages:[page([row])]});
      assert.equal(e.seatingCapacity,7);
      assert.equal(extra.seatingCapacity,7);
    }
  }
  for(const unreadable of [[['⑦',14]],[['7',30]],[['7',14],['8',14]],[['61',14]],[['7',14],['소유자',14]]]){
    const row = ['19승차정원',...unreadable,'명②최대적재량',['9',14],'kg'];
    assert.equal(read({pages:[page([row])]}).e.seatingCapacity,null);
  }
  assert.equal(read({text:'16승차정원 5명최대적재량 0 kg'}).e.seatingCapacity,5);
});

test('neighbouring printed box numbers stop at the next heading, not inside a unit',()=>{
  const grid = lines => read({pages:[page(lines)]}).e;
  const measures=grid([
    ['15 높이','1520mm16총중량','2150','kg'],
    ['17배기량','1846cc18정격출력','180/4500','Ps/rpm'],
    ['19승차정원','5명20최대적재량','150','kg']
  ]);
  assert.equal(measures.grossWeightKg,2150);
  assert.equal(measures.displacementCc,1846);
  assert.equal(measures.maxPayloadKg,150);
  for (const row of [
    ['15높이','1520mm29총중량','2150','kg'],
    ['15높이','1520mm16총중량','2150','kW'],
    ['참조','15높이','1520mm16총중량','2150','kg'],
    ['15높이','1520mm16총중량','21','50','kg']
  ]) assert.equal(grid([row]).grossWeightKg,null,JSON.stringify(row));
  for (const row of [
    ['17배기량','1846cc18'],
    ['17배기량','1846cc29정격출력','180/4500'],
    ['17배기량','1846Ah18정격출력','180/4500'],
    ['17배기량','18','46cc18정격출력','180/4500'],
    ['17배기량','1846c18정격출력','180/4500']
  ]) assert.equal(grid([row]).displacementCc,null,JSON.stringify(row));
  const conflict=grid([['총중량','3030kg'],['15높이','1520mm16총중량','2150','kg']]);
  assert.equal(conflict.grossWeightKg,null);
  assert.ok(conflict.conflicts.includes('grossWeightKg'));
});

test('a truncated kg requires two aligned cells and cannot turn an O into a zero',()=>{
  const grid=(unit,load,approval=true)=>{
    const lines=[['14높이','1540mm15총중량','2030',unit],['16승차정원','5명17최대적재량',load,'ks']];
    if(approval)lines.unshift(['제원관리번호',code]);
    return read({pages:[page(lines)]}).e;
  };
  const good=grid('ks','0');
  assert.equal(good.grossWeightKg,2030);
  assert.equal(good.maxPayloadKg,0);
  for(const args of [['ks','O'],['ks','0',false],['kW','0'],['ks','3050']]){
    const held=grid(...args);
    assert.equal(held.grossWeightKg,null);
    assert.equal(held.maxPayloadKg,null);
  }
});

test('shared displacement and battery legend cannot supply a capacity for an EV',()=>{
  const value=fuel=>read({pages:[page([
    ['구동축전지 용량','18배기량또는','1754','cc, (Ah), [Ah'],
    ['연료의 종류',fuel]
  ])]}).e.displacementCc;
  assert.equal(value('경유'),1754);
  for(const fuel of ['전기','수소','기타',''])assert.equal(value(fuel),null,fuel);
});

test('a clipped high-roof van badge needs matching body code, seats and fuel',()=>{
  const badge=(format,seats,fuel='경유')=>read({pages:[page([
    ['차명','카니발 하이리부진'],['형식',format],['차종','중형 승합'],
    ['승차정원',seats+'명'],['원동기형식','D4HB'],['연료의 종류',fuel]
  ])]}).e.model;
  assert.equal(badge('YPHAB9-Z',11),'카니발 하이리무진');
  assert.equal(badge('YPHAB9-Z',7),'카니발 하이리부진');
  assert.equal(badge('YYAB9-Z',11),'카니발 하이리부진');
  assert.equal(badge('YPHAB9-Z',11,'휘발유'),'카니발 하이리부진');
});

test('a voltage in the printed cylinder column disqualifies a battery capacity even if fuel OCR fails',()=>{
  const old=[['17배기량','127','18정격출력','170/4000'],['21기동수','635','기통2연료의 종류','6.1']];
  const recent=[['18배기량또는','구동축전지 용량','183','cc, (Ah), [Ah]'],
    ['20기통수'],['(구동축전지정격전압)','365 기통, (V), [kW]'],
    ['21연료의종류및에너지소비효율','저기','5.4']];
  for(const lines of [old,recent]){
    for(const input of [{pages:[page(lines)]},{text:lines.map(row=>row.join(' ')).join('\n')}]){
      const {extra,e}=read(input);
      assert.equal(e.displacementCc,null);
      assert.equal(extra.displacementCc,null);
      assert.equal(extra.cylinderCount,null);
      assert.equal(extra.meta.source.displacementCc,undefined);
      assert.equal(extra.meta.confidence.displacementCc,undefined);
      assert.equal(e.fuelType,null);
    }
  }
  const motor=read({pages:[page([['17배기량','998cc'],['21기통수','3기통','22연료의 종류','휘발유']])]});
  assert.equal(motor.e.displacementCc,998);
  const noisy=read({pages:[page([['배기량','1998cc'],['승차정원','5명'],['기통수','4기통'],['비고','635기통']])]});
  assert.equal(noisy.e.displacementCc,1998);
});

test('a damaged unleaded badge requires the two labelled fuel baselines, cc and no conflicts',()=>{
  const grid=(name='희발유(무연)',rate='(연비: 12.0 km/L)',caption='연료의종류',volume='1998cc',model='승용가상차')=>{
    const doc=page([['차명',model],['제원관리번호',code],['승차정원','5명'],['배기량',volume],
      ['21기통수','4기통22'+caption,name],[[rate,-55]]]);
    const fuel=doc.blocks[1].paragraphs[0].words[0].boundingBox.vertices;
    const cost=doc.blocks[0].paragraphs[0].words[0].boundingBox.vertices;
    const dx=fuel[0].x-cost[0].x;
    for(const pt of cost)pt.x+=dx;
    return read({pages:[doc]}).e.fuelType;
  };
  assert.equal(grid(),'휘발유(무연)');
  for(const args of [['희발유'],['참고발유(무연)'],[undefined,'(연비: 9.5 km/kWh)'],
    [undefined,undefined,'비고'],[undefined,undefined,undefined,'200Ah'],
    [undefined,undefined,undefined,undefined,'가상차 하이브리드']])
    assert.equal(grid(...args),null);
});

test('an imported car may have a printed letter in the third position only in the supported importer class',()=>{
  // 국토교통부고시 제2025-755호 별표 1·4. Invented examples only.
  const imported = '07Z-2-00001-0002-1219';
  const parse = text => read({text:'⑪제원관리번호 '+text});
  for (const value of [imported,imported.replace('Z','J'),imported.replace('Z','P')]) {
    const {extra,e} = parse(value);
    for (const record of [extra,e]) assert.equal(record.specManagementNumber,value);
  }
  for (const value of ['07I','07O','07Q','17Z','0Z7','0ZP'].map(s=>s+imported.slice(3)).concat([
    imported.replace('-2-','-1-'),imported.replace('-1219','-1519'),imported.replace('-1219','-0219'),
    imported.slice(0,-1),imported+'1',imported+' 연락처',imported+'\n제원관리번호 '+code
  ])) {
    const {extra,e} = parse(value);
    for (const record of [extra,e]) assert.equal(record.specManagementNumber,null);
  }
});

test('a fused approval caption or displaced marker needs a single strong separately measured code',()=>{
  const scan = (top,caption,options={})=>{
    const {value=code,score=.98,dx=0,dy=0,other,text}=options;
    const words = [];
    function add(word,x,right,y,confidence=.98){
      words.push({symbols:[...word].map(text=>({text})),confidence,boundingBox:{vertices:box(x,right,y)}});
    }
    add(top,20,160,40,options.labelScore);
    if (caption) {
      if (Array.isArray(caption)) add(caption[0],0,18,62);
      add(typeof caption==='string'?caption:caption[1],22,166,62,options.captionScore);
    }
    add(value,206+dx,408+dx,(caption?62:40)+dy,score);
    if (other) add(other,420,500,62);
    return read({text,pages:[{blocks:[{paragraphs:[{words}]}]}]});
  };
  const exact = '(형식승인번호)';
  for (const [top,caption] of [
    ['12제원관리번호형식승인번호',null],['제원관리번호',['11',exact]],['제원관리번호','1제원승인번호)'],
    ['재원관리번호',exact],['0제원관리번호',exact],['02제원관리번호',exact]
  ]) {
    const {extra,e} = scan(top,caption);
    for (const record of [extra,e]) assert.equal(record.specManagementNumber,code);
  }
  for (const [top,caption,options] of [
    ['재원관리번호','(기타)',{}],['제원관리번호','1제원승인번호)',{score:.97}],
    ['12제원관리번호형식승인번호',null,{score:.94}],['재원관리번호',exact,{captionScore:.65}],
    ['재원관리번호',exact,{labelScore:.75}],['재원관리번호',exact,{value:code.slice(1)}],
    ['재원관리번호',exact,{other:'소유자'}],['재원관리번호',exact,{other:'연락처'}],
    ['재원관리번호',exact,{other:code}],['재원관리번호',exact,{dy:80}],['재원관리번호',exact,{dx:250}],
    ['재원관리번호',exact,{dx:-80}],['재원관리번호',exact,{text:'제원관리번호 '+code.slice(0,-1)+'5'}]
  ]) {
    const {extra,e} = scan(top,caption,options);
    for (const record of [extra,e]) assert.equal(record.specManagementNumber,null);
  }
  assert.equal(read({text:'재원관리번호\n(형식승인번호) '+code}).e.specManagementNumber,null);
});

function headerWords(lines) {
  const words=lines.flatMap(([y,parts])=>parts.map(([s,x,c=.98,h=24])=>{
    const vertices=[{x,y},{x:x+12*s.length,y},{x:x+12*s.length,y:y+h},{x,y:y+h}];
    return {confidence:c,boundingBox:{vertices},symbols:[...s].map(text=>({text}))};
  }));
  return read({pages:[{blocks:[{paragraphs:[{words}]}]}],text:''}).e;
}

test('measured split manufacture headings keep code, year-month and Korean model independent',()=>{
  const line=[['④',5],['차',25],['명짚',102],['랭글러',154],['⑤',385],['형식',410],['및',450],
    ['제작',470],['연',505],['JL74',593],['2023-02',810]];
  for(const last of ['연','연원','연월']) {
    const row=line.map(([s,x])=>[s==='연'?last:s,x]);
    const e=headerWords([[100,row]]);
    assert.equal(e.registrationFormat,'JL74');
    assert.equal(e.manufactureYearMonth,'2023-02');
    assert.equal(e.modelYear,null);
    assert.equal(e.model,'짚 랭글러');
  }
  for (const date of ['2023-13','2023-00','2023-02-18','2023','2023-2?']) {
    const e=headerWords([[100,[...line.slice(0,-1),[date,810]]]]);
    assert.equal(e.manufactureYearMonth,null);
  }
  const other=headerWords([[100,line.slice(0,-1)],[175,[['최초등록일',450],['2023-02',810]]]]);
  assert.equal(other.manufactureYearMonth,null);
});

test('model-year caption split onto an upper line must be inside the empty column',()=>{
  const title=[['④',5],['차',32],['명',103],['BMW',160],['X5',209],['2F91',620],['2018',805]];
  const head=[['형식',420],['및',465],['연식',508]];
  const e=headerWords([[80,head],[100,title]]);
  assert.equal(e.registrationFormat,'2F91');
  assert.equal(e.modelYear,'2018');
  assert.equal(e.model,'BMW X5');
  for (const caption of [[30,head],[80,head.map(([s,x])=>[s,x+260])]]) {
    assert.equal(headerWords([caption,[100,title]]).registrationFormat,null);
  }
});

test('a tall detached edge after a full year is not an extra digit in box five',()=>{
  const title=[['④',2],['차',32],['GV70',189],['⑤',370],['형식',400],['및',438],['모델',470],
    ['연도',505],['JK2',600],['-',639],['A',655],['2025',820]];
  const e=headerWords([[90,[...title,['1',945,.62,41]]]]);
  assert.equal(e.model,'GV70');
  assert.equal(e.modelYear,'2025');
  assert.equal(e.registrationFormat,'JK2-A');
  assert.equal(headerWords([[90,[...title,['1',870]]]]).modelYear,null);
});
