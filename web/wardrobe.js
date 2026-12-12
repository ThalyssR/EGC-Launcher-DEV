'use strict';
async function readSkinPng(file){
 if(file.size>8*1024*1024)throw Error('O arquivo passa de 8 MB. Exporte uma textura PNG menor.');
 const header=new Uint8Array(await file.slice(0,26).arrayBuffer());
 if(header.length<26||header.slice(0,8).join()!=='137,80,78,71,13,10,26,10'||String.fromCharCode(...header.slice(12,16))!=='IHDR'){
  const type=String.fromCharCode(...header.slice(8,12))==='WEBP'?'WebP':header[0]===255&&header[1]===216?'JPEG':'outro formato';
  throw Error('O arquivo contém '+type+'. Exporte a textura como PNG. Mudar o nome do arquivo não converte a imagem.')
 }
 const dim=new DataView(header.buffer),w=dim.getUint32(16),h=dim.getUint32(20),legacy=w===2*h;
 if(w<64||w>4096||(!legacy&&w!==h))
  throw Error('PNG de '+w+' × '+h+' px. Use a textura aberta da skin em 64 × 64, 64 × 32 ou uma ampliação com a mesma proporção. Uma foto do personagem não serve.');
 // Use pixel dimensions, independent of the filename, DPI, or viewer's zoom.
 const blob=file.slice(0,file.size,'image/png');
 let img;
 try{img=await createImageBitmap(blob,{imageOrientation:'from-image',colorSpaceConversion:'none'})}
 catch{throw Error('Não foi possível decodificar o PNG. Exporte a textura novamente.')}
 try{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const g=canvas.getContext('2d',{willReadFrequently:true});g.imageSmoothingEnabled=false;
  g.drawImage(img,0,0,64,legacy?32:64);
  const pixels=g.getImageData(0,0,64,64);
  function transparent(x,y,w,h){
   for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)if(pixels.data[(j*64+i)*4+3])return false;
   return true
  }
  if(transparent(0,0,64,64))throw Error('O PNG está completamente transparente.');
  if(legacy){
   // Mirror each face separately. Left and right faces exchange places.
   for(const [sx,dx] of [[0,16],[40,32]]){
    const flip=(src,dest,y,h)=>{
     for(let j=0;j<h;j++)for(let i=0;i<4;i++){
      const a=((16+y+j)*64+sx+src+i)*4,b=((48+y+j)*64+dx+dest+3-i)*4;
      pixels.data.set(pixels.data.subarray(a,a+4),b)
     }
    };
    flip(4,4,0,4);flip(8,8,0,4);
    flip(8,0,4,12);flip(4,4,4,12);flip(0,8,4,12);flip(12,12,4,12)
   }
   g.putImageData(pixels,0,0)
  }
  const slim=!legacy&&transparent(54,20,2,12)&&transparent(46,52,2,12)
   &&!transparent(44,20,3,12)&&!transparent(36,52,3,12);
  return {skin:canvas.toDataURL('image/png'),slim}
 }finally{img.close()}
}

async function openSkinInventory(){
 const data=await api('skin-inventory');
 const modes=[
  ['egc','EGC','Mostra seu PNG no launcher e no jogo para amigos e membros da party com EGC atualizado.'],
  ['friends','Só no launcher','Usa o PNG no perfil e na lista de amigos. No jogo, mantém a aparência da conta.'],
  ['microsoft','Microsoft','Usa a skin da sua conta Minecraft. Você continua vendo as skins EGC dos amigos.']
 ];
 const buttons=modes.map(([id,label,hint])=>'<div class="skinMode"><button data-mode="'+id+'" aria-pressed="'+(data.mode===id)+'">'+label+'</button><span tabindex="0" aria-label="'+hint+'" data-help="'+hint+'">?</span></div>').join('');
 dialog('<div class="skinRoom"><h2>Inventário de skins</h2><div class="skinModes">'+buttons+'</div><div class="skinShelf"><h3>Minhas skins</h3><label class="fileButton">+ Importar PNG<input type="file" accept="image/png,.png" id="addPng"></label></div><p role="status" id="skinHint"></p><div class="looks"></div></div>');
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
 const hint=$('skinHint');
 if(data.pending){
  hint.textContent='Salva neste PC. Aguardando sincronização com o Hub EGC.';
  const poll=async()=>{
   if(!room.isConnected||!$('dialog').open||!hint.textContent.startsWith('Salva neste PC'))return;
   try{
    if(!(await api('skin-inventory')).pending){hint.textContent='Skin sincronizada com o Hub EGC.';return}
   }catch{}
   setTimeout(poll,5000)
  };
  setTimeout(poll,5000)
 }
 $('addPng').onchange=action(async e=>{
  const input=e.target,file=input.files[0];if(!file||busy)return;
  input.value='';input.disabled=true;hint.textContent='Lendo a textura…';
  try{
   const imported=await readSkinPng(file);
   if(!room.isConnected||!$('dialog').open)return;
   const owned=data.items.find(item=>item.skin===imported.skin);
   await change({skin:imported.skin,slim:owned?!!owned.slim:imported.slim,name:file.name.replace(/\.png$/i,''),mode:data.mode==='friends'?'friends':'egc'})
  }catch(error){hint.textContent=error.message||'Falha ao importar o PNG.'}
  finally{input.disabled=false}
 })
}
