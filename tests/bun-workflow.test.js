// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const workflow=await readFile(new URL('../.github/workflows/bun-qualification.yml',import.meta.url),'utf8');
function qualified(source){
  assert.match(source,/runs-on: ubuntu-24\.04/);assert.doesNotMatch(source,/self-hosted|permissions:[\s\S]*?contents: write/);
  assert.match(source,/oven-sh\/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6/);
  assert.match(source,/bun-version: '1\.4\.5'/);
  const commands=[...source.matchAll(/run: bun ([^\n]+)/g)].map(m=>m[1]);
  assert.deepEqual(commands,['scripts/qualify-bun-browser.mjs "$RUNNER_TEMP/bun-browser-qualification"']);
  assert.doesNotMatch(source,/browser-check\.js|lab-endurance-cache|ci-targeted-browser|npm install|bun install/);
}
test('BUN-002 executes only its new bounded hosted fixture and preserves original suites',()=>qualified(workflow));
test('BUN-002 workflow rejects altered runtime, personal runner and historical execution',()=>{
  for(const source of [workflow.replace("bun-version: '1.4.5'","bun-version: 'latest'"),workflow.replace('ubuntu-24.04','self-hosted'),workflow.replace('qualify-bun-browser.mjs','browser-check.js')])assert.throws(()=>qualified(source));
});
test('unqualified Flight and Endurance inputs cannot provision a historical browser on automatic events',async()=>{
  for(const [name,field,full] of [['flight-lab','reused','full_browser'],['lab-endurance','historical-reused','full_run']]){
    const source=await readFile(new URL('../.github/workflows/'+name+'.yml',import.meta.url),'utf8');
    const gate=source.split('        id: explicit-execution-scope\n');assert.equal(gate.length,2);
    const block=gate[1].split('      - ')[0];
    assert.ok(block.includes(`if: steps.historical.outputs.${field} != 'true' && !(github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.${full} == true)`));
    assert.match(block,/exit 1/);assert.doesNotMatch(block,/continue-on-error/);
    const tail=gate[1];assert.ok(tail.includes(name==='flight-lab'?'uses: ./.github/actions/flight-tooling':'name: Configure isolated pinned Chromium'));
  }
});
