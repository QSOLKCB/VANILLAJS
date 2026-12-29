// SPDX-License-Identifier: Apache-2.0
// Diagnostic axonometric view. Painter order is approximate for intersecting faces.
const project=([x,y,z])=>[.866*(x-z),.5*(x+z)-y,x+y+z];
export function drawMesh(canvas,asset,poses){
  const ctx=canvas.getContext('2d'),{width,height}=canvas;
  ctx.fillStyle='#0c2533';
  ctx.fillRect(0,0,width,height);
  if(!asset)return;
  const points=asset.vertices.map(project);
  const pivots=poses.filter(p=>p.mesh!==null).map(p=>project(p.pivot));
  const frame=[...points,...pivots];
  const [x,y]=[0,1].map(i=>frame.map(p=>p[i]));
  const span=values=>Math.max(...values)-Math.min(...values);
  const cx=Math.min(...x)+span(x)/2,cy=Math.min(...y)+span(y)/2;
  const zoom=Math.min((width-112)/Math.max(span(x),1e-12),(height-68)/Math.max(span(y),1e-12));
  const screen=([u,v])=>[width/2+(u-cx)*zoom,height/2+(v-cy)*zoom];
  const faces=asset.triangles.map(face=>{
    const tri=face.map(i=>points[i]);
    return {tri,depth:tri.reduce((sum,p)=>sum+p[2],0)};
  }).sort((a,b)=>a.depth-b.depth);
  for(const {tri} of faces){
    const [a,b,c]=tri.map(screen);
    const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineTo(...c);ctx.closePath();
    ctx.fillStyle=area<0?'#257b81':'#1d5367';ctx.fill();
    ctx.strokeStyle='#9ae9dc';ctx.lineWidth=1.5;ctx.stroke();
  }
  ctx.font='bold 16px monospace';
  for(const [dx,dy,label,color] of [[26,15,'X','#fba092'],[0,-30,'Y','#9ce8a1'],[-26,15,'Z','#93c9ff']]){
    ctx.strokeStyle=ctx.fillStyle=color;
    ctx.beginPath();ctx.moveTo(54,302);ctx.lineTo(54+dx,302+dy);ctx.stroke();
    ctx.fillText(label,49+dx*1.4,308+dy*1.4);
  }
  for(const pivot of pivots){
    ctx.beginPath();ctx.arc(...screen(pivot),7,0,2*Math.PI);ctx.fillStyle='#ffca78';ctx.fill();
    ctx.strokeStyle='#402d1a';ctx.stroke();
  }
}
