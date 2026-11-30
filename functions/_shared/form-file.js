// Bounded format inspection for private form attachments. This is not a malware
// scanner or an Office/PDF renderer; non-image documents are served as downloads.
import { inspectFormImage } from '../../assets/form-image-inspection.js';

const MAX_FILE=5*1024*1024,MAX_EXPANDED=64*1024*1024;
export const FORM_FILE_TYPES=Object.freeze({
 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf',
 'application/x-hwp':'hwp','application/vnd.hancom.hwpx':'hwpx','application/msword':'doc',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx',
 'application/vnd.ms-excel':'xls','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx',
 'application/vnd.ms-powerpoint':'ppt','application/vnd.openxmlformats-officedocument.presentationml.presentation':'pptx'
});
const BY_EXTENSION=Object.fromEntries(Object.entries(FORM_FILE_TYPES).map(([mime,extension])=>[extension,mime]));
BY_EXTENSION.jpeg='image/jpeg';BY_EXTENSION.jpe='image/jpeg';BY_EXTENSION.jfif='image/jpeg';
const ZIP_TYPES=new Set(['docx','xlsx','pptx','hwpx']),OLE_TYPES=new Set(['doc','xls','ppt','hwp']);
const ALIASES=Object.freeze({'image/jpg':'image/jpeg','image/pjpeg':'image/jpeg','image/x-jpeg':'image/jpeg','image/x-png':'image/png','image/x-webp':'image/webp','application/haansofthwp':'application/x-hwp','application/hwp':'application/x-hwp','application/vnd.hancom.hwp':'application/x-hwp','application/hwp+zip':'application/vnd.hancom.hwpx','application/haansofthwpx':'application/vnd.hancom.hwpx'});
const fail=()=>{throw Object.assign(Error('UNSUPPORTED_MEDIA_TYPE'),{code:'UNSUPPORTED_MEDIA_TYPE'});};
const u16=(b,n)=>b[n]+b[n+1]*256,u32=(b,n)=>(b[n]+b[n+1]*256+b[n+2]*65536+b[n+3]*16777216)>>>0;
const ascii=(b,n,s)=>n+s.length<=b.length&&[...s].every((c,i)=>b[n+i]===c.charCodeAt(0));

export function describeFormFile({mimeType='',filename}={}){
 if(typeof filename!=='string'||!filename.trim()||[...filename].length>180||/[\u0000-\u001f\u007f\\/]/.test(filename)||typeof mimeType!=='string')fail();
 const match=/\.([a-z0-9]+)$/i.exec(filename);if(!match)fail();
 const extension=match[1].toLowerCase(),mime=Object.hasOwn(BY_EXTENSION,extension)?BY_EXTENSION[extension]:null;if(!mime)fail();
 const declared=mimeType.trim().toLowerCase(),canonical=Object.hasOwn(ALIASES,declared)?ALIASES[declared]:declared;
 const generic=declared===''||declared==='application/octet-stream'||ZIP_TYPES.has(extension)&&['application/zip','application/x-zip-compressed'].includes(declared)||OLE_TYPES.has(extension)&&['application/x-ole-storage','application/vnd.ms-office','application/x-cfb'].includes(declared);
 if(!generic&&canonical!==mime)fail();
 return {mimeType:mime,extension:FORM_FILE_TYPES[mime],mediaKind:mime.startsWith('image/')?'image':extension==='pdf'?'pdf':'document',width:null,height:null};
}

function pdf(bytes){
 if(bytes.length<20||!ascii(bytes,0,'%PDF-')||!/[12]/.test(String.fromCharCode(bytes[5]))||bytes[6]!==46||bytes[7]<48||bytes[7]>57||![10,13,32].includes(bytes[8]))fail();
 // No executable preamble or data after the final trailer marker is accepted.
 let end=bytes.length;while(end>0&&[0,9,10,12,13,32].includes(bytes[end-1]))end--;
 if(end<5||!ascii(bytes,end-5,'%%EOF'))fail();
 const text=new TextDecoder('latin1').decode(bytes);
 if(!/(?:^|\s)\d+\s+\d+\s+obj(?:\s|<)/.test(text)||!/(?:^|\s)endobj(?:\s|$)/.test(text)||!/(?:^|\s)startxref\s+\d+\s+%%EOF/.test(text))fail();
}

