import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectFormFile,describeFormFile,FORM_FILE_TYPES} from '../functions/_shared/form-file.js';
import {PNG,JPEG,WEBP,syntheticPdf,syntheticOpenXml,syntheticOle,syntheticZip} from './form-file-fixtures.mjs';
const inspect=(bytes,extension,mimeType='')=>inspectFormFile(bytes,{filename:'synthetic.'+extension,mimeType});
const denied=(fn,code='UNSUPPORTED_MEDIA_TYPE')=>assert.throws(fn,error=>error?.code===code);
const copy=bytes=>new Uint8Array(bytes),u16=(b,n,v)=>{b[n]=v&255;b[n+1]=v>>>8&255;},u32=(b,n,v)=>{for(let i=0;i<4;i++)b[n+i]=v>>>i*8&255;};

test('all twelve canonical formats are described without invented image dimensions',()=>{
 assert.equal(Object.keys(FORM_FILE_TYPES).length,12);
 for(const[mimeType,extension]of Object.entries(FORM_FILE_TYPES)){const row=describeFormFile({filename:'원본.'+extension,mimeType});assert.equal(row.mimeType,mimeType);assert.equal(row.extension,extension);assert.equal(row.width,null);assert.equal(row.height,null);assert.equal(row.mediaKind,mimeType.startsWith('image/')?'image':extension==='pdf'?'pdf':'document');}
 assert.equal(describeFormFile({filename:'ORIGINAL.JPEG',mimeType:'image/jpeg'}).extension,'jpg');
});
test('original JPEG PNG and WebP use the existing structural image inspector',()=>{
 for(const [bytes,ext,mime]of[[JPEG,'jpg','image/jpeg'],[PNG,'png','image/png'],[WEBP,'webp','image/webp']]){const result=inspect(bytes,ext,mime);assert.equal(result.mimeType,mime);assert(result.width>0&&result.height>0);denied(()=>inspect(bytes,ext==='jpg'?'png':'jpg'));denied(()=>inspect(bytes.subarray(0,-1),ext));}
});
test('PDF fixtures have real xref trailers and one or more page objects',()=>{
 for(const pages of[1,2]){const bytes=syntheticPdf(pages),result=inspect(bytes,'pdf','application/pdf');assert.equal(result.mediaKind,'pdf');assert.equal(result.width,null);assert.equal(result.height,null);assert.equal(new TextDecoder().decode(bytes).match(/\/Type \/Page\b/g).length,pages);}
 const pdf=syntheticPdf();denied(()=>inspect(pdf.subarray(1),'pdf'));denied(()=>inspect(pdf.subarray(0,-8),'pdf'));const appended=new Uint8Array(pdf.length+1);appended.set(pdf);appended[pdf.length]=65;denied(()=>inspect(appended,'pdf'));
});
test('well-formed stored and deflated Word Excel PowerPoint and HWPX packages retain canonical format',()=>{
 for(const ext of['docx','xlsx','pptx','hwpx'])for(const compressed of[false,true]){const result=inspect(syntheticOpenXml(ext,{compressed}),ext,'application/zip');assert.equal(result.extension,ext);assert.equal(result.mediaKind,'document');assert.equal(result.width,null);}
});
test('OLE FAT and MiniFAT-backed HWP Word Excel and PowerPoint fixtures are distinguished',()=>{
 for(const ext of['hwp','doc','xls','ppt'])for(const mini of[false,true]){const result=inspect(syntheticOle(ext,{mini}),ext,'application/octet-stream');assert.equal(result.extension,ext);assert.equal(result.width,null);assert.equal(result.height,null);for(const wrong of['hwp','doc','xls','ppt'].filter(x=>x!==ext))denied(()=>inspect(syntheticOle(ext,{mini}),wrong));}
});
test('common browser MIME aliases require matching extension and a verified container',()=>{
 for(const alias of['application/hwp','application/haansofthwp','application/vnd.hancom.hwp'])assert.equal(inspect(syntheticOle('hwp'),'hwp',alias).mimeType,'application/x-hwp');
 for(const alias of['application/hwp+zip','application/haansofthwpx'])assert.equal(inspect(syntheticOpenXml('hwpx'),'hwpx',alias).mimeType,'application/vnd.hancom.hwpx');
 denied(()=>inspect(syntheticOpenXml('docx'),'docx','application/pdf'));denied(()=>inspect(syntheticPdf(),'pdf','application/zip'));denied(()=>inspect(PNG,'png','text/html'));
});
test('unknown and prototype extensions, unsafe names and executable suffixes are rejected',()=>{
 for(const filename of['synthetic.constructor','synthetic.toString','synthetic.__proto__','form.pdf.exe','form','../form.pdf','a\\form.pdf','a\n.pdf'])denied(()=>describeFormFile({filename,mimeType:''}));
 denied(()=>describeFormFile({filename:'valid.pdf',mimeType:'constructor'}));
});
test('ZIP packages require their matching primary part and package relationship metadata',()=>{
 for(const ext of['docx','xlsx','pptx'])for(const other of['docx','xlsx','pptx','hwpx'].filter(x=>x!==ext))denied(()=>inspect(syntheticOpenXml(ext),other));
 for(const entries of[[{name:'word/document.xml',data:'<document/>'}],[{name:'[Content_Types].xml',data:'<Types/>'},{name:'word/document.xml',data:'<document/>'}]])denied(()=>inspect(syntheticZip(entries),'docx'));
 denied(()=>inspect(syntheticZip([{name:'mimetype',data:'application/epub+zip'},{name:'version.xml',data:'x'},{name:'Contents/content.hpf',data:'x'},{name:'Contents/section0.xml',data:'x'}]),'hwpx'));
});
test('ZIP traversal, ambiguous names, encrypted entries and macro payloads are rejected',()=>{
 const basic=[{name:'[Content_Types].xml',data:'<Types/>'},{name:'_rels/.rels',data:'<Relationships/>'},{name:'word/document.xml',data:'<document/>'}];
 for(const name of['../outside.xml','word/../outside.xml','/absolute.xml','word\\outside.xml','word/%2e%2e/outside.xml','WORD/document.xml','word/vbaProject.bin'])denied(()=>inspect(syntheticZip([...basic,{name,data:'x'}]),'docx'));
 const encrypted=syntheticOpenXml('docx');u16(encrypted,6,0x801);denied(()=>inspect(encrypted,'docx'));
});
test('ZIP local and central records, CRC, bounds and expanded-size caps must agree',()=>{
 const valid=syntheticOpenXml('docx');
 denied(()=>inspect(valid.subarray(0,-1),'docx'));
 const checksum=copy(valid);checksum[30+'[Content_Types].xml'.length]^=1;denied(()=>inspect(checksum,'docx'));
 const local=copy(valid);u32(local,18,0x7fffffff);denied(()=>inspect(local,'docx'));
 const expanded=copy(valid);let central=0;for(let n=0;n<expanded.length-4;n++)if(expanded[n]===80&&expanded[n+1]===75&&expanded[n+2]===1&&expanded[n+3]===2){central=n;break;}u32(expanded,central+24,64*1024*1024+1);denied(()=>inspect(expanded,'docx'));
});
test('OLE magic alone, unreferenced labels and cyclic directory or allocation chains are rejected',()=>{
 const magic=new Uint8Array(512);magic.set([208,207,17,224,161,177,26,225]);denied(()=>inspect(magic,'doc'));
 const orphan=syntheticOle('doc');u32(orphan,512+76,0xffffffff);denied(()=>inspect(orphan,'doc'));
 const directoryCycle=syntheticOle('doc');u32(directoryCycle,512+128+72,1);denied(()=>inspect(directoryCycle,'doc'));
 const fatCycle=syntheticOle('doc');u32(fatCycle,1024+2*4,2);denied(()=>inspect(fatCycle,'doc'));
 const miniCycle=syntheticOle('doc',{mini:true});u32(miniCycle,1536,0);denied(()=>inspect(miniCycle,'doc'));
});
test('empty and over-limit files fail before container parsing',()=>{
 denied(()=>inspect(new Uint8Array(),'pdf'),'PAYLOAD_TOO_LARGE');denied(()=>inspect(new Uint8Array(5*1024*1024+1),'pdf'),'PAYLOAD_TOO_LARGE');
});
