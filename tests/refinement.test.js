// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {checkRefinement,checkBlock,checkTip} from '../scripts/check-refinement.mjs';

test('R012 replays HORIZON commands through the Agent Engine under nine schedules and 1024 clock and mixer partitions',async()=>{
  const result=await checkRefinement();
  assert.equal(result.status,'EXECUTED');
  assert.deepEqual(result.schedules.map(row=>row.hz),['headless',30,60,90,120,144,165,240,'irregular']);
  for(const row of result.schedules.slice(1,-1))assert.deepEqual(row,{hz:row.hz,draws:row.hz,dropped:0,paused:0});
  assert.deepEqual(result.schedules.at(-1),{hz:'irregular',draws:56,dropped:.35,paused:2});
  assert.equal(result.schedules[0].draws,0);
  assert.equal(result.ramp.draws,905);
  assert.ok(result.ramp.peakMetres<=2e-6);
  assert.deepEqual(result.firstCommand,{tick:31,field:'steer',left:1,right:-1});
  assert.equal(result.firstState,31);
  assert.equal(result.tampered,'MISMATCH');
  assert.equal(result.timing.cases,1024);
  assert.equal(result.timing.frames,49152000);
  assert.equal(result.timing.blocks,24721);
  assert.equal(result.timing.logsSha256,'82bc48923bc42a3a776576d309a65311efea34be58518d79ec48c7a181ebd87b');
});

test('R012 independent lever arms detect sampling the preceding animation tick and a non-finite attachment',()=>{
  const tip=[2.5,1.5,-10];
  assert.equal(checkTip(0,tip),0);
  assert.throws(()=>checkTip(1,tip),/tick 1/);
  assert.throws(()=>checkTip(0,[2.5,NaN,-10]),/tick 0/);
});

test('R012 independent stereo check localises an early impulse and a swapped channel across block boundaries',()=>{
  const expected=Int16Array.of(0,0,0,0,0,127,0,0);
  checkBlock(expected,expected.subarray(4),2);
  assert.throws(()=>checkBlock(expected,Int16Array.of(0,127,0,0),1),/frame 1 channel 1/);
  assert.throws(()=>checkBlock(expected,Int16Array.of(127,0),2),/frame 2 channel 0/);
});
