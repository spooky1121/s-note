import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectOfficeImage,normalizeOfficeImage} from '../functions/_shared/office-image.js';

// Synthetic images only. The progressive and restart JPEGs were produced with
// Pillow from a 24 × 16 deterministic RGB pattern; no image library is needed
// to run these tests.
const JPEG=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAABAAIDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAEB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AHAEqb//2Q==','base64');
const PROGRESSIVE=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wgARCAAQABgDASIAAhEBAxEB/8QAFwABAQEBAAAAAAAAAAAAAAAAAAUCA//EABYBAQEBAAAAAAAAAAAAAAAAAAIAA//aAAwDAQACEAMQAAABnVXc2Uhgv//EABkQAQEBAQEBAAAAAAAAAAAAAAQCBQEDAP/aAAgBAQABBQLFjKHGShNfCOy7hCJB06/EHjzOIH//xAAhEQABAgUFAQAAAAAAAAAAAAACAQMABREhQhITMUFRof/aAAgBAwEBPwEVRomhcwFTuVfehtwkDMXJSy23talJK4h8WP/EACERAAEDAwQDAAAAAAAAAAAAAAECESEAAwUiMVFyMkGh/9oACAECAQE/AbyhqDztJcx16p+Gr+DXlVumAmPFI98E8NX/xAAlEAABAwIFBAMAAAAAAAAAAAABAgMRAAQSEyExQRQiYZEFI9H/2gAIAQEABj8CbUA6+EpKlZbe3uKS43ZNNaFSlOnF+Uhd58h05MwAoNan1PFK6ezaZJhH2HHPjjzRN1fZE9ie8NTsON6ey2nbklMDAiBOwGtf/8QAHhABAAIDAAIDAAAAAAAAAAAAAREhADFRQYFhcfD/2gAIAQEAAT8hX6RKRO/U6nGWcTEl81XICBQKpeunUZByFhakiOPn6jKBj0aR0pX5xhcDWaUMUuJQfes//9oADAMBAAIAAwAAABD3L//EABoRAQEAAgMAAAAAAAAAAAAAAAERAEEhcYH/2gAIAQMBAT8QYMbwzb2UTVBpW4RLx6qupeW+5//EABoRAQEBAQADAAAAAAAAAAAAAAERMSEAUWH/2gAIAQIBAT8QBULZ1AhAxrskHijUu/HsqSk5v7cPP//EABoQAQEAAwEBAAAAAAAAAAAAAAERITFBAGH/2gAIAQEAAT8QH+uIEPQ3BGjZilan/qsSCIraNNTIkCuZDI4HTA/W1Ps3hinLutTXRtIcW1oTeUbLyrQiNNBCYRwQ0q+f/9k=','base64');
const RESTART=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/90ABAAB/9oADAMBAAIRAxEAPwDnvgvYfCjwZYaZdxQaprsNtbS3Vw2naayiFFAPzed5ZOdrY2huhzjjPVfCTxB4luntNQ07wTpGkskUt3d3OqyvchnY53DYIQgBBJzkHI6Y5LPxD4itfAFz/wAI94M0rR5ZVjsj/aMr3hmDsm6NNgiwdnnZzuOOm3bzel8P+LdG8BzzeKPHJ0MTobO2BvYdI8wt5cbt+7Cebtypwc4z23HOeMqRXtIOSc2+Rc0+aV4ppWVJWd3Sp7tWTjPRp3dKUcLUwtLEtP2FKdZqdRzbvzfZpe67Ri+l0ndXdz//0NPwX4e8YXl/Z3njD4gDw9JOsrxRx3cWkq8kjAvgIY/MA3R9d20H3OSuQ0WP4d+E/A2tNpukap4kkltmgjaysvJgMjBo443aYq6/MELMqNgHI3HK0V52O4Hr8VV3Ol7kKV4r93ThvJ2tGU7r3FC/nfZGlLiLEcJ4LD4dYT2s6kXN/wAKja7f2JJvV3+Z/9k=','base64');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const WEBP=Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAQAAAAdQxJpVtf+BiOh/AAA=','base64');
const TRAILER=Buffer.concat([Buffer.from('synthetic-motion-video\0<html>NOT_IMAGE_BYTES</html>'),JPEG]);
const bytes=value=>new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
const unsupported=error=>error?.code==='UNSUPPORTED_MEDIA_TYPE';
function rejectBoth(value,mime='image/jpeg'){
 for(const inspect of[inspectOfficeImage,normalizeOfficeImage])assert.throws(()=>inspect(bytes(value),mime),unsupported);
}
function assertJPEG(value,width=2,height=1){
 assert.deepEqual(inspectOfficeImage(bytes(value),'image/jpeg'),{mimeType:'image/jpeg',width,height});
 const result=normalizeOfficeImage(bytes(value),'image/jpeg');
 assert.equal(result.mimeType,'image/jpeg');assert.equal(result.width,width);assert.equal(result.height,height);
 assert.deepEqual(result.bytes,bytes(value));
}

