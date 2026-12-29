// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createReplayPlan,sealReplayReceipt,verifyReplayReceipt,importReplayReceipt,
  exportReplayReceipt,REPLAY_LIMITS} from '../modules/replay-audit/index.js';
import {seededRandom,rotate,normalize,quatNormalize,quatConjugate,quatInterpolate} from '../modules/math/index.js';
import {transformMatrix,transformPoint,inverseSceneMatrix} from '../modules/scene-graph/index.js';
import {DRIVE_BUILD,recordDrive,rates,inspectDrive,difference,headingMarker,flatDrive,displayPose}
  from '../scripts/independent-drive.mjs';

const source=recordDrive(),expectedBuild=DRIVE_BUILD;
const receipt=await sealReplayReceipt(source);
const altered=structuredClone(source);
altered.frames[30].steer=-1;

test('VJS-R001 recorded HORIZON controls and both independently verified v1 fixtures',async()=>{
  const originalBuild='72e914140a5815f3a6fee6b68e2792834fa92ced';
  for(const [name,plan] of [['original',source],['altered',altered]]){
    const text=(await readFile(new URL('./fixtures/vjs-r001-'+name+'.json',import.meta.url),'utf8')).trim();
    const fixture=await importReplayReceipt(text,{expectedBuild:originalBuild});
    assert.equal(exportReplayReceipt(await sealReplayReceipt({...plan,build:originalBuild})),text);
    await assert.rejects(importReplayReceipt(text,{expectedBuild}),/build/);
    const current=await sealReplayReceipt(plan);
    assert.notEqual(current.sourceSha256,fixture.sourceSha256);
    assert.deepEqual(current.trace,fixture.trace);
    assert.equal(current.finalSha256,fixture.finalSha256);
    assert.equal(fixture.tickRate,120);
    assert.equal(fixture.mode,'float-same-runtime');
    assert.ok(fixture.trace.every(row=>row.events.length===0),'no barriers in the authority');
  }
  assert.equal(source.frames[0].throttle,1);
  assert.equal(source.frames[78].brake,1);
  assert.equal(source.frames[54].steer,-1);
});

test('every scheduled state, contact and event equals the headless receipt, even with repeated inspection',async()=>{
  for(const hz of ['headless',...rates,'irregular']){
    let samples=0,last=0;
    const result=await inspectDrive(receipt,source,hz,pose=>{
      samples++;
      assert.ok(pose.tick>=last);
      last=pose.tick;
      assert.throws(()=>{pose.orientation[3]=0;},TypeError);
      assert.throws(()=>{pose.position[0]++;},TypeError);
      const marker=headingMarker(pose);
      assert.ok(marker.every(Number.isFinite));
      assert.deepEqual(marker,headingMarker(pose));
    });
    assert.equal(result.match,true,JSON.stringify(result));
    assert.equal(samples,result.draws);
    assert.equal(result.tick,120);
    assert.equal(result.finalSha256,receipt.finalSha256);
    assert.equal(last,hz==='headless'?0:120);
    if(hz==='irregular'){
      assert.equal(result.disabled,3);
      assert.equal(result.paused,2);
      assert.equal(result.dropped,.35);
      assert.equal(result.peakSteps,12);
      assert.equal(result.frames,60);
      assert.equal(samples,56);
      assert.ok(Math.abs(result.wall-3.35)<1e-12);
    }else if(hz!=='headless'){
      assert.equal(samples,hz);
      assert.equal(result.idle,Math.max(0,hz-120));
      assert.equal(result.dropped,0);
      assert.ok(Math.abs(result.wall-1)<1e-12);
    }else assert.equal(result.frames,0);
  }
});

test('first changed input and its physical effect are reported independently of presentation',async()=>{
  const r=await inspectDrive(receipt,altered,'irregular');
  assert.equal(r.match,false);
  assert.deepEqual(r.changes.input,{tick:31,field:'input.steer',expected:1,actual:-1,absolute:2,relative:2,tolerance:0});
  assert.equal(r.changes.state.tick,31);
  assert.equal(r.changes.state.field,'state.position.0');
  assert.ok(r.changes.state.expected>0);
  assert.equal(r.changes.state.relative,2);
  assert.equal(r.changes.terminal.tick,120);
  assert.equal(r.changes.events,null);
  const delayed=structuredClone(source);
  delayed.frames[31].steer=.95; // steering rack remains rate-limited
  const equivalent=await inspectDrive(receipt,delayed);
  assert.equal(equivalent.changes.input.tick,32);
  assert.equal(equivalent.changes.state,null);
  assert.equal(equivalent.match,false);
});

