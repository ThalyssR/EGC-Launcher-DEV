'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(label,act,id='')=>'<button class="secondary" data-act="'+esc(act)+'" data-target="'+esc(id)+'">'+esc(label)+'</button>';
async function api(path,data={}){const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const value=await r.json();if(!r.ok)throw Error(value.error||'Falha ao falar com o launcher.');return value}
let lastCompletedJob=null;let state,packs=[],selected=localStorage.getItem('selectedPack'),social=null,profileKey='',socialMarkup='',ticking=false,lastCatalog=0,lastPing=0,lastJob='',currentRamPack='',view='home',ready=false,firstRun=true,awaitingMS=false,lastOverlay='',restartStarted=false;
const sessionId=crypto.randomUUID();
const historyLog=[],seenUpdates=new Map();
const onlineTracker=new EGCOnlineTracker();let socialSyncBusy=false,socialEpoch=0;
function friendOnline(f){
 if(state?.settings.notifications===false)return;
 const t=document.createElement("div");t.className="friendToast";t.setAttribute("role","status");
 t.innerHTML='<div class="friendToastAvatar"><canvas width="32" height="32"></canvas><i></i></div><div><b>'+esc(f.name)+'</b><small>'+(language==='en'?'Is now online':'Ficou online')+'</small></div><button aria-label="Fechar" title="Fechar">×</button>';
 const face=t.querySelector("canvas");faceCanvas(face,defaultSkin);
 const previousFace=[...document.querySelectorAll("[data-friend-face]")].find(el=>el.dataset.friendFace===f.id);if(previousFace)face.getContext("2d").drawImage(previousFace,0,0,32,32);
 t.querySelector("button").onclick=()=>t.remove();
 const host=$("toasts");while(host.querySelectorAll(".friendToast").length>=3)host.querySelector(".friendToast").remove();host.append(t);
 setTimeout(()=>t.remove(),3000);
}
function dialog(html){$('dialogBody').innerHTML=html;translateUI($('dialogBody'));if(!$('dialog').open)$('dialog').showModal()}
function close(){$('dialog').close()}
function confirmEGC(title,message,onAccept,onCancel=close){
 dialog('<h2>'+esc(title)+'</h2><p>'+esc(message)+'</p><button class="danger" id="confirmYes">Confirmar</button><button class="secondary" id="confirmNo">Cancelar</button>');
 $('confirmYes').onclick=action(onAccept);$('confirmNo').onclick=action(onCancel);
}
function notice(message,title='EGC Launcher',important=false){
 if(!important){$('actionStatus').textContent=message;clearTimeout(notice.timer);notice.timer=setTimeout(()=>$('actionStatus').textContent='',3500);return}
 const t=document.createElement('div');t.className='toast';t.innerHTML='<img src="cat.svg" alt=""><div><b>'+esc(title)+'</b><p>'+esc(message)+'</p></div>'; (document.querySelector('dialog[open]')||$('toasts')).append(t);setTimeout(()=>t.remove(),5000);

}
function fail(e){notice(e.message||String(e),'Não foi possível concluir',true)}
function action(fn){return (...args)=>Promise.resolve().then(()=>fn(...args)).catch(fail)}
function openView(name){if(name!==view)egcAvatar.clearArrow();view=name;document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==name);document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));$('crumb').textContent=({journey:'Perfil e conquistas',survival:'Sobrevivência',home:tr('Início'),settings:tr('Configurações'),instance:tr('Instâncias')})[name];window.egcViewChanged?.(name);if(name==='settings')devices().catch(fail);const v=$('heroVideo');if(v){if(name==='instance'&&v.src&&!v.hidden)v.play().catch(()=>{});else v.pause()}window.scrollTo(0,0);egcAvatar.wake()}
const current=()=>packs.find(p=>p.id===selected);
const voice=new PartyVoice(api,msg=>notice(msg,'Party'));
function voiceButton(id,key,label,off){const el=$(id);el.querySelector('i').innerHTML=icon(key);el.title=label;el.setAttribute('aria-label',label);el.setAttribute('aria-pressed',String(!off));el.classList.toggle('off',off)}
voice.changed=()=>{voiceButton('mic',voice.source?'mic':'micOff',voice.source?'Mutar microfone':'Ligar microfone',!voice.source);voiceButton('sound',voice.hearing?'headphones':'headphonesOff',voice.hearing?'Silenciar áudio':'Ligar áudio',!voice.hearing);$('voiceStatus').textContent=voice.source?(voice.hearing?'Microfone ligado':'Áudio silenciado'):'Microfone desligado'};
function setSocialOpen(open){if(open&&state?.socialSaved&&!state.settings.onboarded&&!$('dialog').open)welcome();$('socialPanel').hidden=!open;document.body.classList.toggle('socialCollapsed',!open);$('socialToggle').setAttribute('aria-expanded',String(open))}
$('socialToggle').onclick=()=>setSocialOpen($('socialPanel').hidden);$('socialClose').onclick=()=>setSocialOpen(false);setSocialOpen(false);
function socialConnection(connected,message){$('socialConnection').textContent=message;$('socialConnection').classList.toggle('connected',connected);$('copyFriend').disabled=!connected;$('friendTarget').disabled=!connected;$('addFriend').disabled=!connected;}
function resetSocial(){$('requestsCount').textContent='';$('requestList').replaceChildren();delete $('requestList').dataset.mark;socialEpoch++;onlineTracker.reset();social=null;socialMarkup='';$('friendCode').textContent='Conecte sua conta';$('copyFriend').removeAttribute('data-act');$('copyFriend').removeAttribute('data-target');$('friends').innerHTML='<p class="socialEmpty">Seus amigos aparecerão aqui.</p>';$('party').innerHTML='<p class="socialEmpty">Entre na sua conta para criar uma party.</p>';$('friendCount').textContent='0 online';$('partyCount').textContent='—';$('partyControls').hidden=true;socialConnection(false,'Conta não conectada');}
$('socialLogin').onclick=()=>communityDialog();
function communityDialog(){openView('settings');selectPane('privacyPane')}

