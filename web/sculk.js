'use strict';
function stage(){
 const c=document.createElement('canvas');c.className='wardenStage';c.width=innerWidth;c.height=innerHeight;document.body.append(c);return c
}
function worldTarget(id){return document.querySelector('.worldPlay[data-id="'+CSS.escape(id)+'"]')}
function sculkSignal(id){if(globalThis.egcScenes?.()===false)return;
 const tile=worldTarget(id);if(!tile)return;
 tile.scrollIntoView({block:'nearest'});
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const c=stage();c.classList.add('signalOnly');const g=c.getContext('2d'),a=$('createWorld').getBoundingClientRect(),b=tile.getBoundingClientRect(),t0=performance.now();
 voxel.sound('shriek1',.09,.42);
 const wave=voxel.tex('vibration'),shriek=voxel.tex('shriek');
 function draw(t){
  const p=Math.min(1,(t-t0)/900);g.clearRect(0,0,c.width,c.height);
  g.imageSmoothingEnabled=false;
  if(shriek.naturalWidth){g.globalAlpha=1-p;g.drawImage(shriek,a.x+6,a.y-18-p*42,40,40);g.globalAlpha=1}
  for(let i=5;i>=0;i--){
   const u=Math.max(0,p-i*.025),x=a.x+26+(b.x+b.width/2-a.x-26)*u,y=a.y+20+(b.y+b.height/2-a.y-20)*u-Math.sin(u*Math.PI)*46;
   if(!i&&wave.naturalWidth)g.drawImage(wave,x-12,y-12,24,24);
   else{g.fillStyle='#6afed6';g.fillRect(x,y,6-i,6-i)}
  }
  if(p<1)requestAnimationFrame(draw);else{c.remove();tile.animate([{filter:'brightness(2.4)'},{filter:'none'}],550)}
 }
 requestAnimationFrame(draw)
}
// One active launch. Cancelled actors finish leaving independently of the next launch.
let launchScene=null,buriedUntil=0;
function cancelWarden(){launchScene?.cancel()}
function wardenRun(id,animation){
 launchScene?.cancel();
 const tile=worldTarget(id);
 const finish=()=>api('warden-end',{id,animation}).catch(()=>{});
 if(globalThis.egcScenes?.()===false||!tile||matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
 tile.scrollIntoView({block:'nearest'});
 const canvas=stage(),g=canvas.getContext('2d'),start=performance.now();
 const {model,tex,node,sound,smoke,chicken}=voxel;
 const skin=tex('warden'),glow=tex('warden_bioluminescent_layer'),heart=tex('warden_heart');
 const hen=tex('chicken_temperate'),feather=tex('feather'),meat=tex('raw_chicken'),angry=tex('angry'),font=tex('ascii');
 const sheet=document.createElement('canvas');sheet.width=sheet.height=128;
 const paint=sheet.getContext('2d'),glyphs={};
 const clamp=x=>Math.min(1,Math.max(0,x));
 const ease=x=>{const u=clamp(x);return u*u*(3-2*u)};
 const initial=tile.getBoundingClientRect(),area=$('worldCards').getBoundingClientRect();
 const dir=initial.left+initial.width/2>area.left+area.width/2?1:-1;
 const delay=Math.max(0,(buriedUntil-start)/1000);
 let phase='wait',since=0,closed=false,cancelled=false,frame,voiceStop,last=0;
 let offset=0,runFrom=0,runTime=1.55,stepCount=0,hit=false,hitAt=-100,hitFrom=0,near=false;
 let birdX=0,birdY=0,yaw=-dir*.65,jump=-100,dead=-100,depart=-100,exitX=0,exitY=0,alertX=0;
 let wx=0,wy=0,scale=2,retreatDepth=0;
 const elapsed=()=>Math.max(0,(performance.now()-start)/1000);
 const scene={cancel,aim,bomb};launchScene=scene;
 function end(){
  if(closed)return;
  closed=true;cancelAnimationFrame(frame);canvas.remove();voiceStop?.();
  document.removeEventListener('visibilitychange',visibility);
  if(launchScene===scene){launchScene=null;if(!cancelled)finish()}
 }
 function visibility(){if(document.hidden)end()}
 document.addEventListener('visibilitychange',visibility);
 function enter(next,t){
  if(phase==='emerge'&&next!=='roar')retreatDepth=Math.max(0,-sample(wardenPoses.EMERGE.body_POSITION,t-since)[1]);
  voiceStop?.();voiceStop=null;phase=next;since=t;
  if(next==='emerge')voiceStop=sound('emerge',.19);
  if(next==='roar'||next==='angry'){
   voiceStop=sound('roar_1',.16);
   if(dead<0&&depart<0){jump=t;alertX=birdX-(tile.getBoundingClientRect().left+tile.getBoundingClientRect().width/2);sound('say2',.22)}
  }
  if(next==='run'){
   runFrom=offset;runTime=Math.max(.6,Math.min(1.85,(Math.abs(offset)-25)/480));stepCount=0
  }
  if(next==='confused')voiceStop=sound('warden_listening_1',.14);
  if(next==='dig'){
   buriedUntil=start+(t+5+2)*1000;
   voiceStop=sound('warden_dig',.16)
  }
 }
 function leave(t){
  if(dead>=0||depart>=0)return;
  depart=t;exitX=birdX;exitY=birdY
 }
 function dig(t){
  if(phase==='dig'||phase==='gone')return;
  if(phase==='wait'||phase==='smoke'){enter('gone',t);return}
  enter('dig',t)
 }
 function cancel(){
  if(cancelled||closed)return;
  cancelled=true;
  const t=elapsed();leave(t);dig(t);
  if(launchScene===scene)launchScene=null
 }
 function aim(x,y,direct=true){
  if(cancelled||closed||phase==='smoke'||phase==='gone')return;
  const b=dead<0&&depart<0?Math.hypot(x-birdX,y-birdY+24):Infinity;
  const w=['run','roar','attack'].includes(phase)?Math.hypot(x-wx,(y-wy+26*scale)*.68):Infinity;
  if(b<(direct?33:72)&&b<=w)return 'chicken';
  if(w<(direct?47:82))return 'warden'
 }
 function bomb(x,y,target){
  if(closed||cancelled||scene!==launchScene)return;
  const t=elapsed(),victim=target||aim(x,y,false);
  if(victim==='chicken'&&dead<0&&depart<0){
   dead=t;sound('hurt1',.35);
   if(phase==='wait')enter('gone',t);
   else if(!['dig','gone','smoke'].includes(phase))enter('confused',t)
  }else if(victim==='warden'&&['run','roar','attack'].includes(phase)){
   near=Math.abs(wx-birdX)<Math.max(148,scale*75);
   hitFrom=offset;hitAt=t;enter('hurt',t);sound('warden_hurt_'+(Math.random()<.5?1:2),.27)
  }
 }
 function sprite(img,x,y,size,angle=0){
  if(!img.naturalWidth)return;
  g.save();g.translate(Math.round(x),Math.round(y));g.rotate(angle);g.drawImage(img,-size/2,-size/2,size,size);g.restore()
 }
 function mark(ch,x,y,color){
  if(!font.naturalWidth)return;
  if(!glyphs[ch]){
   const c=document.createElement('canvas');c.width=c.height=8;
   const ctx=c.getContext('2d'),n=ch.charCodeAt(0);
   ctx.drawImage(font,n%16*8,Math.floor(n/16)*8,8,8,0,0,8,8);
   ctx.globalCompositeOperation='source-in';ctx.fillStyle=color;ctx.fillRect(0,0,8,8);glyphs[ch]=c
  }
  const a=Math.round(x-(ch==='!'?2:10)),b=Math.round(y);
  g.save();g.shadowColor='#210f18';g.shadowOffsetX=g.shadowOffsetY=3;g.drawImage(glyphs[ch],a,b,32,32);g.restore()
 }
 function platform(r){return r.bottom-5}
 function drawBird(r,t,dt){
  const floor=platform(r),mid=r.left+r.width/2,panic=t-jump;
  const side=document.querySelector('.sidebar')?.getBoundingClientRect().right||74;
  if(dead>=0){
   const age=t-dead;
   smoke(g,birdX,birdY-22,age);
   if(age<5){
    const p=clamp(age*2),y=birdY+(floor-birdY)*p*p-10-24*Math.sin(Math.PI*p);
    sprite(meat,birdX+18*p,y+2*Math.sin(age*4),24);
    sprite(feather,birdX-18*p,y+2*Math.cos(age*4),24)
   }
   return age>=5
  }
  if(phase==='smoke'&&!cancelled)return true;
  let flap=0,step=0,nod=0,look=0,target=dir;
  if(depart>=0){
   const age=t-depart;
   birdX=exitX-210*age;birdY=exitY+(floor-exitY)*ease(age/.55);
   if(birdX<side-34)return true;
   step=Math.sin(age*19);target=1.18;flap=age<.55&&exitY<floor-6?.84+.7*Math.sin(age*28):.1
  }else if(t<2.7){
   const p=t/2.7;
   birdX=mid+dir*(Math.sin(p*Math.PI*2)*14-22*(1-p));
   birdY=floor-(floor+12)*(1-p)*(1+.36*p);
   flap=(.96+.69*Math.sin(t*27))*(1-ease((p-.94)/.06));target=-dir*.7;nod=.11
  }else{
   const p=t-2.7;
   birdX=mid+dir*Math.min(20,r.width*.10)*Math.sin(p*1.52);
   birdY=floor;
   target=-dir*Math.sign(Math.cos(p*1.52))*.96;
   step=Math.sin(p*11)*Math.abs(Math.cos(p*1.52));
   if(panic<4.2){
    target=dir*1.04;look=dir*.22;nod=-.16;step=0;
    const u=clamp((panic-.15)/.85);
    birdX=mid+alertX+dir*10*ease(u);
    birdY-=4*u*(1-u)*56;
    flap=u<1?.92+.75*Math.sin(panic*31):.07;
    if(panic<1.45){
     g.save();g.globalAlpha=clamp((1.45-panic)*3);
     mark('!',birdX,birdY-91+Math.cos(panic*13)*2,'#ff3232');
     for(let i=0;i<7;i++){
      const a=panic-i*.028;if(a<0)continue;
      sprite(feather,mid+alertX+(i%2?1:-1)*a*(36+8*i),floor-26-(85+i*12)*a+121*a*a,15,a*(i%2?4:-4))
     }
     g.restore()
    }
   }else if(['run','hurt','attack'].includes(phase)){target=dir*1.1;birdX=mid+alertX+dir*10;step=0}
  }
  yaw+=(target-yaw)*(1-Math.exp(-dt*13));
  g.save();g.beginPath();g.rect(side,0,canvas.width-side,canvas.height);g.clip();
  g.fillStyle='rgba(0,0,0,.28)';g.beginPath();g.ellipse(birdX,floor+1,16*clamp(1-(floor-birdY)/200),3,0,0,Math.PI*2);g.fill();
  chicken(g,hen,birdX,birdY,3.32,yaw,step,flap||.075,0,nod,look);g.restore();
  return false
 }
 function sample(track,t){
  if(!track)return [0,0,0];
  let i=0;while(i+1<track.length&&track[i+1][0]<t)i++;
  const a=track[Math.max(0,i-1)],b=track[i],c=track[Math.min(track.length-1,i+1)],d=track[Math.min(track.length-1,i+2)];
  const u=clamp((t-b[0])/(c[0]-b[0]||1));
  return [1,2,3].map(k=>b[k]+.5*u*(c[k]-a[k]+u*(2*a[k]-5*b[k]+4*c[k]-d[k]+u*(3*(b[k]-c[k])+d[k]-a[k]))))
 }
 function draw(now){
  const t=Math.max(0,(now-start)/1000),dt=t-last;last=t;
  if(!tile.isConnected||!tile.getClientRects().length||view!=='survival'||(!cancelled&&state.job.phase==='error')){end();return}
  frame=requestAnimationFrame(draw);
  if(canvas.width!==innerWidth||canvas.height!==innerHeight){canvas.width=innerWidth;canvas.height=innerHeight}
  g.clearRect(0,0,canvas.width,canvas.height);g.imageSmoothingEnabled=false;
  const r=tile.getBoundingClientRect(),dest=r.left+r.width/2;
  const age=t-since;
  switch(phase){
   case 'wait':
    if(t>=delay){
     offset=(dir>0?area.left+72:area.right-72)-dest;enter('emerge',t)
    }
    break;
   case 'emerge':if(age>=6.68)enter('roar',t);break;
   case 'roar':if(age>=4.2)enter('run',t);break;
   case 'run':{
    const dash=clamp(age/runTime);
    offset=runFrom+(-dir*24-runFrom)*dash;
    if(age>=stepCount*.18){sound('step_'+(stepCount%3+1),.16);stepCount++}
    if(dash===1)enter('attack',t);
    break
   }
   case 'attack':
    if(age>=.23&&!hit){
     hit=true;sound('attack_impact_1',.18);
     tile.animate([{transform:'scale(1)'},{transform:'scale(.91)',filter:'brightness(2.3)'},{transform:'scale(1)'}],420)
    }
    if(age>=.48)enter('smoke',t);
    break;
   case 'hurt':
    offset=Math.min(innerWidth-55,Math.max(area.left+45,dest+hitFrom-dir*85*ease(age/.35)))-dest;
    if(age>=.4)enter(near?'run':'angry',t);
    break;
   case 'angry':if(age>=4.2){leave(t);dig(t)}break;
   case 'confused':if(age>=1.85)dig(t);break;
   case 'dig':if(age>=5)enter('gone',t);break
  }
  const time=t-since,done=drawBird(r,t,dt);
  if(phase==='gone'){if(done)end();return}
  if(phase==='wait')return;
  if(phase==='smoke'){
   smoke(g,birdX,r.bottom-26,time/.55);smoke(g,dest,r.bottom-64,time/.55);
   if(time>=.55)end();return
  }
  wx=dest+offset;wy=platform(r);scale=Math.min(2.25,r.width/76);
  if(!skin.naturalWidth)return;
  const x=wx,y=wy,k=scale,walk=phase==='run',run=Math.sin(time*Math.PI/.18);
  const clip=({emerge:wardenPoses.EMERGE,roar:wardenPoses.ROAR,angry:wardenPoses.ROAR,
   dig:wardenPoses.DIG,attack:wardenPoses.ATTACK})[phase]||{};
  const turn=phase==='confused'?Math.sin(time*4.3)*1.12:0;
  const lift=phase==='hurt'?Math.sin(Math.PI*time/.4)*23:walk?Math.abs(run)*6:0;
  const depth=retreatDepth+(phase==='dig'?24*ease((time-4.3)/.7):0);
  paint.clearRect(0,0,128,128);paint.drawImage(skin,0,0);
  if(glow.naturalWidth)paint.drawImage(glow,0,0);
  if(heart.naturalWidth){paint.globalAlpha=.55+.44*Math.sin(t*9);paint.drawImage(heart,0,0);paint.globalAlpha=1}
  g.save();g.beginPath();g.rect(0,0,canvas.width,y+3);g.clip();
  g.fillStyle='#04171ccb';g.beginPath();g.ellipse(x,y,k*18,5,0,0,Math.PI*2);g.fill();
  const m=model(g,x,y+depth*k-lift,k,-dir*(phase==='emerge'?.22:walk?1.07:.48)+turn*.55,sheet);
  function part(parent,name,base,extra=0){
   const pos=sample(clip[name+'_POSITION'],time),rot=sample(clip[name+'_ROTATION'],time).map(v=>v*Math.PI/180);
   rot[0]+=extra;
   if(name==='head')rot[1]+=turn*.6;
   if(name==='body'&&phase==='hurt')rot[2]-=dir*.36*Math.sin(Math.PI*time/.4);
   return node(parent,[base[0]+pos[0],base[1]-pos[1],base[2]+pos[2]],rot)
  }
  const body=part(m.root,'body',[0,-21,0],walk?-.23:0),head=part(body,'head',[0,-13,0]);
  m.box(body,-9,-13,-4,18,21,11,0,0);
  m.box(head,-8,-16,-5,16,16,10,0,32);
  for(const s of [-1,1]){
   const side=s===1?'left':'right';
   const arm=part(body,side+'_arm',[s*13,-13,1],walk?-s*run*.94:0);
   m.box(arm,-4,0,-4,8,28,8,s===1?0:44,s===1?58:50);
   const leg=part(m.root,side+'_leg',[s*5.9,-13,0],walk?s*run*.84:0);
   m.box(leg,-3,0,-3,6,13,6,76,s===1?76:48);
   m.box(node(head,[s*8,-12,0],[0,0,s*.06*Math.sin(t*12)]),s===1?0:-16,-13,0,16,16,0,s===1?58:52,s===1?0:32);
   m.box(body,s===1?0:-9,-13,-4.12,9,21,0,90,11)
  }
  m.draw(t-hitAt<.26);g.restore();
  if(phase==='confused')mark('?',x,y-75*k+4*Math.sin(time*6),'#fff7dc');
  else if(t-hitAt<1.35)sprite(angry,x,y-70*k-lift,32);
  if(phase==='emerge'&&time<5.9||phase==='dig'&&time<4.9)for(let i=0;i<20;i++){
   const age=(time*1.7+i*.23)%1;
   g.fillStyle=i%2?'#225a55':'#5b4836';g.globalAlpha=1-age;
   g.fillRect(x+Math.sin(i*82)*(28+age*34),y-18*Math.sin(age*Math.PI),5,5)
  }
  g.globalAlpha=1
 }
 draw(start)
}
