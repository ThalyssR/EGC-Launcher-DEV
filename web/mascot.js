'use strict';
const pigScene=(()=>{
 const canvas=$('pigScene'),ctx=canvas.getContext('2d');
 let running=false,started=false,frame,last=0,time=0,flight=null,gait={},pig,carrot,particles=[];
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 function load(name,apply){const img=new Image();img.onload=()=>apply(img);img.src='terrain/'+name+'.png'}
 // Compose the separate eye planes from the Fresh Animations head onto its front UV.
 function atlas(img){
  const tex=document.createElement('canvas');tex.width=64;tex.height=32;
  const g=tex.getContext('2d');g.imageSmoothingEnabled=false;
  if(img)g.drawImage(img,0,0,64,32);
  else{
   g.fillStyle='#eca4aa';g.fillRect(0,0,64,32);
   for(let i=0;i<240;i++){g.fillStyle=i%2?'#e59aa2':'#f2adb1';g.fillRect(i*47%64,(i*23+Math.floor(i/64)*7)%32,2,1)}
   g.fillStyle='#ab6972';g.fillRect(17,18,1,1);g.fillRect(20,18,1,1);
   g.fillRect(4,25,4,1);
  }
  if(img && g.getImageData(0,6,1,1).data[3] && g.getImageData(0,7,1,1).data[3]){
   for(const [src,dst] of [[0,8],[6,14]])g.drawImage(tex,src,7,2,1,dst,11,2,1);
   for(const [src,dst] of [[0,8],[7,15]])g.drawImage(tex,src,6,1,1,dst,11,1,1);
  }else if(!img){
   g.fillStyle='#fff6ef';g.fillRect(8,11,2,1);g.fillRect(14,11,2,1);
   g.fillStyle='#2c2025';g.fillRect(8,11,1,1);g.fillRect(15,11,1,1);
  }
  return tex;
 }
 function sparks(x,y,n,color){for(let i=0;i<n;i++)particles.push({x,y,dx:(Math.random()-.5)*95,dy:-20-Math.random()*62,life:.45+Math.random()*.5,color,size:2+Math.random()*3})}
 function smoke(x,y){
  for(let i=0;i<7;i++)particles.push({x:x+(Math.random()-.5)*12,y,dx:(Math.random()-.5)*18,dy:-18-Math.random()*23,life:.4+Math.random()*.35,color:'#cabfb8',size:3+Math.random()*4,smoke:true});
 }
 function chomp(){if(!egcScenes()||!egcAudible())return;if(!$('uiSounds').checked||!Number($('effectsVolume').value))return;const audio=egcEffectAudio('/audio/arrow/eat');audio.volume=Number($('effectsVolume').value)/100;audio.play().catch(()=>{if(!egcScenes()||!egcAudible())return;try{const a=new AudioContext(),buf=a.createBuffer(1,a.sampleRate*.11,a.sampleRate),samples=buf.getChannelData(0);for(let i=0;i<samples.length;i++)samples[i]=(Math.random()-.5)*Math.pow(1-i/samples.length,3)*audio.volume*.4;const node=a.createBufferSource();node.buffer=buf;node.connect(a.destination);node.onended=()=>a.close();node.start()}catch{}})}
 const arena=document.querySelector('.entryArt');
 const pos={x:0,y:0,z:0,vx:0,vy:0,vz:0},food=[],clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 let aim=null,drag=null,yaw=2.45,stride=0,speed=0,chew=0,scale=4,hit=null,impact=0,landingTime=1,airWeight=0,tilt=0;
 function bounds(){const margin=scale*16;return [margin,Math.max(margin,arena.clientWidth-margin),scale*18+42,Math.max(scale*18+42,arena.clientHeight-22)]}
 function confine(){const [l,r,t,b]=bounds();if(pos.x<l||pos.x>r)pos.vx*=-.4;if(pos.y<t||pos.y>b)pos.vy*=-.4;pos.x=clamp(pos.x,l,r);pos.y=clamp(pos.y,t,b)}
 let lure=null,oinkAudio,petTime=-10,lastPetSound=-10,swing=0,swingSpeed=0;
 let block=40,peak=0,hurt=0,perched=false;
 function damage(){
  hurt=.32;
  if($('uiSounds').checked){const sound=egcEffectAudio('terrain/pigHit.ogg');sound.volume=Number($('effectsVolume').value)/100;sound.play().catch(()=>{})}
 }
 const overPig=(x,y)=>hit&&x>=hit.l&&x<=hit.r&&y>=hit.t&&y<=hit.b;
 arena.addEventListener('contextmenu',e=>{
  e.preventDefault();e.stopPropagation();
  if(!flight&&!drag)loginTerrain.fire(e.clientX,e.clientY,overPig(e.clientX,e.clientY),pos,time)
 });
 function drop(){
  const top=loginTerrain.crown(pos.x,pos.y-pos.z);
  if(top&&pos.z>block*4.4){
   [pos.x,pos.y]=top;pos.z=6*block;pos.vx=pos.vy=pos.vz=0;perched=true;peak=0
  }
 }
 function oink(){
  if(!$('uiSounds').checked||!Number($('effectsVolume').value))return;
  oinkAudio??=egcEffectAudio('terrain/oink.ogg');oinkAudio.volume=Number($('effectsVolume').value)/100;
  oinkAudio.currentTime=0;oinkAudio.play().catch(()=>{});
 }
 arena.onpointerdown=e=>{
  if(e.target.closest("button")||e.button!==0||flight||drag||lure)return;
  const hand={id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now(),vx:0,vy:0};
  arena.setPointerCapture(e.pointerId);
  if(hit&&hand.x>=hit.l&&hand.x<=hit.r&&hand.y>=hit.t&&hand.y<=hit.b){
   drag={...hand,offsetX:hand.x-pos.x,offsetY:hand.y-pos.y+pos.z,originX:hand.x,originY:hand.y,moved:false};pos.vx=pos.vy=pos.vz=0;
  }else{lure={...hand,angle:0,omega:0};oink()}
 };
 arena.onpointermove=e=>{
  const hand=drag||lure;if(hand?.id!==e.pointerId)return;
  const now=performance.now(),dt=Math.max(.012,(now-hand.time)/1000),dx=e.clientX-hand.x,dy=e.clientY-hand.y;
  hand.vx=clamp(dx/dt,-650,650);hand.vy=clamp(dy/dt,-650,650);
  if(drag){
   hand.moved ||= Math.hypot(e.clientX-hand.originX,e.clientY-hand.originY)>5;
   if(!hand.moved)return;
   arena.classList.add('holdingPig');perched=false;
   swingSpeed=clamp(swingSpeed+dx*.028,-5,5);
   pos.x+=dx;
   const lift=pos.z-dy;
   pos.z=clamp(lift,0,Math.max(0,pos.y-scale*16));
   if(lift<0)pos.y-=lift;
   confine();pos.vx=hand.vx;pos.vy=pos.z===0?hand.vy:0;pos.vz=pos.z>0?-hand.vy:0;
  }else lure.omega=clamp(lure.omega+dx*.035,-6,6);
  Object.assign(hand,{x:e.clientX,y:e.clientY,time:now});
 };
 arena.onpointerup=arena.onpointercancel=arena.onlostpointercapture=e=>{
  const hand=drag||lure;if(hand?.id!==e.pointerId)return;
  const moving=performance.now()-hand.time<110;
  if(drag&&!drag.moved&&e.type==='pointerup'){
   petTime=time;if(time-lastPetSound>=5){lastPetSound=time;oink()}
  }
  if(drag){
   arena.classList.remove('holdingPig');
   const fast=moving&&drag.moved&&Math.hypot(hand.vx,hand.vy)>390&&e.type==='pointerup';
   if(fast){
    pos.vx=hand.vx*1.22;pos.vy=hand.vy*.64;pos.vz=block*4.5;perched=false
   }else{pos.vx=pos.vy=pos.vz=0;if(drag.moved){drop();peak=perched?0:pos.z}}
  }
  if(lure&&e.type==='pointerup'){
   const [l,r,t,b]=bounds(),x=clamp(lure.x,l,r),y=clamp(lure.y+65,t,b);
   if(food.length>=5)food.shift();
   food.push({x,y,z:Math.max(0,y-lure.y-10),v:0,vx:moving?hand.vx:0,vy:moving?hand.vy:0,spin:lure.angle});
   sparks(x,y-food[food.length-1].z,6,'#f1f8ad');
  }
  drag=null;lure=null;
 };
 function draw(now){
  if(!running)return;frame=requestAnimationFrame(draw);if(document.hidden)return;
  const dt=Math.min(.04,(now-last)/1000);last=now;time+=dt;
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,1.5);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.imageSmoothingEnabled=false;
  block=loginTerrain.layout(arena.clientWidth,arena.clientHeight);
  scale=block*.094;loginTerrain.setScale(scale);
  if(perched)pos.z=6*block;
  hurt=Math.max(0,hurt-dt);
  loginTerrain.advance(time,pos,()=>{perched=false;damage()});if(!pos.x){pos.x=arena.clientWidth*.62;pos.y=arena.clientHeight*.68}
  const [l,r,t,b]=bounds();
  let desired=0;chew=Math.max(0,chew-dt);
  peak=drag||perched?0:Math.max(peak,pos.z);
  if(!drag&&!flight&&!perched){
   pos.vz-=block*25*dt;pos.z+=pos.vz*dt;if(pos.z<=0){if(peak>4*block)damage();peak=0;if(pos.vz< -95){impact=Math.min(1,-pos.vz/420);landingTime=0;sparks(pos.x,pos.y,6,'#a69584')}pos.z=0;pos.vz=pos.vz< -120?-pos.vz*.22:0}
   pos.y+=pos.vy*dt;pos.vy*=Math.exp(-dt*(pos.z?2:9));pos.x+=pos.vx*dt;pos.vx*=Math.exp(-dt*(pos.z?1.8:8));confine();
   if(!pos.z&&!chew){
    if(!aim||Math.hypot(aim.x-pos.x,aim.y-pos.y)<9)aim={x:l+Math.random()*(r-l),y:t+Math.random()*(b-t)};
    if(aim)[aim.x,aim.y]=loginTerrain.clampFeet(aim.x,aim.y,arena.clientWidth,arena.clientHeight);
    const target=lure?{x:clamp(lure.x,l,r),y:clamp(lure.y+42,t,b)}:food[0]||aim,dx=target.x-pos.x,dy=target.y-pos.y,d=Math.hypot(dx,dy);
    if((lure||food.length)&&d<scale*9){if(!lure&&target.z<10){sparks(target.x,target.y-4,8,'#e99c48');food.shift();chew=.65;chomp()}}
    else if(d>1){desired=lure||food.length?103:reduced()?0:39;const move=Math.min(d,desired*dt);pos.x+=dx/d*move;pos.y+=dy/d*move;const turn=Math.atan2(dy/.38,dx)-yaw;yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-7*dt))}
   }
  }
  [pos.x,pos.y]=loginTerrain.clampFeet(pos.x,pos.y,arena.clientWidth,arena.clientHeight);
  if(!drag&&!perched&&pos.z<2.2*block){
   const [i,j]=loginTerrain.from(pos.x,pos.y),dx=i+2,dy=j;
   if(Math.abs(dx)<.9&&Math.abs(dy)<.9){
    const axis=Math.abs(dx)>Math.abs(dy);
    [pos.x,pos.y]=loginTerrain.project(axis?-2+(Math.sign(dx)||1)*.92:i,axis?j:(Math.sign(dy)||1)*.92,0);aim=null
   }
  }
  let x=pos.x,y=pos.y-pos.z;
  swingSpeed+=(-30*swing-5*swingSpeed)*dt;swing+=swingSpeed*dt;
  const travel=flight?clamp((now-flight.start)/880,0,1):0;
  const contact=flight?clamp((now-flight.start-880)/380,0,1):0;
  const press=Math.sin(Math.PI*Math.pow(contact,.72));
  if(flight){const box=flight.target.getBoundingClientRect(),u=travel*travel*(3-2*travel);x+=(box.left+box.width/2-x)*u;y+=(box.top-6-y)*u-Math.sin(Math.PI*travel)*h*.23;desired=105;yaw+=Math.atan2(Math.sin(.55-yaw),Math.cos(.55-yaw))*(1-Math.exp(-9*dt))}
  if(flight&&travel===1&&!flight.landed){flight.landed=true;impact=.36;landingTime=0;sparks(x,y,5,'#d9ff92');
   flight.target.animate([{transform:'translateY(0)'},{transform:'translateY(7px) scaleY(.90)',filter:'brightness(1.24)',offset:.36},{transform:'translateY(0)'}],{duration:380,easing:'ease-in-out'});
   setTimeout(flight.resolve,420)}
  landingTime=Math.min(1,landingTime+dt/.34);
  const recoil=impact*Math.sin(landingTime*Math.PI*1.7)*(1-landingTime);
  airWeight+=((drag||!perched&&pos.z>2||flight&&!flight.landed?1:0)-airWeight)*(1-Math.exp(-14*dt));
  const pitch=drag?clamp(swing,-.55,.55):flight?Math.cos(travel*Math.PI)*-.14:clamp(-pos.vz/1600,-.17,.2);
  tilt+=(pitch-tilt)*(1-Math.exp(-10*dt));
  speed+=(desired-speed)*(1-Math.exp(-8*dt));stride+=dt*speed*.115;
  const faces=[],points=[],cs=Math.cos(yaw),sn=Math.sin(yaw);
  function project(v){const [along,up,c]=v,vertical=up*(1-.12*recoil-.07*press);
   const a=along*Math.cos(tilt)-(vertical+8)*Math.sin(tilt);
   const b=vertical+(along*Math.sin(tilt))+(vertical+8)*(Math.cos(tilt)-1),depth=a*sn+c*cs;return [x+(a*cs-c*sn)*scale,y+(b*.93+depth*.36-Math.abs(Math.sin(stride))*.23*Math.min(1,speed/40))*scale,depth*.93-b*.36]}
  function cube(cx,top,cz,length,height,width,uv,angle=0){
   const corners=[];for(const z of [-width/2,width/2])for(const y of [0,height])for(const x of [-length/2,length/2])corners.push(project([cx+x*Math.cos(angle)-y*Math.sin(angle),top+x*Math.sin(angle)+y*Math.cos(angle),cz+z]));
   points.push(...corners);
   for(const [idx,tex,shade] of [[[0,1,5,4],uv[0],0],[[4,5,7,6],uv[1],.08],[[1,0,2,3],uv[3]||uv[1],.14],[[5,1,3,7],uv[2],.09],[[0,4,6,2],uv[4]||uv[2],.18],[[2,6,7,3],uv[5]||uv[0],.25]]){
    const q=idx.map(i=>corners[i]);faces.push({q,tex,shade,depth:q.reduce((v,p)=>v+p[2],0)/4});
   }
  }
  const blend=clamp((speed-40)/63,0,1);
  function legAngle(mode,i,phase=stride){const frames=gait[mode];if(!frames?.length)return Math.sin(phase+([0,3].includes(i)?0:Math.PI))*.54;
   const f=(phase/(2*Math.PI)*frames.length)%frames.length,k=Math.floor(f);return frames[k][i]+(frames[(k+1)%frames.length][i]-frames[k][i])*(f-k)}
  for(const [i,a,c] of [[0,-5,-3],[1,-5,3],[2,5,-3],[3,5,3]]){
   const walk=(legAngle('walk',i)*(1-blend)+legAngle('run',i)*blend)*Math.min(1,speed/35);
   const phase=time*(drag?8:6),kick=legAngle('air',i,phase);
   const jump=flight&&gait.jump?legAngle('jump',i,travel*Math.PI*1.999):0;
   const land=gait.land?legAngle('land',i,landingTime*Math.PI*1.999)*impact:recoil*(a>0?.5:-.5);
   const angle=flight?Math.sin(travel*Math.PI)*((a>0?1:-1)*.48+clamp(jump,-.28,.28))+land*.32:walk*(1-airWeight)+airWeight*(kick+(a>0?.15:-.15))+land;
   cube(a,-6,c,4,6,4,[[4,16,4,4],[0,20,4,6],[4,20,4,6]],angle);
  }
  cube(-1,-14,0,16,8,10,[[54,16,10,16,1],[28,16,8,16,1],[36,8,10,8],[46,16,8,16,1],[46,8,10,8],[36,16,10,16,1]]);
  const dip=chew?Math.sin(chew*17)*.8+1:0;
  const headTurn=Math.sin(Math.max(0,time-petTime)*12)*Math.max(0,1-(time-petTime))*1.6;
  const headPoint=project([8,-17+dip,0]);
  cube(8,-16+dip,headTurn*.4,8,8,8,[[8,0,8,8],[0,8,8,8],[8,8,8,8],[16,8,8,8],[24,8,8,8],[16,0,8,8]]);
  cube(12.9,-12+dip,headTurn,2,3,4,[[17,16,4,1],[16,17,1,3],[17,17,4,3]]);
  if(flight&&travel>.86){
   const touch=clamp((travel-.86)/.14,0,1);
   const shift=(flight.target.getBoundingClientRect().top+2-Math.max(...points.map(p=>p[1])))*touch*touch;
   for(const p of points)p[1]+=shift;
   headPoint[1]+=shift;
  }
  hit={l:Math.min(...points.map(p=>p[0])),r:Math.max(...points.map(p=>p[0])),t:Math.min(...points.map(p=>p[1])),b:Math.max(...points.map(p=>p[1]))};
  loginTerrain.render(ctx,w,h,time,pos,faces,pig,hurt*2,flight);
  if(drag?.moved){
   const px=clamp(x+drag.offsetX,hit.l,hit.r),py=clamp(y+drag.offsetY,hit.t,hit.b);
   ctx.save();ctx.translate(px,py);ctx.fillStyle='#fff';ctx.strokeStyle='#1a241d';ctx.lineWidth=1.5;
   const cursor=new Path2D('M0 0L1 17L5 13L9 20L12 18L8 11L14 11Z');ctx.fill(cursor);ctx.stroke(cursor);ctx.restore()
  }
  if(lure){
   lure.omega+=(-24*lure.angle-5*lure.omega)*dt;lure.angle+=lure.omega*dt;
   ctx.save();ctx.translate(lure.x,lure.y);ctx.rotate(lure.angle);if(carrot)ctx.drawImage(carrot,-20,0,44,44);else{ctx.fillStyle='#f39735';ctx.fillRect(-3,1,6,14)}ctx.restore();
  }
  for(const f of food){[f.x,f.y]=loginTerrain.clampFeet(f.x,f.y,arena.clientWidth,arena.clientHeight);f.x=clamp(f.x+f.vx*dt,l,r);f.y=clamp(f.y+f.vy*dt,t,b);const friction=Math.exp(-dt*(f.z?2:10));f.vx*=friction;f.vy*=friction;f.v-=850*dt;f.z+=f.v*dt;if(f.z<=0){f.z=0;f.v=Math.abs(f.v)>70?-f.v*.3:0}f.spin+=dt*f.v*.011;
   ctx.save();ctx.translate(f.x,f.y-f.z);ctx.rotate(f.spin);if(carrot)ctx.drawImage(carrot,-24,-24,48,48);else{ctx.fillStyle='#f49637';ctx.fillRect(-4,-3,8,14);ctx.fillStyle='#88ad55';ctx.fillRect(-2,-9,6,7)}ctx.restore()}
  ctx.save();const font=Math.round(clamp(scale*2.9,12,18));ctx.font=font+'px monospace';ctx.textAlign='center';ctx.textBaseline='middle';
  const label='BEM-VINDO',tw=Math.ceil(ctx.measureText(label).width)+10,tx=clamp(headPoint[0],tw/2,w-tw/2),ty=Math.max(font,headPoint[1]-font);
  ctx.fillStyle='rgba(14,13,16,.70)';ctx.fillRect(Math.round(tx-tw/2),Math.round(ty-font*.7),tw,font*1.4);
  ctx.fillStyle='#faf8f2';ctx.fillText(label,Math.round(tx),Math.round(ty));ctx.restore();
  if(time-petTime<1){
   const age=time-petTime;ctx.save();ctx.globalAlpha=Math.min(1,(1-age)*4);ctx.fillStyle='#ff6278';
   const heart=['0110110','1111111','1111111','0111110','0011100','0001000'];
   heart.forEach((row,i)=>[...row].forEach((v,j)=>{if(v==='1')ctx.fillRect(Math.round(tx+(j-3)*3),Math.round(ty-22-age*30+i*3),3,3)}));ctx.restore()
  }
  for(const p of particles){p.life-=dt;p.x+=p.dx*dt;p.y+=p.dy*dt;p.dy+=(p.smoke?-6:100)*dt;if(p.smoke)p.size+=4*dt;ctx.globalAlpha=Math.min(1,Math.max(0,p.life*2));ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,p.size,p.size)}particles=particles.filter(p=>p.life>0);ctx.globalAlpha=1;

 }
 function stop(){arena.classList.remove('holdingPig');running=false;cancelAnimationFrame(frame);particles=[];food.length=0;lure=null;drag=null;flight=null}
 return {start(){if(!started){started=true;pig=atlas(null);load('pig',i=>pig=atlas(i));load('carrot',i=>carrot=i);api('mascot-motion').then(v=>{gait=v}).catch(()=>{})}if(!running){running=true;last=performance.now();frame=requestAnimationFrame(draw)}},stop,leap(target){oink();if(reduced()||document.hidden)return Promise.resolve();return new Promise(resolve=>{flight={target,start:performance.now(),resolve};setTimeout(resolve,1380)})}};
})();
