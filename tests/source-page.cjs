'use strict';
// Source-extraction tests may inspect the monolith's equivalent source. Actual
// network/performance fixtures must serve raw HTML and the two separate files.
const fs=require('node:fs'),path=require('node:path'),{fileURLToPath}=require('node:url');
const RUNTIME_FILES=Object.freeze(['snote-app-core.js','snote-app-cloud.js']);
const ROOT=path.resolve(__dirname,'..');
const contract=()=>Object.assign(Error('The source fixture requires one synchronous classic runtime script per file.'),{code:'SOURCE_PAGE_RUNTIME_CONTRACT'});
function expandSourcePage(html,{directory=ROOT}={}){
 if(typeof html!=='string'||typeof directory!=='string')throw TypeError('Source HTML and a local directory are required.');
 const seen=new Set();
 return html.replace(/<script\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/script\s*>/gi,(tag,attributes,body)=>{
  const parsed=[...attributes.matchAll(/(?:^|\s)([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)];
  const sources=parsed.filter(value=>value[1].toLowerCase()==='src');
  const source=sources[0],value=source&&(source[2]??source[3]??source[4]??'');
  const match=typeof value==='string'&&value.match(/^(?:\.\/|\/)?(snote-app-(?:core|cloud)\.js)(?:\?[^#\s"'<>]*)?$/);
  if(!match)return tag;
  const filename=match[1],types=parsed.filter(value=>value[1].toLowerCase()==='type');
  if(sources.length!==1||seen.has(filename)||body.trim()||parsed.some(value=>['async','defer','nomodule'].includes(value[1].toLowerCase()))||types.length>1||types.length===1&&!['','text/javascript','application/javascript'].includes((types[0][2]??types[0][3]??types[0][4]??'').toLowerCase()))throw contract();
  seen.add(filename);const contents=fs.readFileSync(path.join(directory,filename),'utf8');
  const remaining=attributes.slice(0,source.index)+attributes.slice(source.index+source[0].length);
  return '<script'+remaining+'>'+contents+'</script>';
 });
}
function readSourcePage(filename=path.join(ROOT,'index.html')){
 const file=filename instanceof URL?fileURLToPath(filename):filename;
 if(typeof file!=='string')throw TypeError('A source page filename is required.');
 return expandSourcePage(fs.readFileSync(file,'utf8'),{directory:path.dirname(path.resolve(file))});
}
module.exports={readSourcePage,expandSourcePage,RUNTIME_FILES};
