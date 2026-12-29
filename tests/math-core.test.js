// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import * as math from '../modules/math/index.js';
import {createBody} from '../modules/flight/index.js';
import {createSceneGraph,sceneNode,SceneGraph,inverseSceneMatrix,transformPoint} from '../modules/scene-graph/index.js';
import {litNormalMatrix} from '../modules/render-lit/index.js';

const identity=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const max=Number.MAX_VALUE;
function near(actual,expected,epsilon=1e-14){
  assert.equal(actual.length,expected.length);
  expected.forEach((x,i)=>assert.ok(Math.abs(x-actual[i])<=epsilon,`component ${i}: ${actual[i]} vs ${x}`));
}

test('finiteVector returns the indexed values it validated in one pass',()=>{
  let reads=0;
  const changing=[1,2,3];
  Object.defineProperty(changing,0,{get(){return ++reads===1?1:NaN;}});
  assert.deepEqual(math.finiteVector(changing,3),[1,2,3]);
  assert.equal(reads,1);
  const input=new Float64Array([-0,2,3]);
  input[Symbol.iterator]=()=>{throw Error('must not enumerate beyond the declared size');};
  const copy=math.finiteVector(input,3);
  input[2]=4;
  assert.deepEqual(copy,[-0,2,3]);
  for(const v of [null,[1,2],[1,,3],[1,NaN,3],[1,'2',3]])assert.throws(()=>math.finiteVector(v,3),TypeError);
  assert.throws(()=>math.finiteVector({},undefined),TypeError);
});

test('finite overflow in the norm preserves direction and the original tiny-vector thresholds',()=>{
  const v=Object.freeze([max,-max,0]);
  assert.equal(math.length(v),Infinity);
  near(math.normalize(v),[Math.SQRT1_2,-Math.SQRT1_2,0]);
  assert.deepEqual(math.normalize([1e-12,0,-0]),[0,0,0]);
  near(math.normalize([1.01e-12,0,0]),[1,0,0]);
  assert.throws(()=>math.normalize([0,Infinity,0]));
  assert.throws(()=>math.normalize([NaN,0,0]));
});

test('Flight admits finite scaled rotations without creating a zero quaternion',()=>{
  const body=createBody({orientation:[0,max,0,max]});
  near(body.orientation,[0,Math.SQRT1_2,0,Math.SQRT1_2]);
  near(math.rotate(body.orientation,[0,0,-1]),[-1,0,0]);
  near(math.quatNormalize([0,0,0,1e-12]),[0,0,0,1]);
  for(const q of [[1,0,0],[0,0,0,1e-13],[0,NaN,0,1],[0,Infinity,0,0]])assert.throws(()=>math.quatNormalize(q));
});

test('a representable half-turn survives overflow of the doubled cross product',()=>{
  const v=Object.freeze([max,0,0]);
  near(math.rotate([0,1,0,0],v),[-max,0,0],0);
  near(math.rotate([0,-1,0,0],v),[-max,0,0],0);
});

test('mix preserves exact detached endpoints and finite convex combinations across opposite extremes',()=>{
  const a=Object.freeze([max,1e30]),b=Object.freeze([-max,3]);
  assert.deepEqual(math.mix(a,b,0),a);
  assert.deepEqual(math.mix(a,b,1),b);
  assert.notEqual(math.mix(a,b,1),b);
  assert.deepEqual(math.mix([max],[-max],.5),[0]);
  near([math.mix([-max],[max],.25)[0]/max],[-.5]);
  assert.deepEqual(math.mix([2],[3],2),[4]);
});

test('a small authored position at an interior scene key survives interpolation from 1000 m',()=>{
  const graph=createSceneGraph();
  const node=sceneNode('root');
  graph.nodes.push(node);
  graph.tracks.push({node:'root',keys:[1000,1e-15,20].map((x,time)=>({
    time,transform:{...node.transform,position:[x,0,0]}
  }))});
  const scene=new SceneGraph(graph);
  assert.equal(scene.sample(1)[0].position[0],1e-15);
  assert.equal(scene.sample(2)[0].position[0],20);
});

