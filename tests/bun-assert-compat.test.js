// SPDX-License-Identifier: Apache-2.0
// Qualify the strict assertion semantics retained by the migrated inventory.
import {test} from 'bun:test';
import assert from 'node:assert/strict';

test('Bun strict assertions reject coercion and preserve SameValue number distinctions',()=>{
  assert.equal(NaN,NaN);
  assert.throws(()=>assert.equal(1,'1'),{code:'ERR_ASSERTION'});
  assert.throws(()=>assert.equal(0,-0),{code:'ERR_ASSERTION'});
  assert.throws(()=>assert.notEqual(NaN,NaN),{code:'ERR_ASSERTION'});
});

test('Bun strict deep assertions reject prototype, collection and typed-array substitutions',()=>{
  assert.deepEqual(new Map([[1,new Set([2,3])]]),new Map([[1,new Set([3,2])]]));
  assert.throws(()=>assert.deepEqual(Object.create(null),{}),{code:'ERR_ASSERTION'});
  assert.throws(()=>assert.deepEqual(new Map([[1,'x']]),new Map([['1','x']])),{code:'ERR_ASSERTION'});
  assert.deepEqual(new Uint8Array([0,127,255]),new Uint8Array([0,127,255]));
  assert.throws(()=>assert.deepEqual(new Uint8Array([1,2]),new Uint8Array([1,3])),{code:'ERR_ASSERTION'});
  assert.throws(()=>assert.deepEqual(new Uint8Array([1,2]),new Uint16Array([1,2])),{code:'ERR_ASSERTION'});
});

test('Bun strict exception matching rejects wrong errors and missing synchronous failures',()=>{
  const failure=()=>{throw Object.assign(new RangeError('admission quota'),{code:'BOUND'});};
  assert.throws(failure,{name:'RangeError',message:'admission quota',code:'BOUND'});
  assert.throws(()=>assert.throws(failure,TypeError),{code:'ERR_ASSERTION'});
  assert.throws(()=>assert.throws(()=>{},/missing/),{code:'ERR_ASSERTION'});
  assert.throws(()=>assert.doesNotThrow(failure),{code:'ERR_ASSERTION'});
});

test('Bun strict promise assertions await rejection and reject fulfilled or mismatched promises',async()=>{
  await assert.rejects(Promise.reject(new RangeError('async quota')),RangeError);
  await assert.rejects(assert.rejects(Promise.resolve('not a rejection')),{code:'ERR_ASSERTION'});
  await assert.rejects(assert.rejects(Promise.reject(new RangeError('wrong type')),TypeError),{code:'ERR_ASSERTION'});
  let finalized=false;
  await assert.rejects((async()=>{try{await Promise.reject(new Error('original failure'));}finally{await Promise.resolve();finalized=true;}})(),/original failure/);
  assert.equal(finalized,true,'try/finally cleanup completes before the rejection is accepted');
});
