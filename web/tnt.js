'use strict';
(() => {
 const tiles={};for(const key of ['grass_block_side','stone','dirt','tnt_side','tnt_top']){
  const img=new Image();img.src='terrain/'+key+'.png';tiles[key]=img
 }
 let active=false;
 document.addEventListener('contextmenu',e=>{
  if(e.target.closest('.entryArt,input,textarea,select,dialog,[contenteditable]')||document.querySelector('dialog[open]'))return;
  e.preventDefault();if(!egcScenes()||active||document.hidden)return;
  const play=e.target.closest('#play,.worldPlay'),packId=selected,world=play?.dataset.id;
  const canPlay=()=>play&&!play.disabled&&play.getClientRects().length&&['idle','error'].includes(state?.job.phase)&&(play.id==='play'?selected===packId:play.dataset.id===world);
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){if(canPlay())play.click();return}
  active=true;const c=document.createElement('canvas');c.className='tntStage';c.setAttribute('aria-hidden','true');document.body.append(c);
  c.width=innerWidth;c.height=innerHeight;const g=c.getContext('2d');g.imageSmoothingEnabled=false;
  const x=e.clientX,y=e.clientY,dir=x>innerWidth/2?1:-1,scene=launchScene,aim=scene?.aim(x,y),launch=!aim&&canPlay(),start=performance.now(),fragments=[],crater=[];
  let t=0,blast=-1,dx=-dir*64,z=Math.min(110,y+25),vx=dir*130,vz=30,angle=-.5,spin=3,bounces=0;
  window.egcPrimeArrowAudio?.();window.egcArrowSound?.('fuse');
  function cube(px,py,s,top,side,color,rotation=0){
   g.save();g.translate(px,py);g.rotate(rotation);
   function face(a,b,d,texture,base,shade){
    g.save();g.transform(b[0]-a[0],b[1]-a[1],d[0]-a[0],d[1]-a[1],a[0],a[1]);g.fillStyle=base;g.fillRect(0,0,1,1);
    if(texture?.naturalWidth)g.drawImage(texture,0,0,1,1);g.fillStyle='rgba(0,0,0,'+shade+')';g.fillRect(0,0,1,1);g.restore()
   }
   face([-s,-s],[0,-s*.6],[-s,0],tiles[side],color,.08);
   face([0,-s*.6],[s,-s],[0,s*.4],tiles[side],color,.24);
   face([0,-s*1.4],[s,-s],[-s,-s],tiles[top],top?'#ba4b39':'#82a552',.02);
   g.restore()
  }
  function detonate(){
   blast=t;scene?.bomb(x,y,aim);if(!aim)window.egcChicken?.bomb(x,y);window.egcArrowSound?.('explode');window.egcArrowSound?.('break');
   if(launch&&canPlay()){play.animate([{opacity:.2,transform:'scale(.9)'},{opacity:1,transform:'scale(1)'}],320);play.click()}
   for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
    if(Math.abs(i)+Math.abs(j)>3)continue;
    crater.push({i,j,delay:1+(3-Math.abs(i)-Math.abs(j))*.34+Math.random()*.28});
    fragments.push({x:x+(i-j)*8,y:y+(i+j)*3,vx:(i-j)*28+(Math.random()-.5)*90,vy:-100-Math.random()*120,spin:(Math.random()-.5)*7,s:4+Math.random()*4})
   }
  }
  function frame(now){
   if(document.hidden){end();return}
   const next=(now-start)/1000,dt=Math.min(.04,next-t);t=next;
   g.clearRect(0,0,c.width,c.height);
   if(blast<0){
    vz-=850*dt;z+=vz*dt;dx+=vx*dt;angle+=spin*dt;
    if(z<=0){z=0;vz=Math.abs(vz)*.38;vx*=.48;spin*=.53;bounces++}
    if(aim){dx=-dir*50*Math.max(0,1-t/.21);z=66*Math.max(0,1-(t/.21)**2)}
    cube(x+dx,y-z,19.5,'tnt_top','tnt_side','#c04835',angle);
    if(aim&&t>=.21||t>1.05&&bounces||t>1.65)detonate()
   }else{
    const age=t-blast;
    for(const {i,j,delay} of crater){
     const p=Math.min(1,Math.max(0,(age-delay)/.39));if(p===1)continue;
     const px=x+(i-j)*8,py=y+(i+j)*3;g.save();g.translate(px,py);g.scale(1-p,1-p);g.beginPath();g.moveTo(0,-3);g.lineTo(8,0);g.lineTo(0,3);g.lineTo(-8,0);g.closePath();g.clip();
     const edge=Math.abs(i)+Math.abs(j)>1;g.fillStyle=edge?'#62422f':'#535951';g.fillRect(-8,-3,16,6);const tile=tiles[edge?'dirt':'stone'];if(tile.naturalWidth)g.drawImage(tile,-8,-1,16,6);g.restore()
    }
    if(age<1.1){g.globalAlpha=Math.min(1,(1.1-age)*3);for(const f of fragments)cube(f.x+f.vx*age,f.y+f.vy*age+240*age*age,f.s,null,'grass_block_side','#71583c',f.spin*age);g.globalAlpha=1}
    if(age>=3){end();return}
   }
   requestAnimationFrame(frame)
  }
  function end(){c.remove();active=false}
  requestAnimationFrame(frame)
 },true)
})();
