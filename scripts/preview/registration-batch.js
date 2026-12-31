// This isolated page has no S-NOTE client, file access, OCR route or keys.
// Only a user-opened production tab may supply one final numeric report.
(()=>{
  'use strict';
  const production='https://s-note.kr';
  const button=document.querySelector('#launch'),status=document.querySelector('output');
  let child,paired=false,spent=false,timer;
  button.onclick=()=>{
    if(child&&!child.closed||spent)return;
    clearInterval(timer);paired=false;
    child=window.open(production+'/','_blank');
    if(!child){status.textContent='새 창을 열지 못했습니다.';return;}
    status.textContent='운영 S-NOTE에서 관리자로 로그인하고 자동차 등록증 화면의 전체 검사를 여세요. 이 창을 닫으면 통계 공유가 중단됩니다.';
    let attempts=0;
    timer=setInterval(()=>{
      if(child.closed||paired||++attempts>120){clearInterval(timer);return;}
      child.postMessage('snote-audit-receiver',production);
    },500);
  };
  window.addEventListener('message',async event=>{
    if(!child||child.closed||spent||event.origin!==production||event.source!==child)return;
    if(event.data==='snote-audit-connected'){
      paired=true;clearInterval(timer);
      status.textContent='운영 창에 연결됐습니다. 직접 동의한 경우에만 검사 종료 후 숫자 집계 한 건을 받습니다.';
      return;
    }
    if(!paired||event.data?.type!=='snote-audit-finished')return;
    const summary=window.SnoteRegistrationSummary.aggregate(event.data.summary);
    if(!summary)return;
    spent=true;button.disabled=true;
    let ok=false;
    try{
      const result=await fetch('/batch-summary',{method:'POST',mode:'same-origin',credentials:'same-origin',
        referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(summary)});
      ok=result.status===204;
    }catch{}
    status.textContent=ok?'완료된 검사의 숫자 집계만 받았습니다.':'통계 수신을 확인하지 못했습니다. 재전송하지 않습니다.';
    if(!child.closed)child.postMessage(ok?'snote-audit-saved':'snote-audit-error',production);
  });
})();
