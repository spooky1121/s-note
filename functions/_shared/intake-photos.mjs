// JPEGs are re-encoded on the client. Only authenticated ciphertext is persisted.
const SLOTS = ['owner','joint','business','family'];
const encoder = new TextEncoder();
function encode(bytes) {
  let binary = '';
  for (let i=0; i<bytes.length; i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
function decode(str) {
  if (typeof str !== 'string' || str.length > 737336 || str.length % 4) throw Error('image size');
  const raw = atob(str);
  const bytes = new Uint8Array(raw.length);
  for (let i=0; i<raw.length; i++) bytes[i]=raw.charCodeAt(i);
  return bytes;
}
function validateJpeg(data) {
  const size=data.length;
  if (size<128 || size>552960 || data[0]!==255 || data[1]!==216 || data[size-2]!==255 || data[size-1]!==217) throw Error('jpeg');
  const u16=i=>data[i]*256+data[i+1];
  let frame=false;
  for(let i=2;i<size-4;) {
    if (data[i++]!==255) break;
    const tag=data[i++], length=u16(i);
    if(length<2 || i+length>size-2 || tag===225 || tag===254) break;
    if(tag===192 || tag===194) {
      if(length<8 || Math.min(u16(i+3),u16(i+5))<40 || Math.max(u16(i+3),u16(i+5))>1800) break;
      frame=true;
    }
    if(frame && tag===218 && i+length<size-2) return;
    i+=length;
  }
  throw Error('jpeg frame');
}
async function imageKey(key) {
  const secret=await crypto.subtle.importKey('raw',key,'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:encoder.encode('snote:customer-id-image:1'),info:encoder.encode('id-photo-v1')},
    secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function spec(ctx,slot,iv) {
  if (!SLOTS.includes(slot) || !ctx.id || !ctx.companyId || !ctx.ownerId || !ctx.carId) throw Error('image context');
  const aad=JSON.stringify(['id-photo-v1',ctx.id,ctx.companyId,ctx.ownerId,String(ctx.carId),slot]);
  return {name:'AES-GCM',iv,additionalData:encoder.encode(aad)};
}
export async function sealPhotos(photos,ctx,rawKey) {
  if(!photos || typeof photos!=='object' || Array.isArray(photos) || !Object.keys(photos).length) throw Error('missing');
  const key=await imageKey(rawKey), result={};
  for(const [slot,value] of Object.entries(photos)) {
    const iv=crypto.getRandomValues(new Uint8Array(12)), plain=decode(value);
    validateJpeg(plain);
    const cipher=new Uint8Array(await crypto.subtle.encrypt(spec(ctx,slot,iv),key,plain));
    const packed=new Uint8Array(12+cipher.length);
    packed.set(iv);packed.set(cipher,12);
    result[slot]=encode(packed);
  }
  return result;
}
export async function openPhoto(row,keys) {
  const bytes=decode(row.ciphertext);
  for(const key of keys) {
    try {
      const jpeg=new Uint8Array(await crypto.subtle.decrypt(spec(row,row.slot,bytes.slice(0,12)),await imageKey(key),bytes.slice(12)));
      validateJpeg(jpeg);
      return encode(jpeg);
    } catch { /* try the other configured key */ }
  }
  throw Error('unavailable');
}
// Shared JPEG checks for other customer document flows (purchase confirmation).
export { encode as encodeImage, decode as decodeImage, validateJpeg };
