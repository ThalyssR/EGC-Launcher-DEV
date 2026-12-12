'use strict';
// Ordered RTCDataChannel. Only the party leader announces a manifest.
const partyFiles=(()=>{
 let outbound=null,current=null;
 const sockets=new Map();
 function active(id){return social?.party&&social.members.some(m=>m.id===id)}
 function send(ch,m){
  const bytes=JSON.stringify(m);
  for(let i=0;i<bytes.length;i+=12000)ch.send((i+12000>=bytes.length?'!':'+')+bytes.slice(i,i+12000))
 }
 async function offer(id){
  const data=await api('transfer/offer',{id});
  if(!social?.party||social.id!==social.party)return;
  outbound={...data,op:'offer',stamp:Date.now()};
  for(const [id,ch] of sockets)if(active(id)&&ch.readyState==='open')send(ch,outbound)
 }
 function cancel(reason){
  if(!current)return;
  clearTimeout(current.timer);current=null;transferJob=null;survivalJob();loadWorlds().catch(fail);
  if(reason)notice(reason,'Party')
 }
 function more(c){
  clearTimeout(c.timer);c.timer=setTimeout(()=>cancel('Tempo de transferência esgotado.'),45000);
  const index=c.pending[0],file=c.files[index];
  transferJob.text='Baixando '+file.path.split('/').pop();transferJob.percent=c.done*100/c.total;survivalJob();
  send(c.ch,{op:'read',token:c.remote,index,offset:c.offset})
 }
 async function next(c){
  if(current!==c)return;
  if(c.pending.length){more(c);return}
  clearTimeout(c.timer);
  const w=await api('transfer/commit',{token:c.token});
  if(current!==c)return;
  transferJob=null;current=null;await loadWorlds(w.id);
  if(active(c.leader)&&social.party===c.leader&&state.settings.follow)await launchWorld(w,true)
 }
 async function receive(id,ch,m){
  if(!active(id)||sockets.get(id)!==ch)return;
  if(m.op==='read'&&social.id===social.party&&outbound&&outbound.token===m.token){
   if(!Number.isInteger(m.offset)||m.offset<0||!outbound.files[m.index])return;
   const part=await api('transfer/send',{token:m.token,index:m.index,offset:m.offset});
   if(active(id))send(ch,{...m,op:'data',chunk:part.chunk});return
  }
  if(id!==social.party||!state.settings.follow)return;
  if(m.op==='offer'&&typeof m.token==='string'&&!current&&['idle','error'].includes(state.job.phase)){
   const c=current={leader:id,ch,remote:m.token,files:m.files,offset:0,done:0};
   notice('Conferindo os pacotes adicionais de '+m.world.name,'Party');
   const result=await api('transfer/receive',{world:m.world,leader:id,files:m.files});
   if(current!==c)return;
   Object.assign(c,result);c.total=c.pending.reduce((sum,i)=>sum+c.files[i].size,0);
   const start=async()=>{
    if(current!==c||social.party!==id)return;
    transferJob={phase:'install',pack:c.item.id,text:'Pacotes adicionais',percent:0};
    openView('survival');await loadWorlds();
    worlds=[c.item,...worlds.filter(w=>w.id!==c.item.id)];renderWorlds(c.item.id);
    await next(c)
   };
   const mods=c.pending.filter(i=>c.files[i].path.startsWith('mods/'));
   if(mods.length){
    dialog('<h2>Mods da party</h2><p>Estes arquivos executam código no jogo. Aceite apenas se confiar no líder e nos mods.</p><div class="modList"></div><button id="trustPack" class="primary">Baixar e jogar</button> <button id="skipPack">Recusar</button>');
    document.querySelector('.modList').textContent=mods.map(i=>c.files[i].path.slice(5)).join('\n');
    const reject=()=>cancel();
    $('dialog').addEventListener('close',reject,{once:true});
    $('skipPack').onclick=close;
    $('trustPack').onclick=action(async()=>{$('dialog').removeEventListener('close',reject);close();try{await start()}catch(e){cancel(e.message)}});
   }else await start()
  }else if(m.op==='data'&&current?.ch===ch&&current.remote===m.token&&m.index===current.pending[0]&&m.offset===current.offset){
   const c=current;
   await api('transfer/chunk',{token:c.token,chunk:m.chunk,index:m.index,offset:m.offset});
   const n=atob(m.chunk).length;c.offset+=n;c.done+=n;
   if(c.offset===c.files[m.index].size){c.pending.shift();c.offset=0}
   await next(c)
  }
 }
 function attach(id,ch){
  if(ch.label!=='egc-party-v1')return;
  let raw='',chain=Promise.resolve();
  ch.onopen=()=>{sockets.set(id,ch);if(social?.id===social?.party&&active(id)&&outbound&&Date.now()-outbound.stamp<45000&&state.job.pack===outbound.world.id)send(ch,outbound)};
  ch.onclose=()=>{if(sockets.get(id)===ch)sockets.delete(id);if(current?.ch===ch)cancel('Transferência interrompida.')};
  ch.onmessage=e=>{
   if(typeof e.data!=='string'||raw.length+e.data.length>350000){ch.close();return}
   raw+=e.data.slice(1);
   if(e.data[0]==='!'){
    const msg=raw;raw='';
    chain=chain.then(()=>receive(id,ch,JSON.parse(msg))).catch(err=>{if(current?.ch===ch)cancel(err.message);else fail(err)})
   }
  }
 }
 return {attach,offer,cancel}
})();