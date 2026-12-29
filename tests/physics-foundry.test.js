// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {aabb,castSegment,sweepBox,sweepAABB,moveAndSlide,moveAndSlideAABB,
  moveAndSlideMovingAABB} from '../modules/collision/index.js';
import {createBody,flightConfig,integrateBody,stepFlight} from '../modules/flight/index.js';
import {StaticAABBIndex} from '../modules/geometry/index.js';
import {createTrajectoryWorld,launchTrajectory,stepTrajectory} from '../modules/trajectory/index.js';
import {createVehicle,vehiclePreset} from '../modules/vehicle3d/index.js';

const half=[.5,.5,.5],zero=[0,0,0];
const tile=aabb([0,-1,-2],[5,0,2]);
const wall=aabb([5,-2,-2],[5.01,2,2]);
const named=(box,i)=>({id:'box'+i,box});
const near=(got,want,e=1e-12)=>assert.ok(Math.abs(got-want)<=e,got+' != '+want);

test('flush movement crosses a seam while closed casts still see the edge',()=>{
  const p=[-1,.5,0],v=[2,0,0];
  assert.equal(sweepBox(p,v,.5,tile),null);
  assert.equal(sweepAABB(p,v,half,tile),null);
  assert.equal(castSegment(p,v,[named(tile,0)],{halfSize:.5}).time,.25);
  for(const r of [moveAndSlide(p,v,1,.5,[tile]),moveAndSlideAABB(p,v,1,half,[tile]),
    moveAndSlideMovingAABB(p,v,1,half,[named(tile,0)])]){
    assert.deepEqual(r.position,[1,.5,0]);assert.deepEqual(r.velocity,v);
    assert.deepEqual(r.contacts,[]);assert.equal(r.truncated,false);
  }
});

test('corner touch without entry is free, genuine endpoint entry still blocks',()=>{
  assert.equal(sweepBox([-1,0,0],[1,1,0],.5,tile),null);
  assert.equal(sweepBox([-.5,.5,0],[1,1,0],.5,tile),null);
  assert.deepEqual(sweepBox([-1,.5,0],[.5,-.5,0],.5,tile),{normal:[-1,0,0],time:1});
  assert.deepEqual(sweepBox([-.5,.5,0],[1,-1,0],.5,tile),{normal:[-1,0,0],time:0});
});

test('sub-picometre sweeps are directional and short intervals retain their actual travel',()=>{
  const s=2**-42;
  const hit=sweepBox([4.5-s,0,0],[2*s,0,0],.5,wall);
  assert.equal(hit?.time,.5);
  const r=moveAndSlide(zero,[1e12,1e10,0],1e-11,.5,[wall]);
  near(r.position[0],4.5-1e-6);near(r.position[1],.1);
  assert.deepEqual(r.velocity,[0,1e10,0]);assert.equal(r.truncated,false);
  assert.equal(moveAndSlide(zero,[1e12,0,0],1e-11,.5,[wall],1).truncated,true);
});

test('skin never creates an overlap in a valid sub-micrometre corridor',()=>{
  const gap=1e-7;
  const pair=[aabb([.5+gap,-2,-2],[1,2,2]),aabb([-1,-2,-2],[-.5-gap,2,2])];
  for(const sign of [1,-1])for(const p of [zero,[sign*2*gap,0,0]]){
    const v=[sign,.25,0],r=moveAndSlide(p,v,1,.5,pair);
    assert.equal(r.truncated,false);
    assert.ok(Math.abs(r.position[0])<=gap);near(r.position[1],.25);
    assert.deepEqual(r.velocity,[0,.25,0]);
  }
  const m=moveAndSlideMovingAABB(zero,[1,.25,0],1,half,pair.map(named));
  assert.ok(!m.truncated&&Math.abs(m.position[0])<=gap);near(m.position[1],.25);
});

