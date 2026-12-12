const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function reader(){
 const pixels=new Uint8ClampedArray(64*64*4);
 const ctx={drawImage(){},getImageData(){return {data:pixels}},putImageData(){}};
 const canvas={getContext:()=>ctx,toDataURL:()=> 'data:image/png;base64,test'};
 const env={document:{createElement:()=>canvas},createImageBitmap:async()=>({close(){}})};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/wardrobe.js'),'utf8'),env);
 return {load:env.readSkinPng,pixels,canvas}
}
// Simulate the decoded pixels independently of browser image decoding.
function header(w,h){
 const buf=Buffer.alloc(26);buf.write('89504e470d0a1a0a0000000d49484452',0,'hex');
 buf.writeUInt32BE(w,16);buf.writeUInt32BE(h,20);
 return new Blob([buf])
}
test('PNG redimensionado e modelo Slim',async()=>{
 const {load,pixels,canvas}=reader();pixels.fill(255);
 for(const w of [64,128,1000,2048]){assert.equal((await load(header(w,w))).slim,false);assert.equal(canvas.width,64)}
 for(const [x,y] of [[54,20],[46,52]])for(let j=y;j<y+12;j++)pixels.fill(0,(64*j+x)*4,(64*j+x+2)*4);
 assert.equal((await load(header(64,64))).slim,true)
});
test('Skin antiga espelha os membros sem inverter as faces',async()=>{
 const {load,pixels,canvas}=reader();
 for(let x=0;x<64;x++)pixels.set([x,0,0,255],(64*20+x)*4);
 await load(header(64,32));assert.equal(canvas.height,64);
 assert.equal(pixels[(64*52+16)*4],11);assert.equal(pixels[(64*52+20)*4],7);
 assert.equal(pixels[(64*52+36)*4],47);assert.equal(pixels[(64*52+40)*4],43)
});
test('Mensagens diferentes para proporção errada, PNG vazio e arquivo renomeado',async()=>{
 const {load}=reader();
 await assert.rejects(load(header(120,80)),/120 × 80/);
 await assert.rejects(load(header(64,64)),/transparente/);
 await assert.rejects(load(new Blob(['RIFF....WEBP................'])),/WebP/)
});
