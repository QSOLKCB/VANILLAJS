// SPDX-License-Identifier: Apache-2.0
// Local CPU observation only. The elapsed time never enters the rig.
import assert from 'node:assert/strict';
import {cpus,platform,arch,release} from 'node:os';
import {assertQualifiedBun,runtimeIdentity} from './js-runtime.mjs';
import {AnimationRig} from '../modules/scene-graph/index.js';
import {importCreatorModel} from '../modules/creator-interop/glb.js';
import {liftRig} from '../demos/creator-interop-lab/lift.js';

assertQualifiedBun();
const {asset,receipt}=await importCreatorModel(await Bun.file('tests/fixtures/asset-gateway/ramp.glb').arrayBuffer(),
  {id:'ramp',origin:'original',license:'Apache-2.0',sourceRef:'QSOL scripts/asset-blender.py'});
const data=liftRig(asset.vertices),rig=new AnimationRig(data,asset.vertices);
const poses=[0,60,120].map(tick=>{
  const angle=Math.PI*tick/360,pose=rig.sample('lift',tick);
  const elbow=[2.5,1.5+3*Math.sin(angle),-4-3*Math.cos(angle)];
  const tip=[2.5,elbow[1]+3*Math.sin(angle/2),elbow[2]-3*Math.cos(angle/2)];
  const actual=[...pose.joints[1].position,...pose.attachments[0].position];
  const error=Math.max(...[...elbow,...tip].map((x,i)=>Math.abs(x-actual[i])));
  assert.ok(error<=2e-6);
  return {tick,elbow:pose.joints[1].position,tip:pose.attachments[0].position,error};
});
const warmup=240,samples=9,batch=480;
function measure(subject){
  const options={blend:{clip:'fold',weight:.35},loop:true};
  let checksum=0;
  function run(count){
    for(let i=0;i<count;i++){
      const frame=subject.sample('lift',i,options);
      checksum+=frame.attachments[0].position[1]+(frame.vertices.at(-1)?.[2]??0);
    }
  }
  run(warmup);
  const us=Array.from({length:samples},()=>{
    const start=performance.now();
    run(batch);
    return (performance.now()-start)*1000/batch;
  }).sort((a,b)=>a-b);
  assert.ok(Number.isFinite(checksum));
  return {medianUs:us[Math.floor(samples/2)],minUs:us[0],maxUs:us.at(-1),checksum};
}
console.log(JSON.stringify({runtime:runtimeIdentity(),platform:platform(),arch:arch(),release:release(),
  cpu:cpus()[0].model,fixture:receipt.sha256,poses,warmup,samples,batch,
  skeleton:measure(new AnimationRig({...data,weights:[]})),ramp:measure(rig)},null,2));
