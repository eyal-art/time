"use strict";
// Units used throughout are stereo frames, hertz, linear gain and radians.
const rate=44100, frames=6341792, lengthSec=frames/rate, period=Math.PI*2, rad=period/rate;
const clamp=(n,l=0,h=1)=>Math.min(h,Math.max(l,n));
const ease=(a,b,x)=>{let u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
const countAt=(x,total)=>x>=.8?total:Math.pow(Math.max(1,total),x/.8);
const bands=[[0,22050],[0,125],[125,520],[520,2100],[2100,22050]];
function readScore(data){
 let raw=atob(data),bin=new Uint8Array(raw.length);
 for(let i=0;i<bin.length;i++)bin[i]=raw.charCodeAt(i);
 raw=null;
 let v=new DataView(bin.buffer),n=v.getUint32(0,true),size=v.getUint32(4,true),o=8,k=0;
 const ints=()=>new Int32Array(n),floats=m=>new Float32Array(m);
 const start=ints(),end=ints(),first=ints(),hop=ints(),len=ints(),side=floats(n),f=floats(size),amp=floats(size),pan=floats(size),ph=new Float64Array(size);
 const step=2205,bank=Array.from({length:Math.ceil(frames/step)+1},()=>[]);
 for(let i=0;i<n;i++){
  const s=start[i]=v.getUint32(o,true),h=hop[i]=v.getUint16(o+4,true),l=len[i]=v.getUint16(o+6,true);
  let theta=v.getFloat32(o+8,true);side[i]=v.getFloat32(o+12,true);o+=16;
  const e=end[i]=s+h*(l+1);first[i]=k;
  for(let j=Math.max(0,Math.floor((s-2*h)/step));j<bank.length&&j*step<e;j++)bank[j].push(i);
  for(let j=0;j<l;j++,k++,o+=5){
   f[k]=v.getUint16(o,true)*.1+(h===441?4150:0);
   amp[k]=Math.pow(10,v.getInt16(o+2,true)/80);pan[k]=bin[o+4]*.025;
   theta+=rad*(j?h*f[k-1]+(f[k]-f[k-1])*(h-1)/2:Math.min(s,h*2)*f[k]);
   ph[k]=theta;
  }
 }
 if(k!==size||o!==bin.length)throw Error('Incomplete sine score');
 const keys=x=>bank[clamp(Math.floor(x/step),0,bank.length-1)];
 function state(i,x){
  let u=(x-start[i])/hop[i],j=clamp(Math.floor(u),0,len[i]-1),p=first[i]+j,q=p+(j+1<len[i]?1:0),z=clamp(u-j);
  const taper=u<0?u< -1?.46*(u+2):1+.54*u:u>=len[i]? .46*(len[i]+1-u):u>len[i]-1?1-.54*(u-len[i]+1):1;
  const a=(amp[p]+(amp[q]-amp[p])*z)*Math.max(0,taper),hz=f[p]+(f[q]-f[p])*z;
  const level=a*clamp(Math.sqrt(hz/230),.36,1.33);
  return {i,hz,a,level,angle:pan[p]+(pan[q]-pan[p])*z};
 }
 function voices(x,b=0){
  const list=[],[lo,hi]=bands[b];for(let i of keys(x))if(x>=start[i]-2*hop[i]&&x<end[i]){
   const u=state(i,x);if(u.a>0&&u.hz>=lo&&u.hz<hi)list.push(u);
  }
  return list.sort((a,b)=>b.level-a.level);
 }
 const table=floats(65536);
 for(let i=0;i<65536;i++)table[i]=Math.sin(i*period/65536);
 function sum(i,x,lim,L,R,at,w0,w1){
  const h=hop[i],s=start[i],firstSample=Math.max(x,s-2*h),last=Math.min(x+lim,end[i]);
  const mult=65536/period,d=side[i]*mult,dw=(w1-w0)/lim;
  let pos=firstSample;
  while(pos<last){
   let r=Math.floor((pos-s)/h),m=Math.min(last,s+(r+1)*h);
   const j=clamp(r,0,len[i]-1),p=first[i]+j,q=p+(j+1<len[i]&&r>=0?1:0);
   const delta=pos-s-h*j,df=(f[q]-f[p])/h;
   let phase=(ph[p]+rad*(delta+1)*(f[p]+df*delta*.5))*mult;
   let inc=rad*mult*(f[p]+df*(delta+1)),dd=rad*mult*df;
   let a=state(i,pos),b=state(i,m),nl=m-pos;
   let gl=a.a*Math.SQRT2*Math.cos(a.angle),gr=a.a*Math.SQRT2*Math.sin(a.angle);
   const dl=(b.a*Math.SQRT2*Math.cos(b.angle)-gl)/nl,dr=(b.a*Math.SQRT2*Math.sin(b.angle)-gr)/nl;
   let w=w0+dw*(pos-x),o=at+pos-x;
   for(;pos<m;pos++,o++){
    L[o]+=gl*w*table[(phase+d)&65535];R[o]+=gr*w*table[(phase-d)&65535];
    phase+=inc;inc+=dd;gl+=dl;gr+=dr;w+=dw;
   }
  }
 }
 function weights(x,q,b){
  const vs=voices(x,b),w=new Map(),num=countAt(q,vs.length);
  for(let j=0;j<num&&j<vs.length;j++)w.set(vs[j].i,Math.min(1,num-j));
  return w;
 }
 // Interpolate gain when one oscillator hands the lead to another.
 function render(x,L,R,q0,q1,band=0){
  let prev=weights(x,q0,band);
  for(let o=0;o<L.length;o+=735){
   let n=Math.min(735,L.length-o),q=q0+(q1-q0)*(o+n)/L.length;
   const next=weights(x+o+n,q,band);
   for(let [id,w] of prev)sum(id,x+o,n,L,R,o,w,next.get(id)||0);
   for(let [id,w] of next)if(!prev.has(id))sum(id,x+o,n,L,R,o,0,w);
   prev=next;
  }
 }
 return {n,size,voices,render,state,sum,keys,start,end,first,hop,len,f,amp,pan,side};
}
