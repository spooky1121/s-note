'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('./encar/node_modules/jsdom');
const source=fs.readFileSync(path.join(__dirname,'../assets/accountant-navigation.js'),'utf8');
function fixture(){
 const dom=new JSDOM('<!doctype html><body><nav id="desktop"></nav><nav id="drawer"></nav><nav id="tabs"></nav></body>',{runScripts:'outside-only',url:'https://navigation.synthetic.invalid/'}),w=dom.window;
 w.matchMedia=()=>({matches:true,addEventListener(){}});w.eval(source);
 const calls=[],api=w.SnoteAccountantNavigation,host=id=>w.document.getElementById(id),render=(id,route,extra={})=>api.renderMenu(host(id),{route,navigate:page=>calls.push(page),...extra});
 return {dom,w,api,calls,host,render,close:()=>dom.window.close()};
}
const trigger=host=>host.querySelector('[data-accountant-group-toggle="vehicles"]');
const children=host=>host.querySelector('[data-accountant-group="vehicles"] .snote-acct-nav-children');

test('accountant vehicle management groups the two existing destinations once and retains the remaining menu access',()=>{
 const f=fixture();try{
  f.render('desktop','dashboard');const host=f.host('desktop'),group=host.children[1];
  assert.equal(group.dataset.accountantGroup,'vehicles');assert.equal(trigger(host).dataset.navLabel,'차량 관리');
  assert.deepEqual([...children(host).querySelectorAll('[data-page]')].map(e=>[e.dataset.page,e.dataset.navLabel]),[['buy','매입관리'],['sell','판매완료']]);
  assert.equal(host.querySelector('[data-accountant-group="documents"] [data-page="buy"], [data-accountant-group="documents"] [data-page="sell"]'),null);
  assert.deepEqual([...host.querySelectorAll('[data-page]')].map(e=>e.dataset.page),['dashboard','buy','sell','contractArchive','dealerForms','companyListings','acctOperations','acctScanner','acctBank','acctTax','inventoryFinance','acctLookup','acctDealerIncome','monthly','acctInfo']);
  assert.equal(trigger(host).hasAttribute('data-page'),false);
  assert.equal(f.api.menuPages.includes('vehicles'),false,'The parent is not a new route or authorization target');
  assert.equal(f.api.label('buy'),'매입·매도');assert.equal(f.api.label('sell'),'매입·매도');
 }finally{f.close();}
});

test('direct entry to purchase, sold or customer pages reveals the corresponding existing destination',()=>{
 for(const route of['buy','sell','acctCustomers']){
  const f=fixture();try{
   f.render('desktop',route);const host=f.host('desktop'),selected=route==='sell'?'sell':'buy';
   assert.equal(trigger(host).getAttribute('aria-expanded'),'true');assert.equal(children(host).hidden,false);assert.equal(children(host).inert,false);assert.equal(children(host).getAttribute('aria-hidden'),'false');
   assert.deepEqual([...host.querySelectorAll('[aria-current="page"]')].map(e=>e.dataset.page),[selected]);
   assert.equal(host.querySelector('[data-accountant-group-toggle="documents"]').getAttribute('aria-expanded'),'false');
   assert.equal(host.querySelector('[data-accountant-group-toggle="settlement"]').getAttribute('aria-expanded'),'false');
  }finally{f.close();}
 }
});

test('disclosure never navigates, preserves same-route closure and reopens after choosing another vehicle page',()=>{
 const f=fixture();try{
  f.render('desktop','buy');const host=f.host('desktop');trigger(host).click();
  assert.deepEqual(f.calls,[]);assert.equal(children(host).hidden,true);assert.equal(children(host).inert,true);
  f.render('desktop','buy');assert.equal(trigger(host).getAttribute('aria-expanded'),'false');
  f.render('desktop','sell');assert.equal(trigger(host).getAttribute('aria-expanded'),'true');
  children(host).querySelector('[data-page="buy"]').click();children(host).querySelector('[data-page="sell"]').click();
  assert.deepEqual(f.calls,['buy','sell']);
 }finally{f.close();}
});

test('desktop and mobile disclosures have separate state and unique valid accessibility targets',()=>{
 const f=fixture();try{
  f.render('desktop','buy');f.render('drawer','dashboard',{hideScanner:true});
  assert.equal(f.host('drawer').querySelector('[data-page="acctScanner"]'),null);
  assert.equal(trigger(f.host('desktop')).getAttribute('aria-expanded'),'true');assert.equal(trigger(f.host('drawer')).getAttribute('aria-expanded'),'false');
  trigger(f.host('desktop')).click();trigger(f.host('drawer')).click();
  assert.equal(trigger(f.host('desktop')).getAttribute('aria-expanded'),'false');assert.equal(trigger(f.host('drawer')).getAttribute('aria-expanded'),'true');
  const controls=[...f.w.document.querySelectorAll('[aria-controls]')].map(e=>e.getAttribute('aria-controls'));
  assert.equal(new Set(controls).size,controls.length);
  for(const id of controls)assert(f.w.document.getElementById(id));
 }finally{f.close();}
});

test('the existing purchase/sale/customer tabs and customer alias remain available',()=>{
 const f=fixture();try{
  f.render('desktop','acctCustomers');assert.equal(trigger(f.host('desktop')).getAttribute('aria-expanded'),'true');
  f.api.renderTabs(f.host('tabs'),{route:'acctCustomers',navigate:page=>f.calls.push(page)});
  assert.deepEqual([...f.host('tabs').children].map(e=>[e.dataset.page,e.textContent]),[['buy','매입 관리'],['sell','판매 완료'],['acctCustomers','고객']]);
  assert.equal(f.host('tabs').querySelector('[aria-current="page"]').dataset.page,'acctCustomers');
  f.host('tabs').querySelector('[data-page="acctCustomers"]').click();assert.deepEqual(f.calls,['acctCustomers']);
 }finally{f.close();}
});

test('authentication reset clears old disclosure preferences before restoring a vehicle page',()=>{
 const f=fixture();try{
  f.render('desktop','sell');trigger(f.host('desktop')).click();assert.equal(trigger(f.host('desktop')).getAttribute('aria-expanded'),'false');
  f.w.dispatchEvent(new f.w.Event('snote:auth-reset'));f.render('desktop','sell');
  assert.equal(trigger(f.host('desktop')).getAttribute('aria-expanded'),'true');
  assert.equal(f.host('desktop').querySelector('[data-page="sell"]').getAttribute('aria-current'),'page');
  assert.equal(f.w.document.querySelectorAll('[data-accountant-group="vehicles"]').length,1);
 }finally{f.close();}
});
