'use strict';
let worlds=[],versionRequest=0,launchingWorld=false,transferJob=null;
function options(select,rows){select.replaceChildren(...rows.map(([v,t])=>new Option(t,v)))}
function selectedWorld(){return worlds.find(w=>w.id===$('worldList').value)}
function survivalJob(){
 const j=transferJob||state?.job||{},busy=['install','starting','playing','updating','restart'].includes(j.phase)||launchingWorld;
 for(const el of document.querySelectorAll('.worldPlay')){
  const own=j.pack===el.dataset.id,running=own&&j.phase==='playing',loading=own&&['install','starting'].includes(j.phase);
  el.classList.toggle('loading',loading);el.classList.toggle('running',running);
  el.disabled=!!(busy&&!own||own&&(j.canceling||j.stopping));
  el.title=running?'Encerrar jogo':loading?'Cancelar':'Jogar';
  el.setAttribute('aria-label',el.title+' · '+el.dataset.name);
  el.closest('article').querySelector('.pencil').disabled=!!(busy&&own);
  if(loading){
   el.style.setProperty('--done',(j.percent??0)+'%');
   el.querySelector('small').textContent=(j.percent==null?'':Math.round(j.percent)+'% · ')+(j.text||'Preparando');
   el.classList.toggle('pending',j.percent==null)
  }
 }
 if(j.phase==='error'&&j.pack?.startsWith('survival-'))$('survivalInfo').textContent=j.text
}
async function versions(){
 const rust=$('executor').value==='horizon',ticket=++versionRequest;
 $('loader').disabled=rust;if(rust)$('loader').value='vanilla';
 const loader=$('loader').value.toLowerCase(),select=$('mcVersion');
 options(select,[]);$('createWorld').disabled=true;
 $('survivalInfo').textContent='Consultando versões compatíveis…';
 try{
  const list=rust?await api('horizon-list'):await api('survival-versions',{loader});
  if(ticket!==versionRequest)return;
  options(select,rust?[['','26.3 · Integrado'],...list.map(t=>[t,t])]:list.map(t=>[t,t]));
  $('survivalInfo').textContent=rust?'Horizon em Rust · Outras compilações disponíveis são baixadas na primeira execução.':'Escolha a configuração e clique em Criar. Para jogar, passe o mouse sobre a capa.';
  $('createWorld').disabled=!select.options.length
 }catch(e){if(ticket===versionRequest)$('survivalInfo').textContent='Catálogo indisponível. '+e.message}
}
function markWorld(id){
 $('worldList').value=id;$('worldFolder').disabled=!selectedWorld();
 for(const card of $('worldCards').children)card.classList.toggle('selected',card.dataset.world===id);
 if(id)localStorage.setItem('egcWorld',id)
}
function renderWorlds(prefer){
 options($('worldList'),worlds.map(w=>[w.id,w.name]));
 const cards=$('worldCards');cards.replaceChildren();
 for(const w of worlds){
  const card=document.createElement('article');card.className='worldCard';card.dataset.world=w.id;
  const engine=w.executor==='horizon'?'Horizon '+(w.rustBuild||'Rust'):w.loader==='neoforge'?'NeoForge':w.loader[0].toUpperCase()+w.loader.slice(1);
  card.innerHTML='<button class="worldPlay"><span class="worldCover"></span><i></i><small></small></button><strong></strong><small></small><button class="pencil" title="Editar instância"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/></svg></button>';
  const playButton=card.firstChild;
  playButton.dataset.id=w.id;playButton.dataset.name=w.name;
  playButton.firstChild.style.backgroundImage='url("'+(w.icon||['survival-scene.png','meadow.jpg','forest.jpg'][cards.children.length%3])+'")';
  card.children[1].textContent=w.name;card.children[2].textContent=w.minecraft+' · '+engine;
  card.lastChild.setAttribute('aria-label','Editar '+w.name);
  card.lastChild.onclick=action(()=>{markWorld(w.id);return editWorld(w)});
  card.onclick=()=>markWorld(w.id);
  playButton.onclick=action(()=>launchWorld(w));
  cards.append(card)
 }
 if(!worlds.length)cards.textContent='Crie sua primeira instância para começar.';
 $('worldFilter').oninput=()=>{for(const tile of cards.children)tile.hidden=!tile.textContent.toLowerCase().includes($('worldFilter').value.trim().toLowerCase())};
 $('worldFilter').oninput();markWorld(worlds.some(w=>w.id===prefer)?prefer:worlds[0]?.id||'');survivalJob()
}
async function loadWorlds(prefer=localStorage.getItem('egcWorld')){
 worlds=await api('survival-list');renderWorlds(prefer);
 if(!$('mcVersion').options.length)versions()
}
$('executor').onchange=$('loader').onchange=versions;
$('worldFolder').onclick=action(()=>api('survival-folder',{id:selectedWorld().id}));
async function editWorld(w){
 const executor=w?.executor||$('executor').value,loader=w?.loader||$('loader').value.toLowerCase(),version=w?.minecraft||(executor==='horizon'?'26.3':$('mcVersion').value);
 const rustBuild=w?.rustBuild||(executor==='horizon'?$('mcVersion').value:'');
 let icon=w?.icon||'';
 dialog('<h2>'+(w?'Editar instância':'Criar instância')+'</h2><form id="nameWorld"><label class="coverPick"><span>Escolher capa PNG</span><input type="file" accept="image/png" hidden id="newCover"></label><label>Nome<input required maxlength="64" id="newWorldName"></label><label id="loaderLabel">Versão do carregador<select id="loaderBuild"></select></label><p id="worldError" role="status"></p><div class="worldBtns"><button type="submit" class="primary">'+(w?'Salvar':'Criar')+'</button>'+(w?'<button type="button" id="eraseWorld">Excluir</button>':'')+'</div></form>');
 const form=$('nameWorld'),submit=form.querySelector('.primary'),cover=form.querySelector('.coverPick'),error=$('worldError'),select=$('loaderBuild');
 function paint(){cover.style.backgroundImage=icon?'url("'+icon+'")':''}
 $('newWorldName').value=w?.name||'Sobrevivência '+(rustBuild||version);paint();
 $('newCover').onchange=action(async e=>{
  const file=e.target.files[0];if(!file)return;
  if(file.type!=='image/png'||file.size>8388608)throw Error('Escolha um PNG de até 8 MB.');
  const img=await createImageBitmap(file),c=document.createElement('canvas');
  try{for(const width of [352,256,192,144]){
   c.width=width;c.height=width*9/16;
   const k=Math.max(width/img.width,c.height/img.height);
   c.getContext('2d').drawImage(img,(width-img.width*k)/2,(c.height-img.height*k)/2,img.width*k,img.height*k);
   const data=c.toDataURL('image/png');if(data.length<124000){icon=data;paint();break}
  }}finally{img.close()}
 });
 if(w)$('eraseWorld').onclick=()=>confirmEGC('Excluir '+w.name+'?','A instância sai da lista. Os arquivos e mundos ficam preservados no disco.',async()=>{await api('survival-delete',{id:w.id});close();await loadWorlds()});
 form.onsubmit=async e=>{
  e.preventDefault();submit.disabled=true;
  try{
   const out=await api(w?'survival-edit':'survival-create',{id:w?.id,name:$('newWorldName').value.trim(),loaderVersion:select.value,loader,version,executor,rustBuild,icon});
   close();$('worldFilter').value='';await loadWorlds(out.id);
   if(!w)sculkSignal(out.id)
  }catch(err){error.textContent=err.message}finally{submit.disabled=false}
 };
 $('loaderLabel').hidden=loader==='vanilla';
 if(loader!=='vanilla'){
  submit.disabled=true;
  if(w)options(select,[[w.loaderVersion,w.loaderVersion]]);
  try{
   const list=await api('loader-list',{loader,version});
   options(select,[...new Set([...(w?[w.loaderVersion]:[]),...list])].map(v=>[v,v]));
   submit.disabled=!select.options.length
  }catch(e){error.textContent=e.message;submit.disabled=!w}
 }
}
$('createWorld').onclick=action(()=>editWorld(null));
async function launchWorld(w,following=false){
 if(launchingWorld)return;
 if(transferJob){if(transferJob.pack===w.id)partyFiles.cancel();return}
 if(state.job.phase==='playing'){confirmEGC('Encerrar Minecraft?','Salve seu mundo antes de encerrar.',async()=>{await api('stop-game');close()});return}
 if(['starting','install'].includes(state.job.phase)){cancelWarden();await api('cancel-game');return}
 if(!state.settings.profile||w.executor==='horizon'&&state.settings.profile.mode!=='microsoft'){await account();return}
 launchingWorld=true;markWorld(w.id);
 try{
  state.job=await api('play',{id:w.id});window.egcShuffle?.();drawJob();
  wardenRun(w.id);
  if(!following&&social?.party&&social.party===social.id)partyFiles.offer(w.id).catch(fail)
 }finally{launchingWorld=false;survivalJob()}
}
async function journey(){
 const stats=await api('journey'),seconds=stats.seconds||0,sessions=stats.sessions||0,count=stats.instances?.length||0;
 $('journeyName').textContent=state.socialName||state.settings.profile?.name||'Jogador';
 $('journeyStats').innerHTML='<article><b>'+Math.floor(seconds/3600)+' h '+Math.floor(seconds%3600/60)+' min</b><small>Tempo em jogo</small></article><article><b>'+sessions+'</b><small>Sessões concluídas</small></article><article><b>'+count+'</b><small>Instâncias jogadas</small></article>';
 $('milestones').innerHTML=[['Primeiros passos','Conclua uma sessão',sessions,1],['Explorador','Jogue em três instâncias',count,3],['Um dia de aventura','Acumule uma hora de jogo',Math.floor(seconds/60),60]].map(([name,desc,value,max])=>'<article class="achievement '+(value>=max?'unlocked':'')+'"><i>'+icon(value>=max?'check':'cube')+'</i><div><strong>'+name+'</strong><small>'+desc+'</small><progress max="'+max+'" value="'+Math.min(value,max)+'"></progress></div><b>'+Math.min(value,max)+' / '+max+'</b></article>').join('')
}
window.egcViewChanged=name=>{if(name==='survival')loadWorlds().catch(fail);if(name==='journey')journey().catch(fail)};
setInterval(()=>{if(view==='survival'&&!document.hidden)survivalJob()},700);