test('plain JPEG, PNG and WebP retain their validated bytes and the strict inspector result shape',()=>{
 for(const[value,mime,width,height]of[[JPEG,'image/jpeg',2,1],[PNG,'image/png',1,1],[WEBP,'image/webp',2,1]]){
  assert.deepEqual(inspectOfficeImage(bytes(value),mime),{mimeType:mime,width,height});
  const result=normalizeOfficeImage(bytes(value),mime);
  assert.deepEqual({...result,bytes:undefined},{mimeType:mime,width,height,bytes:undefined});
  assert.deepEqual(result.bytes,bytes(value));
 }
});

test('only the complete outer JPEG prefix is returned from an offset view with an appended video or second image',()=>{
 const original=Buffer.concat([JPEG,TRAILER]),before=Buffer.from(original),backing=new Uint8Array(original.length+23);
 backing.fill(0x71);backing.set(original,11);const input=backing.subarray(11,11+original.length);
 assert.throws(()=>inspectOfficeImage(input,'image/jpeg'),unsupported);
 // Strict callers cannot opt into trimming through an unrecognized option.
 assert.throws(()=>inspectOfficeImage(input,'image/jpeg',{trimJpegTrailer:true}),unsupported);
 const result=normalizeOfficeImage(input,'image/jpeg');
 assert.equal(result.bytes.byteLength,JPEG.length);assert.deepEqual(result.bytes,bytes(JPEG));
 assert.equal(result.bytes.buffer,input.buffer);assert.equal(result.bytes.byteOffset,input.byteOffset);
 assert.deepEqual(input,bytes(before),'The persisted original is not mutated');
 assert.equal(Buffer.from(result.bytes).includes(Buffer.from('NOT_IMAGE_BYTES')),false);
 assertJPEG(Buffer.from(result.bytes));
});

test('an EXIF JPEG thumbnail with its own EOI does not truncate the outer image',()=>{
 // Little-endian TIFF with IFD0→IFD1 and JPEGInterchangeFormat/Length tags.
 const tiff=Buffer.alloc(44);tiff.write('II');tiff.writeUInt16LE(42,2);tiff.writeUInt32LE(8,4);
 tiff.writeUInt32LE(14,10);tiff.writeUInt16LE(2,14);
 for(const[at,tag,value]of[[16,0x0201,44],[28,0x0202,JPEG.length]]){
  tiff.writeUInt16LE(tag,at);tiff.writeUInt16LE(4,at+2);tiff.writeUInt32LE(1,at+4);tiff.writeUInt32LE(value,at+8);
 }
 const payload=Buffer.concat([Buffer.from('Exif\0\0'),tiff,JPEG]),header=Buffer.from([255,225,0,0]);
 header.writeUInt16BE(payload.length+2,2);
 const prefix=Buffer.concat([JPEG.subarray(0,2),header,payload,JPEG.subarray(2)]),original=Buffer.concat([prefix,TRAILER]);
 assert(prefix.indexOf(Buffer.from([255,217]))<prefix.length-2,'The fixture includes an earlier embedded EOI');
 assertJPEG(prefix);
 const result=normalizeOfficeImage(bytes(original),'image/jpeg');
 assert.deepEqual(result.bytes,bytes(prefix));assert.equal(result.bytes.length,prefix.length);
 assert.throws(()=>inspectOfficeImage(bytes(original),'image/jpeg'),unsupported);
});

