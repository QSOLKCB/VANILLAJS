// SPDX-License-Identifier: Apache-2.0
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {runtimeIdentity} from './js-runtime.mjs';
import {machineRemembers} from '../demos/demoscene-lab/preset.js';
import {DemoWorld} from '../demos/demoscene-lab/world.js';
import {portableDemo,demoHash} from './demoscene-package.mjs';
const archive=await readFile(new URL('../evidence/DEMOSCENE-001/execution.json',import.meta.url));
assert.equal(demoHash(archive),'9ea0480dc4defee9ce59ca4feca355b211c4243abdc8ea3e17a0c109571e7dff');
const evidence=JSON.parse(archive);
const project=machineRemembers(),world=new DemoWorld(project),{receipt,report}=await portableDemo(project);
// VJS-R002 changed exactly one file in this production. Keep both identities
// pinned independently and compare every remaining field, including PCM/WAV.
const expected=structuredClone(evidence.source);
assert.equal(demoHash(JSON.stringify(expected.files)),evidence.source.sourceIdentity);
const math=expected.files.find(row=>row.path==='modules/math/index.js');
assert.equal(math.sha256,'4f4ebf0786b97342c11004b8830a535890b16693458a0436edb1fc581a411da7');
math.sha256='afa16d222e5f9940e9aff600e07e0c44c53e9c4bff617befc9b991779e24c022';
expected.sourceIdentity='ee05592bdd6acb72deeb8e187bb31b2185a9ecf16180d896febbb4004eaae76d';
assert.deepEqual(receipt,expected,'Demoscene source/audio receipt is stale; reproduce evidence for the changed production');
assert.equal(evidence.byteBudget.files.find(row=>row.path===math.path).bytes,3042);
assert.equal(report.files.find(row=>row.path===math.path).bytes,6247);
assert.equal(report.totalUncompressedBytes,evidence.byteBudget.totalUncompressedBytes+6247-3042);
const observed=runtimeIdentity();
const sameRuntime=observed.name==='Node.js'&&evidence.runtime.node==='v'+observed.version&&evidence.runtime.platform===process.platform&&evidence.runtime.arch===process.arch;
for(const cut of evidence.fullTimeline.cuts){
  const actual=world.commands(cut.sample);
  assert.deepEqual(actual,new DemoWorld(project).commands(cut.sample));
  if(sameRuntime)assert.equal(demoHash(JSON.stringify(actual)),cut.commandSha256);
}
assert.deepEqual(world.geometry(2880000).geometry.counts,{triangles:0,lines:0,points:0});
assert.equal(evidence.fullTimeline.frames,3000);assert.equal(evidence.audio.samples,2880000);
console.log('Verified Demoscene source/asset closure and full-minute PCM/WAV receipt; '+(sameRuntime?'same-runtime sampled command identities':'fresh command parity (archive uses a different runtime)')+'.');
