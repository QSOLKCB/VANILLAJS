// SPDX-License-Identifier: Apache-2.0
// Compare source, package and editor against the same independently printed cartridge.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cpus,release,platform,arch} from 'node:os';
import {assertQualifiedBun} from './js-runtime.mjs';
import {loadDemolabBank} from '../modules/audio-bridge/index.js';

const runtime=assertQualifiedBun();
const file=name=>Bun.file(new URL('../tests/fixtures/audio-bridge/'+name,import.meta.url));
const log=await file('events.json').json(), reference=await file('reference.json').json();
const bytes=await file('switch.dmlb').bytes();
const clips={impact:await file('impact.wav').bytes(),relay:await file('relay.wav').bytes()};
const {files}=await Bun.file('dist/manifest.json').json();
const copies=files.filter(f=>f.path.endsWith('modules/audio-bridge/index.js'));
assert.equal(copies.length,2);
const sha=data=>createHash('sha256').update(data).digest('hex');
const bank=await loadDemolabBank(bytes,clips),run=bank.open(log);
assert.equal(sha(run.wav()),reference.wav_sha256);
for(const {path} of copies){
  const {loadDemolabBank:load}=await import('../dist/'+path);
  const other=(await load(bytes,clips)).open(log);
  assert.equal(sha(other.wav()),reference.wav_sha256);
  assert.equal(sha(JSON.stringify(other.snapshot())),reference.log_sha256);
}

const warmup=4,batches=9;
let checksum=0;
function measure(count,fn){
  const us=[];
  for(let i=-warmup;i<batches;i++){
    const start=Bun.nanoseconds();
    for(let j=0;j<count;j++)checksum+=fn();
    if(i>=0)us.push((Bun.nanoseconds()-start)/1000/count);
  }
  return {count,medianUs:us.sort((a,b)=>a-b)[4]};
}
const open=measure(256,()=>bank.open(log).stats().queued);
const snapshot=measure(512,()=>run.snapshot().events.length);
const render=measure(24,()=>run.renderAll()[640]);
const wav=measure(24,()=>run.wav()[1325]);
console.log(JSON.stringify({runtime,platform:platform(),release:release(),arch:arch(),cpu:cpus()[0].model,
  copies:copies.map(c=>c.path),wavSha256:reference.wav_sha256,frames:run.frames,
  warmup,batches,open,snapshot,render,wav,checksum},null,2));
