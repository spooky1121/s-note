'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const {readSourcePage,expandSourcePage,RUNTIME_FILES}=require('./source-page.cjs');
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
function fixture(t){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'snote-source-page-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));const core='\nconst exact="한글\\n";\r\n// core\n',cloud='\n/* cloud */\nvoid exact;\n';fs.writeFileSync(path.join(directory,RUNTIME_FILES[0]),core);fs.writeFileSync(path.join(directory,RUNTIME_FILES[1]),cloud);return{directory,core,cloud};}
test('equivalent test source preserves exact runtime bytes, original script positions and attributes',t=>{
 const f=fixture(t),before='<style>critical</style><script src="assets/other.js" defer></script>',between='<section>fixed layout</section><script>window.inline=1;</script>',after='<script type="module">import("./assets/later.js");</script>';
 const raw=before+'<script data-runtime="core" src="snote-app-core.js?v=2.262" onerror="window.failed=true"></script>'+between+"<script src='./snote-app-cloud.js?v=2.262'></script>"+after;
 const expanded=expandSourcePage(raw,f);assert.equal(expanded,before+'<script data-runtime="core" onerror="window.failed=true">'+f.core+'</script>'+between+'<script>'+f.cloud+'</script>'+after);
 const contents=[...expanded.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);assert(contents.some(value=>sha(value)===sha(f.core)));assert(contents.some(value=>sha(value)===sha(f.cloud)));assert(expanded.indexOf(f.core)<expanded.indexOf(between)&&expanded.indexOf(between)<expanded.indexOf(f.cloud));
});
test('only the two explicit local runtime paths expand; every other script remains byte-identical',t=>{
 const f=fixture(t);for(const src of ['assets/snote-app-core.js','https://other.invalid/snote-app-core.js','//other.invalid/snote-app-cloud.js','../snote-app-core.js','%73note-app-core.js','snote-app-core.js#fragment','other.js']){const raw='<script src="'+src+'" async>not modified</script>';assert.equal(expandSourcePage(raw,f),raw);}
 assert.equal(expandSourcePage('<script src="/snote-app-core.js"></script>',f),'<script>'+f.core+'</script>');assert.equal(expandSourcePage('<p>old inline page</p><script>const old=1;</script>',f),'<p>old inline page</p><script>const old=1;</script>');
});
test('asynchronous, module, duplicate and mixed inline runtimes fail instead of hiding a changed execution contract',t=>{
 const f=fixture(t);for(const attributes of ['async','defer="false"','nomodule','type="module"','type="application/json"','src="snote-app-cloud.js"'])assert.throws(()=>expandSourcePage('<script src="snote-app-core.js" '+attributes+'></script>',f),e=>e.code==='SOURCE_PAGE_RUNTIME_CONTRACT');
 assert.throws(()=>expandSourcePage('<script src="snote-app-core.js">unexpectedInline()</script>',f));assert.throws(()=>expandSourcePage('<script src="snote-app-core.js"></script><script src="snote-app-core.js"></script>',f));
});
test('file paths and file URLs resolve relative runtime files and missing assets fail clearly',t=>{
 const f=fixture(t),file=path.join(f.directory,'index.html'),raw='<script src="snote-app-cloud.js"></script>';fs.writeFileSync(file,raw);assert.equal(readSourcePage(file),'<script>'+f.cloud+'</script>');assert.equal(readSourcePage(pathToFileURL(file)),readSourcePage(file));fs.unlinkSync(path.join(f.directory,'snote-app-cloud.js'));assert.throws(()=>readSourcePage(file),e=>e.code==='ENOENT');
});
test('actual page preserves split runtime order and every external runtime byte in equivalent test source',()=>{
 const root=path.resolve(__dirname,'..'),raw=fs.readFileSync(path.join(root,'index.html'),'utf8'),expanded=readSourcePage();let last=-1;
 const referenced=RUNTIME_FILES.filter(file=>new RegExp('<script[^>]+src=["\'](?:\\./|/)?'+file.replaceAll('.','\\.')+'(?:\\?[^"\']*)?["\']').test(raw));assert([0,2].includes(referenced.length),'The migration keeps both scripts together');
 for(const file of referenced){const contents=fs.readFileSync(path.join(root,file),'utf8'),index=expanded.indexOf(contents);assert(index>last,'Core then cloud retain document execution order');assert.equal(sha(expanded.slice(index,index+contents.length)),sha(fs.readFileSync(path.join(root,file))));last=index;}
 if(!referenced.length)assert.equal(expanded,raw);
});
