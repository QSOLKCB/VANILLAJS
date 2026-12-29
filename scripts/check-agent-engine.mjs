// SPDX-License-Identifier: Apache-2.0
// Local package parity and timing. Run after build and verify-offline.
import assert from 'node:assert/strict';
import {arch,cpus,platform,release} from 'node:os';
import {assertQualifiedBun} from './js-runtime.mjs';
import {describeAgent,runAgent} from '../api/agent/index.js';
import {catalogue} from './agent-catalogue.mjs';
import {sdkFiles} from './agent-sdk.mjs';
import {hash} from './browser-dependencies.mjs';

const runtime=assertQualifiedBun();
const counts={};
for(const {kind} of await catalogue())counts[kind]=(counts[kind]??0)+1;
const files=await sdkFiles(),contract=describeAgent();
const sdk={files:files.size,bytes:[...files.values()].reduce((n,b)=>n+b.length,0),
  manifestSha256:hash(files.get('manifest.json'))};
const copies=(await Bun.file('dist/manifest.json').json()).files
  .filter(row=>row.path.endsWith('api/agent/index.js')).map(row=>row.path);
assert.equal(copies.length,2);
const requests=Object.fromEntries(Object.entries(contract.examples).map(([k,v])=>[k,JSON.stringify(v)]));
const drive=await runAgent(requests.drive);
requests.verify=JSON.stringify({format:contract.request,operation:'verify',input:{receipt:drive.result}});
const hashes={};
for(const path of copies){
  const api=await import('../dist/'+path);
  assert.deepEqual(api.describeAgent(),contract);
  for(const [name,request] of Object.entries(requests)){
    const result=await runAgent(request);
    assert.equal(result.ok,true);
    assert.deepEqual(await api.runAgent(request),result);
    hashes[name]=result.resultSha256;
  }
}
const warmup=4,batches=9,medianMs={};
for(const [name,input] of Object.entries(requests)){
  const times=[];
  for(let i=-warmup;i<batches;i++){
    const start=Bun.nanoseconds(),result=await runAgent(input);
    const elapsed=Bun.nanoseconds()-start;
    assert.equal(result.resultSha256,hashes[name]);
    if(i>=0)times.push(elapsed/1e6);
  }
  medianMs[name]=times.sort((a,b)=>a-b)[4];
}
console.log(JSON.stringify({runtime,platform:platform(),arch:arch(),release:release(),cpu:cpus()[0].model,
  counts,sdk,copies,hashes,warmup,batches,medianMs},null,2));
