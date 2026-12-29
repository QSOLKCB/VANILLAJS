// SPDX-License-Identifier: Apache-2.0
// Local CPU observation only. The same script can run in a clean baseline tree.
import {assertQualifiedBun} from '../../scripts/js-runtime.mjs';
import {cpus,release} from 'node:os';
import {moveAndSlideAABB,moveAndSlide} from '../../modules/collision/index.js';
import {createBody,integrateBody} from '../../modules/flight/index.js';
import {StaticAABBIndex} from '../../modules/geometry/index.js';
import {createTrajectoryWorld,launchTrajectory,stepTrajectory} from '../../modules/trajectory/index.js';
import {createVehicle} from '../../modules/vehicle3d/index.js';

const runtime=assertQualifiedBun();
const boxes=Array.from({length:16},(_,i)=>({min:[5+i,-2,-2],max:[5.1+i,2,2]}));
const index=new StaticAABBIndex(boxes.map((box,i)=>({id:'b'+i,box})));
const body=createBody({velocity:[0,0,-1]});
const actor=(id,z)=>({id,position:[0,0,z],velocity:[0,0,0],halfExtents:[1,1,1]});
const world=createTrajectoryWorld({actors:[actor('a',0),actor('b',-100)],walls:[]});
const shot=launchTrajectory(world,{ownerId:'a',targetId:'b',position:[0,0,0],
  direction:[0,0,-1],speed:120,turnRate:0,ttlTicks:120,halfSize:0}).state;
const surface={sampleSurface:()=>({height:0,normal:[0,1,0],friction:1,surfaceId:'asphalt'}),barriers:[]};
const car=createVehicle(),start=car.spawn({velocity:[0,0,-8]});
const p=[0,0,0],v=[10,1,0],half=[.5,.5,.5];
const warmups=3,samples=7,results={};
for(const [name,iterations,run] of [
  ['slide16',5000,()=>moveAndSlideAABB(p,v,1,half,boxes).position[0]],
  ['cube16',5000,()=>moveAndSlide(p,v,1,.5,boxes).position[0]],
  ['body',20000,()=>integrateBody(body,{},1/120).position[2]],
  ['index16',5000,()=>index.castSegment(p,v).time],
  ['straight32',500,()=>stepTrajectory(world,shot,32).position[2]],
  ['vehicle',500,()=>car.step(start,{},surface).position[2]]
]){
  let sum=0;
  const ns=[];
  for(let j=0;j<warmups+samples;j++){
    const t=performance.now();
    for(let i=0;i<iterations;i++)sum+=run();
    if(j>=warmups)ns.push(1e6*(performance.now()-t)/iterations);
  }
  results[name]={iterations,medianNs:ns.toSorted((a,b)=>a-b)[samples>>1],ns,sum};
}
console.log(JSON.stringify({runtime,cpu:cpus()[0].model,kernel:release(),warmups,samples,results},null,2));
