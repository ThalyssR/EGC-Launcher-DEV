'use strict';
let entryMode='login',authBusy=false,contactPage=0,requestPage=0,memberPage=0,chatFriend=null,chatHistory=[],chatBatch=[],chatPage=0,chatRevision=-1,chatTicket=0;
let socialRead=null,readAgain=false;
function sync(afterChange=false){
 if(socialRead){if(afterChange)readAgain=true;return socialRead}
 socialRead=(async()=>{
  try{do{readAgain=false;await readSocial()}while(readAgain)}finally{socialRead=null}
 })();
 return socialRead;
}
async function fetchRoster(cursor){
 const previous=social?.id===state.socialId?social:null;
 const reply=await api('hub/sync',{compact:true,revision:previous?.revision||'',cursor,session:sessionId,call:!!previous?.party,voice:voice.routeState()});
 const snapshot=reply.unchanged?{...previous,now:reply.now,events:reply.events}:reply;
 if(snapshot.revision)snapshot.friends=snapshot.friends.map(f=>({...f,seen:f.online?snapshot.now:0}));
 return snapshot;
}
function socialPollDelay(){
 if(document.hidden&&!social?.party)return 26000;
 if(!social?.party)return 15000;
 const others=social.members.filter(m=>m.id!==social.id);
 return others.every(m=>voice.peers.get(m.id)?.pc.connectionState==='connected')?7500:1900;
}
let gamePromptOwner='';
function visitInstance(){
 if(!state?.socialSaved||state.settings.profile||gamePromptOwner===state.socialId)return;
 gamePromptOwner=state.socialId;account().catch(fail);
}
function selectPane(id){for(const b of $('settingsTabs').children){const active=b.dataset.pane===id;$(b.dataset.pane).hidden=!active;b.classList.toggle('active',active)}}
function selectSocial(id){for(const b of $('socialTabs').children){const active=b.dataset.socialTab===id;$(b.dataset.socialTab).hidden=!active;b.classList.toggle('active',active)}}
for(const b of $('settingsTabs').children)b.onclick=()=>selectPane(b.dataset.pane);
for(const b of $('socialTabs').children)b.onclick=()=>selectSocial(b.dataset.socialTab);
selectPane('general');selectSocial('group');
$('micX').onclick=()=>$('micConsent').close();
function entryFields(mode){
 entryMode=mode;const registering=mode==='register',recovering=mode==='recover';
 $('entryTitle').textContent=registering?'Criar conta':recovering?'Recuperar PIN':'Entrar';
 $('entrySubmit').textContent=registering?'Criar conta':recovering?'Salvar novo PIN':'Entrar';
 $('entryPin').autocomplete=mode==='login'?'current-password':'new-password';
 $('repeatRow').hidden=!registering;$('repeatPin').required=registering;$('recoverRow').hidden=!recovering;$('recoverCode').required=recovering;
 $('entryMode').textContent=mode==='login'?'Criar conta':'Voltar ao login';$('entryRecovery').hidden=mode!=='login';$('entryError').textContent='';
 $('entryPin').value=$('repeatPin').value=$('recoverCode').value='';
}
$('entryMode').onclick=()=>entryFields(entryMode==='login'?'register':'login');$('entryRecovery').onclick=()=>entryFields('recover');
async function showEntry(){
 if(!$('entry').hidden)return;
 gamePromptOwner='';close();closeChat();setSocialOpen(false);resetSocial();await voice.sync({id:'',members:[],party:null},[]);
 $('entry').hidden=false;for(const el of document.querySelectorAll('body > main,body > .sidebar'))el.inert=true;
 entryFields('login');$('entryName').focus();pigScene.start();
}
async function enterLibrary(recovery,restored=false){
 $('entry').hidden=true;pigScene.stop();for(const el of document.querySelectorAll('body > main,body > .sidebar'))el.inert=false;
 openView('home');profileKey='';drawProfile();nextSocial=0;
 const onboard=()=>{};
 if(recovery){dialog('<h2>Código de recuperação</h2><p>Guarde este código para recuperar seu PIN.</p><pre>'+esc(recovery)+'</pre><button id="keepCode" class="primary">Continuar</button>');$('keepCode').onclick=close;$('dialog').addEventListener('close',onboard,{once:true})}else onboard();
 try{await refreshCatalog()}catch(e){setSlides();notice('Catálogo indisponível. Tentaremos novamente.')}if(!restored)await sync();nextSocial=Date.now()+socialPollDelay();
}
$('entryForm').onsubmit=async e=>{
 e.preventDefault();if(authBusy)return;
 if(entryMode==='register'&&$('entryPin').value!==$('repeatPin').value){$('entryError').textContent='Os PINs precisam ser iguais.';$('repeatPin').focus();return}
 authBusy=true;for(const b of $('entry').querySelectorAll('button'))b.disabled=true;
 try{const result=await api('community/'+entryMode,{name:$('entryName').value.trim(),pin:$('entryPin').value,recovery:$('recoverCode').value.trim()});state=await api('state');if(!state.socialSaved)throw Error('Sessão indisponível. Entre novamente.');
 $('entryPin').value=$('repeatPin').value=$('recoverCode').value='';await pigScene.leap($('entrySubmit'));await enterLibrary(result.recovery)}
 catch(e){$('entryError').textContent=e.message}finally{authBusy=false;for(const b of $('entry').querySelectorAll('button'))b.disabled=false}
};
$('logoutEGC').onclick=()=>confirmEGC('Sair da conta EGC?','Na próxima entrada, informe seu nome e PIN.',async()=>{await api('community/logout');state=await api('state');await showEntry()});
function socialAction(name,target,extra={}){return api('hub/'+name,{target,...extra}).then(async result=>{await sync(true);nextSocial=Date.now()+socialPollDelay();return result})}
function listPage(id,rows,size,page,render,onPage,empty){
 page=Math.max(0,Math.min(page,Math.ceil(rows.length/size)-1));const el=$(id);
 replaceChanged(el,(rows.slice(page*size,page*size+size).map(render).join('')||'<p class="socialEmpty">'+esc(empty)+'</p>')+pagerHtml(page,rows.length,size,id));
 bindPager(id,onPage);
}
let contactSection=null,contactOwner='';
const isPresent=(s,f)=>typeof f.online==='boolean'?f.online:s.now-f.seen<35;
function lastRead(f){return Number(localStorage.getItem('egc-chat-read:'+social.id+':'+f.id)||0)}
function contactRow(f,s){
 const online=isPresent(s,f),unread=Number(f.lastMessage||0)>lastRead(f);
 const activity=online?(f.in_game?'Jogando Minecraft':f.joinable?'Grupo aberto':'No launcher'):'Offline';
 const join=online&&f.joinable&&s.party!==f.id?'<button class="quickJoin" title="Entrar no grupo aberto" aria-label="Entrar no grupo de '+esc(f.name)+'" data-act="join" data-target="'+esc(f.id)+'">↗</button>':'';
 return '<div class="friendRow"><span class="friendAvatar"><canvas width="32" height="32" class="face" data-person="'+esc(f.id)+'"></canvas><i class="presence '+(online?'online':'')+'"></i></span><div class="friendIdentity"><b>'+esc(f.name)+'</b><small>'+activity+'</small></div>'+join+'<button class="chatShortcut" title="Conversar" aria-label="Conversar com '+esc(f.name)+'" data-chat="'+esc(f.id)+'">'+icon('message')+(unread?'<span class="chatDot" aria-label="Mensagem nova"></span>':'')+'</button><button title="Opções de amizade" aria-label="Opções de '+esc(f.name)+'" data-person-menu="'+esc(f.id)+'">···</button></div>';
}
function drawContacts(s,friends){
 if(contactOwner!==s.id){contactOwner=s.id;contactSection=null;contactPage=0}
 const online=friends.filter(f=>isPresent(s,f)),offline=friends.filter(f=>!isPresent(s,f));
 const group=contactSection??(online.length||!offline.length?'online':'offline');
 const size=innerHeight<=550?2:4,items=group==='online'?online:offline;
 contactPage=Math.min(contactPage,Math.max(0,Math.ceil(items.length/size)-1));
 function section(id,label,rows){
  const active=group===id,head='<button class="presenceHeading" data-contacts="'+id+'" aria-expanded="'+active+'"><span>'+label+' · '+rows.length+'</span><i></i>'+(active?'⌄':'›')+'</button>';
  if(!active)return head;
  return head+rows.slice(contactPage*size,(contactPage+1)*size).map(f=>contactRow(f,s)).join('')+(rows.length?'':'<small class="socialEmpty">Nenhum amigo '+label.toLowerCase()+'.</small>')+pagerHtml(contactPage,rows.length,size,'friends');
 }
 replaceChanged($('friends'),section('online','Online',online)+section('offline','Offline',offline));
 bindPager('friends',n=>{contactPage=n;refreshSocialViews(s)});
 for(const b of $('friends').querySelectorAll('[data-contacts]'))b.onclick=()=>{contactSection=group===b.dataset.contacts?'closed':b.dataset.contacts;contactPage=0;refreshSocialViews(s)};
}
function refreshSocialViews(s){
 const friends=s.friends.filter(f=>f.accepted).sort((a,b)=>Number(s.now-a.seen>=35)-Number(s.now-b.seen>=35)||a.name.localeCompare(b.name));
 const requests=s.friends.filter(f=>!f.accepted), invites=s.invites||[];
 $('requestsCount').textContent=requests.filter(f=>f.incoming).length+invites.length||'';
 drawContacts(s,friends);
 for(const c of $('friends').querySelectorAll('canvas')){const f=friends.find(f=>f.id===c.dataset.person);let key=JSON.stringify([f.name,f.skin]);if(c.dataset.texture===key)continue;c.dataset.texture=key;faceCanvas(c,defaultSkin);texture(f.name,f.skin).then(img=>{if(c.isConnected&&c.dataset.texture===key)faceCanvas(c,img)})}
 listPage('requestList',[...invites.map(f=>({...f,invite:true})),...requests],3,requestPage,f=>'<div class="requestRow"><b>'+esc(f.name)+'</b><small>'+(f.invite?'Convite para grupo':f.incoming?'Solicitação recebida':'Solicitação enviada')+'</small><div>'+((f.invite||f.incoming)?btn('Aceitar',f.invite?'join':'friend',f.id):'')+btn(f.incoming||f.invite?'Recusar':'Cancelar',f.invite?'decline':'unfriend',f.id)+'</div></div>',n=>{requestPage=n;refreshSocialViews(s)},'Nenhuma solicitação.');
 $('privacyLabel').hidden=s.party!==s.id;$('groupPrivacy').value=s.privacy||'private';
 if(chatFriend&&!friends.some(f=>f.id===chatFriend.id))closeChat();
 const activeContact=chatFriend&&friends.find(f=>f.id===chatFriend.id);
 if(activeContact&&!$('chatContent').hidden){const revision=activeContact.lastMessage??s.chatRevision;if(revision!==chatRevision){chatRevision=revision;loadChat().catch(fail)}}
 window.egcInboxRefresh?.();
}
$('groupPrivacy').onchange=action(()=>socialAction('privacy','',{privacy:$('groupPrivacy').value}));
function pageParty(){
 const root=$('party');root.querySelector('.pages')?.remove();const members=[...root.querySelectorAll('.partyMember')];memberPage=Math.max(0,Math.min(memberPage,Math.ceil(members.length/2)-1));
 members.forEach((m,i)=>m.hidden=Math.floor(i/2)!==memberPage);root.insertAdjacentHTML('beforeend',pagerHtml(memberPage,members.length,2,'members'));bindPager('members',page=>{memberPage=page;pageParty()});
}
$('friends').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;const f=social?.friends.find(f=>f.id===(b.dataset.chat||b.dataset.personMenu));if(!f)return;
 if(b.dataset.chat){openChat(f);return}
 dialog('<h2>'+esc(f.name)+'</h2><p>ID '+esc(f.id)+'</p><div class="personMenu">'+(social.party===social.id?btn('Convidar ao grupo','invite',f.id):'')+(f.joinable&&social.party!==f.id?btn('Entrar no grupo aberto','join',f.id):'')+'<button class="secondary" id="removeFriend">Desfazer amizade</button><button class="danger" id="blockFriend">Bloquear jogador</button></div>');
 for(const [id,op,label] of [['removeFriend','unfriend','Desfazer amizade'],['blockFriend','block','Bloquear jogador']])$(id).onclick=()=>confirmEGC(label+'?',f.name,async()=>{await socialAction(op,f.id);close()});
};
$('blockedUsers').onclick=action(async()=>{const rows=await api('hub/blocked');function page(i){dialog('<h2>Jogadores bloqueados</h2><div id="blockedList"></div>');listPage('blockedList',rows,4,i,f=>'<div class="friendRow"><b>'+esc(f.name)+'</b><button class="secondary" data-unblock="'+esc(f.id)+'">Desbloquear</button></div>',page,'Sua lista está vazia.');$('blockedList').onclick=action(async e=>{const b=e.target.closest('[data-unblock]');if(b){await socialAction('unblock',b.dataset.unblock);$('blockedUsers').click()}})}page(0)});
$('inviteFriends').onclick=()=>{
 const rows=(social?.friends||[]).filter(f=>f.accepted&&!social.members.some(m=>m.id===f.id));let query='';
 function show(page){const filtered=rows.filter(f=>(f.name+' '+f.id).toLowerCase().includes(query));listPage('inviteList',filtered,4,page,f=>'<div class="friendRow"><b>'+esc(f.name)+'</b>'+btn('Convidar','invite',f.id)+'</div>',show,'Nenhum amigo disponível.')}
 dialog('<h2>Convidar ao grupo</h2><input id="inviteQuery" placeholder="Nome ou ID" aria-label="Pesquisar amigo"><div id="inviteList"></div>');$('inviteQuery').oninput=e=>{query=e.target.value.trim().replace(/^(?:id\s*:\s*|#)/i,'').toLowerCase();show(0)};show(0);
};
function closeChat(){chatTicket++;chatFriend=null;chatBatch=[];chatHistory=[];chatPage=0;$('chatRows').replaceChildren();$('chatText').value='';$('chatDock').hidden=true}
function openChat(f){closeChat();chatFriend=f;$('chatDock').hidden=false;$('chatContent').hidden=false;$('foldChat').textContent=f.name;$('foldChat').setAttribute('aria-expanded','true');chatRevision=f.lastMessage??social.chatRevision;loadChat().catch(fail);$('chatText').focus()}
async function loadChat(before){if(!chatFriend)return;const ticket=++chatTicket;const rows=await api('hub/chat-read',{target:chatFriend.id,before});if(chatTicket!==ticket)return;if(!before){chatHistory=[];const newest=rows.reduce((n,r)=>r.sender!==social.id?Math.max(n,r.id):n,0);
 if(newest&&!$('chatContent').hidden)localStorage.setItem('egc-chat-read:'+social.id+':'+chatFriend.id,String(Math.max(newest,lastRead(chatFriend))));
 }chatBatch=rows;chatPage=Math.max(0,chatParts().length-1);paintChat()}
function chatParts(){
 const pages=[];let page=[],lines=0;
 for(const message of chatBatch){
  const blocks=message.body.split(/\n/);const chunks=[];
  for(let i=0;i<blocks.length;i+=5)chunks.push(...pagesOf(blocks.slice(i,i+5).join('\n'),140));
  for(const body of chunks){
   const cost=1+body.split('\n').reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/26)),0);
   if(page.length&&lines+cost>8){pages.push(page);page=[];lines=0}
   page.push({body,sender:message.sender});lines+=cost;
  }
 }
 if(page.length)pages.push(page);return pages;
}
function paintChat(){
 const parts=chatParts(),messages=parts[chatPage]||[];
 $('chatRows').innerHTML=messages.map(m=>'<div class="chatBubble '+(m.sender===social?.id?'mine':'')+'"><small>'+esc(m.sender===social?.id?'Você':chatFriend.name)+'</small><p>'+esc(m.body)+'</p></div>').join('')||'<p>Comece a conversa.</p>';
 $('chatPages').innerHTML='<button id="older" aria-label="Mensagem anterior" '+(chatPage===0&&chatBatch.length<12?'disabled':'')+'>‹</button><button id="newer" aria-label="Mensagem seguinte" '+(chatPage>=parts.length-1&&!chatHistory.length?'disabled':'')+'>›</button>';
 $('older').onclick=action(async()=>{if(chatPage){chatPage--;paintChat()}else{const prev=chatBatch;chatHistory.push(prev);await loadChat(prev[0].id);if(!chatBatch.length){chatBatch=chatHistory.pop();chatPage=0;paintChat();$('older').disabled=true}}});$('newer').onclick=()=>{if(chatPage<parts.length-1)chatPage++;else{chatBatch=chatHistory.pop();chatPage=0}paintChat()};
}
$('closeChat').onclick=closeChat;$('foldChat').onclick=()=>{$('chatContent').hidden=!$('chatContent').hidden;$('foldChat').setAttribute('aria-expanded',String(!$('chatContent').hidden));if(!$('chatContent').hidden)loadChat().catch(fail)};
$('chatForm').onsubmit=action(async e=>{e.preventDefault();if(!chatFriend)return;const id=chatFriend.id,body=$('chatText').value.trim();if(!body)return;const send=$('chatForm').querySelector('button');if(send.disabled)return;send.disabled=true;try{const rows=await api('hub/chat-send',{target:id,body});if(chatFriend?.id===id){chatTicket++;$('chatText').value='';chatBatch=rows;chatHistory=[];chatPage=chatParts().length-1;paintChat()}}finally{send.disabled=false}});
$('chooseSkin').onclick=action(()=>openSkinInventory());

