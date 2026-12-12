const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=file=>fs.readFileSync(path.join(__dirname,'..','web',file),'utf8');
function setup(){
 const voices=[],messages=[],queue=new Map(),noop=()=>{};
 let now=0,id=0;
 const ctx=new Proxy({},{get:(obj,k)=>obj[k]||noop});
 const tile={isConnected:true,getClientRects:()=>[{}],scrollIntoView:noop,animate:noop,
  getBoundingClientRect:()=>({left:100,width:200,top:410,bottom:522})};
 const c={innerWidth:1200,innerHeight:800,CSS:{escape:x=>x},performance:{now:()=>now},
  requestAnimationFrame:f=>{queue.set(++id,f);return id},cancelAnimationFrame:key=>queue.delete(key),
  matchMedia:()=>({matches:false}),view:'survival',state:{job:{phase:'starting'}},
  document:{querySelector:s=>s==='.sidebar'?null:tile,body:{append:noop},addEventListener:noop,removeEventListener:noop,
   createElement:()=>({classList:{add:noop,toggle:noop},getContext:()=>ctx,remove:noop})},
  $:()=>({getBoundingClientRect:()=>({left:100,right:1100,width:1000,x:100,y:60})}),
  api:async(a,d)=>messages.push(d.animation),Image:class{naturalWidth=128}
 };
 vm.createContext(c);
 vm.runInContext(source('voxel.js')+source('warden-poses.js')+source('sculk.js')+
  ';globalThis.v=voxel;globalThis.current=()=>launchScene;',c);
 c.v.sound=(...a)=>{voices.push(a);return noop};
 const bird=c.v.chicken,model=c.v.model;
 const pos={};
 c.v.chicken=(...args)=>{[pos.bx,pos.by,pos.k,pos.yaw,pos.step,pos.wing]=args.slice(2);bird(...args)};
 c.v.model=(...args)=>{pos.x=args[1];pos.y=args[2];return model(...args)};
 function tick(ms){
  const end=now+ms;
  while(now<end){
   now=Math.min(now+40,end);
   const entries=[...queue.values()];queue.clear();for(const f of entries)f(now)
  }
 }
 const hit=which=>{
  const x=which==='chicken'?pos.bx:pos.x,y=which==='chicken'?pos.by-25:pos.y-55;
  const target=c.current().aim(x,y);assert.equal(target,which);c.current().bomb(x,y,target)
 };
 return {c,voices,messages,tick,hit,pos,play:key=>c.wardenRun('a',key),names:()=>voices.map(v=>v[0])}
}
test('Criação curta e silenciosa, pouso, susto e final único',()=>{
 const {c,voices,messages,tick,play,pos,names}=setup();
 c.sculkSignal('a');tick(1100);assert.deepEqual(voices[0],['shriek1',.09,.42]);
 play('first');tick(1350);assert.ok(pos.by<316&&pos.wing>.2);
 tick(2350);assert.equal(pos.by,517);assert.ok(Math.abs(pos.bx-200)<=20);tick(2900);assert.ok(pos.yaw>0);tick(650);assert.ok(pos.yaw<0);
 assert.ok(pos.by<480);assert.ok(names().includes('roar_1'));
 tick(8000);assert.deepEqual(messages,['first']);assert.ok(names().includes('attack_impact_1'))
});
test('Cancelar e repetir respeita os 5 s de escavação mais 2 s',()=>{
 const {c,play,tick,messages,names,pos}=setup();
 play('old');tick(7200);c.cancelWarden();tick(200);play('new');tick(1500);
 assert.ok(pos.by<305);tick(5100);assert.equal(names().filter(s=>s==='emerge').length,1);
 tick(300);assert.equal(names().filter(s=>s==='emerge').length,2);
 tick(15000);assert.deepEqual(messages,['new'])
});
test('TNT na galinha interrompe a corrida no ponto de impacto',()=>{
 const {play,tick,hit,names,messages,pos}=setup();
 play('bird');tick(11300);hit('chicken');const x=pos.x;
 tick(2900);assert.equal(pos.x,x);assert.ok(names().includes('warden_listening_1'));
 tick(5200);assert.deepEqual(messages,['bird']);assert.ok(names().includes('warden_dig'));
 assert.ok(!names().includes('attack_impact_1'))
});
for(const close of [true,false])test('TNT no Warden '+(close?'perto':'longe'),()=>{
 const {play,tick,hit,names,messages,pos}=setup();
 play('warden');tick(close?12520:11100);const x=pos.x;hit('warden');tick(370);
 assert.ok(pos.x>x);assert.ok(names().some(s=>s.startsWith('warden_hurt_')));
 tick(11000);assert.deepEqual(messages,['warden']);
 assert.equal(names().includes('attack_impact_1'),close);assert.equal(names().includes('warden_dig'),!close);
 assert.equal(names().filter(s=>s==='roar_1').length,close?1:2)
});
