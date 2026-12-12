'use strict';
(()=>{
 let active='',marks={},page=0,last='';
 const t=(pt,en)=>language==='en'?en:pt;
 function rows(){
  const key=state?.socialId||'';
  if(key!==active){active=key;page=0;last='';try{marks=JSON.parse(localStorage.getItem('egc-mail-2:'+key)||'{}')}catch{marks={}}}
  if(!key)return [];
  const editorial=editorialItems.filter(n=>n.notify||n.kind==='mail').map(n=>({...n,mark:'post:'+n.id+':'+n.updated}));
  const requests=(social?.friends||[]).filter(f=>!f.accepted&&f.incoming).map(f=>({mark:'friend:'+f.id+':'+(f.requested||0),title:'Solicitação de amizade',body:f.name+' quer adicionar você.',target:f.id,op:'friend',updated:f.requested||0}));
  const invites=(social?.invites||[]).map(f=>({mark:'invite:'+f.id+':'+(f.created||0),title:'Convite para grupo',body:f.name+' convidou você para jogar.',target:f.id,op:'join',updated:f.created||0}));
  return [...requests,...invites,...editorial].filter(n=>marks[n.mark]!=='deleted').sort((a,b)=>b.updated-a.updated);
 }
 function save(){localStorage.setItem('egc-mail-2:'+active,JSON.stringify(marks))}
 function refresh(force=false){
  const items=rows(),unread=items.filter(n=>!marks[n.mark]).length,b=$('unreadCount');b.hidden=!unread;b.textContent=unread>99?'99+':unread;$('bell').title=t('Notificações','Notifications')+' · '+unread;
  if(!force&&(!$('dialog').open||!$('egcInbox')))return;
  page=Math.min(page,Math.max(0,items.length-1));const n=items[page],key=JSON.stringify([n,items.length,page,unread,n&&marks[n.mark]]);
  if(!force&&key===last)return;last=key;
  dialog('<section id="egcInbox"><h2>'+t('Notificações','Notifications')+'</h2>'+(n?'<p>'+unread+' '+t('não lidas','unread')+'</p><article class="inboxItem"><div><h3>'+esc(n.title)+'</h3><p>'+esc(n.body.slice(0,200))+'</p>'+(n.op?'<button class="primary" id="acceptMail">Aceitar</button>':'<button class="secondary" id="openMail">Abrir</button>')+' <button class="secondary" id="deleteMail">Apagar</button></div></article>'+pagerHtml(page,items.length,1,'mail')+'<button class="secondary" id="readAll">Marcar todas como lidas</button> <button class="secondary" id="clearMail">Limpar todas</button>':'<p>Nenhuma notificação.</p>')+'</section>');
  bindPager('mail',i=>{page=i;refresh(true)});if(!n)return;
  $('clearMail').onclick=()=>{for(const row of items)marks[row.mark]='deleted';save();refresh(true)};
  $('readAll').onclick=()=>{for(const row of items)marks[row.mark]='read';save();refresh(true)};
  $('deleteMail').onclick=()=>{marks[n.mark]='deleted';save();refresh(true)};
  if(n.op)$('acceptMail').onclick=action(async()=>{await socialAction(n.op,n.target);marks[n.mark]='deleted';save();refresh(true)});
  else $('openMail').onclick=()=>{marks[n.mark]='read';save();refresh();readNote(n)};
 }
 $('bell').onclick=()=>{page=0;refresh(true)};window.egcInboxRefresh=()=>refresh();
})();
