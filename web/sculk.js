'use strict';
let stopWarden;
function cancelWarden(){stopWarden?.()}
function stage(){
 const c=document.createElement('canvas');c.className='wardenStage';c.width=innerWidth;c.height=innerHeight;document.body.append(c);return c
}
function worldTarget(id){return document.querySelector('.worldPlay[data-id="'+CSS.escape(id)+'"]')}
function sculkSignal(id){
 const tile=worldTarget(id);if(!tile)return;
 tile.scrollIntoView({block:'nearest'});
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const c=stage(),g=c.getContext('2d'),a=$('createWorld').getBoundingClientRect(),b=tile.getBoundingClientRect(),t0=performance.now();
 voxel.sound('shriek1',.45);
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
function wardenRun(id){
 cancelWarden();
 const tile=worldTarget(id),finish=()=>api('warden-end',{id}).catch(()=>{});
 if(!tile||matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
 tile.scrollIntoView({block:'nearest'});
 const canvas=stage(),g=canvas.getContext('2d'),start=performance.now();
 const {model,tex,node,sound,smoke}=voxel;
 const skin=tex('warden'),glow=tex('warden_bioluminescent_layer'),heart=tex('warden_heart');
 const sheet=document.createElement('canvas');sheet.width=sheet.height=128;
 const paint=sheet.getContext('2d');
 const box=$('worldCards').getBoundingClientRect(),target=tile.getBoundingClientRect();
 const left=target.left+target.width/2>box.left+box.width/2,dir=left?1:-1;
 const origin=left?box.left+72:box.right-72;
 let frame,roared=false,hit=false,steps=0,closed=false;
 function end(){if(closed)return;closed=true;cancelAnimationFrame(frame);canvas.remove();stopWarden=null;finish()}
 stopWarden=end;
 const clamp=x=>Math.min(1,Math.max(0,x));
 function sample(track,t){
  if(!track)return [0,0,0];
  let i=0;while(i+1<track.length&&track[i+1][0]<t)i++;
  const a=track[Math.max(0,i-1)],b=track[i],c=track[Math.min(track.length-1,i+1)],d=track[Math.min(track.length-1,i+2)];
  const u=clamp((t-b[0])/(c[0]-b[0]||1));
  return [1,2,3].map(k=>b[k]+.5*u*(c[k]-a[k]+u*(2*a[k]-5*b[k]+4*c[k]-d[k]+u*(3*(b[k]-c[k])+d[k]-a[k]))))
 }
 sound('emerge',.6);
 function draw(now){
  const t=(now-start)/1000;
  if(!tile.isConnected||t>13||view!=='survival'||state.job.phase==='error'){end();return}
  frame=requestAnimationFrame(draw);g.clearRect(0,0,canvas.width,canvas.height);
  if(!skin.naturalWidth)return;
  const r=tile.getBoundingClientRect(),dest=r.x+r.width/2,y=r.bottom-5,k=Math.min(2.25,r.width/76);
  const dash=clamp((t-10.88)/1.25),walk=dash>0&&dash<1,run=Math.sin(dash*Math.PI*8),strike=t-12.13;
  const x=origin+(dest-dir*28-origin)*dash;
  if(t>=6.68&&!roared){roared=true;sound('roar_1',.47)}
  if(walk&&dash*8>=steps){sound('step_'+(steps%3+1),.57);steps++}
  if(strike>=.23&&!hit){
   hit=true;sound('attack_impact_1',.75);
   tile.animate([{transform:'scale(1)'},{transform:'scale(.91)',filter:'brightness(2.3)'},{transform:'scale(1)'}],420)
  }
  if(strike>.34){smoke(g,dest,y-55,(strike-.34)/.53);return}
  paint.clearRect(0,0,128,128);paint.drawImage(skin,0,0);
  if(glow.naturalWidth)paint.drawImage(glow,0,0);
  if(heart.naturalWidth){paint.globalAlpha=.55+.44*Math.sin(t*9);paint.drawImage(heart,0,0);paint.globalAlpha=1}
  const clip=t<6.68?wardenPoses.EMERGE:t<10.88?wardenPoses.ROAR:walk?{}:wardenPoses.ATTACK;
  const time=t<6.68?t:t<10.88?t-6.68:Math.max(0,strike);
  g.save();g.beginPath();g.rect(0,0,canvas.width,y+3);g.clip();
  g.fillStyle='#04171ccb';g.beginPath();g.ellipse(x,y,k*18,5,0,0,Math.PI*2);g.fill();
  const m=model(g,x,y-(walk?Math.abs(run)*6:0),k,-dir*(t<6.68?.22:walk?1.07:.48),sheet);
  function part(parent,name,base,extra=0){
   const pos=sample(clip[name+'_POSITION'],time),rot=sample(clip[name+'_ROTATION'],time).map(v=>v*Math.PI/180);
   rot[0]+=extra;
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
  m.draw();g.restore();
  if(t<5.9)for(let i=0;i<20;i++){
   const age=(t*1.7+i*.23)%1;
   g.fillStyle=i%2?'#225a55':'#5b4836';g.globalAlpha=1-age;
   g.fillRect(x+Math.sin(i*82)*(28+age*34),y-18*Math.sin(age*Math.PI),5,5)
  }
  g.globalAlpha=1
 }
 frame=requestAnimationFrame(draw)
}