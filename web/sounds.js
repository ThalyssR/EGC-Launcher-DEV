(() => {
    const toggle = document.getElementById("uiSounds");
    const key = "egc.interfaceSounds";
    let context;
    const scenes=document.getElementById('sceneEffects');
    scenes.checked=localStorage.getItem('egc.scenes')!=='off';
    window.egcScenes=()=>scenes.checked;
    window.egcAudible=()=>!document.hidden&&document.hasFocus()&&toggle.checked;
    const playing=new Set();
    window.egcEffectAudio=url=>{
        const a=new Audio(url);
        a.onplay=()=>{if(!egcAudible()||!egcScenes())a.pause();else playing.add(a)};
        a.onpause=()=>playing.delete(a);
        return a;
    };
    function quiet(){
        for(const a of playing)a.pause();
        playing.clear();
        document.querySelectorAll('video:not([muted])').forEach(video=>video.pause());
        if(context){const old=context;context=null;old.close().catch(()=>{});lastClick=-Infinity}
    }
    window.addEventListener('blur',quiet);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)quiet()});
    scenes.onchange=()=>{localStorage.setItem('egc.scenes',scenes.checked?'on':'off');if(!scenes.checked)quiet()};
    toggle.addEventListener('change',()=>{if(!egcScenes()||!egcAudible())quiet()});
    const slider=document.getElementById('effectsVolume'), output=document.getElementById('effectsVolumeOut');
    let level=Math.max(0,Math.min(100,Number(localStorage.getItem('egc.effectsVolume')??25)||0));
    slider.value=level;output.value=level+'%';slider.oninput=()=>{level=Number(slider.value);output.value=level+'%';localStorage.setItem('egc.effectsVolume',String(level));};
    const factor=()=>level/100;
    let lastClick = -Infinity;
    toggle.checked = localStorage.getItem(key) !== "off";

    function note(start, frequency, duration, peak) {
        const tone = context.createOscillator();
        const volume = context.createGain();
        tone.type = "sine";
        tone.frequency.setValueAtTime(frequency, start);
        tone.frequency.exponentialRampToValueAtTime(frequency * 0.82, start + duration);
        volume.gain.setValueAtTime(0.0001, start);
        volume.gain.exponentialRampToValueAtTime(Math.max(.0001,peak*factor()), start + 0.005);
        volume.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        tone.connect(volume).connect(context.destination);
        tone.onended = () => { tone.disconnect(); volume.disconnect(); };
        tone.start(start);
        tone.stop(start + duration);
    }

    async function play(selection) {
        if (!egcAudible() || performance.now() - lastClick < 65) return;
        lastClick = performance.now();
        try {
            context ??= new AudioContext();
            if (context.state === "suspended") await context.resume();
            if (context.state !== "running" || !toggle.checked) return;
            const now = context.currentTime;
            note(now, selection ? 530 : 430, 0.047, 0.024);
            if (selection) note(now + 0.037, 685, 0.058, 0.016);
        } catch { /* O clique continua funcionando sem dispositivo de áudio. */ }
    }

    const arrowBuffers={};
    window.egcPrimeArrowAudio=()=>{
        if(!egcScenes()||!egcAudible())return;
        try{context??=new AudioContext();context.resume().catch(()=>{});for(const event of ['shoot','hit','snow','snowhit','explode','fuse','break'])if(!arrowBuffers[event])arrowBuffers[event]=fetch(['break','fuse','explode'].includes(event)?'terrain/'+event+'.ogg':'/audio/arrow/'+event).then(r=>{if(!r.ok)throw Error();return r.arrayBuffer()}).then(raw=>context.decodeAudioData(raw)).catch(()=>null);}catch{}
    };
    window.egcArrowSound=async event=>{
        if(!egcScenes()||!egcAudible()||!context||!level)return;
        try{const b=await arrowBuffers[event];if(!egcScenes()||!egcAudible()||context.state!=='running')return;if(b){const source=context.createBufferSource(),gain=context.createGain();source.buffer=b;gain.gain.value=.25*factor();source.connect(gain).connect(context.destination);source.start();}else{const now=context.currentTime;note(now,['shoot','snow'].includes(event)?370:155,['shoot','snow'].includes(event)?.12:.075,.045);}}catch{}
    };
    document.addEventListener("click", event => {
        if (!event.isTrusted) return;
        const button = event.target.closest("button:not(:disabled)");
        if (button) play(button.hasAttribute("data-view") || button.hasAttribute("data-pack"));
    }, true);
    document.addEventListener("change", event => {
        if (!event.isTrusted) return;
        if (event.target === toggle) localStorage.setItem(key, toggle.checked ? "on" : "off");
        if (event.target.matches("select,input[type=checkbox],input[type=radio]")) play(true);
    }, true);
})();

