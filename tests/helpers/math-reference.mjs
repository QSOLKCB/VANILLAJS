// SPDX-License-Identifier: Apache-2.0
// Bounded, deterministic reference for VJS-R002. No renderer or clock.
import assert from 'node:assert/strict';
import {rotate,quatInterpolate,integrateOrientation,viewMatrix,perspective,
  multiplyMatrices,normalMatrix3} from '../../modules/math/index.js';
import {transformMatrix,transformPoint,inverseSceneMatrix} from '../../modules/scene-graph/index.js';
import {cameraMatrix,cameraRay} from '../../demos/editor/viewport.js';
import {dotRaw3,crossRaw3,lerp3,distanceSquaredRaw3} from '../../modules/integer-vector/index.js';
import {mulDiv} from '../../modules/integer-math/index.js';

// Axis-angle reference, independent of the xyzw implementation.
function turn([x,y,z],angle,[a,b,c]){
  const s=Math.sin(angle),k=Math.cos(angle),d=(1-k)*(x*a+y*b+z*c);
  return [a*k+(y*c-z*b)*s+x*d,b*k+(z*a-x*c)*s+y*d,c*k+(x*b-y*a)*s+z*d];
}
function ndc(m,[x,y,z]){
  const row=i=>x*m[i]+y*m[4+i]+z*m[8+i]+m[12+i];
  const w=row(3);
  assert.ok(w>0,'point must be in front of the camera');
  return [row(0)/w,row(1)/w,row(2)/w];
}
const at=(v,i)=>v[i%3];
function exact(u,v,t){
  const a=u.map(BigInt),b=v.map(BigInt);
  const raw=a.map((x,i)=>x*b[i]);
  assert.equal(dotRaw3(u,v),raw[0]+raw[1]+raw[2]);
  assert.deepEqual(crossRaw3(u,v),a.map((_,i)=>
    at(a,i+1)*at(b,i+2)-at(a,i+2)*at(b,i+1)));
  assert.equal(distanceSquaredRaw3(u,v),a.reduce((s,x,i)=>s+(x-b[i])**2n,0n));
  assert.deepEqual(lerp3(u,v,t),a.map((x,i)=>Number(x+(b[i]-x)*BigInt(t)/65536n)));
  const denominator=v[2]||1,want=raw[0]/BigInt(denominator);
  if(want < -2147483648n || want > 2147483647n)assert.throws(()=>mulDiv(u[0],v[0],denominator),RangeError);
  else assert.equal(mulDiv(u[0],v[0],denominator),Number(want));
}

export function mathReference(){
  const cases=1024,seed=0x524002;
  let state=seed;
  const word=()=>state=(Math.imul(state,1664525)+1013904223)>>>0;
  const rand=()=>word()/4294967296,three=f=>[f(),f(),f()];
  const peak={},limits={rotation:1e-12,midpoint:1e-12,body:1e-12,scene:1e-11,
    inverse:1e-11,normal:1e-12,projection:2e-5,editorPixels:.01};
  for(let index=0;index<cases;index++){
    const check=(name,got,want)=>{
      const error=Math.max(...want.map((x,i)=>Math.abs(x-got[i])));
      assert.ok(error<=limits[name],name+' case '+index+' absolute error '+error);
      peak[name]=Math.max(peak[name]??0,error);
    };
    const raw=three(()=>rand()*2-1),length=Math.sqrt(raw.reduce((s,x)=>s+x*x,0));
    const axis=raw.map(x=>x/length),angle=(rand()*2-1)*3;
    const q=[...axis.map(x=>x*Math.sin(angle/2)),Math.cos(angle/2)];
    const p=three(()=>rand()*100-50),v=three(()=>rand()*20-10);
    const rotated=turn(axis,angle,v);
    check('rotation',rotate(q,v),rotated);
    const mid=quatInterpolate([0,0,0,1],index%2?q:q.map(x=>-x),.5);
    check('midpoint',rotate(mid,v),turn(axis,angle/2,v));
    // A local roll occurs before the existing orientation in the world frame.
    const advanced=integrateOrientation(q,[0,0,3],1/120);
    check('body',rotate(advanced,v),turn(axis,angle,turn([0,0,1],3/120,v)));
    const scale=three(()=>.25+rand()*3.75);
    const m=transformMatrix({position:p,rotation:q,scale});
    const world=turn(axis,angle,v.map((x,i)=>x*scale[i])).map((x,i)=>x+p[i]);
    check('scene',transformPoint(m,v),world);
    check('inverse',transformPoint(inverseSceneMatrix(m),world),v);
    const normal=normalMatrix3(m);
    const transformed=v.map((_,i)=>normal[i]*v[0]+normal[i+3]*v[1]+normal[i+6]*v[2]);
    check('normal',transformed,turn(axis,angle,v.map((x,i)=>x/scale[i])));

    const fov=.6+rand(),aspect=.7+rand()*1.5,d=5+rand()*95;
    const local=[v[0],v[1],-d],point=turn(axis,angle,local).map((x,i)=>x+p[i]);
    const vp=multiplyMatrices(perspective(fov,aspect,1,128),viewMatrix(p,q));
    const halfHeight=d*Math.tan(fov/2);
    check('projection',ndc(vp,point),[v[0]/(aspect*halfHeight),v[1]/halfHeight,(129-256/d)/127]);

    // Unproject a pixel with the real editor, then project a point on the ray.
    const w=index%2?1600:640,h=900,x=rand()*w,y=rand()*h;
    const camera={target:p,yaw:rand()*360-180,pitch:rand()*140-70,distance:5+rand()*45};
    const {origin,dir}=cameraRay(camera,x,y,w,h);
    const screen=ndc(cameraMatrix(camera,w,h),origin.map((n,i)=>n+dir[i]*20));
    check('editorPixels',[(1+screen[0])*w/2,(1-screen[1])*h/2],[x,y]);
    exact(three(()=>word()|0),three(()=>word()|0),word()%65537);
  }
  return {cases,seed,limits,peak};
}

if(import.meta.main)console.log(JSON.stringify(mathReference(),null,2));
