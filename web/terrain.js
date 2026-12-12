'use strict';
const loginTerrain=(()=>{
 const surface=document.createElement('canvas');
 const gl=surface.getContext('webgl',{alpha:true,antialias:true,stencil:true,preserveDrawingBuffer:false});
 const fallback=gl?null:surface.getContext('2d');
 const sheet=document.createElement('canvas');sheet.width=sheet.height=128;
 const paint=sheet.getContext('2d'),tiles={},clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 let dirty=true,program,buffer,texture,unit=40,cx,cy,blast=null,charge=null;
 const keys=['grass_block_top','grass_block_side','dirt','stone','oak_log','oak_leaves','grass','tnt_top','tnt_side'];
 keys.forEach((key,n)=>{
  const x=n%8*16,y=48+Math.floor(n/8)*16;
  tiles[key]=[x,y,16,16];
  const img=new Image();img.onload=()=>{
   paint.drawImage(img,x,y,16,16);
   if(['grass_block_top','oak_leaves','grass'].includes(key)){
    const data=paint.getImageData(x,y,16,16);
    const tint=key==='oak_leaves'?[.44,.76,.29]:[.64,.89,.36];
    for(let i=0;i<data.data.length;i+=4)for(let k=0;k<3;k++)data.data[i+k]*=tint[k];
    paint.putImageData(data,x,y)
   }
   dirty=true
  };img.src='terrain/'+key+'.png'
 });
 function init(){
  program=gl.createProgram();
  function shader(type,source){
   const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
   gl.attachShader(program,s)
  }
  shader(gl.VERTEX_SHADER,`attribute vec3 point;attribute vec2 uv;attribute float light;
   uniform vec2 viewport;varying vec2 tex;varying float lit;
   void main(){gl_Position=vec4(point.x/viewport.x*2.-1.,1.-2.*point.y/viewport.y,-point.z*.04,1.);tex=uv;lit=light;}`);
  shader(gl.FRAGMENT_SHADER,`precision mediump float;
   uniform sampler2D atlas;uniform float hurt;varying vec2 tex;varying float lit;
   void main(){
    vec4 c=texture2D(atlas,tex);if(c.a<.45)discard;
    vec3 color=c.rgb*mix(vec3(.84,.94,1.10),vec3(1.09,1.03,.90),smoothstep(.46,1.2,lit))*lit;
    color+=vec3(.025,.033,.045)*(1.-lit*.65);
    gl_FragColor=vec4(mix(color,vec3(1.,.12,.08),hurt),1.);
   }`);
  gl.linkProgram(program);gl.useProgram(program);
  texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
  for(const f of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,f,gl.NEAREST);
  buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(const [name,size,offset] of [['point',3,0],['uv',2,12],['light',1,20]]){
   const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,24,offset)
  }
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);dirty=true
 }
 if(gl){init();surface.onwebglcontextlost=e=>e.preventDefault();surface.onwebglcontextrestored=init}
 const vertex=[],flat=[];
 function quad(points,uv,light){
  const [x,y,w,h,rotate]=uv;
  if(!gl){flat.push({points,uv,light,depth:points.reduce((sum,p)=>sum+p[2],0)});return}
  const coords=[[x+.03,y+.03],[x+w-.03,y+.03],[x+w-.03,y+h-.03],[x+.03,y+h-.03]];
  for(const i of [0,1,2,0,2,3]){
   const coord=coords[rotate?(i+3)%4:i];vertex.push(...points[i],coord[0]/128,coord[1]/128,light)
  }
 }
 function flush(hurt=0){
  if(!gl)return;
  gl.uniform1f(gl.getUniformLocation(program,'hurt'),hurt);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertex),gl.STREAM_DRAW);
  gl.drawArrays(gl.TRIANGLES,0,vertex.length/6);vertex.length=0
 }
 function drawFallback(){
  if(gl)return;
  const g=fallback;g.clearRect(0,0,surface.width,surface.height);g.imageSmoothingEnabled=false;
  for(const {points,uv,light} of flat.sort((a,b)=>a.depth-b.depth)){
   const [a,b,,d]=points;g.save();g.transform(b[0]-a[0],b[1]-a[1],d[0]-a[0],d[1]-a[1],a[0],a[1]);
   if(uv[4])g.transform(0,1,-1,0,1,0);
   g.drawImage(sheet,...uv.slice(0,4),0,0,1,1);
   if(light<1&&uv!==tiles.grass&&uv!==tiles.oak_leaves){g.fillStyle='rgba(12,22,38,'+(1-light)+')';g.fillRect(0,0,1,1)}
   g.restore()
  }
  flat.length=0
 }
 function layout(w,h){
  unit=Math.min(w/16,h/17.5);cx=w*.5;cy=h*.6;
  return unit
 }
 function project(i,j,z){return [cx+(i-j)*unit,cy+((i+j)*.44-z)*unit,i+j+z*.44]}
 function from(x,y,z=0){
  const cross=(x-cx)/unit,depth=((y-cy)/unit+z)/.44;
  return [(depth+cross)/2,(depth-cross)/2]
 }
 function clampFeet(x,y){
  let [i,j]=from(x,y);i=clamp(i,-3,3);j=clamp(j,-3,3);
  const k=Math.min(1,4.8/(Math.abs(i)+Math.abs(j)||1));
  return project(i*k,j*k,0).slice(0,2)
 }
 function crown(x,y){
  const [i,j]=from(x,y,6);
  if(Math.abs(i+2)<=1.44&&Math.abs(j)<=1.44&&Math.abs(i+2)+Math.abs(j)<2)return project(i,j,0).slice(0,2);
  return null
 }
 const ground=[],tree=[],plants=[];
 for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
  const distance=Math.abs(i)+Math.abs(j);
  if(distance>5)continue;
  for(let z=0;z>=-5;z--){
   if(Math.max(Math.abs(i),Math.abs(j))>5+z||distance>7+z)continue;
   ground.push([i,j,z,z===0?'grass_block_top':z===-1?'dirt':'stone',z===0?'grass_block_side':z===-1?'dirt':'stone'])
  }
  if(((i+7)*51^(j+12)*37)%10<3&&!(i===-2&&j===0))plants.push([i,j])
 }
 for(let z=1;z<=4;z++)tree.push([-2,0,z,'oak_log','oak_log']);
 for(let z=4;z<=6;z++)for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
  if(z===6&&Math.abs(i)+Math.abs(j)>1||z===4&&!i&&!j)continue;
  tree.push([i-2,j,z,'oak_leaves','oak_leaves'])
 }
 function cube(i,j,z,top,side,size=1,angle=0,light=1){
  const v=[],cs=Math.cos(angle),sn=Math.sin(angle);
  for(const h of [0,-1])for(const [a,b] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]){
   const up=h+.5;
   v.push(project(i+(a*cs-up*sn)*size,j+b*size,z+(a*sn+up*cs-.5)*size))
  }
  function face(indices,key,shade){quad(indices.map(n=>v[n]),tiles[key],shade*light)}
  face([0,1,2,3],top,1.12);face([3,2,6,7],side,.9);face([2,1,5,6],side,.68);
  if(angle||side==='oak_leaves'){
   face([1,0,4,5],side,.73);face([0,3,7,4],side,.6);face([4,5,6,7],side,.54)
  }
 }
 function fire(x,y,onPig,pos,now){
  if(charge||blast)return;
  const [gx,gy]=clampFeet(x,y),[i,j]=onPig?from(pos.x,pos.y):from(gx,gy);
  charge={i:Math.round(i),j:Math.round(j),start:now,z:onPig?pos.z/unit:0};
  window.egcPrimeArrowAudio?.();window.egcArrowSound?.('fuse')
 }
 function advance(now,pos,damage){
  if(charge&&now-charge.start>1.24){
   blast={...charge,start:now};charge=null;
   window.egcArrowSound?.('explode');window.egcArrowSound?.('break');
   const [i,j]=from(pos.x,pos.y),di=i-blast.i,dj=j-blast.j;
   if(Math.hypot(di,dj,pos.z/unit-blast.z)<2.8){
    pos.vx=(di-dj||1)*unit*5;pos.vy=(di+dj)*unit*2;pos.vz=unit*10;damage()
   }
  }
  if(blast&&now-blast.start>=3)blast=null
 }
 const mask=document.createElement('canvas');
 let lastPig;
 function render(ctx,w,h,time,pos,faces,pig,hurt,flight){
  if(surface.width!==w||surface.height!==h){surface.width=w;surface.height=h}
  if(pig&&pig!==lastPig){paint.drawImage(pig,0,0);lastPig=pig;dirty=true}
  if(gl){
   gl.viewport(0,0,w,h);gl.uniform2f(gl.getUniformLocation(program,'viewport'),w,h);
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   if(dirty){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sheet);dirty=false}
  }
  const [pi,pj]=from(pos.x,pos.y),age=blast?time-blast.start:0;
  function missing(i,j,z){
   if(!blast||blast.z>2)return false;
   const d=Math.hypot(i-blast.i,j-blast.j);
   return d<=1.6&&z>=-1&&d-z<2&&age<2.95-d*.44+z*.5
  }
  for(const [i,j,z,top,side] of ground){
   if(missing(i,j,z)){
    if(age<1.18){
     const seed=i*11+j*5+z*17,dx=i-blast.i+.42*Math.sin(seed),dy=j-blast.j+.54*Math.cos(seed);
     cube(i+dx*age*3,j+dy*age*3,z+age*(8+Math.cos(seed)*2)-9*age*age,top,side,Math.min(1,(1.18-age)*3),age*(4+seed%4))
    }
    continue
   }
   const shade=1-.31*Math.exp(-((i+1.6)**2+(j-.4)**2)/2.5)-.25*Math.exp(-((i-pi)**2+(j-pj)**2)*2)/(1+pos.z/unit);
   cube(i,j,z,top,side,1,0,shade)
  }
  for(const [i,j] of plants){
   if(missing(i,j,0))continue;
   const sway=Math.sin(time*1.9+i*1.4+j)*.075;
   for(const [a,b] of [[.47,0],[0,.47]])quad([project(i-a+sway,j-b,.94),project(i+a+sway,j+b,.94),project(i+a,j+b,0),project(i-a,j-b,0)],tiles.grass,1.13)
  }
  if(charge){
   const t=time-charge.start,fall=Math.max(0,4-10*t*t),bounce=t>.63?Math.max(0,Math.sin((t-.63)*9))*.44:0;
   cube(charge.i,charge.j,charge.z+1+fall+bounce,'tnt_top','tnt_side',1,t<.9?Math.sin(t*7)*(.9-t):0,1+.32*Math.sin(t*24))
  }
  flush();
  const base=pi+pj+pos.z/unit*.44;
  for(const {q,tex,shade} of faces){
   const points=q.map(([x,y,d])=>[x,y,flight?17+d*scale/unit:base+d*scale/unit]);
   quad(points,tex,1.06-shade)
  }
  flush(hurt);
  if(gl){
   gl.enable(gl.STENCIL_TEST);gl.clear(gl.STENCIL_BUFFER_BIT);
   gl.stencilFunc(gl.ALWAYS,1,255);gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE)
  }
  for(const block of tree)cube(...block);
  flush();drawFallback();ctx.drawImage(surface,0,0);
  if(gl){
   gl.disable(gl.STENCIL_TEST);
   if(!flight&&pos.z<5.99*unit&&Math.abs(pos.x-cx+2*unit)<4.7*unit){
    // Only pixels actually covered by a nearer trunk or leaf can glow.
    gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.STENCIL_TEST);gl.stencilFunc(gl.EQUAL,1,255);
    gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP);gl.depthFunc(gl.GREATER);gl.depthMask(false);
    for(const {q,tex} of faces)quad(q.map(([x,y,d])=>[x,y,base+d*scale/unit]),tex,1);
    flush();gl.depthMask(true);gl.depthFunc(gl.LEQUAL);gl.disable(gl.STENCIL_TEST);
    const pad=Math.ceil(scale*19),x=Math.round(pos.x-pad),y=Math.round(pos.y-pos.z-pad*1.25);
    if(mask.width!==pad*2){mask.width=mask.height=pad*2}
    const g=mask.getContext('2d');g.clearRect(0,0,mask.width,mask.height);g.drawImage(surface,-x,-y);
    g.globalCompositeOperation='source-in';g.fillStyle='#edfdd7';g.fillRect(0,0,mask.width,mask.height);
    g.globalCompositeOperation='destination-out';g.drawImage(surface,2-x,-y);
    g.globalCompositeOperation='source-over';
    ctx.save();ctx.shadowBlur=4;ctx.shadowColor='#a3ff84';ctx.drawImage(mask,x,y);
    for(const [dx,dy] of [[-2,0],[0,2],[0,-2]]){
     g.clearRect(0,0,mask.width,mask.height);g.drawImage(surface,-x,-y);g.globalCompositeOperation='source-in';g.fillRect(0,0,mask.width,mask.height);
     g.globalCompositeOperation='destination-out';g.drawImage(surface,dx-x,dy-y);g.globalCompositeOperation='source-over';ctx.drawImage(mask,x,y)
    }
    ctx.restore()
   }
  }
 }
 let scale=1;

 return {layout,clampFeet,crown,fire,advance,render,from,project,setScale(v){scale=v}}
})();
