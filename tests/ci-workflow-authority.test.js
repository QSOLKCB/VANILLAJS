// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root=new URL('../',import.meta.url);
const sources=Object.fromEntries(await Promise.all(['flight-lab','lab-endurance'].map(async name=>
  [name,await readFile(new URL(`.github/workflows/${name}.yml`,root),'utf8')])));
// Deliberately inspect the repository's bounded block-YAML layout. This is not
// a general YAML parser or an assertion that GitHub has executed these jobs.
function jobs(source){
  assert.equal(source.split('\njobs:\n').length,2,'one explicit jobs mapping');
  const result={};
  for(const block of source.split('\njobs:\n')[1].split(/(?=^  [\w-]+:\s*$)/m)){
    if(!block.trim())continue;
    const name=block.match(/^  ([\w-]+):\s*$/m)?.[1];
    assert.ok(name&&!result[name],'unique explicit job identifier');
    assert.equal(block.split(/^    steps:\s*$/m).length,2,`${name}: explicit steps sequence`);
    const [header,body]=block.split(/^    steps:\s*$/m);
    const steps=body.split(/(?=^      - )/m).filter(part=>part.trim());
    assert.ok(steps.every(step=>/^      - /m.test(step)),`${name}: explicit step blocks`);
    result[name]={header,steps,block};
  }
  return result;
}
function field(block,key,indent){
  const found=[...block.matchAll(new RegExp(`^ {${indent}}${key}: (.+)$`,'gm'))];
  assert.ok(found.length<=1,`duplicate ${key}`);
  return found[0]?.[1].trim();
}
function expression(value){return value?.replace(/^\$\{\{\s*|\s*\}\}$/g,'').trim();}
function dependencies(header){
  const value=field(header,'needs',4);
  return value?.replace(/^\[|\]$/g,'').split(',').map(x=>x.trim())??[];
}
function shell(step){
  assert.equal(step.split(/^        run: \|\s*$/m).length,2,'literal shell block required');
  return step.split(/^        run: \|\s*$/m)[1].split('\n').map(line=>{
    assert.ok(!line.trim()||line.startsWith('          '),'bounded shell indentation');
    return line.slice(10);
  }).join('\n');
}
const tooling=/uses: \.\/\.github\/actions\/flight-tooling|PLAYWRIGHT_BROWSERS_PATH|npm install|flight-browser-preflight\.mjs|browser-suite-cache\.mjs prepare|node scripts\/lab-endurance-cache\.mjs/;
const statusOverride=/\b(?:always|failure|cancelled)\s*\(/;
const commonCPU=['node scripts/check.js','node scripts/build.js','node scripts/verify-offline.js'];
const flightCPU=[...commonCPU,'node --test tests/*.test.js','python3 scripts/verify_alien_math_006.py --pins-only',
  ...['verify-rtx-receipt','verify-rtx-adaptive-receipt','verify-rtx003-comment001','verify-rtx004-receipt','verify-rtx005-receipt']
    .map(name=>`python3 scripts/${name}.py`),
  ...['alien_math_004_oracle','alien_math_005_oracle','ci_invariant_oracle'].map(name=>`python3 scripts/${name}.py --check`),
  'node --test tests/browser-suite-cache.test.js','node scripts/ci-invariant-workload.mjs',
  ...['integer','omi','machine','vault'].map(name=>`node scripts/verify-${name}.js --check`),
  ...['adaptive-query','bloat-nexus-uff','donor-upgrade','navigation','navigation-pool','geometry-candidate','geometry-layer2',
    'opt-render','geometry','geometry-batch'].map(name=>`node scripts/${name}-workload.js --check`)];
const configurations=[
  ['flight-lab','prepare',flightCPU],
  ['lab-endurance','headless-endurance',[...commonCPU,'node --test tests/lab-endurance-plan.test.js tests/lab-endurance-cache.test.js']]
];
function inspect(name,source){
  const [,jobName,cpu]=configurations.find(row=>row[0]===name),graph=jobs(source),job=graph[jobName];
  assert.ok(graph.authority&&job,'authority and dependent CPU jobs remain explicit');
  assert.deepEqual(dependencies(graph.authority.header),[],'authority is a root job');
  assert.match(graph.authority.block,/ci-authority-probe\.mjs/);
  assert.doesNotMatch(graph.authority.block,tooling,'probe must not install or launch browsers');
  const probe=graph.authority.steps.filter(step=>step.includes('run: node scripts/ci-authority-probe.mjs'));
  assert.equal(probe.length,1,'one actual-token authority probe');
  const fullInput=name==='flight-lab'?'full_browser':'full_run';
  assert.equal(expression(field(probe[0],'CI_AUTHORITY_FULL_RUN',10)),
    `github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.${fullInput} == true`,
    'full execution authority requires explicit manual main input');
  assert.deepEqual(dependencies(job.header),['authority'],'CPU job awaits the authority result');
  assert.equal(expression(field(job.header,'if',4)),'!cancelled()',
    'CPU job must execute after failed/skipped authority unless the workflow is cancelled');
  assert.doesNotMatch(job.block,/continue-on-error:/,'acceptance cannot be softened');
  const gates=job.steps.map((step,index)=>({step,index})).filter(({step})=>/^        id: authority-gate\s*$/m.test(step));
  assert.equal(gates.length,1,'one explicit authority gate');
  const {step:gate,index}=gates[0];
  assert.equal(field(gate,'if',8),undefined,'gate may not skip on failed authority');
  assert.equal(field(gate,'AUTHORITY_RESULT',10),'${{ needs.authority.result }}','gate uses actual dependency result');
  shell(gate);
  const before=job.steps.slice(0,index).join('\n');
  for(const obligation of cpu)assert.ok(before.includes(obligation),`${name}: independent CPU obligation before authority gate: ${obligation}`);
  for(const step of job.steps.slice(0,index))assert.equal(field(step,'if',8),undefined,'CPU/archive checks remain unconditional on authority');
  const browserSteps=job.steps.map((step,index)=>({step,index})).filter(({step})=>tooling.test(step));
  assert.ok(browserSteps.length>0,'browser tooling remains registered');
  for(const row of browserSteps){
    assert.ok(row.index>index,'every browser setup and execution entry follows the authority gate');
    assert.ok(!statusOverride.test(field(row.step,'if',8)??''),'browser entry cannot bypass a failed gate');
  }
  if(name==='flight-lab'){
    assert.deepEqual(dependencies(graph.chromium.header),['prepare'],'workers depend on gated preparation');
    assert.ok(!statusOverride.test(field(graph.chromium.header,'if',4)??''),'workers cannot bypass failed preparation');
    assert.deepEqual(dependencies(graph.verify.header),['prepare','chromium']);
    const finalGate=graph.verify.steps[0];
    assert.equal(field(finalGate,'PREPARED',10),'${{ needs.prepare.result }}');
    assert.equal(field(finalGate,'WORKERS',10),'${{ needs.chromium.result }}');
    assert.equal(field(finalGate,'SHARDS',10),'${{ needs.prepare.outputs.shards }}');
    assert.equal(field(finalGate,'if',8),undefined,'final verification cannot skip its result check');
    shell(finalGate);
  }
  return {graph,job,gate,index};
}

for(const [name] of configurations)test(`${name}: CPU/archive/package checks survive unavailable authority; browsers remain gated`,()=>inspect(name,sources[name]));

for(const [label,mutate] of [
  ['implicit success suppresses CPU work',source=>source.replace(/^    if: (?:\$\{\{ )?!cancelled\(\)(?: \}\})?\s*\n/m,'')],
  ['CPU checks are conditional on authority',source=>source.replace('      - run: node --test tests/*.test.js',
    "      - run: node --test tests/*.test.js\n        if: needs.authority.result == 'success'")],
  ['browser tooling precedes the authority gate',source=>source.replace('      - run: node scripts/check.js',
    '      - uses: ./.github/actions/flight-tooling\n      - run: node scripts/check.js')],
  ['browser tooling ignores gate failure',source=>source.replace('      - uses: ./.github/actions/flight-tooling',
    '      - uses: ./.github/actions/flight-tooling\n        if: always()')],
  ['authority gate is allowed to fail green',source=>source.replace('        id: authority-gate',
    '        id: authority-gate\n        continue-on-error: true')],
  ['Chromium workers ignore preparation failure',source=>source.replace("    if: needs.prepare.outputs.shards != '[]'",
    "    if: always() && needs.prepare.outputs.shards != '[]'")],
  ['manual-full qualification loses main boundary',source=>source.replace(
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.full_browser == true",
    "github.event_name == 'workflow_dispatch' && inputs.full_browser == true")],
  ['manual-full qualification loses explicit owner input',source=>source.replace(
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.full_browser == true",
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'")]
])test(`workflow mutation is rejected: ${label}`,()=>{
  const changed=mutate(sources['flight-lab']);assert.notEqual(changed,sources['flight-lab'],'mutation must affect actual workflow');
  assert.throws(()=>inspect('flight-lab',changed),assert.AssertionError);
});

async function runShell(script,env){
  const dir=await mkdtemp(join(tmpdir(),'ci-authority-gate-')),summary=join(dir,'summary');
  try{
    const result=spawnSync('bash',['--noprofile','--norc','-c',script],{
      encoding:'utf8',timeout:5000,env:{...env,GITHUB_STEP_SUMMARY:summary}
    });
    assert.ifError(result.error);
    return {...result,summary:await readFile(summary,'utf8').catch(error=>{if(error.code==='ENOENT')return '';throw error;})};
  }finally{await rm(dir,{recursive:true,force:true});}
}
for(const [name] of configurations)test(`${name}: actual gate shell fails closed for each nonsuccess result`,async()=>{
  const {gate}=inspect(name,sources[name]);
  for(const result of ['failure','cancelled','skipped','', 'success']){
    // A harmless sentinel represents the next success-dependent step; no
    // workflow command, package install or browser process is executed here.
    const observed=await runShell(shell(gate)+'\nprintf "BROWSER_SENTINEL_REACHED\\n"\n',{AUTHORITY_RESULT:result});
    assert.equal(observed.status,result==='success'?0:1,`${result}: ${observed.stderr}`);
    assert.equal(observed.stdout.includes('BROWSER_SENTINEL_REACHED'),result==='success');
    if(result!=='success'){
      assert.match(observed.summary,/NOT RUN/);
      assert.match(observed.summary,/(?:zero|0) (?:new )?(?:browser|workload) cycles/i);
      assert.doesNotMatch(observed.summary,/\bPASS\b/);
    }
  }
});

test('Flight final result gate rejects skipped preparation instead of manufacturing a successful browser result',async()=>{
  const script=shell(inspect('flight-lab',sources['flight-lab']).graph.verify.steps[0]);
  for(const [prepared,workers,shards,accepted] of [
    ['failure','skipped','[]',false],['skipped','skipped','[]',false],['cancelled','skipped','[]',false],
    ['success','skipped','',false],['success','skipped','["core"]',false],['success','failure','["core"]',false],
    ['success','success','["core"]',true],['success','skipped','[]',true]
  ]){
    const result=await runShell(script,{PREPARED:prepared,WORKERS:workers,SHARDS:shards});
    assert.equal(result.status===0,accepted,`${prepared}/${workers}/${shards}: ${result.stderr}`);
  }
});
