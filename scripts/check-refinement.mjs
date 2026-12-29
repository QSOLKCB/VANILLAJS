// SPDX-License-Identifier: Apache-2.0
// VJS-R012. One recorded command stream, two independent clocks and a read-only viewer.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assertQualifiedBun} from './js-runtime.mjs';
import {recordDrive,inspectDrive,rates} from './independent-drive.mjs';
import {describeAgent,runAgent} from '../api/agent/index.js';
import {vehiclePreset} from '../modules/vehicle3d/index.js';
import {REPLAY_PLAN_FORMAT,sealReplayReceipt} from '../modules/replay-audit/index.js';
import {FixedClock} from '../modules/time/index.js';
import {createSound2D} from '../modules/audio2d/index.js';
import {audioFrame,createAudioBank} from '../modules/audio-bridge/index.js';
import {importCreatorModel} from '../modules/creator-interop/glb.js';
import {liftRig} from '../demos/creator-interop-lab/lift.js';
import {AnimationRig} from '../modules/scene-graph/index.js';

const sha=data=>createHash('sha256').update(data).digest('hex');
const format='qsol.vanillajs.refinement-check.v1';

export function checkTip(tick,tip){
  // Two three-metre links. Absolute angles are 60 and 30 degrees at tick 120.
  const a=tick*Math.PI/360;
  const expected=[2.5,1.5+3*(Math.sin(a)+Math.sin(a/2)),-4-3*(Math.cos(a)+Math.cos(a/2))];
  const error=Math.max(...expected.map((x,i)=>Math.abs(tip[i]-x)));
  assert.ok(error<=2e-6,'lift tip at tick '+tick);
  return error;
}

export function checkBlock(expected,actual,start){
  const bytes=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);
  const slice=expected.subarray(2*start,2*start+actual.length);
  if(!bytes(slice).equals(bytes(actual))){
    const i=actual.findIndex((x,i)=>x!==slice[i]);
    assert.fail('PCM differs at frame '+(start+Math.floor(i/2))+' channel '+(i%2));
  }
}

async function checkTiming(frames){
  // A one-sample diagnostic impulse. Every changed command marks the beginning
  // of its accepted tick. Its left/right value encodes the steering direction.
  const score=createSound2D({frames:1,events:[{id:1,sample:0,duration:1,channel:0,
    wave:'square',frequency:1000,gain:10000}]});
  const bank=await createAudioBank([{id:'edge',looped:false,score}]);
  const cases=1024,seed=0x524012;
  let word=seed,blocks=0;
  const draw=n=>Math.floor(((word=(Math.imul(word,1664525)+1013904223)>>>0)/2**32)*n);
  const digest=createHash('sha256');
  for(let i=0;i<cases;i++){
    const clock=new FixedClock({step:1/120,maxFrame:.1,maxSteps:12});
    const gain=1+draw(100),pan=1+draw(100);
    const run=bank.open(48000);
    function accept(){
      const n=clock.ticks,frame=frames[n],prior=frames[n-1];
      if(!prior||frame.steer!==prior.steer||frame.throttle!==prior.throttle||frame.brake!==prior.brake)
        run.append([{frame:audioFrame(n,120),command:{op:'play',slot:0,asset:'edge',gain,pan:frame.steer*pan}}]);
      if(n===119)clock.setPaused(true);
    }
    for(let batch=0;!clock.paused;batch++){
      assert.ok(batch<512,'tick budget');
      // A dropped frame, a pause and fractional presentation intervals.
      if(batch===2){
        clock.setPaused(true);
        assert.equal(clock.advance(2,accept).steps,0);
        clock.setPaused(false);
      }
      const result=clock.advance(batch===4?.45:(1+draw(32))/480,accept);
      assert.ok(result.steps<=12);
      if(batch===4)assert.ok(Math.abs(result.dropped-.35)<1e-12);
    }
    assert.equal(clock.ticks,120);
    const log=run.snapshot();
    // Reference from the keyboard fixture, independent of the clock and mixer.
    const starts=[0,12000,21600,31200];
    assert.deepEqual(log.events.map(e=>e.frame),starts);
    const expected=new Int16Array(96000),level=gain*100,quiet=gain*(100-pan);
    expected.set([level,level],0);
    expected.set([quiet,level],24000);
    expected.set([level,quiet],43200);
    expected.set([level,level],62400);
    const replay=bank.open(JSON.parse(JSON.stringify(log)));
    for(let start=0;start<48000;){
      const count=Math.min(48000-start,1+draw(4096));
      const block=replay.pull(count);
      assert.equal(block.length,2*count);
      checkBlock(expected,block,start);
      start+=count;
      blocks++;
    }
    assert.equal(replay.stats().frame,48000);
    assert.equal(run.stats().frame,0);
    digest.update(JSON.stringify(log));
  }
  return {seed,cases,blocks,frames:cases*48000,logsSha256:digest.digest('hex')};
}

