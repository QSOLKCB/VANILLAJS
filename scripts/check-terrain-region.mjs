// SPDX-License-Identifier: Apache-2.0
// Local CPU measurements and equality checks on a verified offline build.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {arch,cpus,platform,release} from 'node:os';
import {assertQualifiedBun} from './js-runtime.mjs';
import {TerrainRegion} from '../modules/terrain/region.js';

const runtime=assertQualifiedBun(),seed=876;
const coords=Array.from({length:121},(_,i)=>[i%11-5,Math.floor(i/11)-5]);
const world=new TerrainRegion(seed,coords);
function digest(region){
  const hash=createHash('sha256');
  hash.update(JSON.stringify(region.snapshot()));
  for(const row of region.query(0,0,8)){
    hash.update(row.id);
    for(const detail of ['full','coarse']){
      const {positions,normals,indices}=region.mesh(row.x,row.z,detail);
      hash.update(positions).update(normals).update(indices);
    }
  }
  return hash.digest('hex');
}
const reference=digest(world);
assert.equal(digest(new TerrainRegion(seed,coords.toReversed())),reference);
const {files}=await Bun.file('dist/manifest.json').json();
const copies=files.filter(row=>row.path.endsWith('/modules/terrain/region.js')||
  row.path==='modules/terrain/region.js');
assert.equal(copies.length,2);
for(const {path} of copies){
  const {TerrainRegion:Region}=await import('../dist/'+path);
  assert.equal(digest(new Region(seed,coords.toReversed())),reference);
}
const warmup=4,batches=9;
function measure(count,fn){
  function run(){
    let checksum=0;
    for(let i=0;i<count;i++)checksum+=fn(i);
    return checksum;
  }
  let referenceSum;
  for(let i=0;i<warmup;i++)referenceSum=run();
  const times=Array.from({length:batches},()=>{
    const start=performance.now(),sum=run(),ms=performance.now()-start;
    assert.equal(sum,referenceSum);
    return ms*1000/count;
  }).sort((a,b)=>a-b);
  return {count,medianUs:times[4],minUs:times[0],maxUs:times[8]};
}
const probes=world.query(0,0,3);
const metrics={
  build:measure(1,()=>new TerrainRegion(seed,coords).sample(0,0).height),
  sample:measure(4096,i=>world.sample(i%256-128,127-i%256).height),
  query:measure(512,i=>world.query(i%96-48,0,3).length),
  mesh:measure(probes.length,i=>{
    const t=probes[i],m=world.mesh(t.x,t.z,t.detail);
    return m.indices.length+m.normals[i]+m.positions[i];
  })
};
console.log(JSON.stringify({runtime,platform:platform(),arch:arch(),release:release(),
  cpu:cpus()[0].model,seed,tiles:coords.length,copies,reference,warmup,batches,metrics},null,2));