(() => {
 const root=document.documentElement,regular=['frog','zombie','chicken','wolf','sheep'];
 let manifest,model=localStorage.getItem('egcLastCursor'),active='',index=0,timer,hover;
 const choose=(values,last)=>{const pool=values.filter(v=>v!==last);return pool[Math.floor(Math.random()*pool.length)]};
 function update(){
  clearTimeout(timer);if(!manifest||document.hidden)return;
  const role=hover?.closest('button:disabled,[aria-disabled="true"]')?'blocked':state&&['install','starting','updating'].includes(state.job.phase)?'busy':model;
  if(role!==active){active=role;index=0}
  const frames=manifest[role],frame=frames[index],url='cursors/'+role+'-'+index+'.png';
  root.style.setProperty('--egc-pointer','url("'+url+'") '+frame[0]+' '+frame[1]+', auto');
  if(frames.length>1&&!matchMedia('(prefers-reduced-motion: reduce)').matches){index=(index+1)%frames.length;timer=setTimeout(update,Math.max(40,frame[2]))}
 }
 document.addEventListener('pointerover',e=>{hover=e.target;update()});
 function shuffle(){model=choose(regular,model);localStorage.setItem('egcLastCursor',model);update()}
 let lastPhase='';window.egcCursorJob=phase=>{if(lastPhase!==phase){lastPhase=phase;update()}};window.egcShuffle=shuffle;shuffle();fetch('cursors/frames.json').then(r=>r.json()).then(v=>{manifest=v;update()}).catch(()=>{});
 let lastRestore=-Infinity;
 window.egcRestored=()=>{const now=performance.now();if(now-lastRestore>400){lastRestore=now;shuffle()}};
 document.addEventListener('visibilitychange',()=>document.hidden?clearTimeout(timer):window.egcRestored());
})();
