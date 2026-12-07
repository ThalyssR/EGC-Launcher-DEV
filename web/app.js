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
 historyLog.unshift({message,title});historyLog.splice(35); if(window.egcRecordNotice)window.egcRecordNotice(title,message);
 if(!important&&state?.settings.notifications===false)return;
 const t=document.createElement('div');t.className='toast';t.innerHTML='<img src="cat.svg" alt=""><div><b>'+esc(title)+'</b><p>'+esc(message)+'</p></div>'; (document.querySelector('dialog[open]')||$('toasts')).append(t);setTimeout(()=>t.remove(),5000);
 if(!important&&document.hidden&&window.Notification?.permission==='granted'){const n=new Notification(title,{body:message,icon:'/cat.svg',silent:true});setTimeout(()=>n.close(),5000)}
}
function fail(e){notice(e.message||String(e),'Não foi possível concluir',true)}
function action(fn){return (...args)=>Promise.resolve().then(()=>fn(...args)).catch(fail)}
function openView(name){if(name!==view)egcAvatar.clearArrow();view=name;document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==name);document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));$('crumb').textContent=({home:tr('Início'),settings:tr('Configurações'),instance:current()?.name||tr('Instância')})[name];if(name==='settings')devices().catch(fail);const v=$('heroVideo');if(v){if(name==='instance'&&v.src&&!v.hidden)v.play().catch(()=>{});else v.pause()}window.scrollTo(0,0);egcAvatar.wake()}
const current=()=>packs.find(p=>p.id===selected);
const voice=new PartyVoice(api,msg=>notice(msg,'Party'));
function voiceButton(id,key,label,off){const el=$(id);el.querySelector('i').innerHTML=icon(key);el.title=label;el.setAttribute('aria-label',label);el.setAttribute('aria-pressed',String(!off));el.classList.toggle('off',off)}
voice.changed=()=>{voiceButton('mic',voice.source?'mic':'micOff',voice.source?'Mutar microfone':'Ligar microfone',!voice.source);voiceButton('sound',voice.hearing?'headphones':'headphonesOff',voice.hearing?'Silenciar áudio':'Ligar áudio',!voice.hearing);$('voiceStatus').textContent=voice.source?(voice.hearing?'Microfone ligado':'Áudio silenciado'):'Microfone desligado'};
function setSocialOpen(open){$('socialPanel').hidden=!open;document.body.classList.toggle('socialCollapsed',!open);$('socialToggle').setAttribute('aria-expanded',String(open))}
$('socialToggle').onclick=()=>setSocialOpen($('socialPanel').hidden);$('socialClose').onclick=()=>setSocialOpen(false);setSocialOpen(false);
function socialConnection(connected,message){$('socialConnection').textContent=message;$('socialConnection').classList.toggle('connected',connected);$('copyFriend').disabled=!connected;$('friendTarget').disabled=!connected;$('addFriend').disabled=!connected;}
function resetSocial(){socialEpoch++;onlineTracker.reset();social=null;socialMarkup='';$('friendCode').textContent='Conecte sua conta';$('copyFriend').removeAttribute('data-act');$('copyFriend').removeAttribute('data-target');$('friends').innerHTML='<p class="socialEmpty">Seus amigos aparecerão aqui.</p>';$('party').innerHTML='<p class="socialEmpty">Entre na sua conta para criar uma party.</p>';$('friendCount').textContent='0 online';$('partyCount').textContent='—';$('partyControls').hidden=true;socialConnection(false,'Conta não conectada');}
$('socialLogin').onclick=()=>communityDialog();
function authFields(nick=''){return '<label>Nick EGC<input id="egcNick" required minlength="3" maxlength="16" pattern="[A-Za-z0-9_]{3,16}" autocomplete="nickname" value="'+esc(nick)+'" '+(nick?'readonly':'')+'></label><label>PIN (4 dígitos)<input id="egcPin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autocomplete="off"></label><label>Operação<select id="egcOperation"><option value="login">Entrar em conta existente</option><option value="register">Criar nova conta</option><option value="recover">Recuperar conta e definir novo PIN</option></select></label><label id="recoveryRow" hidden>Código de recuperação<input id="egcRecovery" autocomplete="off" maxlength="32"></label>'}
function authData(){return {name:$('egcNick').value.trim(),pin:$('egcPin').value,operation:$('egcOperation').value,recovery:$('egcRecovery').value.trim()}}
function bindRecovery(){$('egcOperation').onchange=()=>{$('recoveryRow').hidden=$('egcOperation').value!=='recover'}}
function recoveryNotice(result){if(result.recovery){dialog('<h2>Guarde seu código de recuperação</h2><p>Este código é exibido apenas agora. Guarde em local seguro. Não compartilhe.</p><pre style="user-select:all">'+esc(result.recovery)+'</pre><button class="primary" id="recoveryDone">Entendi</button>');$('recoveryDone').onclick=close}else close()}
function communityDialog(){const p=state?.settings.profile;dialog('<h2>Conta da comunidade EGC</h2><p>O login Microsoft abre o Minecraft. Para amigos e party, conecte também sua conta EGC usando o mesmo nick e PIN nas duas edições.</p><form id="egcAuth">'+authFields(p?.mode==='guest'?p.name:'')+'<button class="primary">Continuar</button></form>'+(state?.socialSaved?'<button class="secondary" id="egcLogout">Desconectar este dispositivo</button>':''));bindRecovery();$('egcAuth').onsubmit=action(async e=>{e.preventDefault();const d=authData();const result=await api('community/'+d.operation,d);$('egcPin').value='';state=await api('state');sessionStorage.removeItem('cursor:'+profileKey);await voice.sync({id:'',members:[],party:null},[]);resetSocial();recoveryNotice(result);await tick()});if($('egcLogout'))$('egcLogout').onclick=action(async()=>{await api('community/logout');state=await api('state');resetSocial();close();await tick()})}

