// New purchase only. No vehicle writes, keys, VINs, plates or document images
// are needed for this authenticated reference lookup.
(() => {
  'use strict';
  const by = id => document.getElementById(id);
  const won = value => value.toLocaleString('ko-KR') + '원';
  const lookup = window.SnoteVehiclePriceLookup, values = window.SnoteVehicleStandardValue;
  function mount(s) {
    const {get,events:{signal}}=s;
    const section=document.createElement('section');
    section.className='purchase-valuation';
    section.hidden=true;
    section.innerHTML=`
      <strong>2027년 시가표준액 대조</strong>
      <div class="purchase-tax-row">
        <label>국산·외산<select id="pv-origin"><option value="">선택</option><option value="domestic">국산</option><option value="imported">외산</option></select></label>
        <label>최초 제작연도<input id="pv-year" type="text" inputmode="numeric" maxlength="4" placeholder="예) 2024"></label>
        <label>모델연도 (제작연도 미상 시)<input id="pv-model-year" type="text" inputmode="numeric" maxlength="4" placeholder="등록증 모델연도"></label>
        <label>제작사<input id="pv-make" type="text" maxlength="100"></label>
        <label>등록증 형식<input id="pv-format" type="text" maxlength="160"></label>
        <label>등록증 차명<input id="pv-name" type="text" maxlength="160"></label>
        <label>연료원<input id="pv-fuel" type="text" maxlength="40" placeholder="예) 전기"></label>
        <label>기종명 (선택)<input id="pv-model" type="text" maxlength="160"></label>
        <label>용도 이력<select id="pv-history"><option value="unknown">이력 확인 필요</option><option value="unchanged">용도 변경 없음</option><option value="dealer">매매업자에게서 상품차 매입</option><option value="changed">영업용·비영업용 변경</option><option value="new">신조차</option><option value="revived">말소부활</option><option value="modified">구조변경</option></select></label>
      </div>
      <label hidden>판매 매매업자가 취득하기 전 용도<select id="pv-prior"><option value="">선택</option><option value="private">비영업용</option><option value="business">영업용</option></select></label>
      <div class="purchase-tax-row" id="pv-years" hidden></div>
      <small id="pv-identity"></small>
      <label hidden>고시 후보 · 등록증과 대조 후 선택<select id="pv-candidates"></select></label>
      <div id="pv-match" role="status"></div>
      <button type="button" id="pv-retry" hidden>다시 조회</button>
      <p id="pv-comparisons" hidden></p>
      <div id="pv-fallback" hidden>
        <small>① 기종별 기준가격 확인 → ② 증빙한 최초 취득가격과 잔가율 적용 → ③ 자료가 없거나 불분명하면 관할 등록관청에 확인하세요.</small>
        <label>최초 취득가격 (원) <input id="pv-initial" type="text" inputmode="numeric" class="detail-money-input" autocomplete="off" placeholder="증빙된 최초 취득가격"></label>
        <label class="purchase-tax-check"><input id="pv-initial-ok" type="checkbox">적용 가능한 기종별 가격이 없고 최초 취득가격 증빙을 확인했습니다.</label>
      </div>
      <div id="pv-value"></div>
      <button type="button" id="pv-override" hidden aria-controls="new-tax-standard">확인한 시가표준액 직접 입력</button>
      <small>행정안전부 고시 제2026-87호 · 훈령 제477호</small>`;
    s.panel.querySelector('details').before(section);
    const el=id=>by('pv-'+id), standard=get('standard'), choices=el('candidates');
    let key='',timer,seq=0,waiting=false,decision={},rows=[],match=null,selected=null,autoStandard=false,override=false,year=null,evidence={};
    const originals=new Map();
    const live=()=>!signal.aborted && section.isConnected && s.actor===currentUser && by('overlay').classList.contains('open');
    signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    function fill(d) {
      evidence=d||{};
      originals.set('make',snote98Choice('make'));
      originals.set('name',snote98UsingOcrTitle()?by('new-model').value:snote98Choice('group'));
      originals.set('format',by('new-registration-format').value);
      originals.set('year',by('new-manufacture-year-month').value.slice(0,4));
      for (const k of ['category','use']) if(Object.hasOwn(evidence,k))get(k).value=evidence[k]||'';
      for (const k of ['make','name','format','fuel','origin']) el(k).value=evidence[k]||'';
      originals.set('model-year',by('new-year').value);
      el('model-year').value=evidence.modelYear||'';
      el('year').value=evidence.manufactureYear||originals.get('year')||'';
      key='';
      updateAddSummary();
    }
    function fromForm(id,next){
      if(!originals.has(id)||originals.get(id)!==next){
        originals.set(id,next);
        el(id).value=next||'';
      }
    }
    const show=(id,text)=>{if(el(id).textContent!==text)el(id).textContent=text;};
    function clearAuto(){
      if(autoStandard)standard.value=standard.dataset.lastValidMoney='';
      autoStandard=false;standard.readOnly=false;el('override').hidden=true;
    }
    function resetLookup(){
      clearTimeout(timer);seq++;waiting=false;clearAuto();decision={};rows=[];selected=match=null;
      el('comparisons').hidden=true;show('comparisons','');
      el('fallback').hidden=true;el('initial').value='';el('initial-ok').checked=false;
      choices.replaceChildren();choices.parentElement.hidden=true;el('retry').hidden=true;
      show('value','');show('match','');
    }
    function query(input,detail){
      resetLookup();
      if(!input.category || (!input.format && input.name.length<2 && input.model.length<2)){
        show('match','차량 형식/과표 확인 필요 · 차종과 형식 또는 차명을 입력하세요.');return;
      }
      waiting=true;show('match','공식 기준가격 조회 중…');
      const ticket=seq;
      timer=setTimeout(async()=>{
        if(!live())return;
        try{
          const found=await lookup.purchaseLookup(input,window.snoteVehicleTaxonomyBridge,values.rules,detail);
          if(!live()||ticket!==seq)return;
          decision=found.decision;
          const result=found.result;
          rows=result.strict?result.match?[result.match]:[]:result.candidates;
          match=result.match;selected=decision.row;
          if(decision.comparisons?.length){
            el('comparisons').hidden=false;
            show('comparisons','레이 EV W 형식 미등재 · 비교 전용 (자동 적용 안 함) · '+decision.comparisons.map(r=>r.format+' '+won(r.priceWon)).join(' / '));
          }
          el('fallback').hidden=!decision.fallback;
          el('initial-ok').disabled=el('initial').disabled=!decision.canUseInitial;
          choices.add(new Option('선택 안 함 · '+result.total+'건',''));
          for (const [i,row] of rows.entries()) choices.add(new Option([row.make,row.name||row.model,row.format,row.fuel,won(row.priceWon),'행 '+row.row].filter(Boolean).join(' · '),String(i)));
          choices.parentElement.hidden=!rows.length;
          choices.value=selected?String(rows.indexOf(selected)):'';
          if(decision.fallback)show('match','형식 미등재 · '+(rows.length?'기종별 기준가격을 대조해 선택하세요.':decision.canUseInitial?'기종별 가격 없음 · 최초 취득가격 확인 필요':'기종명을 구체적으로 입력하세요.'));
          else if(result.strict&&!selected)show('match','확인 필요 · 테슬라 등급·형식·차종·연료·용도를 대조하세요.');
          else if(!selected)show('match','차량 형식/과표 확인 필요 · '+(rows.length?(result.total>rows.length?'상위 '+rows.length+'건입니다. 검색 조건을 확인하세요.':'등록증과 일치하는 후보를 직접 선택하세요.'):'일치하는 차량이 없습니다.'));
        }catch{
          if(!live()||ticket!==seq)return;
          el('retry').hidden=false;show('match','차량 형식/과표 확인 필요 · 기준가격 조회 실패');
        }finally{
          if(live()&&ticket===seq){waiting=false;updateAddSummary();}
        }
      },300);
    }
    choices.addEventListener('change',()=>{
      selected=choices.value===''?null:rows[Number(choices.value)];
      decision={...decision,reason:'',method:'manual',inferredOrigin:null};
      clearAuto();show('match',selected?'':'차량 형식/과표 확인 필요');show('value','');
      updateAddSummary();
    },{signal});
    el('initial').addEventListener('input',()=>{el('initial-ok').checked=false;},{signal});
    el('retry').addEventListener('click',()=>{key='';updateAddSummary();},{signal});
    el('override').addEventListener('click',()=>{
      if(el('override').hidden||!live())return;
      override=autoStandard;
      clearAuto();
      standard.value=standard.dataset.lastValidMoney='';
      if(override)standard.closest('details').open=true;
      updateAddSummary();
      if(override)standard.focus();
    },{signal});
    function history(age,changed){
      const years=el('years');
      years.hidden=!changed;
      if(!changed)return;
      const count=Number.isInteger(age)&&age>0&&age<=20?age+1:0;
      if(years.childElementCount!==count){
        years.replaceChildren();
        for(let i=0;i<count;i++){
          const label=document.createElement('label'), select=document.createElement('select');
          label.append(String(2027-age+i)+'년',select);years.append(label);
          for(const [k,v] of [['','용도 선택'],['private','비영업용'],['business','영업용']])select.add(new Option(v,k));
        }
      }
      return [...years.querySelectorAll('select')].map(field=>field.value);
    }
    function sync(acquiredOn,category,use){
      const activeYear=acquiredOn.slice(0,4);
      if(year!==activeYear){
        if(year!==null){standard.value=standard.dataset.lastValidMoney='';get('exception').value='';override=false;}
        resetLookup();key='';year=activeYear;
      }
      section.hidden=year!=='2027';
      if(section.hidden)return null;
      const manufactureYearMonth=by('new-manufacture-year-month').value;
      const build=manufactureYearMonth.slice(0,4);
      const make=snote98Choice('make'), name=snote98UsingOcrTitle()?by('new-model').value:snote98Choice('group');
      fromForm('make',make);fromForm('name',name);fromForm('format',by('new-registration-format').value);fromForm('year',build);
      if(!Object.hasOwn(evidence,'modelYear'))fromForm('model-year',by('new-year').value);
      const input={year:2027,category};
      for(const k of ['origin','make','name','format','fuel','model'])input[k]=el(k).value.trim();
      const state=el('history').value,manufactureYear=el('year').value.trim();
      el('prior').parentElement.hidden=state!=='dealer';
      const modelYear=el('model-year').value.trim();
      const dates={acquiredOn,manufactureYear,manufactureYearMonth,modelYear};
      const detail={...dates,use,generation:snote98Choice('generation'),grade:snote98Choice('grade'),
        subgrade:typeof snote282GradeRecord==='function'?snote282GradeRecord('new')?.subgrade||'':''};
      const next=JSON.stringify([input,detail]);
      if(next!==key){key=next;query(input,detail);}
      let age;
      try{age=values.yearBasis(dates).age;}catch{/* Show the validation error once a price is selected. */}
      const annualUses=history(age,state==='changed');
      const identity={acquiredOn,modelYear:modelYear||null,firstRegistrationDate:evidence.firstRegistrationDate||null,
        manufactureYear,manufactureYearMonth:manufactureYearMonth||null,engineType:evidence.engineType||null,
        seatingCapacity:evidence.seatingCapacity??null,maxPayloadKg:evidence.maxPayloadKg??null,
        displacementCc:evidence.displacementCc??null,grossWeightKg:evidence.grossWeightKg??null,
        specManagementNumber:evidence.specManagementNumber||null};
      show('identity',[identity.modelYear&&'모델연식 '+identity.modelYear,identity.manufactureYearMonth&&'제작연월 '+identity.manufactureYearMonth,
        identity.firstRegistrationDate&&'최초등록 '+identity.firstRegistrationDate,
        identity.engineType&&'원동기 '+identity.engineType,identity.seatingCapacity&&'정원 '+identity.seatingCapacity+'명',
        identity.maxPayloadKg!=null&&'적재량 '+identity.maxPayloadKg+'kg',
        identity.displacementCc!=null&&'배기량 '+identity.displacementCc+'cc',identity.grossWeightKg!=null&&'총중량 '+identity.grossWeightKg+'kg',
        identity.specManagementNumber&&'제원관리번호 '+identity.specManagementNumber].filter(Boolean).join(' · '));
      const info={identity,history:state,query:input,rawFormat:by('new-registration-format').value||input.format,searchFormat:decision.searchFormat||input.format,
        lookupYear:input.year,method:decision.method||'review',requiresReview:!!input.format};
      const initial=decision.canUseInitial&&el('initial-ok').checked&&readDetailMoney(el('initial').value);
      if(!selected&&!initial){
        clearAuto();info.standardSource=standard.value?'manual':null;
        if(info.standardSource)info.method='authority';
        return info;
      }
      const row=selected||{origin:input.origin,category,priceWon:initial,sheet:null,row:null,make:input.make,name:input.name,format:null};
      info.method=initial?'initialPrice':row.kind==='model'?'model':decision.reason?'likely':row===match?(decision.method||'exact'):'manual';
      info.source=lookup.source;
      info.selection={sheet:row.sheet,row:row.row,make:row.make,name:row.name,format:row.format,model:row.model,
        origin:row.origin,category:row.category,fuel:row.fuel,priceWon:row.priceWon,matched:info.method};
      if(decision.reason)info.selection.reason=decision.reason;
      if(decision.inferredOrigin)info.selection.originSource='official';
      const matchLabel=initial?'최초 취득가격 증빙':info.method==='model'?'기종별 기준가격 대조':info.method==='tesla-003-2027'?'2027 테슬라 형식 별칭 003 → 3':decision.reason?'유력 · '+decision.reason:row===match?(row.eco?'6개 항목 일치':'5개 항목 일치 (일반표에 연료원 없음)'):'직접 선택';
      show('match',[matchLabel,decision.inferredOrigin&&(row.origin==='domestic'?'고시표 국산':'고시표 외산'),row.make,row.name||row.model,row.format&&'형식 '+row.format,row.fuel,row.sheet&&row.sheet+' '+row.row+'행'].filter(Boolean).join(' · '));
      let text=(initial?'증빙 최초 취득가격 ':'공식 기준가격 ')+won(row.priceWon);
      try{
        if(!input.origin&&!decision.inferredOrigin)throw Error('국산·외산 구분을 확인해 주세요.');
        if(identity.firstRegistrationDate && (identity.firstRegistrationDate>acquiredOn ||
            identity.firstRegistrationDate.slice(0,4)<(manufactureYear||build)))
          throw Error('최초등록일과 제작연도를 확인해 주세요.');
        const calculation=values.calculate({...dates,category,origin:row.origin,use,history:state,
          priorUse:el('prior').value,annualUses,priceWon:row.priceWon,initialPrice:!!initial});
        const {table,appliedUse,age,standardWon,warning,rateText}=calculation;
        if(!initial&&table===15 && row.standards?.[appliedUse]?.[Math.min(age,20)]!==standardWon)
          throw Error('DB 기준액과 계산 결과가 다릅니다. 관할 등록기관에 확인하세요.');
        info.calculation=calculation;
        text+=' · '+(calculation.yearSource==='modelYear'?'모델연도 ':'제작연도 ')+calculation.basisYear+'년 · '+(age===0?'1년 미만':'경과 '+age+'년')+' 잔가율 '+rateText+' · 차량 최저 과표(시가표준액) '+won(standardWon);
        if(warning)text+=' · 잠정 · '+warning;
        if(autoStandard||(!override&&!standard.value)){
          standard.value=standard.dataset.lastValidMoney=standardWon.toLocaleString('ko-KR');
          standard.readOnly=true;autoStandard=true;
        }else text+=standard.value?' · 직접 입력한 시가표준액 적용 중':' · 확인한 시가표준액을 입력하세요.';
        el('override').hidden=false;
        show('override',autoStandard?'확인한 시가표준액 직접 입력':'DB 시가표준액 다시 적용');
      }catch(error){
        clearAuto();
        if (state==='unknown' && error.code==='HISTORY_REQUIRED') info.needsHistory=true;
        text+=' · 차량 형식/과표 확인 필요 · '+error.message;
      }
      show('value',text);
      info.standardSource=autoStandard?(initial?'initialPrice':'db'):standard.value?'manual':null;
      return info;
    }
    function dates(){
      const month=by('new-manufacture-year-month').value, acquiredOn=by('new-purchase-date').value;
      const made=month.slice(0,4)||(section.hidden?evidence.manufactureYear:el('year').value);
      const model=section.hidden?(Object.hasOwn(evidence,'modelYear')?evidence.modelYear:by('new-year').value):el('model-year').value;
      const validYear=value=>/^(19|20)\d{2}$/.test(value)?value:null;
      return {acquiredOn:acquiredOn||null,manufactureYear:validYear(made),modelYear:validYear(model),
        firstRegistrationDate:evidence.firstRegistrationDate||null};
    }
    return {fill,sync,dates,waiting:()=>waiting};
  }
  window.SnotePurchaseValuation=Object.freeze({mount});
})();
