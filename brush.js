const motionLayer=$('motionLayer');
const brush=motionLayer.getContext('2d');
const inkNames={};
function colorValue(n){return "#"+n.toString(16).padStart(6,"0")}
const visualArt={
 sheet(p,a,b,c,d,opacity){
  if(opacity<.004)return;
  let g=brush.createLinearGradient(a[0],a[1],b[0],b[1]);
  g.addColorStop(0,colorValue(c));g.addColorStop(1,colorValue(d));
  brush.fillStyle=g;brush.globalAlpha=Math.min(1,opacity);
  brush.beginPath();brush.moveTo(p[0],p[1]);
  for(let i=2;i<p.length;i+=2)brush.lineTo(p[i],p[i+1]);
  brush.closePath();brush.fill();
 },
 line(p,w,c,a){
  if(a<.003||p.length<4)return;
  brush.globalAlpha=Math.min(1,a);brush.strokeStyle=colorValue(c);brush.lineWidth=w;
  brush.beginPath();brush.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)brush.lineTo(p[i],p[i+1]);brush.stroke();
 },
 dot(x,y,r,c,a){
  if(a<.004)return;
  brush.fillStyle=colorValue(c);brush.globalAlpha=Math.min(1,a);
  brush.beginPath();brush.arc(x,y,r,0,2*Math.PI);brush.fill()
 },
 glow(x,y,r,c,a){
  if(a<.004)return;
  let hex=colorValue(c),style=brush.createRadialGradient(x,y,0,x,y,r);
  style.addColorStop(0,hex);style.addColorStop(.22,hex+'94');style.addColorStop(.55,hex+'29');style.addColorStop(1,hex+'00');
  brush.globalAlpha=Math.min(1,a);brush.fillStyle=style;
  brush.fillRect(x-r,y-r,r*2,r*2)
 },
 label(x,y,s,c,a){
  if(a<.004)return;
  brush.font='500 25.5px "Helvetica Neue", Arial, sans-serif';brush.fillStyle=colorValue(c);brush.globalAlpha=Math.min(1,a);
  if('letterSpacing' in brush){brush.letterSpacing='3.15px';brush.fillText(s,x,y);brush.letterSpacing='0px'}
  else {for(let ch of s){brush.fillText(ch,x,y);x+=brush.measureText(ch).width+3.15}}
 },
 dust(p,c,a){
  if(a<.003||!p.length)return;
  brush.fillStyle=colorValue(c);brush.globalAlpha=Math.min(1,a);brush.beginPath();
  for(let i=0;i<p.length;i+=3){let x=p[i],y=p[i+1],r=Math.max(.01,p[i+2]);brush.moveTo(x+r,y);brush.arc(x,y,r,0,2*Math.PI)}
  brush.fill()
 }
};