function drawProfile(){
 const p=state.settings.profile,key=JSON.stringify(p);if(profileKey===key)return;
 profileKey=key;resetSocial();$('socialName').textContent=p?.name||tr('Visitante');$('socialLogin').hidden=false; $('socialLogin').textContent='Conta EGC / PIN';
 if(state.socialSaved)socialConnection(false,'Conectando ao hub…');
 $('nickname').textContent=p?.name||tr('Visitante');$('accountType').textContent=tr(p?(p.mode==='guest'?'Conta visitante':'Conta Microsoft'):'Escolha sua conta');$('account').innerHTML=tr(p?'Gerenciar conta':'Entrar no launcher')+' <span>→</span>';
 faceCanvas($('socialFace'),defaultSkin);drawPlayer($('avatar'),defaultSkin);
 const guest=p?.mode==='guest',source=$('skinSource');source.textContent=guest?(language==='en'?'Skin preview · Ely.by':'Prévia da skin · Ely.by'):'';source.hidden=!guest;
 if(p&&(guest||p.mode==='microsoft'&&p.skin))texture(p.name,guest?'':p.skin).then(img=>{if(profileKey!==key)return;faceCanvas($('socialFace'),img);drawPlayer($('avatar'),img);if(guest)source.textContent=img===defaultSkin?(language==='en'?'Default skin · Ely.by unavailable':'Skin padrão · Ely.by indisponível'):(language==='en'?'Skin preview · Ely.by':'Prévia da skin · Ely.by')});
}
function ram(){const p=current();return p?Math.min(state.memory?.max||0,Math.max(2,state.settings.ram[p.id]||p.ram)):0}
function drawPacks(){
 if(!current())selected=packs[0]?.id;
 $('packs').innerHTML=packs.map(p=>'<button class="packBtn '+(p.id===selected&&view==='instance'?'active':'')+'" data-pack="'+esc(p.id)+'"><img class="packIcon" alt="" src="'+esc(p.iconUrl||'block.svg')+'">'+esc(p.sideName||p.name)+'</button>').join('');
 $('packs').querySelectorAll('img').forEach(im=>im.onerror=()=>{im.onerror=null;im.src='block.svg'});
 if(window.communityRenderPacks)window.communityRenderPacks();
 const p=current();$('empty').hidden=!!p;$('library').hidden=!p;if(!p)return;
 document.querySelector('.hero').style.backgroundImage='none';
 $('format').textContent=p.url?'MODPACK':'VANILLA';$('gameVersion').textContent='JAVA '+p.minecraft;$('packName').textContent=p.name;$('description').textContent=p.description;$('release').textContent=tr('Edição')+' '+p.release;
 $('logDate').textContent=p.updated?new Date(p.updated+'T12:00:00').toLocaleDateString('pt-BR',{day:'numeric',month:'long',year:'numeric'}):'';$('logPreview').textContent=(p.log||'Ainda sem notas desta edição.').split('\n').slice(0,2).join('\n');$('ramLink').textContent=ram()+' GB ↗';if(window.communityRenderInstance)window.communityRenderInstance(p);drawJob();
}
async function refreshCatalog(){lastCatalog=Date.now();const list=await api('catalog');if(!Array.isArray(list))throw Error("Resposta inválida do catálogo.");for(const p of list){const prev=seenUpdates.get(p.id)||localStorage.getItem('release:'+p.id);if(prev&&prev!==p.release)notice(p.name+' · edição '+p.release,'Atualização de modpack disponível');seenUpdates.set(p.id,p.release);localStorage.setItem('release:'+p.id,p.release)}packs=list;drawPacks();if(window.communityRefresh)window.communityRefresh();lastCatalog=Date.now()}
async function status(){const p=current();if(!p)return;lastPing=Date.now();let d=p.maintenance||p.serverStatus==='maintenance'?{status:'Manutenção'}:p.serverStatus==='offline'?{status:'Desligado'}:p.serverStatus==='online'?{status:'Online'}:await api('status',{id:p.id});if(current()?.id!==p.id)return;$('status').textContent=tr(d.status);$('status').classList.toggle('online',d.status==='Online');$('players').textContent=d.online===undefined?'—':d.online+' / '+d.max;$('serverVersion').textContent=d.version||p.minecraft}
function drawJob(){
 const j=state.job,p=current(),busy=['install','starting','playing','updating','restart'].includes(j.phase),cancelable=['install','starting'].includes(j.phase)&&!j.canceling,stoppable=j.phase==='playing'&&j.pack===p?.id&&!j.stopping;
 $('play').disabled=!cancelable&&!stoppable&&(!p||!!p.maintenance||p.serverStatus==='maintenance'||busy);$('repairPack').disabled=busy||!p||!p.installed||p.maintenance||p.serverStatus==='maintenance';$('play').classList.toggle('cancelGame',cancelable||stoppable);
 const oldLabel=$('play').querySelector('span').textContent; $('play').querySelector('span').textContent=tr(j.stopping?'Encerrando…':j.canceling?'Cancelando…':cancelable?'Cancelar':p?.maintenance||p?.serverStatus==='maintenance'?'Em manutenção':j.phase==='playing'?(stoppable?'Parar':'Em jogo'):p?.needsUpdate?'Atualizar instância':p?.installed?'Jogar':'Baixar instância');
 if(cancelable && oldLabel!==$('play').querySelector('span').textContent)egcAvatar.clearArrow(true);
 $('progressBox').hidden=!['install','starting','playing','error'].includes(j.phase);$('progressBox').classList.toggle('downloading',['install','starting'].includes(j.phase));$('progressBox').classList.toggle('failed',j.phase==='error');$('progressText').textContent=tr(j.text);$('progressValue').textContent=j.phase==='error'||j.percent==null?'':Math.round(j.percent)+'%';if(j.percent==null)$('bar').removeAttribute('value');else $('bar').value=j.percent;
 if(lastJob!==j.phase||(j.installed&&j.pack&&lastCompletedJob!==j.pack)){if(j.phase==='install'){lastCompletedJob=null;notice(j.repair?'Verificando e restaurando arquivos.':tr('Preparando os arquivos da instância.'),j.repair?'Reparo iniciado':tr('Instalação iniciada'));}if(j.phase==='starting'&&lastJob!== 'starting')notice('Preparando Minecraft…','Jogo iniciando');if(j.phase==='idle'&&j.installed){lastCompletedJob=j.pack;egcAvatar.reloadItems?.();const installed=packs.find(x=>x.id===j.pack);if(installed){installed.installed=true;installed.needsUpdate=false}lastCatalog=0;notice(j.repair?'Instância reparada.':tr('Instância instalada.'),j.repair?'Reparo concluído':tr('Download concluído'));lastJob=j.phase;drawPacks();return}if(j.phase==='playing')notice('Minecraft em execução.','Jogo iniciado');if(j.phase==='error')fail(Error(j.text));lastJob=j.phase}
 if(j.phase==='updating'||j.phase==='restart'){$('splash').hidden=false;$('splashText').textContent=j.text;$('splashBar').max=100;if(j.percent==null)$('splashBar').removeAttribute('value');else $('splashBar').value=j.percent;if(j.phase==='restart'&&!restartStarted){restartStarted=true;setTimeout(()=>{$('splashText').textContent='Reabrindo o EGC Launcher. Feche esta janela quando a nova aparecer.'},5000)}}else if(ready)$('splash').hidden=true;
}
async function refreshAccount(){state=await api('state');await voice.sync({id:'',members:[],party:null},[]);social=null;sessionStorage.removeItem('cursor');drawProfile();tick()}
async function account(){
 const accounts=await api('accounts');
 dialog('<div class="overline">SUA CONTA EGC</div><h2>Escolher conta</h2><p>Suas contas ficam salvas neste computador, com os mesmos códigos de amigo.</p><div class="savedAccounts">'+accounts.map(p=>'<div class="savedAccount"><canvas class="accountFace" width="32" height="32" data-account-face="'+esc(p.id)+'"></canvas><div><b title="'+esc(p.name)+'">'+esc(p.name)+'</b><small>'+(p.mode==='guest'?'Visitante':'Microsoft')+(p.busy?' · Em uso em outro launcher':'')+'</small></div><button class="secondary selectAccount" '+(p.busy?'disabled':'')+' data-id="'+esc(p.id)+'" title="Entrar" aria-label="Entrar">▷</button><button class="secondary deleteAccount" '+(p.busy?'disabled':'')+' data-id="'+esc(p.id)+'" title="Excluir conta" aria-label="Excluir conta"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg></button></div>').join('')+'</div><button class="secondary" id="msLogin">Entrar com Microsoft (opcional)</button><form id="guestForm"><h3>Conta visitante EGC</h3>'+authFields()+'<button class="primary">Continuar</button></form>');
 for(const p of accounts){const c=[...document.querySelectorAll('[data-account-face]')].find(e=>e.dataset.accountFace===p.id);if(!c)continue;faceCanvas(c,defaultSkin);if(p.mode==='guest'||p.skin)texture(p.name,p.skin).then(img=>{if(c.isConnected)faceCanvas(c,img)});}
 document.querySelectorAll('.selectAccount').forEach(b=>b.onclick=action(async()=>{await api('account/select',{id:b.dataset.id});await refreshAccount();close()}));
 document.querySelectorAll('.deleteAccount').forEach(b=>b.onclick=()=>confirmEGC('Excluir conta?','Remove o perfil deste computador. A conta EGC pode ser recuperada com seu PIN.',async()=>{await api('account/delete',{id:b.dataset.id});await refreshAccount();await account()},account));
 bindRecovery();$('guestForm').onsubmit=e=>{e.preventDefault();action(async()=>{const result=await api('guest',authData());$('egcPin').value='';await refreshAccount();recoveryNotice(result);notice('Bem-vindo, '+state.settings.profile.name+'.')})()};
 $('msLogin').onclick=action(async()=>{await api('microsoft');awaitingMS=true;msPrevious=state.oauthRevision;notice('Conclua o login no navegador.','Conta Microsoft')})
}
let msPrevious='';
async function saveAudio(){await api('audio',Object.fromEntries(['inputDevice','outputDevice','inputLabel','outputLabel'].map(k=>[k,voice.prefs[k]||''])))}
async function chooseAudio(key,select){const labelKey=key==='inputDevice'?'inputLabel':'outputLabel';const label=select.value?(select.selectedOptions[0]?.dataset.label||(select.value===voice.prefs[key]?voice.prefs[labelKey]:'')||''):'';await voice.configure(key,select.value);voice.prefs[labelKey]=label;voice.save();await saveAudio()}
function welcome(){
 dialog('<div class="welcomeHero"><img src="cat.svg" width="62" alt=""><div class="overline">ELGATOCARIOCA</div><h2>Bem-vindo ao EGC Launcher!</h2><p>Seus mundos, seus amigos, uma comunidade.</p></div><div class="welcomeBody"><h3>Prepare sua aventura</h3><label><input type="checkbox" id="welcomeStartup" checked> Iniciar com o Windows (recomendado)</label><p class="muted">Escolha os dispositivos usados na party. Seu microfone continuará desligado até você ativá-lo.</p><button class="secondary" id="welcomeScan">Detectar dispositivos</button><label>Microfone<select id="welcomeMic"><option value="">Padrão do sistema</option></select></label><label>Fone de ouvido<select id="welcomeOut"><option value="">Padrão do sistema</option></select></label><p id="welcomeStatus" role="status">Você pode trocar os dispositivos nas configurações.</p><button class="primary" id="welcomeNext">Continuar →</button></div>');
 $('dialog').classList.add('welcomeDialog');$('closeDialog').hidden=true;
 $('dialog').addEventListener('cancel',preventWelcome);
 $('welcomeScan').onclick=action(scanWithConsent);
 $('welcomeNext').onclick=action(async()=>{await chooseAudio('inputDevice',$('welcomeMic'));await chooseAudio('outputDevice',$('welcomeOut'));state.settings=await api('settings',{startup:$('welcomeStartup').checked,onboarded:true});$('dialog').classList.remove('welcomeDialog');$('closeDialog').hidden=false;$('dialog').removeEventListener('cancel',preventWelcome);close();settings();if(!state.settings.profile)await account()});
 devices().catch(fail);
}
function preventWelcome(e){e.preventDefault()}
async function play(id,following=false){
 const p=packs.find(x=>x.id===id);if(!p||p.maintenance||p.serverStatus==='maintenance')throw Error(tr('Instância indisponível.'));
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
 const key=JSON.stringify([s.id,s.party,s.members,s.friends.map(f=>[f.id,f.name,f.accepted,f.incoming,s.now-f.seen<35]),s.invites]);if(socialMarkup===key)return;socialMarkup=key;
 const friends=[...s.friends].sort((a,b)=>Number(!b.accepted&&b.incoming)-Number(!a.accepted&&a.incoming)||Number(s.now-a.seen>=35)-Number(s.now-b.seen>=35)||a.name.localeCompare(b.name));
 $('friends').innerHTML=friends.map(f=>{const online=f.accepted&&s.now-f.seen<35;return '<div class="friendRow"><div class="friendAvatar"><canvas class="face" width="32" height="32" data-friend-face="'+esc(f.id)+'"></canvas><span class="presence '+(online?'online':'')+'"></span></div><div class="friendIdentity"><b>'+esc(f.name)+'</b><small>'+(f.accepted?(online?'Online':'Offline'):f.incoming?'Pedido recebido':'Pedido enviado')+'</small></div>'+(!f.accepted&&f.incoming?miniButton('Aceitar','friend',f.id):'')+(f.accepted&&leader&&!s.members.some(m=>m.id===f.id)?miniButton('Convidar','invite',f.id):'')+miniButton('×','unfriend',f.id,'remove').replace('data-act=','title="Remover amigo" aria-label="Remover amigo" data-act=')+'</div>'}).join('')||'<p class="socialEmpty">Adicione seus amigos pelo código acima.</p>';
 $('party').innerHTML=s.invites.map(i=>'<div class="inviteRow"><b>Convite de '+esc(i.name)+'</b>'+btn('Entrar','join',i.id)+btn('Recusar','decline',i.id)+'</div>').join('')+(s.party?[...s.members].sort((a,b)=>Number(b.id===s.party)-Number(a.id===s.party)||a.name.localeCompare(b.name)).map(m=>'<div class="partyMember" data-member="'+esc(m.id)+'"><canvas class="face" width="32" height="32" data-face="'+esc(m.id)+'"></canvas><div class="memberIdentity"><div class="memberName"><b>'+esc(m.name)+(m.id===s.id?' (você)':'')+'</b>'+(m.id===s.party?'<span class="leaderMark">Líder</span>':'')+'</div><small data-speaking="'+esc(m.id)+'">'+(m.id===s.id?'Você':'Na party')+'</small></div>'+(m.id!==s.id?'<div class="memberVolume"><i class="icon">'+icon('volume')+'</i><input type="range" aria-label="Volume de '+esc(m.name)+'" data-vol="'+esc(m.id)+'" min="0" max="200" value="'+(voice.volumes[m.id]??100)+'"><output data-vol-label="'+esc(m.id)+'">'+(voice.volumes[m.id]??100)+'%</output></div>':'')+'</div>').join('')+(leader?btn('Convidar para mundo LAN','world'):''):'<p class="socialEmpty">Crie uma party para jogar e conversar com seus amigos.</p><button class="primary" data-act="create">Criar party</button>');
 for(const [items,attr] of [[s.members,'data-face'],[s.friends,'data-friend-face']])for(const m of items){const el=document.querySelector('['+attr+'="'+m.id+'"]');if(!el)continue;faceCanvas(el,defaultSkin);texture(m.name,m.id===s.id?state.settings.profile?.skin:'').then(img=>{if(el.isConnected)faceCanvas(el,img)})}
 $('partyControls').hidden=!s.party;$('inviteFriends').disabled=!leader;voice.changed();
}
async function sync(){
 if(socialSyncBusy)return;socialSyncBusy=true;const epoch=socialEpoch;try{
 if(!state.socialSaved){if(social){resetSocial();await voice.sync({id:'',members:[],party:null},[])}socialConnection(false,'Entre com seu nick EGC e PIN');return;}
 const cursorKey='cursor:'+profileKey;let cursor=Number(sessionStorage.getItem(cursorKey)||0);
 let data;try{data=await api('hub/sync',{cursor,session:sessionId,call:!!social?.party,voice:voice.routeState()})}catch(e){if(epoch!==socialEpoch)return;if(social){resetSocial();await voice.sync({id:'',members:[],party:null},[])}socialConnection(false,e.message.includes('Sessão EGC')?'Sessão expirada. Entre com seu PIN.':'Hub EGC: '+String(e.message||'indisponível').slice(0,180));return}if(epoch!==socialEpoch)return;for(const f of onlineTracker.update(data))friendOnline(f);social=data;renderSocial();await voice.sync(data,[...(state.ice||[]),...(data.turn||[])]);if(epoch!==socialEpoch)return;voice.changed();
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
 try{state=await api('state');drawProfile();drawJob();if(awaitingMS&&state.settings.profile&&state.settings.profile.mode==='microsoft'&&state.oauthRevision!==msPrevious){awaitingMS=false;close();notice('Conta Microsoft conectada.');if(!state.socialSaved)setSocialOpen(true)}sync().catch(fail);if(Date.now()-lastCatalog>15000)await refreshCatalog();if(Date.now()-lastPing>30000)await status()}catch(e){if(!window.lastFailure||Date.now()-window.lastFailure>30000){fail(e);window.lastFailure=Date.now()}}finally{ticking=false}
}
document.addEventListener('click',action(async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.view){openView(b.dataset.view);drawPacks();return}if(b.dataset.pack){selected=b.dataset.pack;localStorage.setItem('selectedPack',selected);openView('instance');drawPacks();await status();return}const act=b.dataset.act,id=b.dataset.target;if(!act)return;if(act==='world'){shareWorld();return}if(act==='copy'){await navigator.clipboard.writeText(id);notice('Código copiado.');return}if(['create','join'].includes(act))await voice.context();await api('hub/'+act,{target:id});if(act==='invite')notice('Convite enviado.','Party');if(act==='leave'||act==='join')close();await tick()}));
document.addEventListener('submit',e=>e.preventDefault());
let avatarPlayPending=false;
$('play').onclick=action(async()=>{if(state?.job.phase==='playing'){if(state.job.pack===selected&&!state.job.stopping)confirmEGC('Encerrar Minecraft?','O jogo receberá um pedido normal de fechamento. Salve seu mundo antes.',async()=>{close();state.job=await api('stop-game');drawJob()});return;}if(['install','starting'].includes(state.job.phase)){state.job=await api('cancel-game');drawJob();return;}if(avatarPlayPending||$('play').disabled)return;avatarPlayPending=true;const id=selected;try{egcAvatar.shoot($('play')).catch(()=>{});if(selected===id&&view==='instance')await play(id);}finally{avatarPlayPending=false;}});$('repairPack').onclick=()=>{const id=selected;confirmEGC('Reparar instância?','Baixa e restaura os arquivos gerenciados do modpack. Seus mundos e opções locais serão preservados.',async()=>{close();state.job=await api('repair',{id});drawJob();});};$('account').onclick=account;$('packSettings').onclick=$('ramLink').onclick=action(ramDialog);$('closeDialog').onclick=close;
$('allLogs').onclick=()=>dialog('<h2>Histórico de atualizações</h2><p>'+esc(current().name)+' · '+esc(current().release)+'</p><pre>'+esc(current().log||'Ainda sem atualizações.')+'</pre>');
$('bell').onclick=()=>dialog('<h2>Notificações</h2>'+(historyLog.length?historyLog.map(n=>'<p><b>'+esc(n.title)+'</b><br>'+esc(n.message)+'</p>').join(''):'<p>Nenhuma notificação nesta sessão.</p>'));
$('discord').onclick=()=>{if(/^https:\/\/(discord\.gg\/|discord\.com\/invite\/)/i.test(state.discord))window.open(state.discord,'_blank','noopener,noreferrer');else notice('O administrador ainda precisa cadastrar o convite do ElGatoCarioca.','Nosso Discord',true)};
$('friendForm').onsubmit=action(async()=>{await api('hub/friend',{target:$('friendTarget').value.trim()});$('friendTarget').value='';await tick()});
$('linkGame').onclick=action(async()=>{const d=await api('hub/link-code');dialog('<h2>Vincular ao servidor</h2><p>No Minecraft, entre no servidor com EGCParty e digite em até 5 minutos:</p><pre>/egc vincular '+esc(d.code)+'</pre>')});
$('inviteFriends').onclick=()=>{const candidates=(social?.friends||[]).filter(f=>f.accepted&&!social.members.some(m=>m.id===f.id));dialog('<h2>Convidar amigos</h2>'+(candidates.length?candidates.map(f=>'<div class="person"><b>'+esc(f.name)+'</b>'+btn('Convidar','invite',f.id)+'</div>').join(''):'<p>Nenhum amigo disponível para convidar. Adicione amigos pelo código.</p>'))};
for(const b of document.querySelectorAll('[data-stream-pref]'))b.onclick=action(async()=>{await voice.configure(b.dataset.streamPref,b.dataset.value);$(b.dataset.streamPref).value=b.dataset.value});
$('mic').onclick=action(async()=>{if(!voice.source&&!await requestMicConsent())return;await voice.mic();await devices()});$('sound').onclick=action(()=>voice.sound());$('voiceSettings').onclick=()=>{openView('settings');$('avSettings').scrollIntoView({block:'nearest'})};
document.addEventListener('input',e=>{const id=e.target.dataset.vol;if(id){voice.volume(id,e.target.value);document.querySelector('[data-vol-label="'+id+'"]').value=e.target.value+'%'}if(['gain','sensitivity'].includes(e.target.id))$(e.target.id+'Out').value=e.target.value+'%'});
document.addEventListener('change',action(async e=>{const t=e.target;if(t.dataset.pref){if(t.dataset.pref==='notifications'&&t.checked&&window.Notification&&Notification.permission==='default')await Notification.requestPermission();state.settings=await api('settings',{[t.dataset.pref]:t.checked})}if(['gain','sensitivity','inputDevice','outputDevice','noise'].includes(t.id)){if(['inputDevice','outputDevice'].includes(t.id))await chooseAudio(t.id,t);else await voice.configure(t.id,t.type==='checkbox'?t.checked:t.value)}}));
$('quitLauncher').onclick=()=>confirmEGC('Sair do EGC Launcher?','O Minecraft e a chamada desta sessão serão encerrados.',async()=>{await api('exit');close()});
$('checkUpdate').onclick=action(async()=>{const b=$('checkUpdate');if(b.disabled)return;b.disabled=true;try{await updatePrompt(true)}finally{b.disabled=false}});
async function init(){
 try{state=await api('state');for(const k of ['inputDevice','outputDevice','inputLabel','outputLabel'])if(state.settings.audio?.[k]!==undefined)voice.prefs[k]=state.settings.audio[k];for(const k of ['inputDevice','outputDevice'])if(voice.prefs[k]==='default')voice.prefs[k]='';$('version').textContent='v'+state.version+' DEV';drawProfile();settings();
 await refreshCatalog();await status();if(state.startup)notice('EGC Launcher iniciado.');}
 catch(e){fail(e);if(!state){$('splashText').textContent='Não foi possível abrir o serviço local. Abra Iniciar.cmd.';return}}
 await new Promise(r=>setTimeout(r,400));ready=true;$('splash').hidden=true;if(!state.settings.onboarded)welcome();else if(!state.settings.profile)account();else /* DEV: verificação somente manual */ void 0;
 document.addEventListener("visibilitychange",()=>{if(!document.hidden){lastCatalog=0;tick()}});setInterval(tick,1900);tick();setInterval(()=>{voice.sample();document.querySelectorAll('[data-member]').forEach(c=>{const talking=voice.talking.has(c.dataset.member),status=c.querySelector('[data-speaking]');c.classList.toggle('talking',talking);c.querySelector('.face').classList.toggle('talking',talking);status.classList.toggle('speaking',talking);const text=talking?'Falando…':c.dataset.member===social?.id?(voice.source?'Microfone ligado':'Microfone desligado'):'Na party';if(status.textContent!==text)status.textContent=text});if(state?.job.phase==='playing'){const members=(social?.members||[]).map(m=>({name:m.name,talk:voice.talking.has(m.id)}));const key=JSON.stringify(members);if(key!==lastOverlay){lastOverlay=key;api('overlay',{members}).catch(()=>{})}}else lastOverlay=''},100);
}
init();


