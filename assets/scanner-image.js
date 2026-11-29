/* Local, derived scan images. Originals remain immutable in the private inbox. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.SnoteScannerImage=api;})(typeof window==='object'?window:globalThis,function(root){
 'use strict';const MAX_PIXELS=40000000,MAX_BYTES=5*1024*1024;
 const fail=code=>Object.assign(Error(code),{code});
 function dimensions(width,height,rotation,header=false){if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>MAX_PIXELS||![0,90,180,270].includes(rotation))throw fail('SCANNER_INVALID_IMAGE');const swap=rotation%180!==0,w=swap?height:width,h=swap?width:height;return Object.freeze({width:w,height:header?Math.ceil(h*.3):h,fullHeight:h});}
 async function convert(blob,rotation,header,current=()=>true){
  const check=()=>{if(current()!==true)throw fail('SCANNER_CONTEXT_CHANGED');};let bitmap=null,url=null,image=null;
  check();if(!(blob instanceof root.Blob)||!['image/jpeg','image/png','image/webp'].includes(blob.type)||blob.size<1||blob.size>MAX_BYTES)throw fail('SCANNER_INVALID_IMAGE');
  try{if(root.createImageBitmap)bitmap=await root.createImageBitmap(blob);else{url=root.URL.createObjectURL(blob);image=new root.Image();image.src=url;await image.decode();}check();const w=bitmap?.width||image.naturalWidth,h=bitmap?.height||image.naturalHeight,size=dimensions(w,h,rotation,header),canvas=root.document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;const ctx=canvas.getContext('2d');if(!ctx)throw fail('SCANNER_INVALID_IMAGE');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.translate(size.width/2,size.fullHeight/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(bitmap||image,-w/2,-h/2,w,h);
   let output;for(const quality of header?[.94,.82,.68]:[.94]){check();output=await new Promise((yes,no)=>canvas.toBlob(b=>b?yes(b):no(fail('SCANNER_INVALID_IMAGE')),'image/jpeg',quality));check();if(!header||output.size<=MAX_BYTES)break;}canvas.width=canvas.height=0;if(output.type!=='image/jpeg'||header&&output.size>MAX_BYTES)throw fail('PAYLOAD_TOO_LARGE');return output;
  }finally{bitmap?.close?.();if(url)root.URL.revokeObjectURL(url);}
 }
 return Object.freeze({dimensions,header:(blob,rotation,current)=>convert(blob,rotation,true,current),jpeg:(blob,rotation,current)=>convert(blob,rotation,false,current)});
});
