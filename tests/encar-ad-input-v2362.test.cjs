'use strict';
// v2.362 pasted Encar advertisement parser. Pure and offline: no request is made.
// Run: node --test tests/encar-ad-input-v2362.test.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const input=require('../assets/encar-ad-input.js');
const ID='43123456',OTHER='43123457',OFFICIAL=id=>'https://fem.encar.com/cars/detail/'+id+'?listAdvType=share&adnm=mo_detail_url';
const ok=(value,id=ID)=>{const result=input.parse(value);assert.equal(result.ok,true,JSON.stringify(value)+' → '+JSON.stringify(result));assert.equal(result.id,id);assert.equal(result.url,OFFICIAL(id),'Only the rebuilt official address is returned');};
const no=(value,code)=>{const result=input.parse(value);assert.equal(result.ok,false,JSON.stringify(value)+' must be refused');assert.equal(result.id,undefined);assert.equal(result.url,undefined);if(code)assert.equal(result.code,code,JSON.stringify(value));assert.equal(typeof result.message,'string');assert(result.message.length>0);};

test('bare advertisement numbers: 6-12 digits, no leading zero',()=>{
 ok(ID);ok('  '+ID+'\n');ok('123456','123456');ok('123456789012','123456789012');ok('４３１２３４５６');
 for(const value of ['12345','1234567890123','012345678','0','-43123456','43123456.0','4312 3456','４３１２３４５６７８９０１２３'])no(value);
 no('','EMPTY');no('   ','EMPTY');no(null,'EMPTY');no(undefined,'EMPTY');no(43123456,'EMPTY');
});

test('official detail addresses (fem share, PC and mobile view)',()=>{
 ok('https://fem.encar.com/cars/detail/'+ID);ok('https://fem.encar.com/cars/detail/'+ID+'/');ok(OFFICIAL(ID));
 ok('https://fem.encar.com/cars/detail/'+ID+'?pageid=dc_carsearch&listAdvType=pic&wtClick_korList=015');
 ok('HTTPS://FEM.ENCAR.COM/cars/detail/'+ID);
 ok('https://www.encar.com/dc/dc_cardetailview.do?pageid=dc_carsearch&listAdvType=pic&carid='+ID+'&view_type=normal');
 ok('https://m.encar.com/dc/dc_cardetailview.do?carid='+ID);ok('https://www.encar.com/dc/dc_cardetailview.do?carId='+ID);
 ok('https://fem.encar.com/cars/detail/'+ID+'#photos');ok('https://fem.encar.com/cars/detail/'+ID+'#'+ID);
});

test('shared text keeps exactly one address and no conflicting number',()=>{
 ok('[엔카] 그랜저 IG 2.5 https://fem.encar.com/cars/detail/'+ID+'?listAdvType=share');
 ok('광고번호 '+ID+' https://fem.encar.com/cars/detail/'+ID);
 ok('2019년식 54,000km https://fem.encar.com/cars/detail/'+ID,ID);
 no(OTHER+' https://fem.encar.com/cars/detail/'+ID,'AMBIGUOUS');
 no('https://fem.encar.com/cars/detail/'+ID+' https://fem.encar.com/cars/detail/'+OTHER,'MULTIPLE');
 no('https://fem.encar.com/cars/detail/'+ID+' https://fem.encar.com/cars/detail/'+ID,'MULTIPLE');
 no('차량 확인 부탁드립니다','MALFORMED');
});

test('scheme, host, credentials and port are strict',()=>{
 no('http://fem.encar.com/cars/detail/'+ID,'NOT_HTTPS');no('fem.encar.com/cars/detail/'+ID,'NOT_HTTPS');no('www.encar.com/dc/dc_cardetailview.do?carid='+ID,'NOT_HTTPS');
 no('//fem.encar.com/cars/detail/'+ID,'NOT_HTTPS');no('javascript:alert('+ID+')','NOT_HTTPS');no('data:text/html,'+ID,'NOT_HTTPS');no('ftp://fem.encar.com/cars/detail/'+ID,'NOT_HTTPS');
 for(const host of ['fem.encar.com.example','evil.example','encar.com','fem.encar.co','xn--fem-encar.com','fem.encar.com.','sub.fem.encar.com','fem-encar.com','ｆｅｍ.encar.com','fem.encаr.com'])no('https://'+host+'/cars/detail/'+ID);
 no('https://user@fem.encar.com/cars/detail/'+ID,'CREDENTIALS');no('https://user:pass@fem.encar.com/cars/detail/'+ID,'CREDENTIALS');no('https://evil.example@fem.encar.com/cars/detail/'+ID,'CREDENTIALS');no('https://fem.encar.com@evil.example/cars/detail/'+ID,'CREDENTIALS');
 no('https://fem.encar.com:443/cars/detail/'+ID,'CREDENTIALS');no('https://fem.encar.com:8443/cars/detail/'+ID,'CREDENTIALS');
 no('https://fem.encar.com\\@evil.example/cars/detail/'+ID,'MALFORMED');no('https://fem.encar.com/cars/detail/'+ID+'\u0000','MALFORMED');
});