test('moving contact copies the normal surface speed even at large relative speeds',()=>{
  const moving={id:'surface',box:aabb([1,-1,-1],[2,1,1]),displacement:[1,0,0]};
  const r=moveAndSlideMovingAABB(zero,[1e17,.25,0],1,half,[moving]);
  assert.deepEqual(r.velocity,[1,.25,0]);near(r.position[0],1.5-1e-6);
  assert.equal(r.contacts.length,1);assert.equal(r.truncated,false);
});

test('scalar and rectangular movers reject bad geometry, overflow and excessive budgets',()=>{
  const max=Number.MAX_VALUE;
  for(const size of [0,-1,NaN,Infinity])assert.throws(()=>sweepBox(zero,zero,size,wall));
  for(const boxes of [new Array(1),[{min:zero,max:zero}],[{min:zero,max:[1,1,Infinity]}]]){
    assert.throws(()=>moveAndSlide(zero,zero,1,.5,boxes));
    assert.throws(()=>moveAndSlideAABB(zero,zero,1,half,boxes));
  }
  for(const count of [33,1e20])assert.throws(()=>moveAndSlide(zero,zero,1,.5,[],count));
  assert.throws(()=>moveAndSlide([max,0,0],[max,0,0],1,.5,[]));
  assert.throws(()=>moveAndSlide(zero,[max,0,0],2,.5,[]));
  assert.equal(moveAndSlide(zero,zero,1,.5,[],32).truncated,false);
});

test('failed flight force, angular and collision steps leave every field untouched',()=>{
  const max=Number.MAX_VALUE;
  for(const [load,boxes] of [[{force:[max,0,0],torque:[0,1,0]},[]],
    [{force:[1,0,0],torque:[max,0,0]},[]],[{force:[1,0,0]},[null]]]){
    const body=createBody({mass:.5}),before=structuredClone(body);
    assert.throws(()=>integrateBody(body,load,.01,boxes));
    assert.deepEqual(body,before);
  }
  const ship=createBody(),before=structuredClone(ship);
  assert.throws(()=>stepFlight(ship,{turn:[1,0,0]},1/120,flightConfig(),[{min:zero,max:zero}]));
  assert.deepEqual(ship,before);
});

test('a flight body glides over the seam and retains tangential momentum',()=>{
  const b=createBody({position:[-1,.5,0],velocity:[40,0,0],halfSize:.5});
  const result=integrateBody(b,{},.05,[tile]);
  assert.deepEqual(result.contacts,[]);assert.deepEqual(b.position,[1,.5,0]);
  assert.deepEqual(b.velocity,[40,0,0]);
});

test('HORIZON chassis can travel flush along adjoining barrier segments',()=>{
  const recipe=vehiclePreset();recipe.drag=0;
  const car=createVehicle(recipe),{width,length,height}=recipe.chassis;
  const radius=Math.hypot(width,length,height)/2;
  const world={sampleSurface:()=>null,barriers:[{id:'rail',min:[radius,-10,-10],max:[radius+1,10,0]}]};
  const p=car.spawn({position:[0,2,radius+.1],velocity:[0,0,-48]});
  const next=car.step(p,{},world,1/240);
  assert.deepEqual(next.contacts,[]);near(next.position[2],radius-.1);
  assert.equal(next.velocity[2],-48);assert.equal(next.needsRecovery,false);
});

test('indexed cast and its broad phase use one bounded coordinate snapshot',()=>{
  const input=[0,0,0];let reads=0;
  Object.defineProperty(input,1,{get:()=>++reads===1?0:10});
  const index=new StaticAABBIndex([named(wall,0)]);
  const hit=index.castSegment(input,[10,0,0]);
  assert.equal(reads,1);assert.equal(hit?.time,.5);
  const origin=new Float64Array(zero);
  origin[Symbol.iterator]=()=>{throw Error('coordinate iterator invoked');};
  assert.deepEqual(index.candidates(origin,[10,0,0]),[0]);
  const out=[42];assert.throws(()=>index.collectCandidates([0,NaN,0],zero,out));
  assert.deepEqual(out,[42]);
});

