'use strict';
window.egcChicken=(()=>{
 const canvas=$('cornerMob'),shelf=document.querySelector('.noteShelf'),g=canvas.getContext('2d');
 document.body.append(canvas);
 const {tex,sound,smoke}=voxel;
 const skin=tex('chicken_temperate'),egg=tex('egg'),meat=tex('raw_chicken'),feather=tex('feather'),heart=tex('heart'),anger=tex('angry');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let last=0,until=Date.now()+600000,chat=0,nextChat=0,spoken=0,angry=false,eggAt=-Infinity,eggX=0;
 const flock=[];
 let refillAt=Number(localStorage.getItem('egc.flock.refill'))||0;
 function cleanup(){
  const now=performance.now();
  for(let i=flock.length-1;i>=0;i--)if(Number.isFinite(flock[i].dead)&&now-flock[i].dead>=5000)flock.splice(i,1);
  if(!flock.length&&Date.now()>=refillAt){
   spawn(0);until=Date.now()+600000;refillAt=0;localStorage.removeItem('egc.flock.refill')
  }
 }
 function spawn(x,born=-Infinity){
  flock.push({x,born,dead:-Infinity,panic:0,change:0,yaw:.5,target:x,stride:0,step:0,peck:0})
 }
 cleanup();
 function eggs(){
  if(!egcScenes()||document.hidden||!document.hasFocus()||canvas.hidden)return;
  const now=Date.now();if(now<until)return;
  const count=1+Math.floor((now-until)/600000);until+=count*600000;
  const hen=flock.find(b=>!Number.isFinite(b.dead)&&b.born<=performance.now());
  if(!hen)return;
  eggAt=performance.now();eggX=hen.x;sound('plop');
  for(let n=0;n<Math.min(count,6);n++){
   if(flock.length>=6)flock.splice(1,1);
   spawn(eggX+17,eggAt+1250+n*180)
  }
 }
 setInterval(eggs,10000);document.addEventListener('visibilitychange',eggs);
 function hit(px,py,bomb){
  if(canvas.hidden)return;
  const r=canvas.getBoundingClientRect(),t=performance.now();
  const distance=b=>Math.hypot(px-r.left-b.x,py-r.top-87);
  for(const b of [...flock].sort((a,b)=>distance(a)-distance(b))){
   if(Number.isFinite(b.dead)||t<b.born||distance(b)>(bomb?84:33))continue;
   chat=0;sound(Math.random()<.5?'hurt1':'hurt2');
   if(bomb){
     b.dead=t;b.panic=0;
     if(flock.every(h=>Number.isFinite(h.dead))){
      refillAt=Date.now()+300000;eggAt=-Infinity;localStorage.setItem('egc.flock.refill',String(refillAt))
     }
    }
   else{b.panic=t+2400;b.change=0;break}
  }
 }
 function sprite(img,x,y,size){if(img.naturalWidth)g.drawImage(img,Math.round(x-size/2),Math.round(y-size/2),size,size)}
 function bird(b,t,dt,pair,left,right){
  const age=(t-b.dead)/1000;
  if(Number.isFinite(b.dead)){
   smoke(g,b.x,89,age);
   if(age<5)for(const [img,sign] of [[meat,1],[feather,-1]]){
    const u=Math.min(1,age*2);sprite(img,b.x+sign*17*u,98-26*Math.sin(u*Math.PI)+Math.sin(age*4+sign)*2,24)
   }
   return
  }
  if(t<b.born)return;
  const panic=t<b.panic;
  if(pair)b.target=pair.x+(b===flock[0]?-25:25);
  else if(t>b.change){
   b.target=panic?(b.x>(left+right)/2?left:right):left+Math.random()*(right-left);
   b.change=t+(panic?700:2300+Math.random()*5000);
   b.peck=Math.random()<.75?t+Math.abs(b.target-b.x)/.033+160:0
  }
  const dx=b.target-b.x,dir=Math.sign(dx),moving=!reduce.matches&&Math.abs(dx)>1;
  if(moving){
   b.x+=dir*Math.min(Math.abs(dx),dt*(panic?192:33));b.stride+=dt*(panic?23:9);
   if(t>b.step){b.step=t+(panic?175:460);sound('step1',.15)}
  }
  b.x=Math.max(left,Math.min(right,b.x));
  const target=pair?(b===flock[0]?-1.16:1.16):moving?-dir*.82:.48*Math.sin(t/1200);
  b.yaw+=(target-b.yaw)*Math.min(1,dt*7);
  const step=moving?Math.sin(b.stride):0,damage=b.panic-t>2080,peck=!moving&&!pair&&b.peck&&t>b.peck&&t-b.peck<1120?Math.pow(Math.max(0,Math.sin((t-b.peck)*Math.PI/560)),3):0;
  const k=3.58*Math.min(1,.59+(t-b.born)/120000);
  voxel.chicken(g,skin,b.x,110,k,b.yaw,step,panic?.4+step*.38:.07,peck,pair?Math.sin(t*.012)*.14:0,Math.sin(t*.003)*.16,damage)
 }
 function frame(t){
  requestAnimationFrame(frame);if(t-last<32)return;
  const dt=Math.min(.07,(t-last)/1000);last=t;
  canvas.hidden=!egcScenes()||view!=='instance'||!$('entry').hidden||!!document.querySelector('dialog[open]')||!shelf.getClientRects().length;
  if(canvas.hidden||!skin.naturalWidth)return;
  cleanup();
  if(!flock.length){g.clearRect(0,0,canvas.width,canvas.height);return}
  eggs();
  const r=shelf.getBoundingClientRect(),left=Math.min(240,r.width*.37),right=Math.max(left,r.width-130);
  if(!flock[0].x)flock[0].x=r.width*.55;
  if(canvas.width!==Math.round(r.width)||canvas.height!==132){canvas.width=Math.round(r.width);canvas.height=132}
  canvas.style.left=Math.round(r.left)+'px';canvas.style.top=Math.round(r.top-110)+'px';
  g.clearRect(0,0,canvas.width,132);g.imageSmoothingEnabled=false;
  if(flock.length>1&&t>nextChat&&flock.slice(0,2).every(b=>t>b.born+1500&&t>b.panic&&!Number.isFinite(b.dead))){
   chat=t+5200;nextChat=t+22000+Math.random()*35000;spoken=0;angry=Math.random()<.35
  }
  const pair=chat>t?{x:(left+right)/2}:null;
  flock.forEach((b,i)=>bird(b,t,dt,i<2?pair:null,left,right));
  if(pair&&Math.abs(flock[0].x-flock[1].x)<62){
   if(t>spoken){spoken=t+760;sound('say'+(1+Math.floor(Math.random()*3)),.54)}
   sprite(angry&&chat-t<2000?anger:heart,pair.x,42+Math.sin(t*.006)*3,19)
  }
  const eggAge=(t-eggAt)/1250;
  if(eggAge<1)sprite(egg,eggX,98-23*Math.sin(eggAge*Math.PI),20)
 }
 requestAnimationFrame(frame);return {snow:(x,y)=>hit(x,y,false),bomb:(x,y)=>hit(x,y,true)}
})();