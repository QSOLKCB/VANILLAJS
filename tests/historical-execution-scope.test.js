// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url),actionPath='.github/actions/historical-execution-scope/action.yml';
const read=path=>readFile(new URL(path,root),'utf8');
const inventory=JSON.parse(await read('.github/actions/historical-execution-scope/inventory.json'));
const action=await read(actionPath);
const marker=/PLAYWRIGHT_BROWSERS_PATH|playwright@|flight-tooling|playwright\/cli/;
const guard='uses: ./.github/actions/historical-execution-scope';

test('all automatic hosted historical browser jobs qualify scope before browser tooling',async()=>{
  const discovered=[];
  for(const file of await readdir(new URL('.github/workflows/',root))){
    if(!file.endsWith('.yml'))continue;
    const source=await read('.github/workflows/'+file),head=source.split('\njobs:')[0];
    if(!/^  (?:pull_request|push|schedule):/m.test(head)||source.includes('self-hosted')||inventory.separatelyGated.includes(file))continue;
    for(const job of source.split('\njobs:')[1].split(/(?=^  [\w-]+:\s*$)/m)){
      if(!/(?:playwright@|install.*chromium|flight-tooling|rtx-playwright)/.test(job))continue;
      const name=job.match(/^  ([\w-]+):/m)?.[1],steps=job.split(/(?=^      - )/m);
      const gate=steps.findIndex(step=>step.includes(guard)),tool=steps.findIndex(step=>marker.test(step));
      assert.ok(gate>0&&tool>gate,`${file}/${name}: evidence scope precedes browser tooling`);
      assert.equal(steps.filter(step=>step.includes(guard)).length,1);
      assert.match(steps[gate],/id: historical-scope/);
      assert.doesNotMatch(steps[gate],/\bif:|continue-on-error:|with:/,'actual context cannot be bypassed');
      assert.doesNotMatch(job,/continue-on-error:\s*true/,'unfulfilled active acceptance must fail');
      assert.match(head,/^  workflow_dispatch:/m);
      for(const step of steps.slice(gate+1)){
        if(step.includes('uses: actions/upload-artifact@'))continue;
        assert.match(step,/^        if: steps\.historical-scope\.outputs\.execute == 'true'(?:\s*&&.*)?$/m,
          `${file}/${name}: original step requires explicit execution disposition`);
      }
      assert.match(head,/^  actions: read$/m,'immutable historical metadata uses least-privilege Actions read');
      discovered.push(file+'/'+name);
    }
  }
  assert.deepEqual(discovered.sort(),inventory.guardedJobs.map(x=>x.workflow+'/'+x.job).sort());
  assert.equal(discovered.length,22);
});

test('scope action exposes explicit dispositions and uses only authenticated read-only planning',()=>{
  assert.match(action,/using: composite/);
  assert.match(action,/value: \$\{\{ steps\.scope\.outputs\.execute \}\}/);
  assert.match(action,/GITHUB_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(action,/scripts\/ci-historical-workload\.mjs/);
  assert.match(action,/--workflow "\$workflow" --job "\$GITHUB_JOB"/);
  assert.match(action,/GITHUB_WORKFLOW_REF/);
  assert.doesNotMatch(action,/\b(?:npm install|bun install|playwright|chromium\.launch)\b/);
  assert.match(action,/Preserve scope decisions without claiming browser execution/);
  assert.match(action,/if: always\(\)/);
});

test('personal self-hosted workflows retain their inspected exact bytes',async()=>{
  assert.equal(inventory.unmodifiedPersonalRunnerWorkflows.length,12);
  for(const row of inventory.unmodifiedPersonalRunnerWorkflows){
    const bytes=await readFile(new URL('.github/workflows/'+row.workflow,root));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256,row.workflow);
    assert.ok(!bytes.toString().includes(guard),row.workflow+' retains its owner boundary');
  }
});
