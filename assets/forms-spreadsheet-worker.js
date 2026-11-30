/* Dedicated, bounded SheetJS worker. It never calculates formulas or renders HTML. */
'use strict';
const LIMITS=Object.freeze({bytes:5*1024*1024,expandedBytes:32*1024*1024,entries:2048,rows:200,columns:30,sheets:10,cellCharacters:1000,totalCharacters:500000});
const fail=code=>{throw Object.assign(Error(code),{code});};
let ready=false;
try{importScripts('./vendor/sheetjs-0.20.3/xlsx.full.min.js');ready=typeof XLSX==='object'&&XLSX.version==='0.20.3';}catch{}
// Parsing workbooks has no network capability, including external formula links.
for(const name of ['fetch','XMLHttpRequest','WebSocket','EventSource'])try{self[name]=function(){throw Error('Spreadsheet preview has no network access');};}catch{}
const u16=(b,n)=>b[n]+b[n+1]*256,u32=(b,n)=>(b[n]+b[n+1]*256+b[n+2]*65536+b[n+3]*16777216)>>>0;
const starts=(b,values)=>values.every((v,n)=>b[n]===v);
const CRC_TABLE=Array.from({length:256},(_,i)=>{let v=i;for(let n=0;n<8;n++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v>>>0;});
const crcPart=(value,bytes)=>{let v=value;for(const byte of bytes)v=CRC_TABLE[(v^byte)&255]^(v>>>8);return v;};
function entryName(bytes,flags){let name;try{name=flags&0x800?new TextDecoder('utf-8',{fatal:true}).decode(bytes):String.fromCharCode(...bytes);}catch{fail('SPREADSHEET_INVALID_FILE');}const normalized=name.normalize('NFKC');if(!name||name.length>1024||/[\u0000-\u001f\u007f\\:]/.test(normalized)||normalized.startsWith('/')||normalized.replace(/\/$/,'').split('/').some(p=>!p||p==='.'||p==='..'))fail('SPREADSHEET_INVALID_FILE');return name;}
function extraFields(bytes,start,end){for(let at=start;at<end;){if(at+4>end)fail('SPREADSHEET_INVALID_FILE');const tag=u16(bytes,at),length=u16(bytes,at+2);at+=4;if(tag===0x0001||tag===0x9901||at+length>end)fail('SPREADSHEET_INVALID_FILE');at+=length;}}
async function inspectZip(bytes){
 if(!starts(bytes,[80,75,3,4]))fail('SPREADSHEET_INVALID_FILE');let end=-1;
 for(let n=bytes.length-22;n>=Math.max(0,bytes.length-65557);n--)if(u32(bytes,n)===0x06054b50&&n+22+u16(bytes,n+20)===bytes.length){end=n;break;}
 if(end<0||u16(bytes,end+4)||u16(bytes,end+6))fail('SPREADSHEET_INVALID_FILE');
 const count=u16(bytes,end+10),at=u32(bytes,end+16),size=u32(bytes,end+12);if(!count||count>LIMITS.entries)fail('SPREADSHEET_TOO_COMPLEX');if(u16(bytes,end+8)!==count||at+size!==end||at>=end)fail('SPREADSHEET_INVALID_FILE');
 let cursor=at,expanded=0,actualTotal=0;const names=new Set(),ranges=[];
 for(let i=0;i<count;i++){
  if(cursor+46>end||u32(bytes,cursor)!==0x02014b50)fail('SPREADSHEET_INVALID_FILE');
  const version=u16(bytes,cursor+6),flags=u16(bytes,cursor+8),method=u16(bytes,cursor+10),checksum=u32(bytes,cursor+16),compressed=u32(bytes,cursor+20),uncompressed=u32(bytes,cursor+24),nameSize=u16(bytes,cursor+28),extra=u16(bytes,cursor+30),comment=u16(bytes,cursor+32),offset=u32(bytes,cursor+42),next=cursor+46+nameSize+extra+comment;
  if(version>20||flags&~0x080e||![0,8].includes(method)||u16(bytes,cursor+34)||next>end||offset>=at||offset+30>at||u32(bytes,offset)!==0x04034b50)fail('SPREADSHEET_INVALID_FILE');
  if(uncompressed>LIMITS.expandedBytes||(expanded+=uncompressed)>LIMITS.expandedBytes)fail('SPREADSHEET_TOO_COMPLEX');
  const name=entryName(bytes.subarray(cursor+46,cursor+46+nameSize),flags),key=name.normalize('NFKC').toLowerCase();if(names.has(key))fail('SPREADSHEET_INVALID_FILE');names.add(key);
  extraFields(bytes,cursor+46+nameSize,cursor+46+nameSize+extra);
  if(u16(bytes,offset+4)!==version||u16(bytes,offset+6)!==flags||u16(bytes,offset+8)!==method||u16(bytes,offset+26)!==nameSize)fail('SPREADSHEET_INVALID_FILE');
  const dataAt=offset+30+nameSize+u16(bytes,offset+28),dataEnd=dataAt+compressed;if(dataAt>at||dataEnd>at||!bytes.subarray(offset+30,offset+30+nameSize).every((v,n)=>v===bytes[cursor+46+n]))fail('SPREADSHEET_INVALID_FILE');
  extraFields(bytes,offset+30+nameSize,dataAt);
  let localEnd=dataEnd;
  if(flags&8){const descriptor=n=>n+12<=at&&u32(bytes,n)===checksum&&u32(bytes,n+4)===compressed&&u32(bytes,n+8)===uncompressed;if(descriptor(dataEnd))localEnd=dataEnd+12;else if(u32(bytes,dataEnd)===0x08074b50&&descriptor(dataEnd+4))localEnd=dataEnd+16;else fail('SPREADSHEET_INVALID_FILE');}
  else if(u32(bytes,offset+14)!==checksum||u32(bytes,offset+18)!==compressed||u32(bytes,offset+22)!==uncompressed)fail('SPREADSHEET_INVALID_FILE');
  ranges.push([offset,localEnd]);const compressedBytes=bytes.subarray(dataAt,dataEnd);let actual=0,crc=0xffffffff;
  if(method===0){if(compressed!==uncompressed)fail('SPREADSHEET_INVALID_FILE');actual=compressed;actualTotal+=actual;crc=crcPart(crc,compressedBytes);}
  else{
   if(typeof DecompressionStream!=='function')fail('SPREADSHEET_UNAVAILABLE');let reader;try{reader=new Blob([compressedBytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();for(;;){const part=await reader.read();if(part.done)break;actual+=part.value.length;actualTotal+=part.value.length;if(actual>uncompressed||actualTotal>LIMITS.expandedBytes)fail('SPREADSHEET_TOO_COMPLEX');crc=crcPart(crc,part.value);}}catch(error){if(error?.code)throw error;fail('SPREADSHEET_INVALID_FILE');}finally{await reader?.cancel().catch(()=>{});}
  }
  if(actual!==uncompressed||((crc^0xffffffff)>>>0)!==checksum||actualTotal>LIMITS.expandedBytes)fail('SPREADSHEET_INVALID_FILE');cursor=next;
 }
 if(cursor!==end||!names.has('[content_types].xml')||!names.has('_rels/.rels')||!names.has('xl/workbook.xml'))fail('SPREADSHEET_INVALID_FILE');ranges.sort((a,b)=>a[0]-b[0]);let boundary=0;for(const [from,to]of ranges){if(from!==boundary||to<from)fail('SPREADSHEET_INVALID_FILE');boundary=to;}if(boundary!==at)fail('SPREADSHEET_INVALID_FILE');
}
function clip(value,length){const text=String(value);let result=text.slice(0,length);if(result.length&&/[\uD800-\uDBFF]/.test(result.at(-1)))result=result.slice(0,-1);return result;}
function preview(bytes){
 let book;try{book=XLSX.read(bytes,{type:'array',dense:true,sheetRows:LIMITS.rows+1,sheets:Array.from({length:LIMITS.sheets},(_,i)=>i),cellFormula:false,cellHTML:false,cellStyles:false,cellNF:false,cellText:true,cellDates:false,bookVBA:false,bookDeps:false,bookFiles:false,bookProps:false,UTC:true});}catch{fail('SPREADSHEET_PARSE_FAILED');}
 if(!book||!Array.isArray(book.SheetNames)||!book.SheetNames.length)fail('SPREADSHEET_PARSE_FAILED');let total=0,truncated=book.SheetNames.length>LIMITS.sheets;
 const sheets=[];
 for(const name of book.SheetNames.slice(0,LIMITS.sheets)){
  if(!Object.hasOwn(book.Sheets,name))continue;const sheet=book.Sheets[name];if(!sheet||typeof sheet!=='object')continue;let range={s:{r:0,c:0},e:{r:0,c:0}};const ref=sheet['!fullref']||sheet['!ref'];if(ref){if(typeof ref!=='string'||ref.length>30||!/^\$?[A-Z]{1,3}\$?[1-9]\d{0,6}(?::\$?[A-Z]{1,3}\$?[1-9]\d{0,6})?$/.test(ref))fail('SPREADSHEET_TOO_COMPLEX');try{range=XLSX.utils.decode_range(ref);}catch{fail('SPREADSHEET_PARSE_FAILED');}}
  const height=Math.min(LIMITS.rows,range.e.r+1),width=Math.min(LIMITS.columns,range.e.c+1),rows=[],dense=sheet['!data'];let limited=range.e.r>=LIMITS.rows||range.e.c>=LIMITS.columns;
  for(let r=0;r<height;r++){const row=[];for(let c=0;c<width;c++){const cell=dense?.[r]?.[c]||sheet[XLSX.utils.encode_cell({r,c})];let value='';if(cell&&cell.t!=='z'){try{value=typeof cell.w==='string'?cell.w:XLSX.utils.format_cell(cell);}catch{value=typeof cell.v==='string'||typeof cell.v==='number'||typeof cell.v==='boolean'?String(cell.v):'';}}if(typeof value!=='string')value=String(value??'');const available=Math.min(LIMITS.cellCharacters,LIMITS.totalCharacters-total);const text=clip(value,Math.max(0,available));if(text.length<value.length)limited=true;total+=text.length;row.push(text);}rows.push(row);if(total>=LIMITS.totalCharacters){limited=true;break;}}
  sheets.push({name:clip(name,100),rows,truncated:limited});truncated||=limited;if(total>=LIMITS.totalCharacters)break;
 }
 if(!sheets.length)fail('SPREADSHEET_PARSE_FAILED');return{sheets,truncated};
}
self.onmessage=async event=>{
 const data=event.data,id=data?.id;try{
  if(!Number.isSafeInteger(id)||!ready)fail('SPREADSHEET_UNAVAILABLE');if(!(data.buffer instanceof ArrayBuffer)||data.buffer.byteLength<1||data.buffer.byteLength>LIMITS.bytes||typeof data.filename!=='string')fail('SPREADSHEET_INVALID_FILE');
  const bytes=new Uint8Array(data.buffer),extension=data.filename.match(/\.(xlsx|xls)$/i)?.[1]?.toLowerCase();if(extension==='xlsx')await inspectZip(bytes);else if(extension!=='xls'||!starts(bytes,[208,207,17,224,161,177,26,225]))fail('SPREADSHEET_INVALID_FILE');
  self.postMessage({id,ok:true,result:preview(bytes)});
 }catch(error){self.postMessage({id,ok:false,code:['SPREADSHEET_INVALID_FILE','SPREADSHEET_PARSE_FAILED','SPREADSHEET_TOO_COMPLEX','SPREADSHEET_UNAVAILABLE'].includes(error?.code)?error.code:'SPREADSHEET_PARSE_FAILED'});}
};