test('body integration uses the angular displacement even at a very low angular velocity',()=>{
  const q=[0,0,0,1];
  const turned=math.integrateOrientation(q,[0,1e-13,0],Math.PI/2*1e13);
  near(math.rotate(turned,[0,0,-1]),[-1,0,0]);
  near(math.integrateOrientation(q,[0,0,0],1),q);
  near(math.integrateOrientation(q,[1e-14,0,0],1),[5e-15,0,0,1],1e-29);
});

test('shortest-arc interpolation validates both xyzw samples, including unused endpoints',()=>{
  const q=[0,0,0,1],opposite=[0,0,0,-1];
  near(math.quatInterpolate(q,opposite,1),q);
  for(const bad of [[0,0,0,0],[1,0,0],[0,1,2,0],[0,NaN,0,1]]){
    assert.throws(()=>math.quatInterpolate(q,bad,0));
    assert.throws(()=>math.quatInterpolate(bad,q,1));
  }
});

test('perspective maps both clip planes and finite remote far planes to WebGL depth',()=>{
  for(const far of [2,1024,max]){
    const p=math.perspective(Math.PI/2,2,1,far);
    assert.ok(p instanceof Float32Array && p.every(Number.isFinite));
    near([p[0],p[5],-p[10]+p[14],-p[10]+p[14]/far],[.5,1,-1,1],3e-7);
  }
});

test('invalid cameras, malformed products and unrepresentable Float32 matrices fail at the boundary',()=>{
  for(const p of [[0,1],[Math.PI,1],[1,NaN],[1,0],[1,1,1,1],[1,1,2,1],[1,1,-1,2],
    [1,1,1,Infinity],[1,1,1e-100,2],[1,max],[1,1e-100],[1,1,1e50,2e50]])assert.throws(()=>math.perspective(...p));
  for(const q of [[0,0,0],[0,0,0,0],[0,NaN,0,1],[0,0,0,2]])assert.throws(()=>math.viewMatrix([0,0,0],q));
  assert.throws(()=>math.viewMatrix([max,0,0],[0,0,0,1]));
  for(const m of [identity.slice(1),[...identity,0],identity.with(0,NaN),identity.with(2,Infinity),
    identity.with(1,max),identity.with(3,'0')]){
    assert.throws(()=>math.multiplyMatrices(identity,m));
    assert.throws(()=>math.multiplyMatrices(m,identity));
  }
});

test('duplicate rows and columns cannot acquire a spurious inverse from cancellation',()=>{
  const x=100.1,y=x+2,z=x+3,d=1e-7;
  const rows=[x,x,x+d,0, y,y,y,0, z,z,z-d,0, 0,0,0,1];
  const cols=[x,y,z,0, x,y,z,0, x+d,y,z-d,0, 0,0,0,1];
  for(const m of [rows,cols]){
    assert.throws(()=>inverseSceneMatrix(m),/singular/);
    assert.throws(()=>litNormalMatrix(m),/singular/);
  }
});

test('shared inverse transpose preserves shading orientation under shear and ignores translation',()=>{
  const m=Object.freeze([2,0,0,0, 1,3,0,0, 0,0,-4,0, 7,8,9,1]);
  const n=math.normalMatrix3(m);
  near(n,[.5,-1/6,0,0,1/3,0,0,0,-.25]);
  near(litNormalMatrix(m),n);
  const inv=inverseSceneMatrix(m);
  near(transformPoint(inv,[11,14,5]),[1,2,1]);
  n[0]=99;
  assert.equal(math.normalMatrix3(new Float32Array(m))[0],.5);
  assert.equal(math.normalMatrix3(identity.with(0,1e-10))[0],1e10);
  assert.equal(math.normalMatrix3(identity.with(5,1e7))[4],1e-7);
  assert.throws(()=>math.normalMatrix3(identity.with(5,1e7+1)));
  assert.throws(()=>litNormalMatrix(identity.with(0,1e-6)),/inverse transpose/);
  for(const bad of [m.slice(1),m.with(3,1),m.with(12,Infinity),m.with(0,NaN),m.with(0,0),m.with(0,1e-13)])
    assert.throws(()=>math.normalMatrix3(bad));
});

test('1024 seeded frames, editor rays and signed integer cases agree with independent references',async()=>{
  const {mathReference}=await import('./helpers/math-reference.mjs');
  const {cases,limits,peak}=mathReference();
  assert.equal(cases,1024);
  assert.deepEqual(Object.keys(peak).sort(),Object.keys(limits).sort());
});
