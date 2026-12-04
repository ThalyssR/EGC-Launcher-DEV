class VoiceGate extends AudioWorkletProcessor {
 constructor(){super();this.threshold=.027;this.hold=0;this.open=false;this.gain=0;this.port.onmessage=e=>this.threshold=e.data}
 process(inputs,outputs){
  const input=inputs[0],out=outputs[0];if(!input.length||!out.length)return true;
  const channel=input[0];let energy=0;for(const v of channel)energy+=v*v;
  if(Math.sqrt(energy/channel.length)>this.threshold)this.hold=sampleRate*.18;
  const active=this.hold>0;this.hold=Math.max(0,this.hold-channel.length);
  if(active!==this.open){this.open=active;this.port.postMessage(active)}
  for(let i=0;i<channel.length;i++){this.gain+=((active?1:0)-this.gain)*.004;for(let k=0;k<out.length;k++)out[k][i]=(input[k]||channel)[i]*this.gain}
  return true
 }
}
registerProcessor('egc-voice-gate',VoiceGate)

