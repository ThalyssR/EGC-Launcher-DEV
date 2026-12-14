'use strict';
const voxel=(()=>{
 const cache={};
 function tex(name){if(!cache[name]){const i=new Image();i.src='terrain/'+name+'.png';cache[name]=i}return cache[name]}
 function sound(name,gain=1,seconds=0){
  if(!egcScenes()||!egcAudible()||!$('uiSounds')?.checked||!Number($('effectsVolume').value))return;
  const audio=egcEffectAudio('terrain/'+name+'.ogg');
  let timer;
  const stop=()=>{clearInterval(timer);audio.pause()};
  function volume(){
   const t=audio.currentTime;
   if(!egcScenes()||!egcAudible()||!$('uiSounds').checked||(seconds&&t>=seconds)){stop();return}
   const tail=seconds?Math.min(1,(seconds-t)/.16):1;
   audio.volume=Math.min(1,gain*Number($('effectsVolume').value)/100)*Math.min(1,.12+t/.055)*tail
  }
  audio.onended=audio.onerror=()=>clearInterval(timer);
  volume();timer=setInterval(volume,20);audio.play().catch(stop);
  return stop
 }
 function node(parent,offset,[rx=0,ry=0,rz=0]=[]){
  const c=Math.cos,s=Math.sin,A=c(rx),B=s(rx),C=c(ry),D=s(ry),E=c(rz),F=s(rz);
  return (x,y,z)=>{
   const a=y*A-z*B,b=y*B+z*A,h=x*C+b*D;
   return parent(h*E-a*F+offset[0],a*E+h*F+offset[1],b*C-x*D+offset[2])
  }
 }
 function model(ctx,x,y,k,yaw,skin){
  const faces=[],root=node((a,b,c)=>[x+a*k,y+(b*.974-c*.225)*k,-c*.974-b*.225],[0,0,0],[0,yaw,0]);
  function box(p,ox,oy,oz,w,h,d,u,v){
   const pts=[];
   for(const z of [oz,oz+d])for(const b of [oy,oy+h])for(const a of [ox,ox+w])pts.push(p(a,b,z));
   function side(order,s,t,l,r,shadow){
    if(!l||!r)return;
    const q=order.map(i=>pts[i]),[a,b,,c]=q;
    const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    if(Math.abs(area)<.01||area<0&&d&&u!==26)return;
    faces.push({a,b,c,uv:[s,t,l,r],shadow,depth:q.reduce((sum,t)=>sum+t[2],0)/4})
   }
   side([0,1,3,2],u+d,v+d,w,h,1);
   if(!d)return;
   side([5,4,6,7],u+2*d+w,v+d,w,h,.82);
   side([4,0,2,6],u,v+d,d,h,.83);
   side([1,5,7,3],u+d+w,v+d,d,h,.76);
   side([4,5,1,0],u+d,v,w,d,1.08);
   side([2,3,7,6],u+d+w,v,w,d,.65)
  }
  function draw(hurt=false){
   if(!skin.naturalWidth&&!skin.width)return;
   ctx.save();ctx.imageSmoothingEnabled=false;
   for(const {a,b,c,uv,shadow} of faces.sort((a,b)=>a.depth-b.depth)){
    ctx.save();ctx.transform(b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1],a[0],a[1]);
    ctx.drawImage(skin,...uv,0,0,1,1);
    if(hurt||shadow<1){
     ctx.fillStyle=hurt?'rgba(255,38,16,.52)':'rgba(11,20,33,'+(1-shadow)+')';
     ctx.fillRect(0,0,1,1)
    }
    ctx.restore()
   }
   ctx.restore()
  }
  return {box,root,draw}
 }
 function smoke(g,x,y,t){
  if(t<0||t>=1)return;
  g.save();g.globalAlpha=1-t;
  for(let i=0;i<18;i++){
   const r=3+t*(6+i%4),a=i*2.4;
   g.fillStyle=i%3?'#e6efec':'#b7c3c2';
   g.fillRect(x+Math.sin(a)*(10+t*34)-r/2,y-t*(24+i*2)+Math.cos(a)*16-r/2,r,r)
  }
  g.restore()
 }
 function chicken(g,skin,x,y,k,yaw,step,wingAngle,peck=0,nod=0,look=0,damage=false){
  const m=model(g,x,y-Math.abs(step)*1.6-(damage?5:0),k,yaw,skin);
  const root=node(m.root,[0,0,0],[0,0,damage?-.24:0]);
  for(const sign of [-1,1]){
   const foot=node(root,[sign===1?1:-2,-5,1],[step*sign*.59,0,0]);
   m.box(foot,-1,0,-3,3,5,3,26,0)
  }
  const body=node(root,[0,-8,0],[.63*peck,0,0]);
  m.box(node(body,[0,0,0],[Math.PI/2,0,0]),-3,-4,-3,6,8,6,0,9);
  for(const sign of [-1,1]){
   const wing=node(body,[sign*3,-3,0],[0,0,-sign*(wingAngle)]);
   m.box(wing,sign===1?0:-1,0,-3,1,4,6,24,13)
  }
  const head=node(body,[0,-1+2.7*peck+step*.28,-4-peck],[peck*1.35+nod,look,0]);
  m.box(head,-2,-6,-2,4,6,3,0,0);
  m.box(head,-2,-4,-4,4,2,2,14,0);
  m.box(head,-1,-2,-3,2,2,2,14,4);m.draw(damage)
 }
 return {model,node,tex,sound,smoke,chicken}
})();