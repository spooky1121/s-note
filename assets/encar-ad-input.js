/* Strict, local-only parsing of a pasted Encar advertisement number or share address (v2.362).
   Nothing here performs a request. Callers rebuild the single official address from the ID. */
(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else if(root&&!root.SnoteEncarAdInput)root.SnoteEncarAdInput=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const ID=/^[1-9][0-9]{5,11}$/,MAX=2048;
 // Official detail formats only: the current share/mobile page and the PC/mobile detail view.
 const FEM_HOST='fem.encar.com',VIEW_HOSTS=new Set(['www.encar.com','m.encar.com']),VIEW_PATH='/dc/dc_cardetailview.do';
 const ID_KEYS=new Set(['carid','car_id','id']);
 const MESSAGES=Object.freeze({
  EMPTY:'엔카 공유 주소 또는 광고번호를 입력해 주세요.',
  TOO_LONG:'입력한 내용이 너무 깁니다. 공유 주소 하나만 붙여넣어 주세요.',
  INVALID_ID:'광고번호는 0으로 시작하지 않는 6~12자리 숫자입니다.',
  NOT_HTTPS:'https로 시작하는 엔카 광고 주소만 사용할 수 있습니다.',
  HOST:'엔카 공식 광고 주소가 아닙니다. 광고번호를 직접 입력해 주세요.',
  CREDENTIALS:'사용자 정보나 포트가 포함된 주소는 사용할 수 없습니다.',
  PATH:'엔카 광고 상세 주소 형식이 아닙니다. 광고번호를 직접 입력해 주세요.',
  AMBIGUOUS:'서로 다른 광고번호가 함께 들어 있습니다. 광고 하나의 주소나 번호만 입력해 주세요.',
  MULTIPLE:'주소가 여러 개 들어 있습니다. 광고 하나의 주소만 붙여넣어 주세요.',
  MALFORMED:'주소를 해석하지 못했습니다. 광고번호를 직접 입력해 주세요.'
 });
 const fail=code=>Object.freeze({ok:false,code,message:MESSAGES[code]});
 const done=id=>Object.freeze({ok:true,id,url:officialUrl(id)});
 function officialUrl(id){if(typeof id!=='string'||!ID.test(id))throw TypeError('INVALID_ID');return 'https://fem.encar.com/cars/detail/'+id+'?listAdvType=share&adnm=mo_detail_url';}
 // Digit runs that could be read as a different advertisement number by a person.
 function idRuns(text){return (text.match(/(?<![0-9])[1-9][0-9]{5,11}(?![0-9])/g)||[]);}
 function parseUrl(raw){
  if(/[\u0000- \u007f-\u009f\\]/.test(raw))return fail('MALFORMED');
  if(!/^https:\/\//i.test(raw))return /^[a-z][a-z0-9+.-]*:/i.test(raw)||raw.startsWith('//')?fail('NOT_HTTPS'):fail('MALFORMED');
  const authority=raw.slice(8).split(/[/?#]/,1)[0];
  if(authority.includes('@'))return fail('CREDENTIALS');
  if(/:/.test(authority))return fail('CREDENTIALS');
  const host=authority.toLowerCase();
  if(host!==FEM_HOST&&!VIEW_HOSTS.has(host))return fail('HOST');
  let url;try{url=new URL(raw);}catch{return fail('MALFORMED');}
  if(url.protocol!=='https:'||url.hostname!==host)return fail('HOST');
  if(url.username||url.password||url.port)return fail('CREDENTIALS');
  const keyed=[];
  for(const [key,value]of url.searchParams){if(ID_KEYS.has(key.toLowerCase()))keyed.push(value);}
  let id;
  if(host===FEM_HOST){
   const match=url.pathname.match(/^\/cars\/detail\/([0-9]+)\/?$/);if(!match)return fail('PATH');
   id=match[1];if(!ID.test(id))return fail('INVALID_ID');
   if(keyed.length)return fail('AMBIGUOUS');
  }else{
   if(url.pathname!==VIEW_PATH)return fail('PATH');
   if(keyed.length!==1)return fail(keyed.length?'AMBIGUOUS':'PATH');
   id=keyed[0];if(!ID.test(id))return fail('INVALID_ID');
  }
  let hash='';try{hash=decodeURIComponent(url.hash);}catch{return fail('MALFORMED');}
  if(idRuns(hash).some(value=>value!==id))return fail('AMBIGUOUS');
  return done(id);
 }
 function parse(input){
  if(typeof input!=='string')return fail('EMPTY');
  const text=input.trim();
  if(!text)return fail('EMPTY');
  if(text.length>MAX)return fail('TOO_LONG');
  // Full-width digits are normalised for a bare number only; addresses are never rewritten.
  const digits=text.normalize('NFKC');
  if(/^[0-9]+$/.test(digits))return ID.test(digits)?done(digits):fail('INVALID_ID');
  const tokens=text.split(/\s+/),links=tokens.filter(token=>/^[a-z][a-z0-9+.-]*:\/\//i.test(token)||token.startsWith('//'));
  if(tokens.length===1){
   if(/^(?:fem|www|m)\.encar\.com(?:[/?#]|$)/i.test(text)||/^encar\.com(?:[/?#]|$)/i.test(text))return fail('NOT_HTTPS');
   return parseUrl(text);
  }
  // Shared text such as "<vehicle name> https://fem.encar.com/cars/detail/..." keeps exactly one address.
  if(links.length!==1)return fail(links.length?'MULTIPLE':'MALFORMED');
  const result=parseUrl(links[0]);if(!result.ok)return result;
  const rest=tokens.filter(token=>token!==links[0]).join(' ');
  if(idRuns(rest).some(value=>value!==result.id))return fail('AMBIGUOUS');
  return result;
 }
 function googleSearchUrl(plate){
  if(typeof plate!=='string'||!plate||plate.length>20||/[\u0000-\u001f\u007f"]/.test(plate))throw TypeError('INVALID_PLATE');
  // Only the vehicle number and the Encar keyword are sent, and only after the user clicks.
  return 'https://www.google.com/search?q='+encodeURIComponent('"'+plate+'" 엔카');
 }
 return Object.freeze({parse,officialUrl,googleSearchUrl,messages:MESSAGES});
});
