// SPDX-License-Identifier: Apache-2.0
// Checkout inventory only. The research capsule has a separate, smaller inventory.
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {applyLiveProfile,LIVE_PROFILE} from '../scripts/browser-cache-profile.mjs';
import {hash} from '../scripts/browser-dependencies.mjs';

const read=path=>readFile(new URL('../'+path,import.meta.url));
const policy=applyLiveProfile((await read('scripts/browser-reuse-policy.json')).toString(),
  JSON.parse(await read(LIVE_PROFILE)));

for(const field of ['auditedRuntime','auditedHarnesses']){
  test('live browser '+field+' pins match checked-in sources before package generation',async()=>{
    const stale=[];
    for(const [path,digest] of Object.entries(policy[field])){
      // Package provenance independently rebuilds content-addressed copies
      // and checks their correspondence to these originals after the build.
      if(field==='auditedRuntime'&&/^demos\/[^/]+\/runtime-[a-f0-9]{64}\//.test(path))continue;
      if(hash(await read(path))!==digest)stale.push(path);
    }
    assert.deepEqual(stale,[],'Review changed browser dependencies before updating their live pins');
  });
}