test('only the detail path; confusing duplicate IDs are refused',()=>{
 for(const pathname of ['/cars/list/'+ID,'/cars/detail/'+ID+'/photos','/cars/detail/','/cars/detail/abc','/cars/detail/%34%33123456','/Cars/Detail/'+ID,'/cars/detail/'+ID+'/'+OTHER,'/'])no('https://fem.encar.com'+pathname);
 no('https://fem.encar.com/cars/detail/012345678','INVALID_ID');no('https://fem.encar.com/cars/detail/12345','INVALID_ID');
 no('https://www.encar.com/dc/dc_carsearchlist.do?carid='+ID,'PATH');no('https://www.encar.com/dc/dc_cardetailview.do','PATH');no('https://m.encar.com/dc/dc_cardetailview.do?carid=0'+ID,'INVALID_ID');
 no('https://fem.encar.com/cars/detail/'+ID+'?carid='+OTHER,'AMBIGUOUS');no('https://fem.encar.com/cars/detail/'+ID+'?carid='+ID,'AMBIGUOUS');no('https://fem.encar.com/cars/detail/'+ID+'?id='+OTHER,'AMBIGUOUS');
 no('https://www.encar.com/dc/dc_cardetailview.do?carid='+ID+'&carid='+OTHER,'AMBIGUOUS');no('https://www.encar.com/dc/dc_cardetailview.do?carid='+ID+'&carid='+ID,'AMBIGUOUS');no('https://www.encar.com/dc/dc_cardetailview.do?carid='+ID+'&CARID='+OTHER,'AMBIGUOUS');
 no('https://fem.encar.com/cars/detail/'+ID+'#'+OTHER,'AMBIGUOUS');no('https://www.encar.com/dc/dc_cardetailview.do?carid='+ID+'#car='+OTHER,'AMBIGUOUS');
 no('https://fem.encar.com/cars/detail/'+ID+'?x='+'a'.repeat(2100),'TOO_LONG');
});

test('Google search address carries only the plate and the Encar keyword',()=>{
 assert.equal(input.googleSearchUrl('12가3456'),'https://www.google.com/search?q='+encodeURIComponent('"12가3456" 엔카'));
 const url=new URL(input.googleSearchUrl('123가4567'));assert.equal(url.origin,'https://www.google.com');assert.equal(url.pathname,'/search');assert.deepEqual([...url.searchParams.keys()],['q']);assert.equal(url.searchParams.get('q'),'"123가4567" 엔카');
 for(const bad of ['','a"b','x\n','1'.repeat(21),null,12])assert.throws(()=>input.googleSearchUrl(bad));
 assert.throws(()=>input.officialUrl('012345'));
});

test('browser build exposes one frozen global without side effects',()=>{
 const code=fs.readFileSync(path.join(__dirname,'../assets/encar-ad-input.js'),'utf8'),calls=[],sandbox={window:{},fetch:()=>calls.push('fetch'),XMLHttpRequest:function(){calls.push('xhr');},navigator:{clipboard:{readText:()=>calls.push('read')}}};
 vm.runInNewContext(code,sandbox);assert.equal(Object.isFrozen(sandbox.window.SnoteEncarAdInput),true);assert.equal(sandbox.window.SnoteEncarAdInput.parse(ID).id,ID);assert.deepEqual(calls,[],'Parsing never contacts the network or reads the clipboard');
 assert.doesNotMatch(code,/fetch\(|XMLHttpRequest|readText|clipboard/,'Parser source has no network or clipboard access');
});