test('source, configuration, length, forged events and presentation interruptions fail closed',async()=>{
  const shorter={...source,frames:source.frames.slice(0,119)};
  assert.equal((await inspectDrive(receipt,shorter,30)).changes.length.tick,120);
  const config=structuredClone(source);
  config.model.surface.friction=.3;
  assert.equal((await inspectDrive(receipt,config)).incompatible.field,'model.surface.friction');
  assert.equal((await inspectDrive(receipt,{...source,build:'1'.repeat(40)})).incompatible.field,'build');
  const forged=structuredClone(receipt);
  forged.trace[2].events.push({type:'barrier',id:'ghost'});
  assert.equal(difference(receipt.trace[2].events,forged.trace[2].events,3,'events').field,'events.length');
  assert.equal((await verifyReplayReceipt(forged,{expectedBuild})).match,false);
  await assert.rejects(inspectDrive(forged,source),/exportable/);
  await assert.rejects(inspectDrive(receipt,source,0),/schedule/);
  await assert.rejects(inspectDrive(receipt,source,60,async()=>{throw Error('lost view');}),/lost view/);
  assert.equal((await inspectDrive(receipt,source)).match,true);
});

test('racing budget, exact command fields, canonical signed zero and retained input ownership',async()=>{
  const max=structuredClone(source);
  while(max.frames.length<REPLAY_LIMITS.frames)max.frames.push({...max.frames.at(-1)});
  max.frames[0].steer=-0;
  const owned=createReplayPlan(max);
  max.frames[0].throttle=0;
  assert.equal(owned.frames[0].throttle,1);
  assert.equal(owned.frames[0].steer,0);
  assert.equal((await inspectDrive(await sealReplayReceipt(owned),owned,240)).tick,128);
  for(const mutate of [x=>x.frames=[],x=>x.frames.push(x.frames[0]),
    x=>x.frames[0]=[x.frames[0],x.frames[0]],x=>delete x.frames[1].brake,
    x=>x.frames[127].gear=20,x=>x.frames[0].steer=NaN,x=>x.frames[0].brake=-1,
    x=>x.build='stale',x=>x.model.spawn.yaw=Infinity,x=>x.model.spawn.position[0]=1e20,
    x=>x.model.surface.barriers=[],x=>x.model.spawn.id='unknown']){
    const bad=structuredClone(max);
    mutate(bad);
    assert.throws(()=>createReplayPlan(bad));
  }
});

test('1000 seeded admitted driving tapes against uninterrupted replay and isolated command faults',async()=>{
  const schedules=['headless',...rates,'irregular'];
  for(let seed=1;seed<=1000;seed++){
    const rng=seededRandom(seed);
    const frames=Array.from({length:4+seed%9},()=>({
      throttle:rng(),brake:rng()<.2?rng():0,steer:2*rng()-1,gear:null
    }));
    const model={...source.model,surface:{height:0,friction:.25+rng()}};
    const tape={...source,model,frames},baseline=await sealReplayReceipt(tape);
    const report=await inspectDrive(baseline,tape,schedules[seed%schedules.length]);
    assert.equal(report.match,true,'seed '+seed+' '+JSON.stringify(report));
    const i=seed%frames.length;
    frames[i].brake=frames[i].brake===0?1:0;
    const fault=await inspectDrive(baseline,tape);
    assert.equal(fault.changes.input.tick,i+1,'input seed '+seed);
    assert.equal(fault.changes.state.tick,i+1,'state seed '+seed);
    assert.equal(fault.match,false);
  }
});

test('presentation transforms preserve length, invert, ignore quaternion sign and detach from live state',()=>{
  const car=flatDrive(source.model);
  const before=car.state;
  for(const command of source.frames)car.step(command);
  const current=car.state,copy=structuredClone(current);
  const pose=displayPose(before,current,.5,120);
  const q=pose.orientation,v=[.25,3,-15],rotated=rotate(q,v);
  assert.ok(Math.abs(Math.hypot(...rotated)-Math.hypot(...v))<1e-12);
  const back=rotate(quatConjugate(q),rotated);
  const same=quatInterpolate(q,q.map(x=>-x),.5);
  for(let i=0;i<3;i++){
    assert.ok(Math.abs(back[i]-v[i])<1e-12);
    assert.ok(Math.abs(rotate(same,v)[i]-rotated[i])<1e-12);
  }
  const world=transformMatrix({position:pose.position,rotation:q,scale:[1,1,1]});
  const local=transformPoint(inverseSceneMatrix(world),transformPoint(world,v));
  local.forEach((x,i)=>assert.ok(Math.abs(x-v[i])<1e-11));
  assert.deepEqual(normalize([1e-15,0,-0]),[0,0,0]);
  assert.throws(()=>quatNormalize([0,0,0,0]));
  assert.throws(()=>inverseSceneMatrix(Array(16).fill(NaN)));
  assert.throws(()=>inverseSceneMatrix(Array(16).fill(0)));
  assert.deepEqual(current,copy);
});