export async function checkRefinement(){
  const runtime=assertQualifiedBun(),contract=describeAgent();
  const {frames}=recordDrive();
  assert.equal(frames.length,120);
  assert.ok(frames.every(f=>f.gear===null));
  // Reuse the actual HORIZON commands. The Agent profile has its own spawn
  // and build, so seal a separate reference with those exact model inputs.
  const plan={format:REPLAY_PLAN_FORMAT,build:contract.engine.build,kind:'racing',frames,
    model:{vehicle:vehiclePreset('arcade'),spawn:{},surface:{height:0,friction:1}}};
  const baseline=await sealReplayReceipt(plan);
  const request=(operation,input)=>runAgent(JSON.stringify({format:contract.request,operation,input}));
  const left={profile:'arcade',friction:1,segments:frames.map(({brake,steer,throttle})=>({ticks:1,brake,steer,throttle}))};
  const drive=await request('drive',left);
  assert.equal(drive.ok,true);
  assert.deepEqual(drive.result,baseline);
  const right=structuredClone(left);
  right.segments[30].steer=-1;
  const comparison=await request('compare',{left,right});
  assert.equal(comparison.result.firstCommand.tick,31);
  assert.equal(comparison.result.firstState.tick,31);
  const forged=structuredClone(baseline);
  forged.frames[30].steer=-1;
  const failure=await request('verify',{receipt:forged});
  assert.equal(failure.status,'FAILED');
  assert.equal(failure.error.code,'MISMATCH');

  const glb=await Bun.file(new URL('../tests/fixtures/asset-gateway/ramp.glb',import.meta.url)).arrayBuffer();
  const {asset,receipt}=await importCreatorModel(glb,
    {id:'ramp',origin:'original',license:'Apache-2.0',sourceRef:'QSOL scripts/asset-blender.py'});
  const rig=new AnimationRig(liftRig(asset.vertices),asset.vertices);
  const schedules=[];
  let peakMetres=0,draws=0;
  for(const hz of ['headless',...rates,'irregular']){
    const result=await inspectDrive(baseline,plan,hz,pose=>{
      const {position}=rig.sample('lift',pose.tick).attachments[0];
      peakMetres=Math.max(peakMetres,checkTip(pose.tick,position));
      draws++;
    });
    assert.ok(result.match,JSON.stringify(result.changes));
    assert.equal(result.tick,120);
    assert.equal(result.finalSha256,baseline.finalSha256);
    schedules.push({hz,draws:result.draws,dropped:result.dropped,paused:result.paused});
  }
  assert.equal(draws,schedules.reduce((n,row)=>n+row.draws,0));
  const verified=await request('verify',{receipt:baseline});
  assert.equal(verified.result.consumed,120);
  assert.equal(verified.result.match,true);
  return {format,status:'EXECUTED',runtime,engine:contract.engine,commandsSha256:sha(JSON.stringify(frames)),
    traceSha256:baseline.traceSha256,finalSha256:baseline.finalSha256,schedules,
    firstCommand:comparison.result.firstCommand,firstState:comparison.result.firstState.tick,
    tampered:failure.error.code,ramp:{sha256:receipt.sha256,draws,peakMetres},timing:await checkTiming(frames)};
}

if(import.meta.main)console.log(JSON.stringify(await checkRefinement(),null,2));