function drawProfile(){
 const p=state.settings.profile, shared=social&&state.socialId===social.id?social.skin:'',key=JSON.stringify([state.socialId,p,state.settings.launcherSkin,shared,state.skinSlim,state.skinMode]);
 if(profileKey===key)return;
 profileKey=key;
 $('socialName').textContent=$('settingsNick').textContent=state.socialName||'Conta EGC';$('socialLogin').hidden=true;
 $('nickname').textContent=p?.name||'Minecraft';$('accountType').textContent=p?(p.mode==='guest'?'Visitante':'Microsoft'):'Escolha sua conta de jogo';
 $('account').textContent=p?'Gerenciar conta':'Escolher conta';
 window.egcCurrentSlim=!!state.skinSlim;
 const skin=state.settings.launcherSkin||(state.skinMode==='microsoft'?p?.skin:state.skinMode==='egc'||state.skinMode==='friends'?'':shared||p?.skin)||'';
 texture(p?.name||state.socialName,skin).then(img=>{if(profileKey===key){faceCanvas($('socialFace'),img);drawPlayer($('avatar'),img)}});
}
function ram(){const p=current();return p?Math.min(state.memory?.max||0,Math.max(2,state.settings.ram[p.id]||p.ram)):0}
function drawPacks(){
 if(!current())selected=packs[0]?.id;
 if(window.communityRenderPacks)communityRenderPacks();
 const p=current();$('empty').hidden=!!p;$('library').hidden=!p;if(!p)return;
 $('description').textContent=p.description;communityRenderInstance(p);drawJob();
}
async function refreshCatalog(){lastCatalog=Date.now();const list=await api('catalog');if(!Array.isArray(list))throw Error("Resposta inválida do catálogo.");for(const p of list){const prev=seenUpdates.get(p.id)||localStorage.getItem('release:'+p.id);if(prev&&prev!==p.release)notice(p.name+' · edição '+p.release,'Atualização de modpack disponível');seenUpdates.set(p.id,p.release);localStorage.setItem('release:'+p.id,p.release)}packs=list;drawPacks();if(window.communityRefresh)window.communityRefresh();lastCatalog=Date.now()}
function drawJob(){
 window.egcCursorJob?.(state.job.phase);
 const j=state.job,p=current(),busy=['install','starting','playing','updating','restart'].includes(j.phase),cancelable=['install','starting'].includes(j.phase)&&!j.canceling,stoppable=j.phase==='playing'&&j.pack===p?.id&&!j.stopping;
 $('play').disabled=!cancelable&&!stoppable&&(!p||!!p.maintenance||p.serverStatus==='maintenance'||busy);$('repairPack').disabled=busy||!p||!p.installed||p.maintenance||p.serverStatus==='maintenance';$('play').classList.toggle('cancelGame',cancelable||stoppable);
 const oldLabel=$('play').querySelector('span').textContent; $('play').querySelector('span').textContent=tr(j.stopping?'Encerrando…':j.canceling?'Cancelando…':cancelable?'Cancelar':p?.maintenance||p?.serverStatus==='maintenance'?'Em manutenção':j.phase==='playing'?(stoppable?'Parar':'Em jogo'):p?.needsUpdate?'Atualizar instância':p?.installed?'Jogar':'Baixar instância');
 if(cancelable && oldLabel!==$('play').querySelector('span').textContent)egcAvatar.clearArrow(true);
 $('progressBox').hidden=!['install','starting','playing','error'].includes(j.phase);$('progressBox').classList.toggle('downloading',['install','starting'].includes(j.phase));$('progressBox').classList.toggle('failed',j.phase==='error');$('progressText').textContent=tr(j.text);$('progressValue').textContent=j.phase==='error'||j.percent==null?'':Math.round(j.percent)+'%';if(j.percent==null)$('bar').removeAttribute('value');else $('bar').value=j.percent;
 if(lastJob!==j.phase||(j.installed&&j.pack&&lastCompletedJob!==j.pack)){if(j.phase==='install'){lastCompletedJob=null;notice(j.repair?'Verificando e restaurando arquivos.':tr('Preparando os arquivos da instância.'),j.repair?'Reparo iniciado':tr('Instalação iniciada'));}if(j.phase==='starting'&&lastJob!== 'starting')notice('Preparando Minecraft…','Jogo iniciando');if(j.phase==='idle'&&j.installed){lastCompletedJob=j.pack;egcAvatar.reloadItems?.();const installed=packs.find(x=>x.id===j.pack);if(installed){installed.installed=true;installed.needsUpdate=false}lastCatalog=0;notice(j.repair?'Instância reparada.':tr('Instância instalada.'),j.repair?'Reparo concluído':tr('Download concluído'));lastJob=j.phase;drawPacks();return}if(j.phase==='playing')window.egcShuffle?.();if(j.phase==='playing')notice('Minecraft em execução.','Jogo iniciado');if(j.phase==='error')fail(Error(j.text));lastJob=j.phase}
 if(j.phase==='updating'||j.phase==='restart'){$('splash').hidden=false;$('splashText').textContent=j.text;$('splashBar').max=100;if(j.percent==null)$('splashBar').removeAttribute('value');else $('splashBar').value=j.percent;if(j.phase==='restart'&&!restartStarted){restartStarted=true;setTimeout(()=>{$('splashText').textContent='Reabrindo o EGC Launcher. Feche esta janela quando a nova aparecer.'},5000)}}else if(ready)$('splash').hidden=true;
}
async function refreshAccount(){state=await api('state');await voice.sync({id:'',members:[],party:null},[]);social=null;sessionStorage.removeItem('cursor');drawProfile();tick()}
async function account(){
 const accounts=(await api('accounts')).filter(p=>state.channel==='dev'||p.mode==='microsoft');
 function show(page=0){
 const dev=state.channel==='dev';
 dialog('<h2>Conta Minecraft</h2><div class="savedAccounts">'+accounts.slice(page*3,page*3+3).map(p=>'<div class="savedAccount"><b>'+esc(p.name)+'</b><button class="secondary" data-select="'+esc(p.id)+'" '+(p.busy?'disabled':'')+'>Usar</button><button class="iconbutton" data-delete="'+esc(p.id)+'" aria-label="Remover conta">×</button></div>').join('')+'</div>'+pagerHtml(page,accounts.length,3,'accounts')+(dev?'<button class="primary" id="guestLogin">Jogar como visitante</button>':'')+'<button class="'+(dev?'secondary':'primary')+'" id="msLogin">Entrar com Microsoft</button>');
 bindPager('accounts',show);
 $('dialogBody').querySelectorAll('[data-select]').forEach(b=>b.onclick=action(async()=>{await api('account/select',{id:b.dataset.select});await refreshAccount();close()}));
 $('dialogBody').querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>confirmEGC('Remover conta Minecraft?','Este perfil será removido deste dispositivo.',async()=>{await api('account/delete',{id:b.dataset.delete});await refreshAccount();await account()},account));
 if(dev)$('guestLogin').onclick=action(async()=>{await api('guest');await refreshAccount();close()});
 $('msLogin').onclick=action(async()=>{await api('microsoft');awaitingMS=true;msPrevious=state.oauthRevision;notice('Conclua o login no navegador.')});
 }
 show();
}
let msPrevious='';
async function saveAudio(){await api('audio',Object.fromEntries(['inputDevice','outputDevice','inputLabel','outputLabel'].map(k=>[k,voice.prefs[k]||''])))}
async function chooseAudio(key,select){const labelKey=key==='inputDevice'?'inputLabel':'outputLabel';const label=select.value?(select.selectedOptions[0]?.dataset.label||(select.value===voice.prefs[key]?voice.prefs[labelKey]:'')||''):'';await voice.configure(key,select.value);voice.prefs[labelKey]=label;voice.save();await saveAudio()}
function welcome(){
 dialog('<h2>Dispositivos de áudio</h2><div class="welcomeBody"><label>Microfone<select id="welcomeMic"></select></label><label>Saída de áudio<select id="welcomeOut"></select></label><button class="secondary" id="welcomeScan">Detectar dispositivos</button><small id="welcomeStatus" role="status"></small><button class="primary" id="welcomeNext">Confirmar</button></div>');
 $('dialog').classList.add('welcomeDialog');
 $('dialog').addEventListener('close',()=>{$('dialog').classList.remove('welcomeDialog');api('settings',{onboarded:true}).then(s=>state.settings=s).catch(fail)},{once:true});
 $('welcomeScan').onclick=action(scanWithConsent);
 $('welcomeNext').onclick=action(async()=>{await chooseAudio('inputDevice',$('welcomeMic'));await chooseAudio('outputDevice',$('welcomeOut'));state.settings=await api('settings',{onboarded:true});close();settings()});
 devices().catch(fail);
}
async function play(id,following=false){
 const p=packs.find(x=>x.id===id);if(!p||p.maintenance||p.serverStatus==='maintenance')throw Error(tr('Instância indisponível.'));
 if(!state.settings.profile){await account();return}
 if(!p.installed||p.needsUpdate){lastCompletedJob=null;state.job=await api('download-pack',{id});drawJob();return}
 if(!state.settings.profile){notice('Escolha uma conta em Gerenciar conta.');return}
 state.job=await api('play',{id,partyLaunch:!following&&!!social?.party&&social.party===social.id});drawJob();
}
async function ramDialog(){const p=current();if(!p)return;const mem=await api('memory');state.memory=mem;currentRamPack=p.id;
 if(mem.max<2){notice('Não foi possível detectar pelo menos 2 GB de RAM.');return}
 dialog('<h2>Memória da instância</h2><p>'+esc(p.name)+' · Recomendado: '+p.ram+' GB.</p><p>RAM instalada: <b>'+mem.total+' GB</b> · livre agora: <b>'+mem.available+' GB</b></p><label>Memória alocada <output id="ramOut"></output><input id="ramSlider" type="range" min="2" max="'+mem.max+'" step="1" value="'+ram()+'"></label><div class="ramEnds"><span>2 GB</span><span>'+mem.max+' GB</span></div><label>Valor personalizado (GB)<input id="ramNumber" type="number" min="2" max="'+mem.max+'" step="1" value="'+ram()+'" required></label><p id="ramWarning" role="status"></p><button class="primary" id="saveRam">Salvar memória</button><button class="secondary" id="resetRam">Usar recomendação do modpack</button>');
 const slider=$('ramSlider'),number=$('ramNumber');function display(n){$('ramOut').value=n+' GB';$('ramWarning').textContent=n>Math.max(0,mem.available-2)||n>mem.max-2?'Você escolheu '+n+' GB. Há '+mem.available.toLocaleString('pt-BR')+' GB livres agora. Reserve pelo menos 2 GB para o Windows e outros programas.':''}display(Number(number.value));
 slider.oninput=()=>{number.value=slider.value;display(Number(slider.value))};number.oninput=()=>{if(number.checkValidity()){slider.value=number.value;display(Number(number.value))}};
 async function set(n){state.settings=await api('settings',{id:currentRamPack,ram:n});drawPacks();close()}
 $('saveRam').onclick=action(()=>{if(!number.checkValidity()){$('ramWarning').textContent='Digite um número inteiro de 2 a '+mem.max+' GB.';return;}return set(Number(number.value))});$('resetRam').onclick=action(()=>set(0))
}
function miniButton(label,act,id='',extra=''){return '<button class="miniAction '+extra+'" data-act="'+esc(act)+'" data-target="'+esc(id)+'">'+esc(label)+'</button>'}
function renderSocial(){
 if(!social)return;const s=social,leader=s.party===s.id;
 $('socialName').textContent=s.name||state.settings.profile?.name||'Conta EGC';$('friendCode').textContent='ID: '+s.id;$('copyFriend').dataset.act='copy';$('copyFriend').dataset.target=s.id;socialConnection(true,'Conectado ao hub'+(state.local?' local':''));
 $('friendCount').textContent=s.friends.filter(f=>f.accepted&&s.now-f.seen<35).length+' online';$('partyCount').textContent=s.party?s.members.length+'/8':'Sem party';
 refreshSocialViews(s);
 const key=JSON.stringify([s.id,s.party,s.privacy,s.members,s.invites]);if(socialMarkup===key)return;socialMarkup=key;
 $('party').innerHTML=[].map(i=>'<div class="inviteRow"><b>Convite de '+esc(i.name)+'</b>'+btn('Entrar','join',i.id)+btn('Recusar','decline',i.id)+'</div>').join('')+(s.party?[...s.members].sort((a,b)=>Number(b.id===s.party)-Number(a.id===s.party)||a.name.localeCompare(b.name)).map(m=>'<div class="partyMember" data-member="'+esc(m.id)+'"><canvas class="face" width="32" height="32" data-face="'+esc(m.id)+'"></canvas><div class="memberIdentity"><div class="memberName"><b>'+esc(m.name)+(m.id===s.id?' (você)':'')+'</b>'+(m.id===s.party?'<span class="leaderMark">Líder</span>':'')+'</div><small data-speaking="'+esc(m.id)+'">'+(m.id===s.id?'Você':'Na party')+'</small></div>'+(m.id!==s.id?'<div class="memberVolume"><i class="icon">'+icon('volume')+'</i><input type="range" aria-label="Volume de '+esc(m.name)+'" data-vol="'+esc(m.id)+'" min="0" max="200" value="'+(voice.volumes[m.id]??100)+'"><output data-vol-label="'+esc(m.id)+'">'+(voice.volumes[m.id]??100)+'%</output></div>':'')+'</div>').join('')+(leader?btn('Convidar para mundo LAN','world'):''):'<p class="socialEmpty">Crie uma party para jogar e conversar com seus amigos.</p><button class="primary" data-act="create">Criar party</button>');
 for(const [items,attr] of [[s.members,'data-face'],[[],'data-friend-face']])for(const m of items){const el=document.querySelector('['+attr+'="'+m.id+'"]');if(!el)continue;faceCanvas(el,defaultSkin);texture(m.name,m.skin||'').then(img=>{if(el.isConnected)faceCanvas(el,img)})}
 $('partyControls').hidden=!s.party;$('inviteFriends').disabled=!leader;pageParty();voice.changed();
}
async function readSocial(){
 if(socialSyncBusy)return;socialSyncBusy=true;const epoch=socialEpoch;try{
 if(!state.socialSaved){if(social){resetSocial();await voice.sync({id:'',members:[],party:null},[])}socialConnection(false,'Entre com seu nick EGC e PIN');return;}
 const cursorKey='cursor:'+state.socialId;let cursor=Number(sessionStorage.getItem(cursorKey)||0);
 let data;try{data=await fetchRoster(cursor)}catch(e){if(epoch!==socialEpoch)return;if(social){resetSocial();await voice.sync({id:'',members:[],party:null},[])}socialConnection(false,e.message.includes('Sessão EGC')?'Sessão expirada. Entre com seu PIN.':'Hub EGC: '+String(e.message||'indisponível').slice(0,180));return}if(epoch!==socialEpoch)return;for(const f of onlineTracker.update(data))friendOnline(f);social=data;renderSocial();await voice.sync(data,[...(state.ice||[]),...(data.turn||[])]);if(epoch!==socialEpoch)return;voice.changed();
 for(const evt of data.events){try{const d=JSON.parse(evt.doc);if(evt.kind==='world'&&evt.sender===data.party)worldInvite(d);if(evt.kind==='signal')await voice.handle(evt.sender,d);if(evt.kind==='play'&&evt.sender===data.party&&state.settings.follow){if(state.job.phase==='playing'&&state.job.pack===d.id)continue;await play(d.id,true);notice('Acompanhando o líder da party.','Party')}}catch(e){fail(e)}finally{cursor=evt.id;sessionStorage.setItem(cursorKey,String(cursor))}}
 }finally{socialSyncBusy=false}
}
function settings(){document.querySelectorAll('[data-pref]').forEach(i=>i.checked=state.settings[i.dataset.pref]);for(const [k,v] of Object.entries({sensitivity:100,gain:100,noise:true})){if(k==='noise')$(k).checked=voice.prefs[k]??v;else $(k).value=voice.prefs[k]??v}$('gainOut').value=$('gain').value+'%';$('sensitivityOut').value=$('sensitivity').value+'%'}
let audioScan=null, permissionAttempted=false, audioRescan=false;
function audioStatus(message){for(const id of ['audioStatus','welcomeStatus'])if($(id))$(id).textContent=message}
function audioOptions(select,items,choice){
 if(!select)return;select.replaceChildren();const add=(value,label,nativeLabel='')=>{const o=document.createElement('option');o.value=value;o.textContent=label;o.dataset.label=nativeLabel;select.append(o)};
 const def=items.find(d=>d.deviceId==='default');add('',def?.label?'Padrão do sistema — '+def.label.replace(/^Default - |^Padrão - /i,''):'Padrão do sistema');
 const actual=items.filter(d=>d.deviceId&&!['default','communications'].includes(d.deviceId));actual.forEach((d,i)=>add(d.deviceId,d.label||'Dispositivo '+(i+1),d.label||''));
 if(choice&&!actual.some(d=>d.deviceId===choice))add(choice,'Dispositivo salvo (indisponível)');select.value=choice||'';
}
async function devices({requestPermission=false,force=false}={}){
 if(audioScan){if(force||requestPermission){await audioScan;return devices({requestPermission,force})}audioRescan=true;return audioScan}
 audioScan=(async()=>{const media=navigator.mediaDevices;if(!media?.enumerateDevices){audioStatus('A janela não disponibiliza acesso aos dispositivos. Verifique o WebView2.');return}
 const buttons=['scanAudio','welcomeScan'].map($).filter(Boolean);buttons.forEach(b=>b.disabled=true);
 let stream,problem='';try{
  let items=await media.enumerateDevices();const named=items.some(d=>d.kind==='audioinput'&&d.label)&&items.some(d=>d.kind==='audiooutput'&&d.label);
  if(requestPermission&&!voice.input&&(force||(!permissionAttempted&&!named))){permissionAttempted=true;audioStatus('Detectando dispositivos. Autorize o microfone se o Windows solicitar.');try{stream=await media.getUserMedia({audio:true,video:false});items=await media.enumerateDevices()}catch(e){problem=e.name==='NotAllowedError'?'Acesso ao microfone negado. Libere nas configurações de privacidade do Windows e tente novamente.':e.name==='NotFoundError'?'Nenhum microfone encontrado. Conecte o headset e tente novamente.':'Não foi possível acessar o microfone. Confira se está conectado e disponível.'}}
  // Enumerar enquanto a permissão de captura está ativa; nunca conectar o stream de teste à party.
  for(const [key,type,welcomeId] of [['inputDevice','audioinput','welcomeMic'],['outputDevice','audiooutput','welcomeOut']]){
   const list=items.filter(d=>d.kind===type),labelKey=key==='inputDevice'?'inputLabel':'outputLabel';let selected=voice.prefs[key]||'';
   if(selected&&!voice.input&&!list.some(d=>d.deviceId===selected)&&voice.prefs[labelKey]){const matches=list.filter(d=>d.label===voice.prefs[labelKey]&&d.deviceId&&!['default','communications'].includes(d.deviceId));if(matches.length===1){selected=matches[0].deviceId;await voice.configure(key,selected);await saveAudio()}}
   const welcome=$(welcomeId),welcomeChoice=welcome?.dataset.scanned?welcome.value:selected;if(welcome)welcome.dataset.scanned='1';audioOptions($(key),list,selected);audioOptions(welcome,list,welcomeChoice);
  }
  const m=items.filter(d=>d.kind==='audioinput'&&d.deviceId&&!['default','communications'].includes(d.deviceId)).length,o=items.filter(d=>d.kind==='audiooutput'&&d.deviceId&&!['default','communications'].includes(d.deviceId)).length;
  const outputSupported=typeof HTMLMediaElement.prototype.setSinkId==='function';
  if(outputSupported)await Promise.allSettled([...voice.peers.values()].map(p=>voice.sink(p,false)));
  for(const id of ['outputDevice','welcomeOut'])if($(id))$(id).disabled=!outputSupported;
  audioStatus(problem||(!outputSupported?'Esta janela não permite selecionar a saída. Use o dispositivo padrão do Windows.':m||o?m+' microfone(s) e '+o+' saída(s) encontrados. A lista atualiza ao conectar ou remover dispositivos.':'Apenas o padrão está disponível. Clique em Detectar dispositivos para liberar a detecção.'));
 }catch(e){audioStatus('Não foi possível listar os dispositivos. Verifique as permissões e tente novamente.')}finally{stream?.getTracks().forEach(t=>t.stop());buttons.forEach(b=>b.disabled=false)}})();
 try{await audioScan}finally{audioScan=null;if(audioRescan){audioRescan=false;setTimeout(()=>devices().catch(fail),250)}}
}
// O consentimento do EGC nunca substitui a autorização do WebView2/Windows.
let micConsentPending=null;
async function requestMicConsent(){
 if(window.egcNativePermissions)return true;
 try{if((await navigator.permissions?.query({name:'microphone'}))?.state==='granted')return true}catch{}
 if(micConsentPending)return micConsentPending;
 const modal=$('micConsent');
 micConsentPending=new Promise(resolve=>{
  let allowed=false;
  const finish=()=>{modal.removeEventListener('close',finish);$('micAllow').onclick=null;$('micLater').onclick=null;resolve(allowed)};
  modal.addEventListener('close',finish,{once:true});
  $('micAllow').onclick=()=>{allowed=true;modal.close()};$('micLater').onclick=()=>modal.close();
  modal.showModal();
 });
 try{return await micConsentPending}finally{micConsentPending=null}
}
async function scanWithConsent(){if(await requestMicConsent())await devices({requestPermission:true,force:true});else audioStatus('Acesso não solicitado. Você pode liberar a detecção quando quiser.')}
$('scanAudio').onclick=action(scanWithConsent);
$('linkGame').hidden=true;
let deviceTimer;
navigator.mediaDevices?.addEventListener?.('devicechange',()=>{clearTimeout(deviceTimer);deviceTimer=setTimeout(()=>devices().catch(fail),350)});

