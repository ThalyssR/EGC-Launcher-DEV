const icons={
 home:'<path d="m3 10 9-7 9 7v10H15v-6H9v6H3z"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a6 6 0 0 1 3 5"/>',
 user:'<circle cx="12" cy="7" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
 cube:'<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zm5 3h4"/>',
 settings:'<path d="m9 3 1-1h4l1 3 3 1 2 1 1 4-2 2-1 3v3l-4 2-2-2-3-1-3 1-3-3 1-3 1-3-1-2 3-3z"/><circle cx="12" cy="12" r="3"/>',
 sliders:'<path d="M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
 play:'<path d="m6 3 14 9-14 9z" fill="currentColor" stroke="none"/>',
 server:'<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.1M7 17.5h.1"/>',
 book:'<path d="M5 3h12l2 2v16H5zM8 7h7M8 11h8M8 15h5"/>',
 mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',
 discord:'<path fill="currentColor" stroke="none" d="M19.7 5.2a18 18 0 0 0-4.5-1.4l-.6 1.1a16 16 0 0 0-5.2 0l-.6-1.1a18 18 0 0 0-4.5 1.4A20 20 0 0 0 1 17.8a18 18 0 0 0 5.6 2.8l1.2-1.8-1.7-.8.4-.3a14 14 0 0 0 11 0l.4.3-1.7.8 1.2 1.8a18 18 0 0 0 5.6-2.8 20 20 0 0 0-3.3-12.6ZM8.1 15.3c-1.1 0-1.9-1-1.9-2.3s.8-2.3 1.9-2.3 1.9 1 1.9 2.3-.8 2.3-1.9 2.3Zm7.8 0c-1.1 0-1.9-1-1.9-2.3s.8-2.3 1.9-2.3 1.9 1 1.9 2.3-.8 2.3-1.9 2.3Z"/>'};
