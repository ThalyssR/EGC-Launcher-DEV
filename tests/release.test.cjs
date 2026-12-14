const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(__dirname+'/../web/'+f,'utf8');
test('Ordem, convite e pesquisa indisponível',async()=>{
 const html=read('index.html');
 assert.deepEqual([...html.matchAll(/data-social-tab="(\w+)"/g)].map(x=>x[1]),['group','contacts','requests']);
 const source=read('studio.js');
 const snippet=source.slice(source.indexOf("$('friendForm').onsubmit"),source.indexOf('async function firstStartup'));
 const el={friendForm:{},friendTarget:{value:'ID: ABCDEF123456'}};
 let accept,sent;
 const ctx={action:f=>f,$:k=>el[k],state:{socialId:'owner'},social:{friends:[]},api:async()=>{throw Error('Rota social indisponível.')},
 confirmEGC:(title,msg,cb)=>accept=cb,socialAction:async(op,id)=>sent=[op,id].join('/'),close(){},notice(){},selectSocial(){}};
 vm.runInNewContext(snippet,ctx);
 await el.friendForm.onsubmit({preventDefault(){}});
 assert.equal(sent,undefined);
 await accept();
 assert.equal(sent,'friend/ABCDEF123456');
});
test('Galinhas só retornam cinco minutos depois de acabar o bando',()=>{
 let t=100,cb,count=0,enabled=true;
 const box={left:0,top:0,width:600},canvas={style:{},getContext:()=>({clearRect(){}}),getBoundingClientRect:()=>box};
 const ctx={Date:{now:()=>t},performance:{now:()=>t},setInterval(){},requestAnimationFrame:f=>cb=f,
  view:'instance',egcScenes:()=>enabled,localStorage:{getItem(){},setItem(){},removeItem(){}},
  window:{},matchMedia:()=>({matches:true}),voxel:{tex:n=>({naturalWidth:n==='chicken_temperate'?64:0}),smoke(){},sound(){},chicken(){count++}},
  $:key=>key==='cornerMob'?canvas:{hidden:true},document:{body:{append(){}},hasFocus:()=>true,addEventListener(){},querySelector:s=>s==='[none]'?null:s==='.noteShelf'?{getClientRects:()=>[box],getBoundingClientRect:()=>box}:null}};
 vm.runInNewContext(read('chicken.js'),ctx);
 cb(t);assert.equal(count,1);
 ctx.window.egcChicken.bomb(330,87);
 t+=11000;cb(t);t+=288900;cb(t);assert.equal(count,1);
 t+=100;cb(t);assert.equal(count,2);
 enabled=false;t+=100;cb(t);assert.equal(canvas.hidden,true);
});
test('Silêncio ao perder o foco, inclusive sons já iniciados',()=>{
 let active=true,stopped=0;
 const win={addEventListener(n,f){this[n]=f}},controls={};
 Object.assign(win,{window:win,document:{getElementById:k=>controls[k]??={addEventListener(){}},hasFocus:()=>active,addEventListener(){},querySelectorAll:()=>[]},
 localStorage:{getItem:()=>null},Audio:class{pause(){stopped++;this.onpause()}}});
 vm.runInNewContext(read('sounds.js'),win);
 win.egcEffectAudio('test').onplay();assert.equal(stopped,0);
 active=false;win.blur();assert.equal(stopped,1);assert.equal(win.egcAudible(),false);
 win.egcEffectAudio('test').onplay();assert.equal(stopped,2);
});

