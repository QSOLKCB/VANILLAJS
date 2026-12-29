// SPDX-License-Identifier: Apache-2.0
// World Foundry has an orthographic camera. UVs stay on the rest mesh during posing.
import {cross,dot,subtract} from '../../modules/math/index.js';
import {SurfaceSampler} from '../../modules/render-lit/surface.js';

const view=[1,1,1];
const directions={studio:[.65,1,.4],side:[1,.2,-.25],rim:[-.55,.25,1]};
function normal([a,b,c]){
  const n=cross(subtract(b,a),subtract(c,a));
  const length=Math.hypot(...n);
  if(!(length>1e-12))throw RangeError('Degenerate pose');
  return n.map(x=>x/length);
}

export function mappedFace(material,lighting,bind,current=bind){
  const axis=normal(bind).map(Math.abs);
  const major=axis.indexOf(Math.max(...axis));
  const uv=bind.map(([x,y,z])=>major===0?[-z,y]:major===1?[x,-z]:[x,y]);
  const n=normal(current);
  const light=lighting==='unlit'?null:{
    normal:dot(n,view)<0?n.map(x=>-x):n,view,direction:directions[lighting],
    radiance:[Math.PI,Math.PI,Math.PI],ambient:.22
  };
  return {uv,plane:['−Z / Y','X / −Z','X / Y'][major],sampler:new SurfaceSampler(material,light)};
}

// Three reproducible interior points, independent of the screen projection.
export function faceProbes({uv,sampler}){
  return uv.map(([u,v],i)=>{
    const a=uv[(i+1)%3],b=uv[(i+2)%3];
    const s=(2*u+a[0]+b[0])/4,t=(2*v+a[1]+b[1])/4;
    return {uv:[s,t],...sampler.sample(s,t)};
  });
}

function triangle(face,points,width,height){
  const [[x,y,z],b,c]=points;
  const dx=b[0]-x,dy=b[1]-y,ex=c[0]-x,ey=c[1]-y;
  const det=dx*ey-dy*ex;
  if(Math.abs(det)<1e-8)return null;
  const [a,p,q]=face.uv;
  return {x,y,z,bx:ey/det,by:-ex/det,cx:-dy/det,cy:dx/det,
    dz:b[2]-z,ez:c[2]-z,u:a[0],v:a[1],du:p[0]-a[0],dv:p[1]-a[1],eu:q[0]-a[0],ev:q[1]-a[1],
    left:Math.max(0,Math.floor(Math.min(x,b[0],c[0]))),
    right:Math.min(width,Math.ceil(Math.max(x,b[0],c[0]))),
    top:Math.max(0,Math.floor(Math.min(y,b[1],c[1]))),
    bottom:Math.min(height,Math.ceil(Math.max(y,b[1],c[1]))),sampler:face.sampler};
}

// Reuse the canvas-sized storage for the lifetime of an enabled preview.
// Shade the nearest face only, even for overlapping or back-facing triangles.
export function surfaceBuffer(ctx){
  const {width,height}=ctx.canvas;
  if(width!==720||height!==352)throw RangeError('Unsupported preview dimensions');
  const image=ctx.createImageData(width,height);
  const depth=new Float64Array(width*height),winner=new Int16Array(width*height);
  return (faces,points)=>{
    const triangles=faces.map((face,i)=>triangle(face,points[i],width,height));
    let budget=4194304,covered=false;
    winner.fill(-1);
    depth.fill(-Infinity);
    for(const [i,t] of triangles.entries()){
      if(!t||t.right<=t.left||t.bottom<=t.top)continue;
      budget-=(t.right-t.left)*(t.bottom-t.top);
      if(budget<0)throw RangeError('Too much triangle overlap');
      for(let y=t.top;y<t.bottom;y++)for(let x=t.left;x<t.right;x++){
        const dx=x+.5-t.x,dy=y+.5-t.y;
        const b=t.bx*dx+t.by*dy,c=t.cx*dx+t.cy*dy;
        if(b< -1e-10||c< -1e-10||b+c>1+1e-10)continue;
        const z=t.z+b*t.dz+c*t.ez,k=y*width+x;
        if(z>depth[k]){depth[k]=z;winner[k]=i;covered=true;}
      }
    }
    if(!covered)throw RangeError('No visible surface pixels');
    for(let i=0;i<winner.length;i++){
      const j=i*4;
      image.data[j+3]=255;
      if(winner[i]===-1){
        image.data[j]=12;image.data[j+1]=37;image.data[j+2]=51;
        continue;
      }
      const t=triangles[winner[i]],dx=i%width+.5-t.x,dy=Math.floor(i/width)+.5-t.y;
      const b=t.bx*dx+t.by*dy,c=t.cx*dx+t.cy*dy;
      const pixel=t.sampler.sample(t.u+b*t.du+c*t.eu,t.v+b*t.dv+c*t.ev);
      image.data.set(pixel.rgb8,j);
    }
    ctx.putImageData(image,0,0);
  };
}