$('friendForm').onsubmit=action(async e=>{
 e.preventDefault();const query=$('friendTarget').value.trim().replace(/^(?:id\s*:\s*|#)/i,'').trim();
 if(!/^[a-z0-9_]{2,16}$/i.test(query))throw Error('Confira o nome ou ID EGC.');
 const owner=state.socialId;
 let results;
 try{results=await api('hub/search',{query})}
 catch(err){
  if(owner!==state.socialId)return;
  if(!/rota social indisponível|operação desconhecida|pesquisa indisponível/i.test(err.message))throw err;
  const known=social?.friends.find(f=>[f.id,f.name].some(v=>v.toLowerCase()===query.toLowerCase()));
  if(known)results=[known];
  else return confirmEGC('Enviar pedido de amizade?',query+' · Use o nome completo ou ID exato. A pesquisa está indisponível.',async()=>{
   if(owner!==state.socialId)return;
   await socialAction('friend',query);close();$('friendTarget').value='';selectSocial('requests');notice('Pedido processado. Confira a aba Pedidos.');
  });
 }
 if(owner!==state.socialId)return;
 function show(page){dialog('<h2>Pesquisar jogador</h2><p>'+esc(query)+'</p><div id="searchRows"></div>');listPage('searchRows',results,4,page,r=>{
 const f=social?.friends.find(f=>f.id===r.id);
 return '<div class="friendRow"><div><b>'+esc(r.name)+'</b><small>'+esc(r.id)+'</small></div>'+(f?'<small>'+(f.accepted?'Amigo':f.incoming?'Pedido recebido':'Pedido enviado')+'</small>'+(f.accepted&&social.party===social.id&&!social.members.some(m=>m.id===f.id)?btn('Convidar','invite',f.id):''):'<button class="secondary" data-add-player="'+esc(r.id)+'">Adicionar</button>')+'</div>';
 },show,'Nenhum jogador encontrado.');$('searchRows').onclick=action(async ev=>{const b=ev.target.closest('[data-add-player]');if(!b)return;b.disabled=true;try{await socialAction('friend',b.dataset.addPlayer);show(page)}finally{b.disabled=false}})}
 show(0);
});

async function firstStartup(){
 if(state.settings.startupAsked||state.settings.onboarded)return;
 return new Promise(resolve=>{
  dialog('<h2>Iniciar com o Windows?</h2><p>Abra o EGC automaticamente ao entrar no computador.</p><button class="primary" id="startupYes">Sim</button> <button class="secondary" id="startupNo">Não</button>');
  const modal=$('dialog');
  const finish=action(async enabled=>{state.settings=await api('settings',{startup:enabled,startupAsked:true});close()});
  $('startupYes').onclick=()=>finish(true);$('startupNo').onclick=()=>finish(false);
  modal.addEventListener('close',resolve,{once:true});
 });
}
if(window.chrome?.webview){
 document.body.classList.add('nativeChrome');$('windowControls').hidden=false;
 for(const b of $('windowControls').children)b.onclick=()=>chrome.webview.postMessage('window-'+b.dataset.window);
 document.addEventListener('pointerdown',e=>{if(e.button===0&&!e.target.closest('button,input,select')&&(e.target.closest('.topline,.socialHeader')||(!$('entry').hidden&&e.clientY<35)))chrome.webview.postMessage('window-drag')});
}
