// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpus,release} from 'node:os';
import {assertQualifiedBun} from './js-runtime.mjs';
import {DriveInput} from '../demos/horizon-lab/drive-input.js';
import {FixedClock} from '../modules/time/index.js';
import {viewMatrix} from '../modules/math/index.js';
import {sealReplayReceipt,verifyReplayReceipt} from '../modules/replay-audit/index.js';
import {DRIVE_BUILD,recordDrive,rates,inspectDrive,flatDrive,displayPose,headingMarker,difference}
  from './independent-drive.mjs';

const runtime=assertQualifiedBun();
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const [commit,tree]=git('rev-parse','HEAD','HEAD^{tree}').split('\n');
// A fixture's declared pin is insufficient. Check working source including
// staged edits. Use a full checkout for this standalone qualification command.
git('diff','--exit-code',DRIVE_BUILD,'--','modules','vendor/three','demos/horizon-lab');
const plan=recordDrive(),baseline=await sealReplayReceipt(plan);
const altered=structuredClone(plan);
altered.frames[30].steer=-1;
const schedules=[];
for(const schedule of ['headless',...rates,'irregular']){
  const result=await inspectDrive(baseline,plan,schedule);
  assert.ok(result.match,JSON.stringify(result));
  schedules.push(result);
}
let cameras=0;
const alternative=await inspectDrive(baseline,plan,165,pose=>{
  const view=viewMatrix(pose.position,pose.orientation);
  assert.ok(view.every(Number.isFinite));
  cameras++;
});
assert.equal(cameras,165);
assert.ok(alternative.match);
const fault=await inspectDrive(baseline,altered,'irregular');
assert.equal(fault.changes.input.tick,31);
assert.equal(fault.changes.state.tick,31);
assert.equal(fault.changes.state.field,'state.position.0');
console.log(JSON.stringify({runtime,commit,tree,modelBuild:DRIVE_BUILD,
  traceSha256:baseline.traceSha256,schedules,alternative:{cameras,...alternative},fault},null,2));

if(process.argv.includes('--bench')){
  const warmups=3,samples=7,medians={};
  async function measure(name,operations,run){
    const times=[];
    for(let i=-warmups;i<samples;i++){
      const start=Bun.nanoseconds();
      await run();
      if(i>=0)times.push((Bun.nanoseconds()-start)/1000/operations);
    }
    medians[name]=times.sort((a,b)=>a-b)[Math.floor(samples/2)];
  }
  Bun.gc(true);
  const before=process.memoryUsage();
  const input=new DriveInput({directional:true});
  input.keyDown('KeyW',false,true);
  const car=flatDrive(plan.model),start=car.state,end=car.step(plan.frames[0]);
  const scratch=new Float64Array(7),clock=new FixedClock();
  const batch=10000;
  let checksum=0;
  for(const [name,sample] of Object.entries({
    input:()=>input.readVehicle(start).throttle,
    clock:()=>clock.advance(1/120,()=>{}).steps,
    clone:()=>structuredClone(end).position[1],
    frozen:()=>Object.freeze([...end.position,...end.orientation])[1],
    scratch:()=>{scratch.set(end.position);scratch.set(end.orientation,3);return scratch[1];},
    interpolation:()=>displayPose(start,end,.5,1).position[1],
    marker:()=>headingMarker(displayPose(start,end,.5,1))[1],
    faultSearch:()=>difference(plan.frames,altered.frames,0,'frames').absolute
  })){
    await measure(name,batch,()=>{for(let i=0;i<batch;i++)checksum+=sample();});
  }
  for(const count of [1,4]){
    await measure('vehicle'+count,plan.frames.length*count,()=>{
      const cars=Array.from({length:count},()=>flatDrive(plan.model));
      for(const frame of plan.frames)for(const vehicle of cars)checksum+=vehicle.step(frame).position[2];
    });
  }
  await measure('verify',120,async()=>{
    assert.ok((await verifyReplayReceipt(baseline,{expectedBuild:DRIVE_BUILD})).match);
  });
  for(const hz of ['headless',60,'irregular']){
    await measure('inspect'+hz,120,async()=>assert.ok((await inspectDrive(baseline,plan,hz)).match));
  }
  assert.ok(Number.isFinite(checksum));
  const after=process.memoryUsage();
  Bun.gc(true);
  console.log(JSON.stringify({platform:process.platform,release:release(),cpu:cpus()[0].model,
    warmups,samples,batch,medianMicrosecondsPerOperation:medians,before,after,
    postGC:process.memoryUsage(),peakRSSKiB:process.resourceUsage().maxRSS,checksum},null,2));
}
