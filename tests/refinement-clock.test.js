// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {FixedClock} from '../modules/time/index.js';

test('zero elapsed cannot create tiny steps, and discarded whole ticks stay discarded',()=>{
  const tiny=new FixedClock({step:1e-13});
  assert.equal(tiny.advance(0,()=>assert.fail('phantom tick')).steps,0);
  assert.equal(tiny.advance(1e-13,()=>{}).steps,1);
  const clock=new FixedClock({step:.1,maxFrame:1,maxSteps:1});
  assert.deepEqual(clock.advance(.3,()=>{}),{steps:1,alpha:0,dropped:.2});
  assert.equal(clock.advance(0,()=>{}).steps,0);
  const partial=clock.advance(.375,()=>{});
  assert.equal(partial.steps,1);
  assert.ok(Math.abs(partial.alpha-.75)<1e-14);
  assert.equal(partial.dropped,.2);
});

test('boundary rounding is local to the step and unrepresentable budgets reject before updates',()=>{
  const clock=new FixedClock({step:1/120});
  const step=clock.step;
  assert.equal(clock.advance(step-1e-9,()=>{}).steps,0);
  assert.equal(clock.advance(1e-9,()=>{}).steps,1);
  assert.equal(clock.advance(step-Number.EPSILON,()=>{}).steps,1);
  assert.equal(clock.advance(Number.MIN_VALUE,()=>{}).steps,0);
  for(const elapsed of [-1,Infinity,NaN,Number.MAX_VALUE]){
    assert.throws(()=>clock.advance(elapsed,()=>assert.fail('invalid elapsed stepped'),4),RangeError);
  }
  assert.equal(clock.ticks,2);
  assert.throws(()=>new FixedClock({maxSteps:2**54}),RangeError);
  assert.throws(()=>new FixedClock({step:1e-20}).advance(1,()=>{}),RangeError);
  assert.equal(clock.advance(Number.MAX_VALUE,()=>{}).steps,30);
});

test('interruption preserves completed ticks and discards backlog before explicit resume',()=>{
  const c=new FixedClock();
  assert.throws(()=>c.advance(.05,()=>{if(c.ticks===1)throw Error('interrupt');}),/interrupt/);
  assert.equal(c.ticks,1);
  assert.equal(c.paused,true);
  c.setPaused(false);
  assert.equal(c.advance(0,()=>{}).steps,0);
  assert.throws(()=>c.advance(c.step,()=>c.advance(c.step,()=>{})),/recursive/);
  c.setPaused(false);
  assert.equal(c.advance(c.step,()=>{}).steps,1);
});

test('independent clocks track one million updates, scaled time and repeated background suspension',()=>{
  const a=new FixedClock(),b=new FixedClock();
  let calls=0;
  for(let i=0;i<100000;i++){
    a.advance(1/12,()=>calls++);
    b.advance(1/60,()=>{},.25);
  }
  assert.equal(calls,1000000);
  assert.equal(a.ticks,calls);
  assert.equal(b.ticks,50000);
  for(let i=0;i<100;i++){
    a.advance(.004,()=>{});
    a.setPaused(true);
    assert.deepEqual(a.advance(3600,()=>assert.fail()),{steps:0,alpha:1,dropped:0});
    a.setPaused(false);
    assert.equal(a.advance(.005,()=>{}).steps,0);
    a.reset();
  }
  assert.equal(b.ticks,50000);
});
