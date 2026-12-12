function worldInvite(data){
 const running=state.job.phase==='playing';
 dialog('<h2>Mundo LAN da party</h2><p>O líder convidou você para o mundo em <b>'+esc(data.address)+'</b>. '+(running?'Com o jogo aberto, use Conexão direta no menu multijogador.':'A instância será aberta neste endereço.')+'</p><button id="acceptWorld" class="primary">'+(running?'Copiar endereço':'Entrar no mundo')+'</button><button id="declineWorld" class="secondary">Agora não</button>');
 $('declineWorld').onclick=close;
 $('acceptWorld').onclick=action(async()=>{if(running)await navigator.clipboard.writeText(data.address);else{state.job=await api('play',{id:data.id,world:data.address});drawJob()}close()})
}
async function shareWorld(){
 const list=[...packs.filter(p=>!p.maintenance),...await api('survival-list')];
 if(!list.length){notice('Cadastre uma instância disponível no painel.');return}
 dialog('<h2>Convidar para mundo LAN</h2><p>Abra seu mundo para LAN. Na mesma rede ou no Radmin VPN, use IP e porta. Para amigos em outra rede, o mod e4mc no anfitrião fornece um endereço público.</p><form id="worldForm"><label>Instância<select id="worldPack">'+list.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label><label>Endereço do mundo<input id="worldAddress" required placeholder="Endereço do e4mc ou IP:porta"></label><button class="primary">Convidar a party</button></form>');
 $('worldPack').value=state.job.pack||selected||list[0].id;
 $('worldForm').onsubmit=action(async()=>{await api('hub/world',{id:$('worldPack').value,address:$('worldAddress').value.trim()});close();notice('Convite enviado para a party.')})
}

