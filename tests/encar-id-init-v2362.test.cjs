'use strict';
// v2.362: the advertisement client must initialise in a reduced DOM that has only append()
// (no before/insertBefore/replaceChildren), without opening tabs, fetching or reading the clipboard.
// Run: node --test tests/encar-id-init-v2362.test.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..'),client=fs.readFileSync(path.join(ROOT,'assets/encar-id.js'),'utf8'),parser=fs.readFileSync(path.join(ROOT,'assets/encar-ad-input.js'),'utf8');

function run({withParser=true}={}){
 const elements=[],calls=[];
 function element(tag){
  const node={tag,attributes:new Map(),dataset:{},children:[],style:{},hidden:false,open:false,value:'',textContent:'',disabled:false,className:'',
   append(...children){this.children.push(...children);},setAttribute(key,value){this.attributes.set(key,String(value));},getAttribute(key){return this.attributes.get(key)??null;},removeAttribute(key){this.attributes.delete(key);},
   addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},focus(){},contains(){return false;},querySelector(){return null;},querySelectorAll(){return [];}};
  elements.push(node);return node;
 }
 const window={addEventListener(){},SnoteMessages:{active:()=>false},snoteNotify(){},open(){calls.push('open');return null;},snoteEncarIdBridge:{context(){return null;},current(){return false;}}};
 const sandbox={window,AbortController,Uint8Array,TextDecoder,Error,Set,Map,Promise,Object,Array,JSON,Number,String,queueMicrotask,
  navigator:{clipboard:{readText(){calls.push('read');},writeText(){calls.push('write');}}},
  document:{createElement:element,documentElement:{dataset:{snoteRelease:'2.362'}},body:{append(){}},querySelectorAll(){return [];},getElementById(){return null;},addEventListener(){}},
  fetch(){calls.push('fetch');return Promise.reject(Error('offline'));},setTimeout(){return 0;},clearTimeout(){},setInterval(){return 0;},clearInterval(){},MutationObserver:class{observe(){}}};
 sandbox.globalThis=sandbox;
 if(withParser)vm.runInNewContext(parser,sandbox,{filename:'assets/encar-ad-input.js'});
 vm.runInNewContext(client,sandbox,{filename:'assets/encar-id.js'});
 return{window,elements,calls,dialog:elements.find(node=>node.tag==='dialog')};
}
const has=(node,key)=>Object.hasOwn(node.dataset,key);

test('initialises with append() only and places the helper before the error details',()=>{
 const {window,dialog,calls,elements}=run();
 assert.equal(typeof window.SnoteEncarId?.lookup,'function','Client API is published');
 assert(dialog,'Dialog is built');
 const order=dialog.children.map(node=>has(node,'encarManual')?'manual':has(node,'encarCandidates')?'candidates':has(node,'encarSourcePages')?'sources':has(node,'encarAutomaticDetails')?'details':null).filter(Boolean);
 assert.deepEqual(order,['candidates','sources','manual','details'],'Helper is appended in place, without Element.before()');
 const panel=dialog.children.find(node=>has(node,'encarManual'));assert.equal(panel.hidden,true,'Helper stays hidden until a search starts');
 const field=elements.find(node=>has(node,'encarManualInput'));assert.equal(field.placeholder,'공유 주소 또는 광고번호','Short placeholder fits 320px');assert.equal(field.maxLength,2048);
 assert.deepEqual(calls,[],'Initialisation opens no tab, sends nothing and never touches the clipboard');
});

test('without the parser bundle the helper degrades to plate copy only',()=>{
 const {window,elements,calls}=run({withParser:false});
 assert.equal(typeof window.SnoteEncarId?.lookup,'function');
 for(const key of ['encarManualInput','encarManualOpen','encarGoogleSearch'])assert.equal(elements.find(node=>has(node,key)).hidden,true,key+' is hidden');
 assert.equal(elements.find(node=>has(node,'encarCopyPlate')).hidden,false);assert.deepEqual(calls,[]);
});
