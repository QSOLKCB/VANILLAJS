// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,mkdtemp,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root=new URL('../',import.meta.url),actionPath='.github/actions/historical-execution-scope/action.yml';
const read=path=>readFile(new URL(path,root),'utf8');
const inventory=JSON.parse(await read('.github/actions/historical-execution-scope/inventory.json'));
const action=await read(actionPath);
const shell=action.split('      run: |\n')[1].split('\n').map(line=>line.startsWith('        ')?line.slice(8):line).join('\n');
const marker=/PLAYWRIGHT_BROWSERS_PATH|playwright@|flight-tooling|playwright\/cli/;
const guard='uses: ./.github/actions/historical-execution-scope';

test('all automatic hosted historical browser jobs are blocked before browser tooling',async()=>{
  const discovered=[];
  for(const file of await readdir(new URL('.github/workflows/',root))){
    if(!file.endsWith('.yml'))continue;
    const source=await read('.github/workflows/'+file),head=source.split('\njobs:')[0];
    if(!/^  (?:pull_request|push|schedule):/m.test(head)||source.includes('self-hosted')||inventory.separatelyGated.includes(file))continue;
    for(const job of source.split('\njobs:')[1].split(/(?=^  [\w-]+:\s*$)/m)){
      if(!/(?:playwright@|install.*chromium|flight-tooling|rtx-playwright)/.test(job))continue;
      const name=job.match(/^  ([\w-]+):/m)?.[1],steps=job.split(/(?=^      - )/m);
      const gate=steps.findIndex(step=>step.includes(guard)),tool=steps.findIndex(step=>marker.test(step));
      assert.ok(gate>0&&tool>gate,`${file}/${name}: scope guard must precede all browser tooling`);
      assert.equal(steps.filter(step=>step.includes(guard)).length,1,'exactly one guard per browser job');
      assert.doesNotMatch(steps[gate],/\bif:|continue-on-error:|with:/,'guard may not be conditionally bypassed or override actual context');
      assert.doesNotMatch(job,/continue-on-error:\s*true/,'unsatisfied acceptance must fail');
      assert.match(head,/^  workflow_dispatch:/m,'manual reviewed-main execution remains available');
      discovered.push(file+'/'+name);
    }
  }
  assert.deepEqual(discovered.sort(),inventory.guardedJobs.map(x=>x.workflow+'/'+x.job).sort());
  assert.equal(discovered.length,22);
});

test('scope action uses only shell and defaults to actual GitHub context',()=>{
  assert.match(action,/using: composite/);assert.match(action,/shell: bash/);
  for(const expression of ['github.event_name','github.ref','github.repository'])assert.ok(action.includes('default: ${{ '+expression+' }}'));
  assert.doesNotMatch(action,/uses:|\b(?:node|npm|bun|python3|curl|wget)\s/);
  assert.ok(shell.trim().endsWith('exit 1'));
});

for(const [event,ref,repository,allowed] of [
  ['pull_request','refs/pull/159/merge','QSOLKCB/VANILLAJS',false],
  ['push','refs/heads/main','QSOLKCB/VANILLAJS',false],
  ['schedule','refs/heads/main','QSOLKCB/VANILLAJS',false],
  ['workflow_dispatch','refs/heads/codex/ci-invariant-002','QSOLKCB/VANILLAJS',false],
  ['workflow_dispatch','refs/heads/main','fork/VANILLAJS',false],
  ['workflow_dispatch','refs/heads/main','QSOLKCB/VANILLAJS',true]
])test(`actual shell scope: ${event} ${ref} ${repository}`,async()=>{
  const dir=await mkdtemp(join(tmpdir(),'historical-scope-')),summary=join(dir,'summary');
  try{
    const r=spawnSync('bash',['-c',shell],{encoding:'utf8',env:{SCOPE_EVENT:event,SCOPE_REF:ref,SCOPE_REPOSITORY:repository,GITHUB_STEP_SUMMARY:summary}});
    assert.equal(r.status,allowed?0:1,r.stderr);const saved=await readFile(summary,'utf8');
    assert.match(saved,/NOT RUN/);assert.ok(r.stdout.includes(saved.trim()));
    if(!allowed){assert.match(saved,/0 new browser cycles/);assert.match(saved,/outstanding failed acceptance gate/);assert.match(r.stdout,/::error::/);}
    else assert.match(saved,/scope AUTHORIZED/);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('personal self-hosted workflows retain their inspected exact bytes',async()=>{
  assert.equal(inventory.unmodifiedPersonalRunnerWorkflows.length,12);
  for(const row of inventory.unmodifiedPersonalRunnerWorkflows){
    const bytes=await readFile(new URL('.github/workflows/'+row.workflow,root));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256,row.workflow);
    assert.ok(!bytes.toString().includes(guard),row.workflow+' must retain its owner boundary');
  }
});
