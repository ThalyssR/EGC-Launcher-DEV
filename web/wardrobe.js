'use strict';
async function openSkinInventory(){
 const data=await api('skin-inventory');
 const modes=[
  ['egc','EGC','Mostra seu PNG no launcher e no jogo para amigos e membros da party com EGC atualizado.'],
  ['friends','Só no launcher','Usa o PNG no perfil e na lista de amigos. No jogo, mantém a aparência da conta.'],
  ['microsoft','Microsoft','Usa a skin da sua conta Minecraft. Você continua vendo as skins EGC dos amigos.']
 ];
 const buttons=modes.map(([id,label,hint])=>'<div class="skinMode"><button data-mode="'+id+'" aria-pressed="'+(data.mode===id)+'">'+label+'</button><span tabindex="0" aria-label="'+hint+'" data-help="'+hint+'">?</span></div>').join('');
 dialog('<div class="skinRoom"><h2>Inventário de skins</h2><div class="skinModes">'+buttons+'</div><div class="skinShelf"><h3>Minhas skins</h3><label class="fileButton">+ Importar PNG<input type="file" accept="image/png,.png" id="addPng"></label></div><div class="looks"></div><p role="status" id="skinHint"></p></div>');
 const room=document.querySelector('.skinRoom'),grid=room.querySelector('.looks');
 let busy=false;
 async function change(values){
  if(busy)return;
  busy=true;room.inert=true;
  try{
   if(values.mode==='microsoft'&&!data.connected){
    await api('microsoft');awaitingMS=true;msPrevious=state.oauthRevision;window.egcEquipAfterLogin=state.socialId;close();notice('Conclua o login Microsoft no navegador.');return
   }
   await api('launcher-skin',values);
   state=await api('state');profileKey='';drawProfile();nextSocial=0;
   if(room.isConnected&&$('dialog').open)await openSkinInventory()
  }finally{busy=false;room.inert=false}
 }
 for(const b of room.querySelectorAll('[data-mode]'))b.onclick=action(()=>{
  const mode=b.dataset.mode;
  return change({mode,skin:mode==='microsoft'?'':data.active||data.last||data.items[0]?.skin||''})
 });
 const choices=[{name:'Minecraft original',skin:'',original:true},...data.items];
 for(const item of choices){
  const selected=item.original?data.mode==='microsoft':item.skin===data.active;
  const card=document.createElement('article');card.className='look';
  card.innerHTML='<button class="equip" aria-pressed="'+selected+'"><canvas width="200" height="212"></canvas><strong>'+esc(item.name)+'</strong></button><div class="lookTools"></div>';
  const equip=card.querySelector('.equip'),tools=card.querySelector('.lookTools'),canvas=card.querySelector('canvas');
  grid.append(card);
  texture('',item.original?data.original:item.skin).then(img=>egcAvatar.preview(canvas,img,item.slim));
  equip.onclick=action(()=>change({skin:item.skin,mode:item.original?'microsoft':data.mode==='friends'?'friends':'egc'}));
  if(item.original){
   tools.textContent=data.connected?'Microsoft':'Conectar Microsoft';continue
  }
  tools.innerHTML='<button class="slimSwitch" role="switch" aria-checked="'+!!item.slim+'"><i></i>Slim</button><button class="eraseSkin" title="Apagar skin" aria-label="Apagar '+esc(item.name)+'"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 9v9m4-9v9"/></svg></button>';
  tools.firstChild.onclick=action(()=>change({skin:item.skin,slim:!item.slim,toggleOnly:true}));
  tools.lastChild.onclick=()=>{
   tools.innerHTML='<button class="eraseConfirm">Apagar?</button><button class="undoErase">Cancelar</button>';
   tools.firstChild.onclick=action(()=>change({skin:item.skin,delete:true}));
   tools.lastChild.onclick=action(openSkinInventory)
  }
 }
 $('skinHint').textContent=data.mode!=='microsoft'&&!data.active?(data.items.length?'Escolha uma skin para vestir.':'Importe um PNG para vestir sua primeira skin EGC.'):'';
 $('addPng').onchange=action(async e=>{
  const file=e.target.files[0];if(!file)return;
  if(file.size>1048576||new Uint8Array(await file.slice(0,8).arrayBuffer()).join()!=='137,80,78,71,13,10,26,10')throw Error('Escolha um PNG de até 1 MB.');
  const img=await createImageBitmap(file);
  try{
   if(img.width<64||img.width>1024||img.width%64||![img.width,img.width/2].includes(img.height))throw Error('Use o formato de skin Minecraft.');
   const c=document.createElement('canvas');c.width=64;c.height=img.height===img.width?64:32;
   const g=c.getContext('2d');g.imageSmoothingEnabled=false;g.drawImage(img,0,0,c.width,c.height);
   await change({skin:c.toDataURL('image/png'),name:file.name.replace(/\.png$/i,''),mode:data.mode==='friends'?'friends':'egc'})
  }finally{img.close()}
 })
}
