'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('./encar/node_modules/jsdom');
const {create}=require('../assets/vehicle-list-workflow.js');
const key='company-A/dealer-A/session-A/buy',fingerprint='query:차량|status:판매중|month:2026-11|sort:purchase|page:2';
function fixture(){
 const dom=new JSDOM('<!doctype html><div id="workspace"><main id="list-screen"><input id="search" value="차량"><select id="status"><option selected>판매중</option><option>계약중</option></select><input id="month" value="2026-11"><input id="sort" value="purchase"><input id="page" value="2"><div id="scroller"><article data-registration-car-id="car-A" id="row"><button id="trigger">상세</button></article></div></main></div>',{url:'https://synthetic-list.invalid/'}),window=dom.window,document=window.document,screen=document.getElementById('list-screen'),scroller=document.getElementById('scroller'),workspace=document.getElementById('workspace'),calls=[],frames=new Map();let serial=0,x=5,y=100;
 Object.defineProperties(window,{scrollX:{get:()=>x},scrollY:{get:()=>y},innerHeight:{value:800},innerWidth:{value:1200}});
 window.scrollTo=value=>{calls.push({type:'window',...value});x=Math.max(0,value.left);y=Math.max(0,value.top);};window.requestAnimationFrame=callback=>{const id=++serial;frames.set(id,callback);return id;};window.cancelAnimationFrame=id=>frames.delete(id);
 window.fetch=()=>{throw Error('List restoration must not load network resources');};
 scroller.style.overflow='auto';Object.defineProperties(scroller,{scrollHeight:{value:3000,configurable:true},clientHeight:{value:700,configurable:true},scrollWidth:{value:1000,configurable:true},clientWidth:{value:1000,configurable:true}});
 workspace.style.overflow='auto';Object.defineProperties(workspace,{scrollHeight:{value:3000,configurable:true},clientHeight:{value:900,configurable:true}});
 function geometry(node,top=300,left=80){node._top=top;node._left=left;node.getBoundingClientRect=()=>{let scrollTop=y,scrollLeft=x;for(let p=node.parentElement;p;p=p.parentElement){scrollTop+=p.scrollTop;scrollLeft+=p.scrollLeft;}const hidden=node.hidden||node.style.display==='none';return{top:node._top-scrollTop,left:node._left-scrollLeft,bottom:node._top-scrollTop+(hidden?0:80),right:node._left-scrollLeft+(hidden?0:500),width:hidden?0:500,height:hidden?0:80};};node.getClientRects=()=>node.hidden||node.style.display==='none'?[]:[node.getBoundingClientRect()];return node;}
 const row=geometry(document.getElementById('row')),trigger=geometry(document.getElementById('trigger'));
 scroller.scrollTop=20;workspace.scrollTop=15;scroller.scrollLeft=3;
 const client=create({window,document,listen:true}),position=()=>({x,y,rootTop:screen.scrollTop,scrollerTop:scroller.scrollTop,scrollerLeft:scroller.scrollLeft,workspaceTop:workspace.scrollTop});
 const state=()=>['search','status','month','sort','page'].map(id=>document.getElementById(id).value);
 const frame=()=>{const callbacks=[...frames.values()];frames.clear();for(const callback of callbacks)callback();};
 const finish=async task=>{frame();await Promise.resolve();frame();await Promise.resolve();return task;};
 const capture=(patch={})=>client.capture({key,fingerprint,carId:'car-A',root:screen,trigger,...patch});
 const restore=(patch={})=>client.restore({key,fingerprint,root:screen,...patch});
 return{dom,window,document,screen,scroller,workspace,row,trigger,geometry,client,position,state,frame,finish,capture,restore,frames,calls,setWindow(left,top){x=left;y=top;}};
}
test('redrawn vehicle anchor retains its screen position and reconciled focus without changing list controls',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());const state=f.state(),offset=f.row.getBoundingClientRect().top;assert(f.capture());f.row.remove();const replacement=f.geometry(f.document.createElement('article'),530);replacement.dataset.registrationCarId='car-A';f.scroller.append(replacement);f.scroller.scrollTop=140;f.workspace.scrollTop=90;f.setWindow(50,450);
 const task=f.restore({current:()=>true});assert.equal(f.calls.length,0);assert(await f.finish(task));assert.equal(replacement.getBoundingClientRect().top,offset);assert.equal(f.document.activeElement,replacement);assert.equal(replacement.hasAttribute('tabindex'),false,'Temporary programmatic focus does not alter the list markup');assert.deepEqual(f.state(),state);assert.equal(await f.restore(),false,'A consumed snapshot cannot later reposition the user');
});
test('capture chooses a visible duplicate and follows the clicked row when both layouts exist',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());f.row.hidden=true;const mobile=f.geometry(f.document.createElement('article'),500);mobile.dataset.registrationCarId='car-A';mobile.tabIndex=0;f.scroller.append(mobile);assert(f.capture({trigger:null}));const offset=mobile.getBoundingClientRect().top;mobile._top+=120;assert(await f.finish(f.restore()));assert.equal(mobile.getBoundingClientRect().top,offset);assert.equal(f.document.activeElement,mobile);
 f.row.hidden=false;const child=f.geometry(f.document.createElement('button'),500);mobile.append(child);assert(f.capture({trigger:child}));const second=mobile.getBoundingClientRect().top;mobile._top+=80;assert(await f.finish(f.restore()));assert.equal(mobile.getBoundingClientRect().top,second);assert.equal(f.document.activeElement,child);
});
test('window, root and ancestor positions are the fallback when the vehicle leaves the current list',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());f.screen.scrollTop=7;const original=f.position();assert(f.capture());f.row.remove();f.screen.scrollTop=50;f.scroller.scrollTop=160;f.workspace.scrollTop=130;f.setWindow(100,600);assert(await f.finish(f.restore()));assert.deepEqual(f.position(),original);assert.notEqual(f.document.activeElement,f.trigger);
});
test('restoration waits for two animation frames and rechecks the live scope after each',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());assert(f.capture());f.setWindow(0,500);let current=true;const task=f.restore({current:()=>current});f.frame();await Promise.resolve();assert.equal(f.calls.length,0);current=false;f.frame();assert.equal(await task,false);assert.equal(f.calls.length,0);assert.equal(f.window.scrollY,500);
});
test('exact key, fingerprint and root mismatches cannot change scroll or focus',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());assert(f.capture());f.setWindow(0,500);const other=f.document.createElement('main');f.document.body.append(other);
 for(const patch of [{key:key+'/other-account'},{fingerprint:fingerprint+'changed'},{root:other},{current:false},{current:()=>false},{current:()=>{throw Error('stale context');}}]){assert.equal(await f.restore(patch),false);assert.equal(f.frames.size,0);assert.equal(f.calls.length,0);assert.equal(f.window.scrollY,500);}
});
test('a newer capture cancels pending frames from an older modal close',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());assert(f.capture());const stale=f.restore();f.setWindow(0,400);assert(f.capture({fingerprint:'page:3'}));assert.equal(await stale,false);assert.equal(f.frames.size,0);f.setWindow(0,700);assert(await f.finish(f.restore({fingerprint:'page:3'})));assert.equal(f.window.scrollY,400);
});
test('reset, auth reset and route changes invalidate late restores and release pending frame callbacks',async t=>{
 for(const event of [null,'snote:auth-reset','snote:route-changed']){
  const f=fixture();t.after(()=>f.dom.window.close());assert(f.capture());const task=f.restore();assert.equal(f.frames.size,1);if(event)f.window.dispatchEvent(new f.window.Event(event));else f.client.reset();assert.equal(await task,false);assert.equal(f.frames.size,0);f.frame();assert.equal(f.calls.length,0);assert.equal(await f.restore(),false);
 }
});
test('the same connected trigger receives focus with preventScroll and no transient tabindex remains',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());let focusOptions;const original=f.trigger.focus.bind(f.trigger);f.trigger.focus=options=>{focusOptions=options;original(options);};assert(f.capture());assert(await f.finish(f.restore()));assert.deepEqual(focusOptions,{preventScroll:true});assert.equal(f.document.activeElement,f.trigger);assert.equal(f.trigger.hasAttribute('tabindex'),false);
});
test('viewport scrolling restores the anchor when there is no inner scrollable owner',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());f.scroller.style.overflow='visible';f.workspace.style.overflow='visible';const original=f.row.getBoundingClientRect().top;assert(f.capture());f.row._top+=200;assert(await f.finish(f.restore()));assert.equal(f.row.getBoundingClientRect().top,original);assert.equal(f.window.scrollY,300);
});
test('disconnected roots or missing scope data fail safely and retire former snapshots',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());assert(f.capture());for(const patch of [{key:''},{fingerprint:null},{carId:null},{carId:''},{root:f.document.createElement('main')}])assert.equal(f.capture(patch),false);assert.equal(await f.restore(),false);assert(f.capture());const task=f.restore();f.screen.remove();assert.equal(await f.finish(task),false);assert.equal(f.calls.length,0);
});
test('a context change caused during scroll restoration prevents later writes and focus',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());assert(f.capture());let live=true,top=99;Object.defineProperty(f.scroller,'scrollTop',{get:()=>top,set:value=>{top=value;live=false;},configurable:true});const task=f.restore({current:()=>live});assert.equal(await f.finish(task),false);assert.equal(f.calls.length,0);assert.notEqual(f.document.activeElement,f.trigger);
});
test('animation frame failure cannot produce an immediate or unguarded scroll jump',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());assert(f.capture());f.window.requestAnimationFrame=()=>{throw Error('disposed rendering context');};assert.equal(await f.restore(),false);assert.equal(f.calls.length,0);
});
test('the default list root supports numeric legacy vehicle IDs without reading persistence',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());for(const name of ['localStorage','sessionStorage','indexedDB'])Object.defineProperty(f.window,name,{get(){throw Error('List snapshots must stay in memory');},configurable:true});f.row.dataset.registrationCarId='123';assert(f.client.capture({key,fingerprint,carId:123,trigger:f.trigger}));assert(await f.finish(f.client.restore({key,fingerprint})));assert.equal(f.document.activeElement,f.trigger);assert.equal(f.client.capture(null),false);assert.equal(await f.client.restore(null),false);
});
test('long encoded received-vehicle projection IDs keep their exact anchor identity',async t=>{
 const f=fixture();t.after(()=>f.dom.window.close());const carId='snote-shared:'+'a'.repeat(36)+':'+'b'.repeat(36)+':'+encodeURIComponent('가'.repeat(200));assert(carId.length>1024&&carId.length<2048);f.row.dataset.registrationCarId=carId;const offset=f.row.getBoundingClientRect().top;assert(f.capture({carId}));f.row._top+=90;assert(await f.finish(f.restore()));assert.equal(f.row.getBoundingClientRect().top,offset);assert.equal(f.capture({carId:'x'.repeat(2049)}),false);
});