Object.assign(icons,{
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/>',
 addUser:'<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m4-13v8m-4-4h8"/>',
 micOff:'<path d="M9 9v3a3 3 0 0 0 5 2M9 5a3 3 0 0 1 6 0v5M5 10v2a7 7 0 0 0 12 5m2-7v2M12 19v3m-4 0h8M3 3l18 18"/>',
 headphones:'<path d="M3 14v-2a9 9 0 0 1 18 0v2M3 13h3a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm18 0h-3a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2z"/>',
 headphonesOff:'<path d="M3 14v-2a9 9 0 0 1 2-6m4-3a9 9 0 0 1 12 9v2M3 13h3a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm18 0h-3M3 3l18 18"/>',
 hangup:'<path d="M3 15v-4a15 15 0 0 1 18 0v4h-5v-3a10 10 0 0 0-8 0v3z"/>',
 screen:'<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M12 16v5m-5 0h10"/>',
 link:'<path d="m10 13 4-4m-6 6-2 2a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m4 0 2-2a3 3 0 0 1 4 4l-4 4a3 3 0 0 1-4 0"/>',
 panel:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18m-7-13 3 4-3 4"/>',
 crown:'<path d="m3 6 5 4 4-6 4 6 5-4-2 12H5z"/>',
 volume:'<path d="M3 9h4l5-4v14l-5-4H3zm13 0a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/>'
});
function icon(key){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(icons[key]||'')+'</svg>'}
document.querySelectorAll('[data-icon]').forEach(el=>{el.classList.add('icon');el.innerHTML=icon(el.dataset.icon)});
const defaultSkin=document.createElement('canvas');defaultSkin.width=defaultSkin.height=64;
const paint=defaultSkin.getContext('2d');
function paintBox(u,v,w,h,d,colors){
 const rects=[[u+d,v,w,d],[u+d+w,v,w,d],[u,v+d,d,h],[u+d,v+d,w,h],[u+d+w,v+d,d,h],[u+2*d+w,v+d,w,h]];
 for(let i=0;i<rects.length;i++){const [x,y,W,H]=rects[i];paint.fillStyle=colors[i%colors.length];paint.fillRect(x,y,W,H);}
}
paintBox(0,0,8,8,8,['#493027','#b78260','#624133','#b78565','#754e3b','#503329']);
paint.fillStyle='#493027';paint.fillRect(8,8,8,2);paint.fillRect(8,10,1,2);paint.fillRect(15,10,1,2);
paint.fillStyle='#eee4d2';paint.fillRect(9,12,2,1);paint.fillRect(13,12,2,1);paint.fillStyle='#454e91';paint.fillRect(10,12,1,1);paint.fillRect(13,12,1,1);
paint.fillStyle='#734c37';paint.fillRect(10,14,4,2);paint.fillStyle='#a16b54';paint.fillRect(11,14,2,1);
paintBox(16,16,8,12,4,['#24aaa8','#148b91','#1c8a8d','#25a8a7','#14888b','#1d9699']);
paintBox(40,16,4,12,4,['#269f9f','#996b50','#ae7958','#be8864','#aa7457','#a47152']);
for(let x=40;x<56;x+=4){paint.fillStyle='#229a9b';paint.fillRect(x,20,4,4);}
paintBox(0,16,4,12,4,['#354c83','#283657','#344275','#3b508b','#2c4076','#35477a']);
for(let x=0;x<16;x+=4){paint.fillStyle='#454547';paint.fillRect(x,30,4,2);}
const skinCache=new Map();
function texture(name,url){
 if(!url&&!/^[A-Za-z0-9_]{3,16}$/.test(name||''))return Promise.resolve(defaultSkin);
 const src=url||'https://skinsystem.ely.by/skins/'+encodeURIComponent(name)+'.png';
 let parsed;try{parsed=new URL(src);if(parsed.protocol!=='https:'||parsed.username||parsed.password)return Promise.resolve(defaultSkin)}catch{return Promise.resolve(defaultSkin)}
 const now=Date.now(),cached=skinCache.get(src);if(cached&&now-cached.at<60000)return cached.promise;
 const promise=new Promise(resolve=>{const img=new Image();let done=false;const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value)};const timer=setTimeout(()=>finish(defaultSkin),10000);img.referrerPolicy='no-referrer';img.onload=()=>{const w=img.naturalWidth,h=img.naturalHeight;finish(w>=64&&w<=1024&&w%64===0&&(h===w||h===w/2)?img:defaultSkin)};img.onerror=()=>finish(defaultSkin);img.src=src});
 skinCache.set(src,{at:now,promise});if(skinCache.size>128)skinCache.delete(skinCache.keys().next().value);return promise;
}
// EGC articulated 3D model. Orthographic camera, six UV faces per cuboid.
// No external libraries or texture pixel reads (remote skins can be cross-origin).
const egcAvatar=(()=>{
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), rad=Math.PI/180;
 const rotX=(p,a)=>[p[0],p[1]*Math.cos(a)-p[2]*Math.sin(a),p[1]*Math.sin(a)+p[2]*Math.cos(a)];
 const rotY=(p,a)=>[p[0]*Math.cos(a)+p[2]*Math.sin(a),p[1],-p[0]*Math.sin(a)+p[2]*Math.cos(a)];
 const rotZ=(p,a)=>[p[0]*Math.cos(a)-p[1]*Math.sin(a),p[0]*Math.sin(a)+p[1]*Math.cos(a),p[2]];
 const add=(p,q)=>p.map((v,i)=>v+q[i]);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const items=new Map();
 function item(name){const cached=items.get(name);if(cached&&(cached.img.complete&&cached.img.naturalWidth||performance.now()-cached.at<30000))return cached.img;const img=new Image();items.set(name,{img,at:performance.now()});img.onload=wake;img.src="/item/"+name+".png";return img;}
 function readyItem(img){return img.complete&&img.naturalWidth>0;}
 function snowSprite(){const c=document.createElement("canvas");c.width=c.height=16;const g=c.getContext("2d");g.fillStyle="#b0ccd7";g.fillRect(4,2,8,12);g.fillRect(2,4,12,8);g.fillStyle="#f7ffff";g.fillRect(4,3,7,9);g.fillRect(3,5,10,5);g.fillStyle="#d5edf4";g.fillRect(5,11,7,2);g.fillRect(11,5,2,6);return c;}
 const fallbackSnow=snowSprite();
 const state={canvas:null,img:null,parts:[],yaw:0,pitch:0,lookX:0,lookY:0,swing:-Infinity,snow:null,shot:null,frame:0,arrow:null,impact:null};
 // UV mapping is face-oriented; mirrored legacy limbs reuse the right-side texture.
 function faces(w,h,d,u,v){return [
  {n:[0,0,1],a:[-w/2,0,d/2],b:[w/2,0,d/2],c:[-w/2,h,d/2],uv:[u+d,v+d,w,h]},
  {n:[0,0,-1],a:[w/2,0,-d/2],b:[-w/2,0,-d/2],c:[w/2,h,-d/2],uv:[u+2*d+w,v+d,w,h]},
  {n:[-1,0,0],a:[-w/2,0,-d/2],b:[-w/2,0,d/2],c:[-w/2,h,-d/2],uv:[u,v+d,d,h]},
  {n:[1,0,0],a:[w/2,0,d/2],b:[w/2,0,-d/2],c:[w/2,h,d/2],uv:[u+d+w,v+d,d,h]},
  {n:[0,-1,0],a:[-w/2,0,-d/2],b:[w/2,0,-d/2],c:[-w/2,0,d/2],uv:[u+d,v,w,d]},
  {n:[0,1,0],a:[-w/2,h,d/2],b:[w/2,h,d/2],c:[-w/2,h,-d/2],uv:[u+d+w,v,w,d]}
 ];}
 function build(img){
  const width=img.naturalWidth||img.width, height=img.naturalHeight||img.height,s=width/64, modern=width===height&&img!==defaultSkin;
  const parts=[];
  function part(name,pivot,w,h,d,u,v,ou,ov,outer,inflate=.25,mirror=false,offset=0){
   const layers=[];
   for(const extra of outer?[0,inflate]:[0]){
    const fs=faces(w,h,d,extra?ou:u,extra?ov:v);
    for(const [i,f] of fs.entries()){
     const q=mirror?fs[i===2?3:i===3?2:i]:f;
     const [x,y,tw,th]=q.uv,tex=document.createElement('canvas');tex.width=tw*s;tex.height=th*s;
     const c=tex.getContext('2d');c.imageSmoothingEnabled=false;
     if(mirror){c.translate(tex.width,0);c.scale(-1,1);}
     c.drawImage(img,x*s,y*s,tw*s,th*s,0,0,tex.width,tex.height);
     const shade=[0,.16,.15,.21,.04,.29][i];
     if(shade){c.globalCompositeOperation='source-atop';c.fillStyle=`rgba(0,0,0,${shade})`;c.fillRect(0,0,tex.width,tex.height);}
     const expand=p=>[p[0]*(w+2*extra)/w,p[1]*(h+2*extra)/h-extra+offset,p[2]*(d+2*extra)/d];
     layers.push({n:f.n,a:expand(f.a),b:expand(f.b),c:expand(f.c),tex,outer:!!extra});
    }
   }
   parts.push({name,pivot,layers});
  }
  part('head',[0,8,0],8,8,8,0,0,32,0,img!==defaultSkin,.5,false,-8);
  part('body',[0,8,0],8,12,4,16,16,16,32,modern);
  part('rightArm',[-6,9,0],4,12,4,40,16,40,32,modern,.25,false,-1);
  part('leftArm',[6,9,0],4,12,4,modern?32:40,modern?48:16,48,48,modern,.25,!modern,-1);
  part('rightLeg',[-2,20,0],4,12,4,0,16,0,32,modern);
  part('leftLeg',[2,20,0],4,12,4,modern?16:0,modern?48:16,0,48,modern,.25,!modern);
  return parts;
 }
 function visible(){return state.canvas&&state.canvas.isConnected&&state.canvas.getClientRects().length&&state.canvas.getBoundingClientRect().width>0&&!document.hidden;}
 function render(now){
  const canvas=state.canvas;if(!canvas)return;
  const c=canvas.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,canvas.width,canvas.height);c.imageSmoothingEnabled=false;
  const dt=state.snow?now-state.snow.start:Infinity, swing=dt>=0&&dt<390?Math.sin(Math.PI*dt/390):0;
  const shot=state.shot,age=shot?now-shot.start:Infinity, aiming=age>=0&&age<600;
  const draw=aiming?Math.min(1,age/300)*Math.min(1,(600-age)/210):0;
  const baseYaw=-23*rad+(aiming?state.yaw*.48*draw:0);
  const camera=p=>rotX(rotY(p,baseYaw),-9*rad);
  const scale=Math.min(canvas.width/27,canvas.height/40), origin=[canvas.width/2,canvas.height/2-16*scale];
  const project=p=>{const a=camera(p);return [origin[0]+a[0]*scale,origin[1]+a[1]*scale,a[2]]};
  const angle={head:[state.pitch,state.yaw*.72,0],rightArm:[-swing*2.35-draw*1.46,state.yaw*.42*(draw+swing),-.04-draw*.12-swing*.30],leftArm:[-draw*1.34,-.62*draw,.04+draw*.30],body:[0,0,0],rightLeg:[0,0,0],leftLeg:[0,0,0]};
  // In this coordinate system negative X rotation raises the arm toward the camera.
  // Correct sign: downwards +Y rotates toward +Z with positive X.
  angle.rightArm[0]*=-1;angle.leftArm[0]*=-1;
  function transform(p,part,normal=false){const a=angle[part.name];let q=rotY(rotZ(rotX(p,a[0]),a[2]),a[1]);return normal?q:add(q,part.pivot);}
  const queue=[];
  for(const part of state.parts)for(const f of part.layers){
   if(camera(transform(f.n,part,true))[2]<=.0001)continue;
   const a=project(transform(f.a,part)),b=project(transform(f.b,part)),d=project(transform(f.c,part));
   queue.push({a,b,d,tex:f.tex,depth:(b[2]+d[2])/2,outer:f.outer});
  }
  queue.sort((a,b)=>a.depth-b.depth||Number(a.outer)-Number(b.outer));
  for(const f of queue){const {a,b,d,tex}=f;c.setTransform((b[0]-a[0])/tex.width,(b[1]-a[1])/tex.width,(d[0]-a[0])/tex.height,(d[1]-a[1])/tex.height,a[0],a[1]);c.drawImage(tex,0,0);}
  c.setTransform(1,0,0,1,0,0);
  const arm=state.parts.find(p=>p.name==='rightArm');
  if(!arm)return;
  const hand=project(transform([0,10,0],arm)),rect=canvas.getBoundingClientRect();
  const handScreen={x:rect.left+hand[0]/canvas.width*rect.width,y:rect.top+hand[1]/canvas.height*rect.height};
  if(state.snow&&dt<170){
   state.snow.origin=handScreen;const img=item('snowball');c.drawImage(readyItem(img)?img:fallbackSnow,hand[0]-scale*1.8,hand[1]-scale*1.8,scale*3.6,scale*3.6);
  }
  if(aiming){
   const x=hand[0],y=hand[1],k=scale, direction=Math.atan2(shot.target.y-handScreen.y,shot.target.x-handScreen.x);
   c.save();c.translate(x,y);c.rotate(direction);c.imageSmoothingEnabled=false;
   const stage=age<310?Math.min(2,Math.floor(age/100)):0;
   const sprite=shot.textured?item(age<310?'bow_pulling_'+stage:'bow'):null;
   if(sprite&&readyItem(sprite)){
    // Sprite arrow points toward upper right. Rotate that axis to the target and anchor the grip.
    c.rotate(Math.PI/4);c.drawImage(sprite,-k*3.7,-k*6.8,k*10,k*10);
   }else{
    // Fallback bow: convex limb toward the target, string pulled away.
    c.lineJoin='miter';c.lineCap='square';c.strokeStyle='#37251b';c.lineWidth=k*.95;c.beginPath();c.moveTo(-k*.5,-k*4);c.lineTo(k*1.3,-k*2.8);c.lineTo(k*2,0);c.lineTo(k*1.3,k*2.8);c.lineTo(-k*.5,k*4);c.stroke();c.strokeStyle='#ae7841';c.lineWidth=k*.5;c.stroke();c.strokeStyle='#e2dac6';c.lineWidth=Math.max(1,k*.18);c.beginPath();c.moveTo(-k*.5,-k*4);c.lineTo(-k*(.5+draw*1.7),0);c.lineTo(-k*.5,k*4);c.stroke();
    if(age<310){c.strokeStyle='#c6b28a';c.lineWidth=k*.25;c.beginPath();c.moveTo(-k*2.8,0);c.lineTo(k*2.9,0);c.stroke();}
   }
   c.restore();shot.origin=handScreen;
  }
 }
 function loop(now){state.frame=0;if(!visible())return;
  const smoothing=reduced.matches?1:.24;state.yaw+=(state.lookX-state.yaw)*smoothing;state.pitch+=(state.lookY-state.pitch)*smoothing;
  render(now);
  const moving=Math.abs(state.yaw-state.lookX)+Math.abs(state.pitch-state.lookY)>.002||(state.snow&&now-state.snow.start<400)||(state.shot&&now-state.shot.start<620);
  if(moving)wake();
 }
 function wake(){if(!state.frame&&!document.hidden)state.frame=requestAnimationFrame(loop);}
 function look(x,y){if(!visible()||reduced.matches)return;const r=state.canvas.getBoundingClientRect();state.lookX=clamp(Math.atan2(x-r.left-r.width/2,Math.max(70,r.width*.78)),-.95,.95);state.lookY=clamp(-Math.atan2(y-r.top-r.height*.22,Math.max(85,r.height*.8)),-.48,.48);wake();}
 function resetLook(){state.lookX=state.lookY=0;wake();}
 document.addEventListener('pointermove',e=>look(e.clientX,e.clientY),{passive:true});
 document.addEventListener('pointerleave',resetLook);window.addEventListener('blur',resetLook);window.addEventListener('resize',wake);document.addEventListener('visibilitychange',wake);
 function throwSnow(x,y){
  if(!visible()||reduced.matches||state.shot&&performance.now()-state.shot.start<650||state.snow&&performance.now()-state.snow.start<400)return;
  const snow={start:performance.now(),origin:null};state.snow=snow;look(x,y);wake();window.egcPrimeArrowAudio?.();item('snowball');
  setTimeout(()=>{
   if(!visible()||state.snow!==snow)return;
   const r=state.canvas.getBoundingClientRect(),from=snow.origin||{x:r.left+r.width*.5,y:r.top+r.height*.48};
   const node=document.createElement('div');node.className='egcSnowball';node.setAttribute('aria-hidden','true');const sprite=item('snowball');
   if(readyItem(sprite)){const img=new Image();img.src=sprite.src;node.append(img);}else{const c=document.createElement('canvas');c.width=c.height=16;c.getContext('2d').drawImage(fallbackSnow,0,0);node.append(c);}
   document.body.append(node);window.egcArrowSound?.('snow');const start=performance.now(),duration=260;
   function flight(t){if(!node.isConnected||document.hidden){node.remove();return;}const p=clamp((t-start)/duration,0,1),px=from.x+(x-from.x)*p,py=from.y+(y-from.y)*p-4*32*p*(1-p);node.style.left=px+'px';node.style.top=py+'px';node.style.transform=`translate(-50%,-50%) rotate(${p*240}deg) scale(${1-p*.25})`;if(p<1){requestAnimationFrame(flight);return;}node.remove();window.egcArrowSound?.('snowhit');for(let i=0;i<6;i++){const dust=document.createElement('i');dust.className='egcSnowDust';dust.style.left=x+'px';dust.style.top=y+'px';dust.style.setProperty('--dx',Math.cos(i*Math.PI/3)*24+'px');dust.style.setProperty('--dy',Math.sin(i*Math.PI/3)*24+'px');document.body.append(dust);setTimeout(()=>dust.remove(),300);}}
   requestAnimationFrame(flight);setTimeout(()=>node.remove(),1000);
  },170);
 }
 document.addEventListener('click',e=>{if(!e.isTrusted||e.button!==0||e.target.closest('#play,dialog')||document.querySelector('dialog[open]'))return;throwSnow(e.clientX,e.clientY);},true);
 const stuck=[];
 function burst(x,y,colors=['#e0e5c8','#a4c57d','#71563d'],count=12){if(reduced.matches)return;for(let i=0;i<count;i++){const n=document.createElement('i');n.className='egcPixelBurst';n.style.left=x+'px';n.style.top=y+'px';n.style.background=colors[i%colors.length];const a=Math.random()*Math.PI*2,d=12+Math.random()*55;n.style.setProperty('--dx',Math.cos(a)*d+'px');n.style.setProperty('--dy',Math.sin(a)*d+'px');document.body.append(n);setTimeout(()=>n.remove(),450);}}
 function clearArrow(explode=false){let any=false;for(const i of stuck.splice(0)){const r=i.arrow.getBoundingClientRect();if(explode&&r.width){burst(r.left+r.width/2,r.top+r.height/2);any=true;}i.arrow.remove();}if(state.arrow){state.arrow.remove();state.arrow=null;}state.impact=null;if(any)window.egcArrowSound?.('explode');}
 function preload(){for(const name of ['bow','bow_pulling_0','bow_pulling_1','bow_pulling_2','snowball','arrow'])item(name);}
 preload();item('tnt');
 function arrowNode(){const e=document.createElement('div');e.className='egcFlyingArrow';e.setAttribute('aria-hidden','true');e.innerHTML='<svg viewBox="0 0 58 14" xmlns="http://www.w3.org/2000/svg"><path fill="#b3b8ac" d="M45 4h5V2l8 5-8 5v-2h-5z"/><path fill="#936238" d="M5 6h44v2H5z"/><path fill="#e8e4d6" d="M1 1h10l7 5H5zm0 12h10l7-5H5z"/><path fill="#5c4029" d="M13 8h35v1H13z"/></svg>';document.body.append(e);return e;}
 function place(e,x,y,a){e.style.left=x+'px';e.style.top=y+'px';e.style.transform=`translate(-100%,-50%) rotate(${a}rad)`;}
 async function shoot(button){
  if(!visible()||reduced.matches||!button.getClientRects().length)return Promise.resolve();
  const r=button.getBoundingClientRect(),fx=.18+Math.random()*.7,fy=.22+Math.random()*.56,target={x:r.left+r.width*fx,y:r.top+r.height*fy};look(target.x,target.y);
  preload();await Promise.race([Promise.all(['bow','bow_pulling_0','bow_pulling_1','bow_pulling_2'].map(name=>item(name).decode().catch(()=>{}))),new Promise(r=>setTimeout(r,300))]);if(!visible()||!button.isConnected)return;const shot={start:performance.now(),origin:null,target,textured:['bow','bow_pulling_0','bow_pulling_1','bow_pulling_2'].every(name=>readyItem(item(name)))};state.shot=shot;wake();window.egcPrimeArrowAudio?.();
  return new Promise(resolve=>{
   // Action is never dependent on a successful render or audio playback.
   const end=setTimeout(resolve,710);
   setTimeout(()=>{
    if(state.shot!==shot||!visible()||!button.getClientRects().length){clearTimeout(end);resolve();return;}
    const cr=state.canvas.getBoundingClientRect(),from=shot.origin||{x:cr.left+cr.width*.5,y:cr.top+cr.height*.45};
    const arrow=arrowNode();state.arrow=arrow;const t0=performance.now(),duration=245,dx=target.x-from.x,dy=target.y-from.y,arc=Math.min(45,Math.abs(dx)*.09+10);
    window.egcArrowSound?.('shoot');
    function flight(t){if(state.arrow!==arrow||!button.isConnected||!button.getClientRects().length){if(state.arrow===arrow){arrow.remove();state.arrow=null;}clearTimeout(end);resolve();return;}
     const p=clamp((t-t0)/duration,0,1),b=button.getBoundingClientRect(),x1=b.left+b.width*fx,y1=b.top+b.height*fy;
     const x=from.x+(x1-from.x)*p,y=from.y+(y1-from.y)*p-4*arc*p*(1-p),a=Math.atan2(y1-from.y-4*arc*(1-2*p),x1-from.x);
     place(arrow,x,y,a);if(p<1){requestAnimationFrame(flight);return;}
     arrow.classList.add('stuck');stuck.push({button,a,arrow,fx,fy});state.arrow=null;if(stuck.length>12)stuck.shift().arrow.remove();window.egcArrowSound?.('hit');clearTimeout(end);resolve();
    }requestAnimationFrame(flight);
   },310);
  });
 }
 function reposition(){for(const i of stuck){const r=i.button.getBoundingClientRect();if(!i.button.isConnected||!r.width||!r.height){clearArrow();return;}place(i.arrow,r.left+r.width*i.fx,r.top+r.height*i.fy,i.a);}}
 window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);
 document.addEventListener('click',e=>{if(e.target.closest('[data-pack],[data-view]'))clearArrow();},true);
 // One cosmetic TNT at a time; no effect on game state or controls.
 let tntBusy=false;
 document.addEventListener('contextmenu',e=>{if(e.target.closest('input,textarea,[contenteditable],select,dialog'))return;e.preventDefault();if(tntBusy||reduced.matches||document.hidden)return;tntBusy=true;window.egcPrimeArrowAudio?.();const node=document.createElement('div');node.className='egcTnt';node.setAttribute('aria-hidden','true');node.textContent='TNT';const texture=item('tnt');if(readyItem(texture)){node.style.backgroundImage='url("'+texture.src+'")';node.style.backgroundSize='100% 100%';node.style.imageRendering='pixelated';node.style.border='none';node.style.boxShadow='none';node.textContent='';}const x=e.clientX,y=e.clientY;const r=visible()?state.canvas.getBoundingClientRect():null,fromX=r?r.left+r.width/2:x,fromY=r?r.top+r.height/2:y-50;document.body.append(node);const start=performance.now();function animate(t){if(document.hidden){node.remove();tntBusy=false;return;}const p=Math.min(1,(t-start)/350);node.style.left=fromX+(x-fromX)*p+'px';node.style.top=fromY+(y-fromY)*p-80*p*(1-p)+'px';if(p<1){requestAnimationFrame(animate);return;}node.classList.add('fuse');window.egcArrowSound?.('fuse');setTimeout(()=>{node.remove();if(!document.hidden){burst(x,y,['#fff4c1','#f9b750','#bc5440','#777'],24);window.egcArrowSound?.('explode');}tntBusy=false;},800);}requestAnimationFrame(animate);},true);
 // Account changes only replace textures; animation state is retained.
 function set(canvas,img){state.canvas=canvas;state.img=img;state.parts=build(img);render(performance.now());wake();}
 return {set,shoot,wake,clearArrow,throwSnow,reloadItems(){items.clear();preload();item('tnt');}};
})();
function drawPlayer(canvas,img){egcAvatar.set(canvas,img);}
function faceCanvas(canvas,img){const c=canvas.getContext('2d');c.imageSmoothingEnabled=false;const s=(img.naturalWidth||img.width)/64;c.clearRect(0,0,32,32);c.drawImage(img,8*s,8*s,8*s,8*s,0,0,32,32);if(img!==defaultSkin)c.drawImage(img,40*s,8*s,8*s,8*s,0,0,32,32)}