test('the validated collider ID is the one used for hits and contact ties',()=>{
  for(const query of [
    c=>new StaticAABBIndex([c]).castSegment(zero,[10,0,0]).id,
    c=>castSegment(zero,[10,0,0],[c]).id,
    c=>moveAndSlideMovingAABB(zero,[10,0,0],1,half,[c]).contacts[0].id
  ]){
    let reads=0;
    assert.equal(query({get id(){return ++reads===1?'wall':'other';},box:wall}),'wall');
    assert.equal(reads,1);
  }
});

test('tiny off-axis guidance cannot change a locked zero-turn heading or exceed a positive cap',()=>{
  const actor=(id,x,z)=>({id,position:[x,0,z],velocity:zero,halfExtents:half});
  const w=createTrajectoryWorld({actors:[actor('a',0,0),actor('b',1e-7,-100)],walls:[]});
  const launch=turnRate=>launchTrajectory(w,{ownerId:'a',targetId:'b',position:zero,
    direction:[0,0,-1],speed:120,turnRate,ttlTicks:120,halfSize:0}).state;
  const start=launch(0),straight=stepTrajectory(w,start,100);
  assert.deepEqual(straight.direction,start.direction);
  assert.equal(straight.event.tick,100);assert.equal(straight.event.fraction,.5);
  assert.equal(straight.position[0],0);
  const turned=stepTrajectory(w,launch(1.2e-8));
  near(turned.direction[0],1e-10,1e-20);
  const tiny=createTrajectoryWorld({actors:[actor('a',0,0),
    {...actor('b',0,-100),position:[0,-1e-11,-100]}],walls:[]});
  const tinyLaunch=launchTrajectory(tiny,{ownerId:'a',targetId:'b',position:zero,
    direction:[0,0,-1],speed:120,turnRate:1.2e-12,ttlTicks:120,halfSize:0});
  const direction=stepTrajectory(tiny,tinyLaunch.state).direction;
  near(direction[1],-1e-14,1e-24);assert.equal(direction[0],0);
});

test('1024 constructed encounters match analytic contact, energy, projectile, index and flight references',async()=>{
  const {physicsReference}=await import('./helpers/physics-reference.mjs');
  const {cases,counts,peak,limits}=physicsReference();
  assert.equal(cases,1024);
  assert.equal(Object.keys(counts).length,6);
  assert.deepEqual(Object.keys(peak).sort(),Object.keys(limits).sort());
});

test('a coasting airborne chassis follows the discrete gravity and damped principal spin sums',()=>{
  const recipe=vehiclePreset();recipe.drag=0;
  const car=createVehicle(recipe),world={barriers:[],sampleSurface:()=>null};
  let s=car.spawn({position:[1,12,3],velocity:[2,0,-8]});s.angularVelocity=[0,2,0];
  const h=1/240,decay=Math.exp(-.12*h);
  for(let n=1;n<=240;n++){
    s=car.step(s,{},world,h);
    near(s.position[1],12-9.81*h*h*n*(n+1)/2);
    near(s.velocity[1],-9.81*h*n);near(s.angularVelocity[1],2*decay**n);
    const halfYaw=h*decay*(-Math.expm1(-.12*h*n))/(-Math.expm1(-.12*h));
    near(s.orientation[1],Math.sin(halfYaw));near(s.orientation[3],Math.cos(halfYaw));
    assert.ok(s.wheels.every(w=>!w.grounded));
    assert.equal(s.needsRecovery,false);
  }
});

test('short vertical ballistic steps land once and agree with a single continuous flight',async()=>{
  const {ballisticStep}=await import('../modules/ballistics/index.js');
  let s={height:5,velocity:3};
  for(let i=1;i<=96;i++){
    s=ballisticStep({...s,dt:1/120,gravity:10});
    const t=i/120;
    near(s.height,5+3*t-5*t*t);near(s.velocity,3-10*t);
  }
  for(let i=0;i<90;i++)s=ballisticStep({...s,dt:1/120,gravity:10});
  assert.deepEqual(s,{height:0,velocity:0});
});