test('real progressive multi-scan JPEG remains valid with or without appended camera bytes',()=>{
 assert.equal(PROGRESSIVE.toString('hex').split('ffda').length-1,10,'The fixture has ten genuine scans');
 assertJPEG(PROGRESSIVE,24,16);
 const original=Buffer.concat([PROGRESSIVE,TRAILER]);
 assert.deepEqual(normalizeOfficeImage(bytes(original),'image/jpeg').bytes,bytes(PROGRESSIVE));
 assert.throws(()=>inspectOfficeImage(bytes(original),'image/jpeg'),unsupported);
});

test('real stuffed bytes, restart markers and marker fill bytes remain part of the validated image',()=>{
 assert(RESTART.includes(Buffer.from([255,0])),'The fixture contains entropy byte stuffing');
 assert(RESTART.includes(Buffer.from([255,208])),'The fixture contains a restart marker');
 assertJPEG(RESTART,24,16);
 const filled=Buffer.concat([RESTART.subarray(0,-2),Buffer.from([255,255,217])]);
 assertJPEG(filled,24,16);
 for(const prefix of[RESTART,filled])assert.deepEqual(normalizeOfficeImage(bytes(Buffer.concat([prefix,TRAILER])),'image/jpeg').bytes,bytes(prefix));
});

test('trimming does not accept broken frames, missing EOI, malformed segments or empty entropy data',()=>{
 const wrongSOI=Buffer.from(JPEG);wrongSOI[1]=0;
 const zeroWidth=Buffer.from(JPEG),badComponents=Buffer.from(JPEG),frame=JPEG.indexOf(Buffer.from([255,192]));
 assert(frame>0);zeroWidth.writeUInt16BE(0,frame+7);badComponents[frame+9]=5;
 const badSegment=Buffer.from(JPEG);badSegment.writeUInt16BE(65535,4);
 const scan=JPEG.indexOf(Buffer.from([255,218]));assert(scan>0);
 const entropyStart=scan+2+JPEG.readUInt16BE(scan+2);
 const emptyEntropy=Buffer.concat([JPEG.subarray(0,entropyStart),Buffer.from([255,217])]);
 for(const value of[wrongSOI,zeroWidth,badComponents,badSegment,emptyEntropy,JPEG.subarray(0,-2),JPEG.subarray(0,-1),Buffer.concat([JPEG.subarray(0,-2),Buffer.from([255])])]){
  rejectBoth(value);rejectBoth(Buffer.concat([value,TRAILER]));
 }
});

test('PNG/WebP trailers and a declared MIME mismatch remain rejected by normalization',()=>{
 for(const[value,mime]of[[PNG,'image/png'],[WEBP,'image/webp']])rejectBoth(Buffer.concat([value,TRAILER]),mime);
 rejectBoth(JPEG,'image/png');rejectBoth(PNG,'image/jpeg');rejectBoth(JPEG,'image/svg+xml');
});

test('the original byte and pixel bounds still apply before any JPEG prefix is extracted',()=>{
 const large=Buffer.concat([JPEG,Buffer.alloc(5242880,0x42)]);
 for(const inspect of[inspectOfficeImage,normalizeOfficeImage])assert.throws(()=>inspect(bytes(large),'image/jpeg'),e=>e.code==='PAYLOAD_TOO_LARGE');
 assert.deepEqual(normalizeOfficeImage(bytes(large),'image/jpeg',{maxBytes:10485760}).bytes,bytes(JPEG));
 for(const maxBytes of[0,-1,10485761,Infinity,'10485760'])assert.throws(()=>normalizeOfficeImage(bytes(JPEG),'image/jpeg',{maxBytes}),e=>e.code==='PAYLOAD_TOO_LARGE');
 const oversized=Buffer.from(JPEG),frame=JPEG.indexOf(Buffer.from([255,192]));oversized.writeUInt16BE(16385,frame+7);
 rejectBoth(oversized);rejectBoth(Buffer.concat([oversized,TRAILER]));
 const tooManyPixels=Buffer.from(JPEG);tooManyPixels.writeUInt16BE(8000,frame+7);tooManyPixels.writeUInt16BE(6000,frame+5);
 rejectBoth(tooManyPixels);rejectBoth(Buffer.concat([tooManyPixels,TRAILER]));
});
