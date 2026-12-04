'use strict';
// Per-account, per-edition local inbox. Opening does not mark messages read.
(()=>{
const bell=$('bell'), count=$('unreadCount'), root=$('dialogBody');
const locale=language==='en'?'en':'pt-BR';
const t=(pt,en)=>locale==='en'?en:pt;
function key(){const p=state?.settings?.profile;return 'egc-inbox-v1:'+ (p?`${p.mode}:${p.uuid||String(p.name||'').toLowerCase()}`:'anonymous')}
let activeKey='',store={local:[],status:{}};
function load(){const k=key();if(k===activeKey)return;activeKey=k;try{const v=JSON.parse(localStorage.getItem(k)||'null');store=v&&Array.isArray(v.local)&&v.status&&typeof v.status==='object'?v:{local:[],status:{}}}catch{store={local:[],status:{}}}}
function save(){try{localStorage.setItem(activeKey,JSON.stringify(store))}catch{}}
function remoteItems(){return (Array.isArray(editorialItems)?editorialItems:[]).filter(n=>n.notify&&typeof n.id==='string').map(n=>({id:'r:'+n.id+':'+n.updated,title:n.title,message:n.body,icon:n.icon,media:n.media,mediaType:n.mediaType,at:Number(n.updated||n.created)*1000,remote:true,legacy:'mail:'+n.id+':'+n.updated}))}
function records(){load();return [...remoteItems(),...store.local].filter(n=>!store.status[n.id]?.deleted).sort((a,b)=>(b.at||0)-(a.at||0))}
function isRead(n){const mark=store.status[n.id];if(mark)return !!mark.read;return !!(n.legacy&&localStorage.getItem(n.legacy))}
function updateBadge(){const rows=records(),unread=rows.filter(n=>!isRead(n)).length;count.hidden=!unread;count.textContent=unread>99?'99+':String(unread);bell.classList.toggle('unread',!!unread);bell.title=t('Notificações','Notifications')+(unread?` · ${unread} ${t('não lidas','unread')}`:'');bell.setAttribute('aria-label',bell.title);return rows}
function date(n){if(!Number.isFinite(n.at)||n.at<=0)return t('Data indisponível','Date unavailable');return new Date(n.at).toLocaleString(locale,{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}
function render(){const rows=updateBadge();const unread=rows.filter(n=>!isRead(n)).length;
const html=`<section id="egcInbox" class="inbox"><header class="inboxHead"><div><div class="overline">EGC LAUNCHER / ${t('CORREIO','INBOX')}</div><h2>${t('Notificações','Notifications')}</h2><p>${unread} ${t('não lidas','unread')} · ${rows.length} ${t('mensagens','messages')}</p></div><button class="secondary" data-inbox-all ${unread?'':'disabled'}>${t('Marcar todas como lidas','Mark all as read')}</button></header><div class="inboxList">${rows.length?rows.map(n=>{const read=isRead(n);return `<article class="inboxItem ${read?'':'isUnread'}"><div class="inboxIcon">${n.icon?esc(n.icon):'<img src="cat.svg" alt="">'}</div><div class="inboxContent"><div class="inboxMeta"><span>${n.remote?'EGC Launcher':t('Sistema','System')}</span><time>${esc(date(n))}</time>${read?'':'<span class="inboxNew">'+t('Nova','New')+'</span>'}</div><h3>${esc(n.title)}</h3><p>${esc(n.message)}</p>${n.remote?mediaMarkup(n):''}<button type="button" class="inboxRead" data-inbox-toggle="${esc(n.id)}">${read?t('Marcar como não lida','Mark as unread'):t('Marcar como lida','Mark as read')}</button></div><button type="button" class="iconbutton inboxDelete" data-inbox-delete="${esc(n.id)}" title="${t('Apagar','Delete')}" aria-label="${t('Apagar notificação','Delete notification')}">×</button></article>`}).join(''):`<div class="inboxEmpty"><img src="cat.svg" alt=""><h3>${t('Tudo em dia!','All caught up!')}</h3><p>${t('Nenhuma notificação por aqui.','No notifications yet.')}</p></div>`}</div></section>`;
const existing=$('egcInbox');if(existing&&$('dialog').open){const y=existing.querySelector('.inboxList').scrollTop;root.innerHTML=html;$('egcInbox').querySelector('.inboxList').scrollTop=y}else dialog(html)
}
root.addEventListener('click',e=>{if(!$('egcInbox'))return;const b=e.target.closest('[data-inbox-toggle],[data-inbox-delete],[data-inbox-all]');if(!b)return;const rows=records();if(b.hasAttribute('data-inbox-all')){for(const n of rows)store.status[n.id]={read:true}}else{const id=b.dataset.inboxToggle||b.dataset.inboxDelete;const n=rows.find(x=>x.id===id);if(!n)return;if(b.hasAttribute('data-inbox-delete')){if(n.remote)store.status[id]={deleted:true};else{store.local=store.local.filter(x=>x.id!==id);delete store.status[id]}}else store.status[id]={read:!isRead(n)}}save();render()});
bell.onclick=()=>render();
window.egcInboxRefresh=()=>{updateBadge();if($('dialog').open&&$('egcInbox'))render()};
window.egcRecordNotice=(title,message)=>{load();const now=Date.now(),first=store.local[0];if(first&&first.title===String(title)&&first.message===String(message)&&now-first.at<10000)return;store.local.unshift({id:'l:'+crypto.randomUUID(),title:String(title).slice(0,300),message:String(message).slice(0,8000),at:now});for(const n of store.local.splice(100))delete store.status[n.id];save();window.egcInboxRefresh()};
updateBadge();let prior=key();setInterval(()=>{if(prior!==key()){prior=key();window.egcInboxRefresh()}},1000);
})();
