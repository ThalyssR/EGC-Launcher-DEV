class PartyVoice {
 constructor(request,notify){this.request=request;this.notify=notify;this.peers=new Map();this.pendingIce=new Map();this.hearing=true;this.prefs=JSON.parse(localStorage.getItem('egcAudio')||'{}');this.volumes=this.prefs.volumes||{};this.talking=new Set();this.epoch=0;this.queue=Promise.resolve();this.room=null}
 save(){localStorage.setItem('egcAudio',JSON.stringify({...this.prefs,volumes:this.volumes}))}
 async context(){if(!this.ctx)this.ctx=new AudioContext();if(this.ctx.state==='suspended')await this.ctx.resume();return this.ctx}
 analyser(ctx,src){const node=ctx.createAnalyser();node.fftSize=512;src.connect(node);return node}
 level(node){if(!node)return 0;const buf=new Uint8Array(node.fftSize);node.getByteTimeDomainData(buf);let sum=0;for(const b of buf)sum+=((b-128)/128)**2;return Math.sqrt(sum/buf.length)}
 async mic(){if(this.source){await this.stopMic();return}await this.startMic()}
 async gateModule(ctx){
  if(!this.worklet)this.worklet=(async()=>{const r=await fetch('gate.js');if(!r.ok)throw Error('Falha ao carregar o processamento de voz.');const url=URL.createObjectURL(new Blob([await r.text()],{type:'text/javascript'}));try{await ctx.audioWorklet.addModule(url)}finally{URL.revokeObjectURL(url)}})().catch(e=>{this.worklet=null;throw e});
  await this.worklet
 }
 async startMic(){
  const epoch=this.epoch;const ctx=await this.context();await this.gateModule(ctx);const p=this.prefs;
  const constraints={noiseSuppression:p.noise!==false,echoCancellation:p.noise!==false,autoGainControl:false};
  let input;try{input=await navigator.mediaDevices.getUserMedia({audio:{...constraints,deviceId:p.inputDevice?{exact:p.inputDevice}:undefined}})}catch(e){if(!p.inputDevice||!['NotFoundError','OverconstrainedError'].includes(e.name))throw e;this.notify('Microfone selecionado indisponível. Usando o padrão do Windows.');input=await navigator.mediaDevices.getUserMedia({audio:constraints})}
  for(const track of input.getAudioTracks())track.addEventListener('ended',()=>{if(this.input===input){this.stopMic().catch(()=>{});this.notify('Microfone desconectado. Escolha outro e ligue novamente.')}});
  if(this.epoch!==epoch||!this.room){input.getTracks().forEach(t=>t.stop());return}
  this.input=input;this.source=ctx.createMediaStreamSource(input);this.meter=this.analyser(ctx,this.source);this.micGain=ctx.createGain();this.gate=new AudioWorkletNode(ctx,'egc-voice-gate');this.gate.port.onmessage=e=>this.localSpeaking=e.data;this.gate.port.postMessage(.003+(100-Number(p.sensitivity??100))*.0007);this.comp=ctx.createDynamicsCompressor();this.out=ctx.createMediaStreamDestination();
  this.source.connect(this.micGain).connect(this.gate).connect(this.comp).connect(this.out);this.micGain.gain.value=(p.gain??100)/100;
  await Promise.all([...this.peers.values()].map(x=>x.audio?.sender.replaceTrack(this.out.stream.getAudioTracks()[0])));this.changed?.()
 }
 async stopMic(){await Promise.allSettled([...this.peers.values()].map(p=>p.audio?.sender.replaceTrack(null)));this.input?.getTracks().forEach(t=>t.stop());this.out?.stream.getTracks().forEach(t=>t.stop());for(const n of [this.source,this.meter,this.micGain,this.gate,this.comp])n?.disconnect();this.source=this.meter=this.input=this.out=this.gate=null;this.localSpeaking=false;this.changed?.()}
 async signal(id,signal){return this.request('hub/signal',{target:id,signal})}
 async add(id,offerer=false){
  const pc=new RTCPeerConnection({iceServers:this.ice||[]});const p={pc,id};this.peers.set(id,p);
  if(typeof partyFiles!=='undefined'&&pc.createDataChannel){
   if(offerer)partyFiles.attach(id,pc.createDataChannel('egc-party-v1'));
   else pc.ondatachannel=e=>partyFiles.attach(id,e.channel)
  }
  if(offerer){
   p.audio=pc.addTransceiver('audio',{direction:'sendrecv'});await this.attach(p)
  }
  pc.onicecandidate=e=>{if(e.candidate)this.signal(id,{candidate:e.candidate.toJSON()}).catch(()=>{})};
  pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')this.notify('Conexão de voz falhou. Confira a configuração TURN da comunidade.')};
  pc.ontrack=e=>{if(e.track.kind==='audio')this.receiveAudio(p,new MediaStream([e.track])).catch(e=>this.notify(e.message))};
  return p
 }
 async attach(p){if(this.out)await p.audio.sender.replaceTrack(this.out.stream.getAudioTracks()[0]);}
 async receiveAudio(p,stream){
  // Um elemento de entrada mantém o track WebRTC ativo no Chromium.
  p.input=document.createElement('audio');p.input.muted=true;p.input.autoplay=true;p.input.srcObject=stream;p.input.play().catch(()=>{});
  const ctx=await this.context();if(!this.peers.has(p.id))return;p.source=ctx.createMediaStreamSource(stream);p.meter=this.analyser(ctx,p.source);p.gain=ctx.createGain();p.comp=ctx.createDynamicsCompressor();p.comp.threshold.value=-4;p.comp.ratio.value=14;p.dest=ctx.createMediaStreamDestination();p.source.connect(p.gain).connect(p.comp).connect(p.dest);
  p.output=document.createElement('audio');p.output.autoplay=true;p.output.srcObject=p.dest.stream;document.body.append(p.output);this.volume(p.id,this.volumes[p.id]??100,false);await this.sink(p);await p.output.play().catch(()=>this.notify('Clique em Áudio na party para ouvir a chamada.'))
 }
 async sink(p,notify=true){if(!p.output?.setSinkId)return;try{await p.output.setSinkId(this.prefs.outputDevice||'')}catch(e){await p.output.setSinkId('').catch(()=>{});if(notify)this.notify('Saída selecionada indisponível. Usando a saída padrão do Windows.')}}
 volume(id,n,persist=true){n=Math.min(200,Math.max(0,Number(n)));this.volumes[id]=n;const p=this.peers.get(id);if(p?.gain)p.gain.gain.value=this.hearing?n/100:0;if(persist)this.save()}
 async sound(){await this.context();this.hearing=!this.hearing;for(const id of this.peers.keys())this.volume(id,this.volumes[id]??100,false);this.changed?.()}
 async configure(key,value){this.prefs[key]=value;this.save();if(key==='outputDevice')await Promise.all([...this.peers.values()].map(p=>this.sink(p)));if(key==='sensitivity'&&this.gate)this.gate.port.postMessage(.003+(100-Number(value))*.0007);if(key==='gain'&&this.micGain)this.micGain.gain.value=value/100;if(['inputDevice','noise'].includes(key)&&this.source){await this.stopMic();await this.startMic()}}
 async handle(id,s){
  if(!this.room||!this.members.has(id))return;let p=this.peers.get(id)||await this.add(id);
  if(s.description){await p.pc.setRemoteDescription(s.description);for(const ice of this.pendingIce.get(id)||[])await p.pc.addIceCandidate(ice);this.pendingIce.delete(id);if(s.description.type==='offer'){
   for(const t of p.pc.getTransceivers()){const kind=t.receiver.track.kind;if(kind==='audio'){p.audio=t;t.direction='sendrecv'}else t.direction='inactive'}
   await this.attach(p);await p.pc.setLocalDescription(await p.pc.createAnswer());await this.signal(id,{description:p.pc.localDescription.toJSON()})}}
  else if(s.candidate){if(p.pc.remoteDescription)await p.pc.addIceCandidate(s.candidate);else{const pending=this.pendingIce.get(id)||[];pending.push(s.candidate);this.pendingIce.set(id,pending)}}
 }
 drop(id){const p=this.peers.get(id);if(!p)return;p.pc.close();p.output?.remove();if(p.input)p.input.srcObject=null;for(const n of [p.source,p.meter,p.gain,p.comp])n?.disconnect();this.peers.delete(id);this.pendingIce.delete(id)}
 async sync(data,ice){this.ice=ice;this.self=data.id;
  if(this.room!==data.party){this.epoch++;for(const id of [...this.peers.keys()])this.drop(id);await this.stopMic();this.hearing=true;this.room=data.party}
  const sessions=new Map(data.members.map(m=>[m.id,m.session]));
  for(const id of this.peers.keys())if(this.sessions?.has(id)&&this.sessions.get(id)!==sessions.get(id))this.drop(id);
  this.sessions=sessions;this.members=new Set(data.members.map(m=>m.id));for(const id of this.peers.keys())if(!this.members.has(id))this.drop(id);
  for(const id of this.members){if(id===this.self||this.peers.has(id)||this.self>id)continue;const p=await this.add(id,true);await p.pc.setLocalDescription(await p.pc.createOffer());await this.signal(id,{description:p.pc.localDescription.toJSON()})}
 }
 routeState(){const connected=[...this.peers].filter(([id,p])=>p.pc.connectionState==='connected').map(([id])=>id);return {mic:!!this.source,hearing:this.hearing,connected,audible:this.hearing?connected.filter(id=>{const p=this.peers.get(id);return (this.volumes[id]??100)>0&&p.output&&!p.output.paused&&this.ctx?.state==='running'&&p.pc.connectionState==='connected'&&p.audio?.receiver.track.readyState==='live'&&!p.audio.receiver.track.muted}):[]}}
 sample(){this.talking.clear();if(!this.room)return;
  if(this.localSpeaking)this.talking.add(this.self);
  for(const [id,p] of this.peers)if(this.level(p.meter)>.01)this.talking.add(id)
 }
}