async function updatePrompt(manual=false){const u=await api('check-update');if(!u.version){if(manual)notice('Nenhuma nova release configurada disponível.');return}dialog('<h2>Atualização disponível</h2><p>EGC Launcher '+esc(u.version)+' está pronto para baixar.</p><button class="primary" id="now">Atualizar agora</button><button class="secondary" id="later">Mais tarde</button>');$('now').onclick=action(async()=>{await api('update');close();await tick()});$('later').onclick=close}
async function tick(){
 if(ticking||restartStarted)return;ticking=true;
 try{state=await api('state');if(!state.socialSaved){await showEntry();return}if(!$('entry').hidden)return;drawProfile();drawJob();if(awaitingMS&&state.settings.profile&&state.settings.profile.mode==='microsoft'&&state.oauthRevision!==msPrevious){awaitingMS=false;close();notice('Conta Microsoft conectada.');
 if(window.egcEquipAfterLogin&&window.egcEquipAfterLogin===state.socialId){
  window.egcEquipAfterLogin=null;await api('launcher-skin',{skin:'',mode:'microsoft'});state=await api('state');drawProfile();await openSkinInventory()
 }if(!state.socialSaved)setSocialOpen(true)}if(Date.now()>=nextSocial){nextSocial=Date.now()+socialPollDelay();await sync()}if(Date.now()-lastCatalog>120000)await refreshCatalog()}catch(e){if(!window.lastFailure||Date.now()-window.lastFailure>30000){fail(e);window.lastFailure=Date.now()}}finally{ticking=false}
}
document.addEventListener('click',action(async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.view){openView(b.dataset.view);drawPacks();return}if(b.dataset.pack){selected=b.dataset.pack;localStorage.setItem('selectedPack',selected);openView('instance');drawPacks();visitInstance();return}const act=b.dataset.act,id=b.dataset.target;if(!act)return;if(act==='world'){shareWorld();return}if(act==='copy'){await navigator.clipboard.writeText(id);notice('Código copiado.');return}if(act==='join'&&social?.party===id)return;if(['create','join'].includes(act))await voice.context();await api('hub/'+act,{target:id});nextSocial=0;if(act==='invite'){close();notice('Convite enviado.','Party')}if(act==='leave'||act==='join')close();await sync(true)}));
document.addEventListener('submit',e=>e.preventDefault());
let avatarPlayPending=false;
$('play').onclick=action(async()=>{if(state?.job.phase==='playing'){if(state.job.pack===selected&&!state.job.stopping)confirmEGC('Encerrar Minecraft?','O jogo receberá um pedido normal de fechamento. Salve seu mundo antes.',async()=>{close();state.job=await api('stop-game');drawJob()});return;}if(['install','starting'].includes(state.job.phase)){state.job=await api('cancel-game');drawJob();return;}if(avatarPlayPending||$('play').disabled)return;avatarPlayPending=true;const id=selected;try{egcAvatar.shoot($('play')).catch(()=>{});if(selected===id&&view==='instance')await play(id);}finally{avatarPlayPending=false;}});$('repairPack').onclick=()=>{const id=selected;confirmEGC('Reparar instância?','Baixa e restaura os arquivos gerenciados do modpack. Seus mundos e opções locais serão preservados.',async()=>{close();state.job=await api('repair',{id});drawJob();});};$('account').onclick=account;$('packSettings').onclick=action(ramDialog);$('closeDialog').onclick=close;
$('discord').onclick=()=>{if(/^https:\/\/(discord\.gg\/|discord\.com\/invite\/)/i.test(state.discord))window.open(state.discord,'_blank','noopener,noreferrer');else notice('O administrador ainda precisa cadastrar o convite do ElGatoCarioca.','Nosso Discord',true)};
$('friendForm').onsubmit=action(async()=>{nextSocial=0;await api('hub/friend',{target:$('friendTarget').value.trim()});$('friendTarget').value='';await tick()});
$('linkGame').onclick=action(async()=>{const d=await api('hub/link-code');dialog('<h2>Vincular ao servidor</h2><p>No Minecraft, entre no servidor com EGCParty e digite em até 5 minutos:</p><pre>/egc vincular '+esc(d.code)+'</pre>')});
$('inviteFriends').onclick=()=>{const candidates=(social?.friends||[]).filter(f=>f.accepted&&!social.members.some(m=>m.id===f.id));dialog('<h2>Convidar amigos</h2>'+(candidates.length?candidates.map(f=>'<div class="person"><b>'+esc(f.name)+'</b>'+btn('Convidar','invite',f.id)+'</div>').join(''):'<p>Nenhum amigo disponível para convidar. Adicione amigos pelo código.</p>'))};
for(const b of document.querySelectorAll('[data-stream-pref]'))b.onclick=action(async()=>{await voice.configure(b.dataset.streamPref,b.dataset.value);$(b.dataset.streamPref).value=b.dataset.value});
$('mic').onclick=action(async()=>{if(!voice.source&&!await requestMicConsent())return;await voice.mic();await devices()});$('sound').onclick=action(()=>voice.sound());$('voiceSettings').onclick=()=>{openView('settings');selectPane('avSettings')};
document.addEventListener('input',e=>{const id=e.target.dataset.vol;if(id){voice.volume(id,e.target.value);document.querySelector('[data-vol-label="'+id+'"]').value=e.target.value+'%'}if(['gain','sensitivity'].includes(e.target.id))$(e.target.id+'Out').value=e.target.value+'%'});
document.addEventListener('change',action(async e=>{const t=e.target;if(t.dataset.pref){if(t.dataset.pref==='notifications'&&t.checked&&window.Notification&&Notification.permission==='default')await Notification.requestPermission();state.settings=await api('settings',{[t.dataset.pref]:t.checked})}if(['gain','sensitivity','inputDevice','outputDevice','noise'].includes(t.id)){if(['inputDevice','outputDevice'].includes(t.id))await chooseAudio(t.id,t);else await voice.configure(t.id,t.type==='checkbox'?t.checked:t.value)}}));
$('quitLauncher').onclick=()=>confirmEGC('Sair do EGC Launcher?','O Minecraft e a chamada desta sessão serão encerrados.',async()=>{await api('exit');close()});
$('checkUpdate').onclick=action(async()=>{const b=$('checkUpdate');if(b.disabled)return;b.disabled=true;try{await updatePrompt(true)}finally{b.disabled=false}});
async function init(){
 try{state=await api('state');for(const k of ['inputDevice','outputDevice','inputLabel','outputLabel'])if(state.settings.audio?.[k]!==undefined)voice.prefs[k]=state.settings.audio[k];for(const k of ['inputDevice','outputDevice'])if(voice.prefs[k]==='default')voice.prefs[k]='';$('version').textContent='v'+state.version+' DEV';drawProfile();settings();
 ready=true;$('splash').hidden=true;await firstStartup();
 if(state.socialSaved){
  await sync();state=await api('state');
  if(state.socialSaved)await enterLibrary(undefined,true);else await showEntry();
 }else await showEntry();
 }catch(e){fail(e);if(!state){$('splashText').textContent='Serviço local indisponível.';return}}
 document.addEventListener("visibilitychange",()=>{if(!document.hidden){nextSocial=0;tick()}});setInterval(tick,1900);tick();setInterval(()=>{voice.sample();document.querySelectorAll('[data-member]').forEach(c=>{const talking=voice.talking.has(c.dataset.member),status=c.querySelector('[data-speaking]');c.classList.toggle('talking',talking);c.querySelector('.face').classList.toggle('talking',talking);status.classList.toggle('speaking',talking);const text=talking?'Falando…':c.dataset.member===social?.id?(voice.source?'Microfone ligado':'Microfone desligado'):'Na party';if(status.textContent!==text)status.textContent=text});if(state?.job.phase==='playing'){const members=(social?.members||[]).map(m=>({name:m.name,talk:voice.talking.has(m.id)}));const key=JSON.stringify(members);if(key!==lastOverlay){lastOverlay=key;api('overlay',{members}).catch(()=>{})}}else lastOverlay=''},100);
}
let nextSocial=0;
document.addEventListener('DOMContentLoaded',init,{once:true});


