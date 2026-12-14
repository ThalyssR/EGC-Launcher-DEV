'use strict';
document.addEventListener('contextmenu',e=>{if(!e.target.closest('input,textarea'))e.preventDefault()});
let editorialItems=[],lastFeed=0,slideIndex=0,slides=[],slidePaused=false;
const safeMedia=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
const validColor=(v,f)=>/^#[a-f0-9]{6}$/i.test(v||'')?v:f;
function mediaMarkup(n){const src=safeMedia(n.media);return src?(n.mediaType==='video'?'<video controls preload="metadata" src="'+esc(src)+'"></video>':'<img alt="" src="'+esc(src)+'">'):''}
function pagerHtml(page,total,size,id){
 const pages=Math.ceil(total/size);if(pages<2)return '';
 return '<nav class="pages" aria-label="Páginas"><button data-pager="'+id+'" data-page="'+(page-1)+'" '+(!page?'disabled':'')+' aria-label="Anterior">‹</button><span>'+(page+1)+' / '+pages+'</span><button data-pager="'+id+'" data-page="'+(page+1)+'" '+(page>=pages-1?'disabled':'')+' aria-label="Próxima">›</button></nav>';
}
function bindPager(id,fn){document.querySelectorAll('[data-pager="'+id+'"]').forEach(b=>b.onclick=()=>fn(Number(b.dataset.page)))}
function pagesOf(value,size){const pages=[];let part='';for(const word of String(value||'').match(/\s+|[^\s]{1,45}/gu)||[]){if((part+word).length>size){pages.push(part.trim());part=''}part+=word}if(part.trim())pages.push(part.trim());return pages.length?pages:['']}
function readNote(note,page=0){
 const lines=String(note.body||'').replace(/\r\n?/g,'\n').split('\n'),parts=[];
 for(let i=0;i<lines.length;i+=6)parts.push(...pagesOf(lines.slice(i,i+6).join('\n'),320));
 dialog('<article class="reader">'+mediaMarkup(note)+'<h2>'+esc(note.title)+'</h2><p>'+esc(parts[page])+'</p>'+pagerHtml(page,parts.length,1,'reader')+'</article>');
 bindPager('reader',n=>readNote(note,n));
}
function goPack(id){const p=packs.find(x=>x.id===id);if(!p)return;selected=id;localStorage.setItem('selectedPack',id);openView('instance');drawPacks();visitInstance()}
function activateSlide(n){if(!n)return;if(n.destination==='home'||n.destination==='settings'){openView(n.destination);return}if(n.destination?.startsWith('pack:'))goPack(n.destination.slice(5));else if(safeMedia(n.destination))api('open-link',{url:n.destination}).catch(fail)}
let sliding=false,slideRenderKey='',dragOffset=0;
function slideMarkup(s,current){
 const tag=current&&s.destination?'button':'div';
 return '<'+tag+' class="slide" '+(current?'aria-label="'+esc(s.title||'Destaque')+'"':'aria-hidden="true"')+'><img draggable="false" alt="" src="'+esc(safeMedia(s.media)||'meadow.jpg')+'"><div><h1>'+esc(s.title)+'</h1>'+(s.body?'<p>'+esc(s.body.slice(0,160))+'</p>':'')+'</div></'+tag+'>';
}
function paintSlide(){
 const n=slides.length;
 if(!n)return;
 const s=slides[slideIndex],last=slides[(slideIndex+n-1)%n],next=slides[(slideIndex+1)%n];
 const key=JSON.stringify([last,s,next,n,slideIndex]);
 if(key===slideRenderKey)return;
 slideRenderKey=key;const host=$('slides');
 host.innerHTML=(n>1?slideMarkup(last,false):'')+slideMarkup(s,true)+(n>1?slideMarkup(next,false):'');
 const center=n>1?1:0;
 [...host.children].forEach((panel,index)=>panel.style.left=((index-center)*100)+'%');
 if(s.destination)host.children[center].onclick=()=>activateSlide(s);
 $('slideNav').hidden=n<2;$('slideCount').textContent=(slideIndex+1)+' / '+n;
}
function shiftSlide(step){
 const host=$('slides');if(sliding||!slides.length)return;
 const target=slides.length>1?Math.sign(step):0;
 const finish=()=>{if(target)slideIndex=(slideIndex+target+slides.length)%slides.length;sliding=false;dragOffset=0;host.style.transform='';paintSlide()};
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
 sliding=true;
 const motion=host.animate([{transform:'translateX('+dragOffset+'px)'},{transform:'translateX('+(-target*host.clientWidth)+'px)'}],{duration:220,easing:'ease-out'});
 motion.onfinish=finish;motion.oncancel=finish;
}
function setSlides(){
 const banners=editorialItems.filter(n=>n.kind==='banner'&&safeMedia(n.media)).sort((a,b)=>(a.order||0)-(b.order||0));
 slides=banners.length?banners:packs.length?packs.map(p=>({title:p.name,body:p.description,media:p.wallpaperType==='video'?'':p.wallpaper,destination:'pack:'+p.id})):[{title:'Biblioteca EGC',media:''}];
 slideIndex=Math.min(slideIndex,slides.length-1);paintSlide();
}
window.communityRefresh=async()=>{if(Date.now()-lastFeed<120000)return;lastFeed=Date.now();try{const data=await api('editorial');if(Array.isArray(data))editorialItems=data;setSlides();if(current())communityRenderInstance(current());window.egcInboxRefresh?.()}catch{setSlides()}};
function packButtons(where){
 return packs.map(p=>'<button title="'+esc(p.sideName||p.name)+'" aria-label="'+esc(p.name)+'" class="packTile '+(view==='instance'&&p.id===selected?'active':'')+'" data-pack="'+esc(p.id)+'"><img draggable="false" alt="" src="'+esc(safeMedia(p.iconUrl)||'block.svg')+'"></button>').join('');
}
function replaceChanged(el,html){if(el.dataset.mark===html)return;el.dataset.mark=html;el.innerHTML=html}
window.communityRenderPacks=()=>{const html=packButtons();replaceChanged($('packs'),html);replaceChanged($('packCarousel'),html||'<p>Nenhuma instância publicada.</p>');for(const id of ['railPrev','railNext'])$(id).hidden=packs.length<=5;setSlides()};
function showGallery(rows,index=0){
 const m=rows[index],src=safeMedia(m.src);
 if(!src)return;
 const trailer=m.kind==='youtube',video=m.kind==='video';
 const media=trailer?'<button id="watchTrailer" class="primary">▶ Assistir no YouTube ↗</button>':video?'<video controls playsinline preload="metadata" src="'+esc(src)+'"></video>':'<img alt="Foto '+(index+1)+'" src="'+esc(src)+'">';
 dialog('<section class="egcGallery"><div class="galleryFrame">'+media+'</div><nav class="pages"><button id="prevMedia" aria-label="Anterior">‹</button><span>'+(trailer?'YouTube':video?'Vídeo':'Foto')+' · '+(index+1)+' / '+rows.length+'</span><button id="nextMedia" aria-label="Próxima">›</button></nav></section>');
 $('prevMedia').onclick=()=>showGallery(rows,(index+rows.length-1)%rows.length);
 $('nextMedia').onclick=()=>showGallery(rows,(index+1)%rows.length);
 $('prevMedia').disabled=$('nextMedia').disabled=rows.length===1;
 if(trailer)$('watchTrailer').onclick=action(()=>api('open-link',{url:src}));
}
$('dialog').addEventListener('close',()=>{$('dialogBody').querySelectorAll('video').forEach(v=>{v.pause();v.removeAttribute('src');v.load()})});
window.communityRenderInstance=p=>{
 $('instanceTitle').textContent=p.name;const t=$('instanceTitle');t.className=p.titleEffect==='gradient'?'gradientTitle':p.titleEffect==='rainbow'?'rainbowTitle':'';t.style.setProperty('--title1',validColor(p.titleColor1,'#b6ed7a'));t.style.setProperty('--title2',validColor(p.titleColor2,'#69b9ed'));
 const ico=$('titleIcon'),u=safeMedia(p.titleIcon);ico.hidden=!u;if(u)ico.src=u;
 const art=$('heroArt'),vid=$('heroVideo'),url=safeMedia(p.wallpaper),video=p.wallpaperType==='video'&&!!url;
 art.hidden=video;vid.hidden=!video;const media=video?vid:art,src=url||'forest.jpg';
 if(media.getAttribute('src')!==src)media.src=src;if(!video&&vid.hasAttribute('src')){vid.removeAttribute('src');vid.load()}
 media.style.clipPath='inset('+['Top','Right','Bottom','Left'].map(k=>Math.min(45,Math.max(0,Number(p['crop'+k])||0))+'%').join(' ')+')';media.style.objectFit=p.wallpaperFit==='cover'?'cover':'contain';media.style.transform='scale('+Math.min(2.5,Math.max(.25,(p.wallpaperZoom||100)/100))+')';media.style.transformOrigin=(p.wallpaperX??50)+'% '+(p.wallpaperY??50)+'%';media.parentElement.style.setProperty('background',validColor(p.wallpaperBackground,'#17161c'),'important');media.style.objectPosition=(p.wallpaperX??50)+'% '+(p.wallpaperY??50)+'%';
 $('format').textContent=p.tag1||(p.url?'MODPACK':'VANILLA');$('gameVersion').textContent=p.tag2||'JAVA '+p.minecraft;
 const gallery=(p.gallery||[]).filter(m=>safeMedia(m.src));
 const notes=editorialItems.filter(n=>n.kind==='note'&&n.packId===p.id);
 if(p.log)notes.push({title:'Edição '+p.release,body:p.log,media:p.wallpaperType==='video'?'':p.wallpaper});
 if(gallery.length)notes.unshift({gallery:true,title:'Galeria · '+gallery.length,media:gallery.find(m=>m.kind==='image')?.src||p.wallpaper});
 const layout=$('library');
 for(const [selector,key] of [['.instanceHeading','titleAlign'],['#description','descriptionAlign'],['.heroActions','buttonsAlign']]){
  const value=p[key],style=layout.querySelector(selector).style;
  style.alignSelf=({start:'flex-start',center:'center',end:'flex-end'})[value]||'auto';
  style.textAlign=({start:'left',center:'center',end:'right'})[value]||'inherit';
 }
 layout.dataset.anchor=p.contentAnchor||'bottom-left';layout.dataset.side=p.profileSide||'right';
 layout.dataset.lock=String(p.frameLocked!==false);layout.dataset.empty=String(notes.length===0);
 layout.style.setProperty('--notes-size',Math.max(100,Math.min(200,p.notesHeight||145))+'px');
 layout.style.setProperty('--profile-size',Math.max(20,Math.min(34,p.profileWidth||24))+'%');
 layout.style.setProperty('--avatar-scale',Math.max(.8,Math.min(1.4,(p.avatarScale||115)/100)));
 const host=$('noteCards');replaceChanged(host,notes.map((n,i)=>'<button class="noteCard" data-note="'+i+'"><img loading="lazy" draggable="false" alt="" src="'+esc((n.mediaType!=='video'&&safeMedia(n.media))||'forest.jpg')+'"><b>'+esc(n.title)+'</b><span>↗</span></button>').join('')||'<p>Nenhuma nota publicada.</p>');
 host.onclick=e=>{const b=e.target.closest('[data-note]');if(b){const n=notes[b.dataset.note];if(n.gallery)showGallery(gallery);else readNote(n)}};
};
function drag(el,axis,swipe){
 let start=null,offset=0,moved=false;
 const pos=e=>axis==='x'?e.clientX:e.clientY,prop=axis==='x'?'scrollLeft':'scrollTop';
 el.onpointerdown=e=>{if(e.button!==0||e.target.closest('#slideNav')||(swipe&&sliding))return;start=pos(e);offset=el[prop];moved=false};
 el.onpointermove=e=>{if(start===null)return;const dx=pos(e)-start;if(Math.abs(dx)>6){moved=true;el.setPointerCapture(e.pointerId);if(swipe&&slides.length>1){dragOffset=Math.max(-el.clientWidth,Math.min(el.clientWidth,dx));$('slides').style.transform='translateX('+dragOffset+'px)'}else if(!swipe)el[prop]=offset-dx}};
 el.onpointerup=e=>{if(start!==null&&moved&&swipe)shiftSlide(Math.abs(pos(e)-start)>26?(pos(e)>start?-1:1):0);start=null};
 el.onpointercancel=()=>{if(swipe&&dragOffset)shiftSlide(0);start=null};el.onpointerleave=()=>{if(!moved)start=null};
 el.addEventListener('click',e=>{if(moved){e.preventDefault();e.stopImmediatePropagation();moved=false}},true);
 if(!swipe)el.addEventListener('wheel',e=>{e.preventDefault();el[prop]+=e.deltaY||e.deltaX},{passive:false});
}
for(const [id,prev,next,axis] of [['packs','railPrev','railNext','y'],['packCarousel','shelfPrev','shelfNext','x'],['noteCards','notePrev','noteNext','x']]){
 const el=$(id);drag(el,axis,false);for(const [b,dir] of [[prev,-1],[next,1]])$(b).onclick=()=>el.scrollBy({[axis==='x'?'left':'top']:dir*(axis==='x'?el.clientWidth:el.clientHeight),behavior:'smooth'});
}
drag($('spotlight'),'x',true);$('slidePrev').onclick=()=>shiftSlide(-1);$('slideNext').onclick=()=>shiftSlide(1);
setInterval(()=>{if(!document.hidden&&!$('home').hidden&&$('entry').hidden&&!$('spotlight').matches(':hover,:focus-within')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)shiftSlide(1)},6500);
$('windowPreset').value=localStorage.getItem('windowPreset')||'normal';$('windowPreset').onchange=action(async()=>{const preset=$('windowPreset').value;await api('window-preset',{preset});localStorage.setItem('windowPreset',preset)});