const CRC_TABLE=Array.from({length:256},(_,i)=>{let v=i;for(let n=0;n<8;n++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v>>>0;});
function crc(bytes){let v=0xffffffff;for(const byte of bytes)v=CRC_TABLE[(v^byte)&255]^(v>>>8);return (v^0xffffffff)>>>0;}
function zipName(bytes,flags){
 let name;try{name=flags&0x800?new TextDecoder('utf-8',{fatal:true}).decode(bytes):String.fromCharCode(...bytes);}catch{fail();}
 const normalized=name.normalize('NFKC'),parts=normalized.replace(/\/$/,'').split('/');
 if(!name||name.length>1024||/[\u0000-\u001f\u007f\\:]/.test(normalized)||normalized.startsWith('/')||parts.some(p=>!p||p==='.'||p==='..')||/%(?:2e|2f|5c)/i.test(normalized))fail();
 return name;
}
function zip(bytes,extension){
 if(!ascii(bytes,0,'PK\x03\x04'))fail();
 let eocd=-1;for(let n=bytes.length-22;n>=Math.max(0,bytes.length-65557);n--)if(u32(bytes,n)===0x06054b50&&n+22+u16(bytes,n+20)===bytes.length){eocd=n;break;}
 if(eocd<0||u16(bytes,eocd+4)!==0||u16(bytes,eocd+6)!==0)fail();
 const count=u16(bytes,eocd+10),centralSize=u32(bytes,eocd+12),centralAt=u32(bytes,eocd+16);
 if(!count||count>2048||u16(bytes,eocd+8)!==count||centralAt+centralSize!==eocd||centralAt>=eocd)fail();
 const entries=new Map(),normalizedNames=new Set(),ranges=[];let at=centralAt,total=0;
 for(let i=0;i<count;i++){
  if(at+46>eocd||u32(bytes,at)!==0x02014b50)fail();
  const version=u16(bytes,at+6),flags=u16(bytes,at+8),method=u16(bytes,at+10),checksum=u32(bytes,at+16),compressed=u32(bytes,at+20),expanded=u32(bytes,at+24),nameSize=u16(bytes,at+28),extraSize=u16(bytes,at+30),commentSize=u16(bytes,at+32),disk=u16(bytes,at+34),offset=u32(bytes,at+42),end=at+46+nameSize+extraSize+commentSize;
  if(version>20||flags&~0x080e||![0,8].includes(method)||disk||end>eocd||compressed===0xffffffff||expanded===0xffffffff||offset===0xffffffff||offset>=centralAt||expanded>MAX_EXPANDED||(total+=expanded)>MAX_EXPANDED)fail();
  const name=zipName(bytes.subarray(at+46,at+46+nameSize),flags),normalized=name.normalize('NFKC').toLowerCase();if(normalizedNames.has(normalized))fail();normalizedNames.add(normalized);
  for(let x=at+46+nameSize;x<at+46+nameSize+extraSize;){if(x+4>at+46+nameSize+extraSize)fail();const tag=u16(bytes,x),size=u16(bytes,x+2);x+=4;if(tag===0x0001||tag===0x9901||x+size>at+46+nameSize+extraSize)fail();x+=size;}
  if(offset+30>centralAt||u32(bytes,offset)!==0x04034b50||u16(bytes,offset+4)!==version||u16(bytes,offset+6)!==flags||u16(bytes,offset+8)!==method)fail();
  const localNameSize=u16(bytes,offset+26),localExtraSize=u16(bytes,offset+28),dataAt=offset+30+localNameSize+localExtraSize,dataEnd=dataAt+compressed;
  if(dataAt>centralAt||dataEnd>centralAt||localNameSize!==nameSize||!bytes.subarray(offset+30,offset+30+nameSize).every((v,n)=>v===bytes[at+46+n]))fail();
  for(let x=offset+30+localNameSize;x<dataAt;){if(x+4>dataAt)fail();const tag=u16(bytes,x),size=u16(bytes,x+2);x+=4;if(tag===0x0001||tag===0x9901||x+size>dataAt)fail();x+=size;}
  let localEnd=dataEnd;
  if(flags&8){
   if(![0,checksum].includes(u32(bytes,offset+14))||![0,compressed].includes(u32(bytes,offset+18))||![0,expanded].includes(u32(bytes,offset+22)))fail();
   const descriptor=n=>n+12<=centralAt&&u32(bytes,n)===checksum&&u32(bytes,n+4)===compressed&&u32(bytes,n+8)===expanded;
   if(descriptor(dataEnd))localEnd=dataEnd+12;else if(u32(bytes,dataEnd)===0x08074b50&&descriptor(dataEnd+4))localEnd=dataEnd+16;else fail();
  }else if(u32(bytes,offset+14)!==checksum||u32(bytes,offset+18)!==compressed||u32(bytes,offset+22)!==expanded)fail();
  const data=bytes.subarray(dataAt,dataEnd);
  if(method===0&&(compressed!==expanded||crc(data)!==checksum)||name.endsWith('/')&&(compressed!==0||expanded!==0))fail();
  entries.set(name,{name,method,expanded,data});ranges.push([offset,localEnd]);at=end;
 }
 if(at!==eocd)fail();ranges.sort((a,b)=>a[0]-b[0]);let next=0;for(const [start,end]of ranges){if(start!==next||end<start)fail();next=end;}if(next!==centralAt)fail();
 const has=name=>entries.has(name)&&entries.get(name).expanded>0;
 if(extension==='hwpx'){
  if(!has('mimetype')||!has('version.xml')||!has('Contents/content.hpf')||!has('Contents/section0.xml')||entries.get('mimetype').method!==0||new TextDecoder().decode(entries.get('mimetype').data)!=='application/hwp+zip')fail();
 }else{
  const main={docx:'word/document.xml',xlsx:'xl/workbook.xml',pptx:'ppt/presentation.xml'}[extension];
  if(!has('[Content_Types].xml')||!has('_rels/.rels')||!has(main)||['word/vbaProject.bin','xl/vbaProject.bin','ppt/vbaProject.bin'].some(name=>entries.has(name)))fail();
  const other={docx:['xl/workbook.xml','ppt/presentation.xml'],xlsx:['word/document.xml','ppt/presentation.xml'],pptx:['word/document.xml','xl/workbook.xml']}[extension];if(other.some(name=>entries.has(name)))fail();
 }
}

function ole(bytes,extension){
 const END=0xfffffffe,FREE=0xffffffff,FAT=0xfffffffd;
 if(bytes.length<512||![208,207,17,224,161,177,26,225].every((v,n)=>bytes[n]===v)||u16(bytes,28)!==0xfffe||u16(bytes,32)!==6)fail();
 const major=u16(bytes,26),shift=u16(bytes,30),sectorSize=2**shift;if(!((major===3&&shift===9)||(major===4&&shift===12))||bytes.length<sectorSize||(bytes.length-sectorSize)%sectorSize||u32(bytes,56)!==4096||u32(bytes,72)!==0||![END,FREE].includes(u32(bytes,68)))fail();
 const sectorCount=(bytes.length-sectorSize)/sectorSize,fatCount=u32(bytes,44),directoryStart=u32(bytes,48),miniStart=u32(bytes,60),miniCount=u32(bytes,64),sector=n=>{if(!Number.isInteger(n)||n<0||n>=sectorCount)fail();return bytes.subarray((n+1)*sectorSize,(n+2)*sectorSize);};
 if(!fatCount||fatCount>109||fatCount>sectorCount||miniCount>sectorCount)fail();
 const fatIds=[],fatSeen=new Set();for(let n=0;n<109;n++){const id=u32(bytes,76+n*4);if(n<fatCount){if(id>=sectorCount||fatSeen.has(id))fail();fatIds.push(id);fatSeen.add(id);}else if(id!==FREE)fail();}
 const fat=[];for(const id of fatIds){const data=sector(id);for(let n=0;n<sectorSize;n+=4)fat.push(u32(data,n));}if(fat.length<sectorCount||fatIds.some(id=>fat[id]!==FAT))fail();
 function chain(start,table,maximum,expected=null){const ids=[],seen=new Set();let id=start;if(expected===0){if(![END,FREE].includes(id))fail();return ids;}while(id!==END){if(id>=maximum||seen.has(id)||ids.length>=maximum||table[id]===undefined)fail();seen.add(id);ids.push(id);id=table[id];}if(expected!==null&&ids.length!==expected)fail();return ids;}
 function combine(ids,get,size){const out=new Uint8Array(size),chunk=ids.length?get(ids[0]).length:0;let at=0;for(const id of ids){const part=get(id),length=Math.min(part.length,size-at);if(length>0)out.set(part.subarray(0,length),at);at+=chunk;}if(at<size)fail();return out;}
 const directoryIds=chain(directoryStart,fat,sectorCount);if(!directoryIds.length||directoryIds.length*sectorSize>2048*128)fail();
 const directory=combine(directoryIds,sector,directoryIds.length*sectorSize),entries=[];
 for(let at=0;at<directory.length;at+=128){const type=directory[at+66],nameSize=u16(directory,at+64);if(type===0){entries.push(null);continue;}if(![1,2,5].includes(type)||nameSize<2||nameSize>64||nameSize%2||u16(directory,at+nameSize-2)!==0||u32(directory,at+124)!==0)fail();let name;try{name=new TextDecoder('utf-16le',{fatal:true}).decode(directory.subarray(at,at+nameSize-2));}catch{fail();}entries.push({name,type,left:u32(directory,at+68),right:u32(directory,at+72),child:u32(directory,at+76),start:u32(directory,at+116),size:u32(directory,at+120)});}
 const root=entries[0];if(!root||root.type!==5||root.size>MAX_FILE)fail();
 const reachable=new Map(),visited=new Set();function visit(id,prefix=''){if(id===FREE)return;if(id>=entries.length||visited.has(id))fail();const entry=entries[id];if(!entry||entry.type===5)fail();visited.add(id);visit(entry.left,prefix);const key=(prefix+entry.name).toLowerCase();if(reachable.has(key))fail();reachable.set(key,entry);if(entry.type===1)visit(entry.child,prefix+entry.name+'/');else if(entry.child!==FREE)fail();visit(entry.right,prefix);}visit(root.child);
 const miniIds=miniCount?chain(miniStart,fat,sectorCount,miniCount):[];if(!miniCount&&![END,FREE].includes(miniStart))fail();
 const miniFatData=combine(miniIds,sector,miniIds.length*sectorSize),miniFat=[];for(let n=0;n<miniFatData.length;n+=4)miniFat.push(u32(miniFatData,n));
 const rootIds=chain(root.start,fat,sectorCount,Math.ceil(root.size/sectorSize)),miniStream=combine(rootIds,sector,root.size),reserved=new Set([...fatIds,...directoryIds,...miniIds,...rootIds]);if(reserved.size!==fatIds.length+directoryIds.length+miniIds.length+rootIds.length)fail();
 function read(name){const entry=reachable.get(name.toLowerCase());if(!entry||entry.type!==2||entry.size<1||entry.size>MAX_FILE)fail();if(entry.size<4096){if(!miniCount||!root.size)fail();const ids=chain(entry.start,miniFat,Math.floor(miniStream.length/64),Math.ceil(entry.size/64));return combine(ids,id=>miniStream.subarray(id*64,(id+1)*64),entry.size);}const ids=chain(entry.start,fat,sectorCount,Math.ceil(entry.size/sectorSize));if(ids.some(id=>reserved.has(id)))fail();return combine(ids,sector,entry.size);}
 if(extension==='hwp'){const header=read('FileHeader');if(header.length<36||!ascii(header,0,'HWP Document File')||!reachable.has('bodytext'))fail();}
 else if(extension==='doc'){const doc=read('WordDocument');if(doc.length<32||u16(doc,0)!==0xa5ec||u16(doc,2)<0x0065||u16(doc,2)>0x0112)fail();}
 else if(extension==='xls'){const book=read(reachable.has('workbook')?'Workbook':'Book');if(book.length<8||![0x0809,0x0409,0x0209,0x0009].includes(u16(book,0))||u16(book,2)<4||u16(book,2)>book.length-4||u16(book,6)!==5)fail();}
 else{const ppt=read('PowerPoint Document');if(ppt.length<8||![1000,1001].includes(u16(ppt,2))||u32(ppt,4)>ppt.length-8||!reachable.has('current user'))fail();}
}

export function inspectFormFile(bytes,options={}){
 if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>MAX_FILE)throw Object.assign(Error('PAYLOAD_TOO_LARGE'),{code:'PAYLOAD_TOO_LARGE'});
 const descriptor=describeFormFile(options);
 if(descriptor.mediaKind==='image')return {...descriptor,...inspectFormImage(bytes,descriptor.mimeType)};
 if(descriptor.extension==='pdf')pdf(bytes);else if(ZIP_TYPES.has(descriptor.extension))zip(bytes,descriptor.extension);else ole(bytes,descriptor.extension);
 return descriptor;
}
