// Synthetic format fixtures only. No user documents or external file reads.
import {deflateRawSync} from 'node:zlib';
const encode=value=>new TextEncoder().encode(value),u16=(b,n,v)=>{b[n]=v&255;b[n+1]=v>>>8&255;},u32=(b,n,v)=>{for(let i=0;i<4;i++)b[n+i]=v>>>i*8&255;};
const concat=parts=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const part of parts){out.set(part,at);at+=part.length;}return out;};
const CRC=Array.from({length:256},(_,i)=>{let v=i;for(let n=0;n<8;n++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v>>>0;});
const crc=bytes=>{let v=0xffffffff;for(const byte of bytes)v=CRC[(v^byte)&255]^(v>>>8);return (v^0xffffffff)>>>0;};
export const PNG=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'));
export const JPEG=new Uint8Array(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAABAAIDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAEB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AHAEqb//2Q==','base64'));
export const WEBP=new Uint8Array(Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAQAAAAdQxJpVtf+BiOh/AAA=','base64'));

export function syntheticPdf(pages=1){
 if(!Number.isInteger(pages)||pages<1||pages>10)throw Error('Invalid synthetic page count');
 const font=3+pages*2,objects=[null,'<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids ['+Array.from({length:pages},(_,n)=>(3+n*2)+' 0 R').join(' ')+'] /Count '+pages+' >>'];
 for(let n=0;n<pages;n++){const page=3+n*2,content=page+1,stream='0.94 0.97 1 rg 40 40 515 760 re f\n0 0 0 rg BT /F1 18 Tf 60 750 Td (SYNTHETIC FORM '+(n+1)+') Tj ET\n';objects[page]='<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 '+font+' 0 R >> >> /Contents '+content+' 0 R >>';objects[content]='<< /Length '+encode(stream).length+' >>\nstream\n'+stream+'endstream';}
 objects[font]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';let text='%PDF-1.4\n%synthetic\n';const offsets=[0];for(let n=1;n<objects.length;n++){offsets[n]=encode(text).length;text+=n+' 0 obj\n'+objects[n]+'\nendobj\n';}const xref=encode(text).length;text+='xref\n0 '+objects.length+'\n0000000000 65535 f \n';for(let n=1;n<objects.length;n++)text+=String(offsets[n]).padStart(10,'0')+' 00000 n \n';text+='trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return encode(text);
}

export function syntheticZip(entries){
 const local=[],central=[];let offset=0;
 for(const entry of entries){const name=encode(entry.name),data=typeof entry.data==='string'?encode(entry.data):new Uint8Array(entry.data||[]),method=entry.method||0,packed=method===8?new Uint8Array(deflateRawSync(data)):data,checksum=crc(data),header=new Uint8Array(30),directory=new Uint8Array(46);u32(header,0,0x04034b50);u16(header,4,20);u16(header,6,0x800);u16(header,8,method);u32(header,14,checksum);u32(header,18,packed.length);u32(header,22,data.length);u16(header,26,name.length);local.push(header,name,packed);u32(directory,0,0x02014b50);u16(directory,4,20);u16(directory,6,20);u16(directory,8,0x800);u16(directory,10,method);u32(directory,16,checksum);u32(directory,20,packed.length);u32(directory,24,data.length);u16(directory,28,name.length);u32(directory,42,offset);central.push(directory,name);offset+=header.length+name.length+packed.length;}
 const centralSize=central.reduce((n,b)=>n+b.length,0),end=new Uint8Array(22);u32(end,0,0x06054b50);u16(end,8,entries.length);u16(end,10,entries.length);u32(end,12,centralSize);u32(end,16,offset);return concat([...local,...central,end]);
}

export function syntheticOpenXml(extension,{compressed=false}={}){
 const method=compressed?8:0;
 if(extension==='hwpx')return syntheticZip([{name:'mimetype',data:'application/hwp+zip'},{name:'version.xml',data:'<?xml version="1.0"?><HCFVersion TargetApplication="WORDPROCESSOR" Major="5" Minor="1" Micro="0" BuildNumber="0"/>',method},{name:'Contents/content.hpf',data:'<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><manifest/><spine/></package>',method},{name:'Contents/section0.xml',data:'<?xml version="1.0"?><hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section"/>',method}]);
 const main={docx:'word/document.xml',xlsx:'xl/workbook.xml',pptx:'ppt/presentation.xml'}[extension];if(!main)throw Error('Unknown synthetic format');
 const type={docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'}[extension],body={docx:'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p/></w:body></w:document>',xlsx:'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets/></workbook>',pptx:'<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldIdLst/></p:presentation>'}[extension];
 return syntheticZip([{name:'[Content_Types].xml',data:'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/'+main+'" ContentType="'+type+'"/></Types>',method},{name:'_rels/.rels',data:'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="'+main+'"/></Relationships>',method},{name:main,data:'<?xml version="1.0"?>'+body,method}]);
}

export function syntheticOle(extension,{mini=false}={}){
 const FREE=0xffffffff,END=0xfffffffe,unit=mini?64:4096;
 let specs;
 if(extension==='doc')specs=[{name:'WordDocument',kind:'doc'},{name:'0Table',kind:'empty'}];
 else if(extension==='xls')specs=[{name:'Workbook',kind:'xls'}];
 else if(extension==='ppt')specs=[{name:'PowerPoint Document',kind:'ppt'},{name:'Current User',kind:'user'}];
 else if(extension==='hwp')specs=[{name:'FileHeader',kind:'hwp'},{name:'BodyText',storage:true},{name:'Section0',kind:'empty'}];
 else throw Error('Unknown synthetic OLE format');
 const streamSpecs=specs.filter(s=>!s.storage),sectorCount=mini?4:2+streamSpecs.length*8,bytes=new Uint8Array(512*(sectorCount+1));bytes.set([208,207,17,224,161,177,26,225]);u16(bytes,24,0x003e);u16(bytes,26,3);u16(bytes,28,0xfffe);u16(bytes,30,9);u16(bytes,32,6);u32(bytes,44,1);u32(bytes,48,0);u32(bytes,56,4096);u32(bytes,60,mini?2:END);u32(bytes,64,mini?1:0);u32(bytes,68,END);for(let n=0;n<109;n++)u32(bytes,76+n*4,n===0?1:FREE);
 const sector=n=>bytes.subarray((n+1)*512,(n+2)*512),fat=sector(1);for(let n=0;n<128;n++)u32(fat,n*4,FREE);u32(fat,0,END);u32(fat,4,0xfffffffd);if(mini){u32(fat,8,END);u32(fat,12,END);for(let n=0;n<128;n++)u32(sector(2),n*4,FREE);}
 const directory=sector(0);function entry(index,name,type,{right=FREE,child=FREE,start=END,size=0}={}){const at=index*128;for(let n=0;n<name.length;n++)u16(directory,at+n*2,name.charCodeAt(n));u16(directory,at+name.length*2,0);u16(directory,at+64,(name.length+1)*2);directory[at+66]=type;directory[at+67]=1;u32(directory,at+68,FREE);u32(directory,at+72,right);u32(directory,at+76,child);u32(directory,at+116,start);u32(directory,at+120,size);}
 entry(0,'Root Entry',5,{child:1,start:mini?3:END,size:mini?512:0});let streamIndex=0;
 for(let i=0;i<specs.length;i++){const spec=specs[i],index=i+1;if(spec.storage){entry(index,spec.name,1,{child:index+1});continue;}const nested=extension==='hwp'&&i===2,right=!nested&&i+1<specs.length?index+1:FREE,start=mini?streamIndex:2+streamIndex*8;entry(index,spec.name,2,{right,start,size:unit});const payload=new Uint8Array(unit);
  if(spec.kind==='doc'){u16(payload,0,0xa5ec);u16(payload,2,0x00c1);}
  if(spec.kind==='xls'){u16(payload,0,0x0809);u16(payload,2,16);u16(payload,4,0x0600);u16(payload,6,5);u16(payload,20,0x000a);}
  if(spec.kind==='ppt'){u16(payload,0,0x000f);u16(payload,2,1000);}
  if(spec.kind==='user'){u16(payload,2,4086);u32(payload,4,20);}
  if(spec.kind==='hwp'){payload.set(encode('HWP Document File'));payload[35]=5;}
  if(mini){u32(sector(2),streamIndex*4,END);sector(3).set(payload,streamIndex*64);}else{for(let n=0;n<8;n++)u32(fat,(start+n)*4,n===7?END:start+n+1);bytes.set(payload,(start+1)*512);}streamIndex++;
 }
 return bytes;
}
