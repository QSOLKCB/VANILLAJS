// SPDX-License-Identifier: Apache-2.0
// Local numerical and CPU observation. No wall clock enters the sampler.
import assert from 'node:assert/strict';
import {cpus,platform,arch,release} from 'node:os';
import {assertQualifiedBun} from './js-runtime.mjs';
import {importCreatorModel} from '../modules/creator-interop/glb.js';
import {mappedFace,faceProbes} from '../demos/creator-interop-lab/surface-view.js';
import {SURFACE_FORMAT} from '../modules/render-lit/surface.js';

const runtime=assertQualifiedBun();
const {asset,receipt}=await importCreatorModel(await Bun.file('tests/fixtures/asset-gateway/ramp.glb').arrayBuffer(),
  {id:'ramp',origin:'original',license:'Apache-2.0',sourceRef:'QSOL scripts/asset-blender.py'});
const refs=await Bun.file('tests/fixtures/asset-gateway/surface.json').json();
const bind=asset.triangles[0].map(i=>asset.vertices[i]);
const recipes=['checker','stone'].map(pattern=>({
  format:SURFACE_FORMAT,colorSpace:'srgb',baseColor:[23,137,143].map(n=>n/255),
  accentColor:[255,189,99].map(n=>n/255),pattern,frequency:pattern==='stone'?.75:1,
  roughness:.48,metalness:.18,emission:0,seed:41
}));
const faces=recipes.map(m=>mappedFace(m,'studio',bind));
const probes=faces.flatMap(faceProbes);
let error=0;
assert.equal(probes.length,refs.length);
for(const [i,sample] of probes.entries()){
  const ref=refs[i];
  assert.deepEqual(sample.uv,ref.uv);
  assert.deepEqual(sample.rgb8,ref.rgb8);
  for(const field of ['linear','baseLinear'])
    error=Math.max(error,...sample[field].map((c,j)=>Math.abs(c-ref[field][j])));
}
assert.ok(error<1e-12);

const warmup=4,batches=9,count=4096;
function measure({sampler}){
  function run(){
    let sum=0;
    for(let i=0;i<count;i++){
      const p=sampler.sample((i%64+.5)/64,(Math.floor(i/64)+.5)/64);
      sum+=p.rgb8[0]+p.rgb8[1]+p.rgb8[2];
    }
    return sum;
  }
  let checksum;
  for(let i=0;i<warmup;i++)checksum=run();
  const ns=Array.from({length:batches},()=>{
    const start=performance.now(),sum=run(),elapsed=performance.now()-start;
    assert.equal(sum,checksum);
    return elapsed*1e6/count;
  }).sort((a,b)=>a-b);
  return {pattern:sampler.material.pattern,checksum,medianNs:ns[4],minNs:ns[0],maxNs:ns.at(-1)};
}
console.log(JSON.stringify({runtime,platform:platform(),arch:arch(),release:release(),
  cpu:cpus()[0].model,fixture:receipt.sha256,probes:probes.map(p=>[p.uv,p.rgb8]),error,
  warmup,batches,count,sampling:faces.map(measure)},null,2));
