"use strict";
const film=$('film'),stage=$('stage'),range=$('detail'),seek=$('seek'),studio=$('desk'),scope=$('scope');
const cuePoints=[[0,'Overture'],[11.42,'The boulevard'],[22.855,'Music shop'],[34.285,'Vertical street'],[45.715,'Mirrors'],[57.145,'The ascent'],[68.59,'Mirror gates'],[80,'Tunnel'],[94.88,'Glass burst'],[100.59,'Overhead street'],[106.284,'Bookshop'],[117.715,'Free fall'],[129.17,'Triptych'],[134.875,'Collapse']];
const act=t=>Math.max(0,cuePoints.filter(c=>c[0]<=t).length-1);
const formatter=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const pressed=(el,b)=>el.setAttribute('aria-pressed',String(!!b));
const statusMsg=s=>$('status').textContent=s;
const position=e=>e.style.setProperty('--progress',100*(e.value-e.min)/(e.max-e.min)+'%');
const channelFor=hz=>hz<125?0:hz<520?1:hz<2100?2:3;
const channels=['Bass','Body','Presence','Air'].map((name,j)=>{
 let div=document.createElement('div');div.className='ch';
 div.innerHTML='<strong>'+name+'</strong><span class="hz">'+['Below 125 Hz','125 to 520 Hz','520 Hz to 2.1 k','Above 2.1 kHz'][j]+'</span><div class="meter"><i></i></div><label class="pair">Level<input aria-label="'+name+' level" type="range" min="-48" max="0" value="0" step=".5"><span></span></label><label class="pair">Pan<input aria-label="'+name+' pan" type="range" min="-100" max="100" value="0"><span></span></label><button class="solo" aria-label="Solo '+name+'">S</button><button class="mute" aria-label="Mute '+name+'">M</button>';
 $('mixer').append(div);
 const [level,pan]=div.querySelectorAll('input'),[s,m]=div.querySelectorAll('button');
 const item={name,div,level,pan,m,s,solo:false,mute:false,meter:div.querySelector('i')};
 level.oninput=pan.oninput=()=>updateMix();level.ondblclick=pan.ondblclick=e=>{e.target.value=0;updateMix()};
 s.onclick=()=>{item.solo=!item.solo;updateMix()};m.onclick=()=>{item.mute=!item.mute;updateMix()};return item;
});
let ctx,score,draw,buffer,master,output,submix,volume=0.85,muted=false,playing=false,starting=false,pack=0,run=0,latency=0;
let clip=null,selected=-1,zoom=4,picks=[],auto=false,detail=1,playhead=0,anchor=0,tracking=false,needs=true,tickId=0,lastFilm=0;
let frameId=-1,lastWave=-1,lastView=0,gen=0,scoreLoaded=false,ready=false,broken=false;
const now=()=>playing?clamp(ctx.currentTime-anchor-latency,0,lengthSec):playhead;
const valueAt=t=>auto?ease(.8,18,t):detail;
const smooth=(p,v)=>{p.cancelScheduledValues(ctx.currentTime);p.setTargetAtTime(v,ctx.currentTime,.008)};
function updateMix(){
 let any=channels.some(c=>c.solo);
 for(let c of channels){
  c.gain=c.mute||(any&&!c.solo)?0:Math.pow(10,c.level.value/20);
  if(+c.level.value===-48)c.gain=0;
  c.div.classList.toggle('off',c.gain===0);pressed(c.s,c.solo);pressed(c.m,c.mute);
  c.level.nextElementSibling.textContent=+c.level.value===-48?'Off':c.level.value+' dB';
  c.pan.nextElementSibling.textContent=+c.pan.value===0?'C':(c.pan.value<0?'L ':'R ')+Math.abs(c.pan.value);
  position(c.level);position(c.pan);
  if(c.route){smooth(c.route.gain,c.gain);smooth(c.balance.pan,c.pan.value/100)}
 }
 needs=true;
}
function resetMix(){
 for(let c of channels){c.level.value=0;c.pan.value=0;c.mute=c.solo=false}
 updateMix();
}
$('reset').onclick=resetMix;
function setVolume(){
 volume=+$('volume').value/100;position($('volume'));pressed($('mute'),muted||!volume);
 $('mute').setAttribute('aria-label',muted||!volume?'Unmute':'Mute');
 if(output)smooth(output.gain,muted?0:volume);
}
$('volume').oninput=()=>{muted=false;setVolume()};
$('mute').onclick=()=>{muted=!muted;if(!volume){$('volume').value=70;muted=false}setVolume()};
// Four linear phase FIR kernels sum to one delayed unit impulse, including at crossovers.
function filters(hz){
 const half=512,N=half*2+1;
 let prev=new Float32Array(N);
 return [125,520,2100,hz/2].map((cut,j)=>{
  const a=new Float32Array(N),h=new Float32Array(N);let sum=0;
  for(let i=0;i<N;i++){
   let x=i-half,w=.42+.5*Math.cos(Math.PI*x/half)+.08*Math.cos(2*Math.PI*x/half);
   a[i]=j===3?+(x===0):w*(x===0?2*cut/hz:Math.sin(period*cut*x/hz)/(Math.PI*x));sum+=a[i];
  }
  for(let i=0;i<N;i++){a[i]/=sum;h[i]=a[i]-prev[i]}prev=a;return h;
 });
}
function setup(){
 try{if('audioSession'in navigator)navigator.audioSession.type='playback'}catch(e){}
 if(!ctx){
  const C=window.AudioContext||window.webkitAudioContext;
  try{ctx=new C({sampleRate:rate})}catch(e){ctx=new C()}
  submix=ctx.createGain();output=ctx.createGain();output.gain.value=muted?0:volume;output.connect(ctx.destination);
  latency=512/ctx.sampleRate;
  filters(ctx.sampleRate).forEach((h,j)=>{
   const c=channels[j],node=ctx.createConvolver(),ir=ctx.createBuffer(1,h.length,ctx.sampleRate);
   ir.getChannelData(0).set(h);node.normalize=false;node.buffer=ir;
   c.route=ctx.createGain();c.balance=ctx.createStereoPanner();
   c.route.gain.value=c.gain;c.balance.pan.value=c.pan.value/100;
   submix.connect(node);node.connect(c.route);c.route.connect(c.balance);c.balance.connect(output);
  });
 }
 return ctx.resume();
}
const script=name=>new Promise((ok,bad)=>{
 const el=document.createElement('script');el.src=name;
 el.onload=()=>{el.remove();ok()};el.onerror=()=>{el.remove();bad(Error(name))};
 document.head.appendChild(el);
});
function gold(offset,encoded){
 const bytes=atob(encoded),L=buffer.getChannelData(0),R=buffer.getChannelData(1);
 for(let i=0,k=offset;i<bytes.length;i+=6,k++){
  L[k]=((bytes.charCodeAt(i)<<8)|(bytes.charCodeAt(i+1)<<16)|(bytes.charCodeAt(i+2)<<24))/2147483648;
  R[k]=((bytes.charCodeAt(i+3)<<8)|(bytes.charCodeAt(i+4)<<16)|(bytes.charCodeAt(i+5)<<24))/2147483648;
 }
 pack+=bytes.length/6;
}
async function loadAll(){
 try{
  await script('score.js');
  score=readScore(window.scoreData);window.scoreData=null;
  scoreLoaded=true;draw=makeSignals(score);needs=true;redraw();
  buffer=new AudioBuffer({numberOfChannels:2,length:frames,sampleRate:rate});
  for(let k=1;k<=3;k++){
   statusMsg('Loading audio  '+k+' / 3');await script('gold'+k+'.js');
  }
  if(pack!==frames)throw Error('Audio data');
  ready=true;statusMsg('24 bit  /  44.1 kHz');return true;
 }catch(e){broken=true;console.error(e);statusMsg('Open the entire folder or use Audio only');return false}
}
function schedule(){
 const r=runCtx;
 if(!r||!playing)return;
 let when=ctx.currentTime;
 if(r.end<when-.001){r.index=Math.min(frames,Math.round((when+.019-anchor)*rate));r.end=anchor+r.index/rate;r.mix=1}
 while(r.end<when+.155&&r.index<frames){
  const x=r.index,n=Math.min(frames-x,2940),t=x/rate;
  const q=valueAt(t+n/rate),target=ease(.8,1,q);
  if(target<1||r.mix<1){
   let block=ctx.createBuffer(2,n,rate);
   const L=block.getChannelData(0),R=block.getChannelData(1);
   const selectedBands=channels.filter(c=>c.gain>0);
   const activeBand=selectedBands.length===1?channels.indexOf(selectedBands[0])+1:0;
   score.render(x,L,R,r.q,q,activeBand);
   for(let k=0;k<n;k++){
    let g=(1-(r.mix+(target-r.mix)*k/n))*.88;
    L[k]=clamp(L[k]*g,-.97,.97);R[k]=clamp(R[k]*g,-.97,.97);
   }
   let s=ctx.createBufferSource();s.buffer=block;s.connect(r.bus);s.start(r.end);
   r.blend.gain.setValueAtTime(r.mix,r.end);
   r.blend.gain.linearRampToValueAtTime(target,r.end+n/rate);
  }
  r.q=q;r.mix=target;r.index+=n;r.end=anchor+r.index/rate;
 }
}
let runCtx=null;
function endTransport(){
 if(!runCtx)return;
 const c=runCtx,t=ctx.currentTime;
 clearInterval(tickId);c.bus.gain.cancelScheduledValues(t);c.bus.gain.setTargetAtTime(0,t,.003);
 try{c.src.stop(t+.022)}catch(e){}
 setTimeout(()=>c.bus.disconnect(),50);runCtx=null;
}
function begin(){
 endTransport();
 if(playhead>=lengthSec-.005)playhead=0;
 const at=Math.round(playhead*rate),t=ctx.currentTime+.04;
 anchor=t-at/rate;
 const bus=ctx.createGain(),blend=ctx.createGain(),src=ctx.createBufferSource();
 bus.gain.value=0;bus.gain.setValueAtTime(0,t);bus.gain.linearRampToValueAtTime(1,t+.009);
 const q=valueAt(playhead),mix=ease(.8,1,q);
 blend.gain.value=mix;
 src.buffer=buffer;src.connect(blend);blend.connect(bus);bus.connect(submix);
 src.start(t,at/rate);runCtx={index:at,end:t,mix,q,blend,bus,src};playing=true;
 schedule();tickId=setInterval(schedule,28);
 syncVideo(playhead,true);needs=true;buttons();
}
function buttons(){
 $('play').setAttribute('aria-label',playing||starting?'Pause':'Play');
 $('play').querySelector('use').setAttribute('href',playing||starting?'#bars':'#triangle');
 stage.classList.toggle('running',playing);
 pressed($('build'),auto);pressed($('full'),!auto&&detail===1);
}
function stop(){
 gen++;starting=false;playhead=now();playing=false;endTransport();film.pause();buttons();needs=true;
}
async function start(){
 if(playing||starting)return;
 stopTone();starting=true;buttons();const token=++gen;
 try{
  const wake=setup();
  if(!stage.hidden)film.play().then(()=>{if(!playing)film.pause()}).catch(()=>{});
  await wake;
  if(!await loaded){stop();return}
  if(token!==gen)return;
  starting=false;begin();
 }catch(err){console.error(err);stop();statusMsg('Use Audio only or open in a current browser')}
}
function toggle(){if(playing||starting)stop();else start()}
function jump(t){
 stopTone();playhead=clamp(t,0,lengthSec);selected=-1;
 if(playing&&playhead>=lengthSec-.005){stop();playhead=lengthSec}
 if(playing)begin();else syncVideo(playhead,true);
 needs=true;
}
function syncVideo(t,force){
 if(stage.hidden){film.pause();return}
 if(film.readyState<1)return;
 const diff=t-film.currentTime;
 if(force||Math.abs(diff)>.155){if(!film.seeking||force)film.currentTime=t;film.playbackRate=1}
 else film.playbackRate=1+clamp(diff*.36,-.04,.04);
 if(playing&&film.paused)film.play().catch(()=>{});
}
function studioOpen(){return !studio.hidden}
const root=document.querySelector('main');
function switchView(){
 const desk=/^#(tracks|studio|inspect)/.test(location.hash),split=location.hash==='#split';
 const wasHidden=stage.hidden;
 studio.hidden=!(desk||split);stage.hidden=desk;$('looks').hidden=desk;
 root.classList.toggle('split',split);
 for(const [tab,active] of [['cityTab',!desk&&!split],['tracksTab',desk],['splitTab',split]]){
  if(active)$(tab).setAttribute('aria-current','page');else $(tab).removeAttribute('aria-current');
 }
 if(studio.hidden)stopTone();
 if(wasHidden!==stage.hidden)syncVideo(now(),true);
 needs=true;redraw();
}
window.addEventListener('hashchange',switchView);
film.addEventListener('loadedmetadata',()=>syncVideo(now(),true));
$('cityTab').onclick=()=>{if(location.hash!=='#city')location.hash='city'};
$('play').onclick=$('screenPlay').onclick=toggle;
$('next').onclick=()=>jump(cuePoints[act(now())+1]?.[0]??0);
$('prev').onclick=()=>{const t=now(),j=act(t);jump(cuePoints[Math.max(0,j-(t<cuePoints[j][0]+1.25?1:0))][0])};
let beforeDrag=false;
seek.oninput=()=>{
 if(!tracking){beforeDrag=playing;tracking=true;stop()}
 jump(+seek.value);redraw();
};
seek.onchange=seek.onblur=()=>{if(!tracking)return;tracking=false;if(beforeDrag)start()};
$('audioOnly').onclick=()=>{stopTone();stop();$('audioOnly').href='mix.m4a#t='+(playhead>=lengthSec?0:playhead.toFixed(3))};
function setDetail(v){auto=false;detail=v;range.value=v*1000;position(range);buttons();needs=true}
$('build').onclick=()=>{stop();resetMix();detail=0;auto=true;jump(0);start()};
$('one').onclick=()=>{stopTone();resetMix();setDetail(0)};
$('full').onclick=()=>{stopTone();resetMix();setDetail(1)};
range.oninput=()=>{stopTone();setDetail(range.value/1000)};
// Scene and visual controls run independently of the audio transport.
const cityLevel=$('cityLevel'),ribbonLevel=$('intensity'),tunnelLevel=$('tunnel');
let mode='scoreMode',previousMode='scoreMode',cuesOn=true,lastCity=50,lastFlow=140;
cuePoints.forEach(([t,name],i)=>$('cue').add(new Option(formatter(Math.round(t))+'   /   '+name,i)));
$('cue').onchange=()=>{jump(cuePoints[+$('cue').value][0]);redraw();$('cue').blur()};
function setLook(){
 for(const [el,id] of [[cityLevel,'cityPct'],[ribbonLevel,'pct'],[tunnelLevel,'flowPct']]){
  position(el);$(id).textContent=el.value+'%';
 }
 film.style.opacity=String(cityLevel.value/100);
 for(const id of ['scoreMode','classic','holdMode'])pressed($(id),mode===id);
 pressed($('cityFade'),+cityLevel.value>0);pressed($('labels'),cuesOn);
 needs=true;
}
function chooseMode(m){
 if(m==='holdMode'&&mode!=='holdMode')previousMode=mode;
 if(m==='classic'){
  if(+tunnelLevel.value)lastFlow=+tunnelLevel.value;
  tunnelLevel.value=0;
  if(!+ribbonLevel.value)ribbonLevel.value=80;
 }else if(!+tunnelLevel.value)tunnelLevel.value=lastFlow;
 mode=m;setLook();
}
function toggleHold(){chooseMode(mode==='holdMode'?previousMode:'holdMode')}
function fadeCity(){
 film.classList.add('sweep');
 if(+cityLevel.value){lastCity=+cityLevel.value;cityLevel.value=0}
 else cityLevel.value=lastCity;
 setLook();
}
$('cityFade').onclick=fadeCity;
cityLevel.oninput=()=>{film.classList.remove('sweep');setLook()};
ribbonLevel.oninput=setLook;
tunnelLevel.oninput=()=>{
 if(+tunnelLevel.value){
  lastFlow=+tunnelLevel.value;
  if(mode==='classic')mode='scoreMode';
 }else mode='classic';
 setLook();
};
$('labels').onclick=()=>{cuesOn=!cuesOn;setLook()};
$('classic').onclick=()=>chooseMode('classic');
$('scoreMode').onclick=()=>chooseMode('scoreMode');
$('holdMode').onclick=()=>chooseMode('holdMode');
$('info').onclick=()=>$('help').showModal();
$('close').onclick=()=>$('help').close();
async function fullscreen(){
 if(document.fullscreenElement){await document.exitFullscreen();return}
 if(stage.classList.contains('big')){stage.classList.remove('big');return}
 if(stage.hidden){location.hash='city';switchView()}
 try{await stage.requestFullscreen()}catch(e){stage.classList.toggle('big')}
}
$('expand').onclick=fullscreen;
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')stage.classList.remove('big');
 if($('help').open||e.target.tagName==='SELECT'||e.metaKey||e.ctrlKey||e.altKey)return;
 if(!stage.hidden&&!e.repeat){
  const fn=({c:fadeCity,t:toggleHold,l:()=>$('labels').click()})[e.key.toLowerCase()];
  if(fn){e.preventDefault();fn();return}
 }
 if(e.target.tagName==='INPUT'&&e.code!=='Space'&&e.key.toLowerCase()!=='f')return;
 if(e.code==='Space'&&(!e.target.matches('button:focus-visible')||e.target.id==='play')){e.preventDefault();toggle()}
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();jump(now()+(e.key==='ArrowRight'?5:-5))}
 if(e.key.toLowerCase()==='f')fullscreen();
});
function canvasBox(canvas){
 const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio||1,2);
 const x=canvas.getContext('2d');
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
  canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
 }
 x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,w,h);return {x,w,h};
}
function timeline(t){
 const {x,w,h}=canvasBox($('wave')),head=w*t/lengthSec;
 for(let i=0;i<w;i+=2.3){
  let v=outline[Math.floor(i/w*outline.length)]/245;
  let y=Math.max(.018,Math.min(.47,v*.52))*h;
  x.fillStyle=i<head?'#ffbc73':'#847f76';
  x.fillRect(i,h/2-y,1.5,2*y);
 }
 x.fillStyle='#d1ad79';for(let c of cuePoints)x.fillRect(w*c[0]/lengthSec,1,1,4);
 x.fillStyle='#fff4d6';x.fillRect(Math.min(head,w-2),0,2,h);
}
function stopTone(){
 if(!clip){selected=-1;return;}
 const c=clip;clip=null;
 c.gain.gain.setTargetAtTime(0,ctx.currentTime,.003);c.src.stop(ctx.currentTime+.027);
 $('listen').textContent='Hear one';$('readout').textContent='Select a line to hear its pitch and envelope.';
 selected=-1;needs=true;
}
async function audition(id){
 if(!scoreLoaded||id==null)return;
 stop();stopTone();selected=id;needs=true;
 await setup();if(id!==selected)return;
 const a=Math.max(score.start[id]-score.hop[id]*2,0),b=Math.min(frames,score.end[id]),n=b-a;
 const buf=ctx.createBuffer(2,Math.max(n+5000,Math.round(rate*.64)),rate);
 const L=buf.getChannelData(0),R=buf.getChannelData(1);
 score.sum(id,a,n,L,R,0,1,1);
 let peak=0;for(let k=0;k<n;k++){
  let f=ease(0,165,k)*ease(n,n-165,k);
  L[k]*=f;R[k]*=f;peak=Math.max(peak,Math.abs(L[k]),Math.abs(R[k]));
 }
 const src=ctx.createBufferSource(),gain=ctx.createGain();
 src.buffer=buf;src.loop=true;gain.gain.value=.135/Math.max(peak,.000001);src.connect(gain);gain.connect(output);
 src.start();clip={src,gain,a,n,t:ctx.currentTime};$('listen').textContent='Stop tone';
 const p=score.first[id],l=score.len[id],freqs=score.f.subarray(p,p+l);
 const hz=[Math.min(...freqs),Math.max(...freqs)].map(n=>n.toFixed(1));
 $('readout').textContent='Sine '+(id+1)+'   /   '+hz.join(' to ')+' Hz   /   '+Math.round(1000*n/rate)+' ms   /   Level matched solo';
}
$('listen').onclick=()=>{
 if(clip){stopTone();return}
 if(!scoreLoaded)return;
 let top=score.voices(Math.min(frames-1,Math.round(now()*rate))).find(v=>channels[channelFor(v.hz)].gain>0);
 if(top)audition(top.i);else $('readout').textContent='No active tone here. Move the playhead or reset the mix.';
};
function plot(t,live){
 const {x,w,h}=canvasBox(scope);if(w===0||h===0)return;
 const head=t*rate,span=zoom*rate,from=clamp(head-span*.45,0,frames-span),to=from+span;
 const X=n=>43+(n-from)*(w-51)/span;
 const Y=f=>8+(h-20)*(1-Math.log(Math.max(10,f)/10)/Math.log(1000));
 x.font='10px Menlo,monospace';x.textBaseline='middle';
 for(let hz of [20,60,125,250,520,1000,2100,4000,8000]){
  if(h<182&&[60,250,1000,4000].includes(hz))continue;
  let y=Y(hz);x.fillStyle='#25292b';x.fillRect(43,y,w-51,1);x.fillStyle='#ada89f';x.fillText(hz<1000?hz:hz/1000+'k',6,y);
 }
 x.fillStyle='#292924';for(let k=Math.ceil(from/(span/8));k*span/8<to;k++)x.fillRect(X(k*span/8),0,1,h);
 let ids=new Set(),active=new Set(live.map(o=>o.i));
 for(let n=from;n<=to+2205;n+=2205)for(let i of score.keys(n))ids.add(i);
 let choice=[],T=['#f18c55','#ffc677','#fbebc3','#a5c3ce'];
 x.save();x.beginPath();x.rect(42,0,w-42,h);x.clip();
 for(let i of ids){
  let a=score.start[i],b=score.end[i],p=score.first[i],hop=score.hop[i],len=score.len[i];
  if(b<from||a-2*hop>to)continue;
  let j0=clamp(Math.floor((from-a)/hop)-1,0,len-1),j1=clamp(Math.ceil((to-a)/hop)+1,0,len-1);
  let chan=channelFor(score.f[p]),c=channels[chan],lvl=0;
  x.beginPath();
  for(let j=j0;j<=j1;j++){
   let f=score.f[p+j],xx=X(a+j*hop),yy=Y(f);
   if(j===j0)x.moveTo(xx,yy);else x.lineTo(xx,yy);
   lvl=Math.max(lvl,score.amp[p+j]);
  }
  let sel=i===selected;
  let g=sel?1:clip?.12:c.gain===0?.052:active.has(i)?.96:.48;
  let a1=clamp((Math.log10(lvl+.000001)+4.75)/3.6);
  x.globalAlpha=sel?1:g*(.13+.87*a1);
  x.strokeStyle=sel?'#fff':T[chan];x.lineWidth=sel?4:.62+1.48*a1*a1;
  x.stroke();
  choice.push(i);
 }
 x.globalAlpha=1;x.fillStyle='#fbf2da';x.fillRect(X(head),0,1.4,h);
 if(clip){
  let t0=((ctx.currentTime-clip.t)%clip.src.buffer.duration)*rate;
  x.fillStyle='#ff9d51';x.fillRect(X(clip.a+Math.min(t0,clip.n)),0,2,h);
 }
 x.restore();picks={X,Y,choice,from,to,w};
}
scope.onclick=e=>{
 if(!picks.choice)return;
 const {X,Y,choice,from,to,w}=picks;
 const r=scope.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
 const sample=from+(x-43)/(w-51)*(to-from);
 let d=22,near;
 for(let id of choice){
  let k=clamp(sample,score.start[id],score.end[id]-score.hop[id]*2),f=score.state(id,k);
  let dist=Math.hypot(x-X(k),y-Y(f.hz))-(clamp((Math.log10(f.a+.000001)+5)/4)*2.9);
  if(dist<d){d=dist;near=id}
 }
 if(near!==undefined)audition(near);else jump(sample/rate);
};
function magnify(r){
 zoom=clamp(zoom*r,.125,8);$('windowLen').textContent=zoom+' s';
 $('plus').disabled=zoom<=.125;$('minus').disabled=zoom>=8;needs=true;
}
$('plus').onclick=()=>magnify(.5);$('minus').onclick=()=>magnify(2);
let lastScope=-100;
function redraw(){
 const immediate=needs;
 const t=now(),frame=Math.floor(t*24);
 if(!needs&&frame===frameId&&!clip)return;
 frameId=frame;needs=false;
 if(!tracking)seek.value=t;
 $('clock').textContent=formatter(t>=lengthSec-.01?144:t);
 const j=act(t);
 if($('cue').selectedIndex!==j&&document.activeElement!==$('cue'))$('cue').selectedIndex=j;
 if(playing&&performance.now()-lastFilm>275){syncVideo(t,false);lastFilm=performance.now()}
 timeline(t);
 if(!score)return;
 if(auto&&t>=18)setDetail(1);
 let q=valueAt(t);if(auto){range.value=q*1000;position(range)}
 let list=score.voices(Math.min(frames-1,Math.round(t*rate)));
 let n=Math.min(list.length,Math.ceil(countAt(q,list.length)));
 let live=list.slice(0,n).filter(v=>channels[channelFor(v.hz)].gain>0);
 let tone=live[0];
 $('voices').textContent=tone?(live.length===1?tone.hz.toFixed(1)+' Hz':live.length+' sines'+(q===1?' · B':'')):'Silent';
 let enabled=channels.filter(c=>c.gain>0);
 const band=enabled.length===1?channels.indexOf(enabled[0])+1:0;
 let displayMix=channels.map(c=>Math.sqrt(c.gain));
 if(band){ let filtered=list.filter(v=>channels[channelFor(v.hz)].gain>0);live=filtered.slice(0,Math.ceil(countAt(q,filtered.length)));tone=live[0];
 $('voices').textContent=tone?(live.length===1?tone.hz.toFixed(1)+' Hz':live.length+' sines'):'Silent';
 }
 if(studioOpen()){
  if(immediate||stage.hidden||performance.now()-lastScope>=58){plot(t,live);lastScope=performance.now()}
  let p=[0,0,0,0];for(let v of live)p[channelFor(v.hz)]+=v.a*v.a;
  channels.forEach((c,j)=>{c.meter.style.width=clamp((10*Math.log10(1e-9+p[j]*c.gain*c.gain)+65)/57)*100+'%'});
 }
 if(!stage.hidden){
  brush.clearRect(0,0,1920,864);brush.lineJoin='bevel';brush.lineCap='round';brush.globalAlpha=1;
  const a=+$('intensity').value*.01;
  const power=mode==='classic'?0:Math.min(1,passage(t,mode==='holdMode')*(+tunnelLevel.value*.01))*(mode==='holdMode'?1:ease(.005,.39,q));
  const text=mode==='classic'?'Original':power<.005?'Waiting':power>.995?'Full depth':'Moving';
  if($('state').textContent!==text)$('state').textContent=text;
  $('state').style.setProperty('--lit',power.toFixed(2));
  if(live.length&&(a>0||+tunnelLevel.value>0)){
   motionLayer.style.opacity="1";
   draw(t,visualArt,live,a,q,band,displayMix,+tunnelLevel.value,mode==='holdMode',cuesOn);
  }
  brush.globalAlpha=1;
 }
}
function loop(stamp){
 if(playing&&now()>=lengthSec-.001){stop();playhead=lengthSec;needs=true;syncVideo(lengthSec,true)}
 if(needs||((playing||clip)&&stamp-lastView>(stage.hidden?60:26))){lastView=stamp;redraw()}
 requestAnimationFrame(loop);
}
window.addEventListener('resize',()=>{needs=true});
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden){ if(playing&&valueAt(now())<1){playhead=now();begin()}needs=true;syncVideo(now(),true) }
});
window.addEventListener('pagehide',()=>{stopTone();stop()});
updateMix();setVolume();position(range);setLook();buttons();switchView();magnify(1);
const loaded=loadAll();
requestAnimationFrame(loop);
