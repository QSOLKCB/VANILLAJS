// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import {historicalControl,withHistoricalControls} from './fixtures/historical-ci-controls.mjs';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {hash,gitBlob,identity} from '../scripts/browser-dependencies.mjs';
import {endurancePlan} from '../scripts/lab-endurance-plan.mjs';
import {OWNER_CONTROLLED_MODEL} from '../scripts/browser-receipt-authority.mjs';
import {dependencyClosure,manifestObservation,EXECUTION_PINS,ENDURANCE_DOMAIN,catalogueProjection} from '../scripts/lab-endurance-identity.mjs';
import {qualifyHistoricalEndurance,enduranceDeclaredTarget,declaredEnduranceSourceTarget,ENDURANCE_ADMISSION_SCHEMA} from '../scripts/lab-endurance-owner-admission.mjs';
import {verifyBunSourceDelta,BUN_BRIDGE_DOMAIN} from '../scripts/bun-historical-bridge.mjs';

async function historicalWorkflow(){
  const manifest=JSON.parse(await readFile(new URL('../scripts/bun-historical-bridge.json',import.meta.url)));
  const row=manifest.files.find(row=>row.path==='.github/workflows/lab-endurance.yml');
  return verifyBunSourceDelta(row,await historicalControl('.github/workflows/lab-endurance.yml')).toString();
}

const register=await readFile(new URL('../offline/register.js',import.meta.url),'utf8');
function fixture(){
  const producer={repository:'QSOLKCB/VANILLAJS',workflow:'.github/workflows/lab-endurance.yml',run:'45392966405',attempt:'1',
    sha:'3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff',tree:'9544dfaf1eb59508136a1fc1c553e65f99d034f2',mergedPR:158};
  const plan=endurancePlan(['--group=racing']),sources={
    'demos/horizon-lab/index.html':'<script type="module" src="../../offline/register.js"></script><script type="module" src="../../modules/math/index.js"></script>',
    'demos/racing-lab/index.html':'<script type="module" src="../../offline/register.js"></script>',
    'offline/register.js':register,'service-worker.js':'blocked worker','modules/math/index.js':'export const value=1;',
    'MODULES.json':JSON.stringify({schemaVersion:1,modules:{math:{entry:'modules/math/index.js',maturity:'experimental'},unrelated:{entry:'modules/unrelated/index.js',maturity:'experimental'}}})
  },files=Object.entries(sources).map(([path,source])=>({path,sha256:hash(source),bytes:Buffer.byteLength(source)}));
  const packageManifest={version:'test',files},packageManifestSHA256=hash(JSON.stringify(packageManifest));
  const policy={auditedRuntime:{'offline/register.js':hash(register),'modules/math/index.js':hash(sources['modules/math/index.js'])},opaqueRuntime:{}};
  const closure=dependencyClosure({files,sources,policy,plan});
  const environment={chromium:'156.0.8078.4',node:'v22.23.5',platform:'linux',arch:'x64',imageVersion:'20261116.376.1',
    playwright:'1.64.0',browserManifestSHA256:'b'.repeat(64),renderer:'headless-swiftshader',locale:'default',timezone:'system'};
  const harness=Object.entries(EXECUTION_PINS).map(([path,sha256])=>({path,sha256,gitBlob:'c'.repeat(40)}));
  const sourceBindings=closure.runtime.map(file=>({path:file.path,sha256:file.sha256,gitBlob:gitBlob(sources[file.path])}));
  const buildBindings=[{path:'scripts/build.js',sha256:hash('new builder'),gitBlob:gitBlob('new builder')}];
  const sourceRows=[...harness,...sourceBindings,{path:'MODULES.json',sha256:hash(sources['MODULES.json']),gitBlob:gitBlob(sources['MODULES.json'])},
    {path:'scripts/build.js',sha256:hash('original builder'),gitBlob:gitBlob('original builder')}];
  const inputs={schema:2,domain:ENDURANCE_DOMAIN,plan,environment,harness,sourceBindings,buildBindings,requirements:[],
    packageManifestSHA256:'f'.repeat(64),runtime:closure.runtime,dependencyEdges:closure.edges,dependencyAudits:closure.audits,
    catalogue:catalogueProjection(JSON.parse(sources['MODULES.json']),closure.runtime),
    manifestObservation:manifestObservation(Buffer.from(JSON.stringify(packageManifest)),register)};
  const originalInputs={schema:1,plan,environment,harness,packageManifestSHA256};
  const report={kind:'qsol.vanillajs.lab-endurance.v1',status:'PASS',sourceSHA:producer.sha,group:'racing',seed:7337,
    requiredCyclesPerLab:1000,packageManifestSHA256,chromium:environment.chromium,labs:plan.labs.map(lab=>({lab,status:'PASS',required:1000,completed:1000,
      digestSHA256:hash(lab),elapsedMs:581000,pixelProbes:[{at:1,width:1200,height:900},{at:1000,width:1200,height:900}]}))};
  const receipt={kind:'qsol.vanillajs.lab-endurance-execution.v1',executed:true,repository:producer.repository,workflow:producer.workflow,
    run:producer.run,attempt:producer.attempt,sha:producer.sha,ref:'refs/heads/main',event:'push',fingerprint:identity(originalInputs),inputs:originalInputs,report};
  const record={artifactId:14919748776,sha256:'a'.repeat(64),receiptIdentity:identity(receipt),reportIdentity:identity(report),packageManifestSHA256};
  const entry={schema:ENDURANCE_ADMISSION_SCHEMA,status:'ADMITTED',governanceModel:OWNER_CONTROLLED_MODEL,environmentScope:'HISTORICAL_PINNED',producer,
    inputArchive:{sha256:'d'.repeat(64)},buildBindings:[sourceRows.at(-1)],limitations:['Original execution predates current owner admission; no independent human review claimed.']};
  const archive={inputArchiveSHA256:entry.inputArchive.sha256,packageManifestSHA256,packageManifest,packageFiles:files,
    packageSources:Object.fromEntries(Object.entries(sources).map(([path,source])=>[path,Buffer.from(source).toString('base64')]))};
  const run={id:45392966405,run_attempt:1,head_sha:producer.sha,repository:{full_name:producer.repository},path:producer.workflow,head_branch:'main',status:'completed',conclusion:'success',event:'push'};
  const pr={number:158,merged:true,state:'closed',merged_at:'2026-11-24T00:00:00Z',merge_commit_sha:producer.sha,base:{ref:'main',repo:{full_name:producer.repository}}};
  const artifact={id:record.artifactId,name:'lab-endurance-main-racing-45392966405-1',digest:'sha256:'+record.sha256,
    workflow_run:{id:run.id,head_sha:producer.sha,head_branch:'main'}};
  return {entry,record,receipt,archive,inputs,policy,sourceRows,requestedEnvironment:structuredClone(environment),run,pr,artifact};
}

test('owner historical admission preserves complete original receipt and emits only zero-cycle inference',()=>{
  const f=fixture(),before=JSON.stringify(f.receipt),result=qualifyHistoricalEndurance(f);
  assert.equal(result.status,'REUSED');assert.equal(result.executed,false);assert.equal(result.cycles,0);
  assert.equal(result.humanReview,false);assert.equal(result.environmentScope,'HISTORICAL_PINNED');
  assert.equal(result.receipt,f.receipt);assert.equal(JSON.stringify(f.receipt),before);
  assert.equal(result.receipt.kind,'qsol.vanillajs.lab-endurance-execution.v1');
  assert.match(result.performance,/ARCHIVAL/);assert.equal(result.receipt.report.labs[0].elapsedMs,581000);
  assert.notEqual(result.originalProjection.buildBindings[0].sha256,f.inputs.buildBindings[0].sha256);
});

test('missing owner decision, forged report, wrong producer, failed run, foreign artifact and source changes reject historical admission',()=>{
  const mutations=[
    f=>f.entry.status='PROPOSED',f=>f.entry.governanceModel='independent-review',f=>f.entry.producer.sha='a'.repeat(40),
    f=>f.receipt.sha='a'.repeat(40),f=>f.receipt.report.labs[0].completed=999,f=>f.receipt.report.labs[0].elapsedMs=1,
    f=>f.receipt.fingerprint='a'.repeat(64),f=>f.receipt.kind='qsol.vanillajs.lab-endurance-execution.v3',
    f=>f.inputs.plan={...f.inputs.plan,seed:1},f=>f.archive.inputArchiveSHA256='a'.repeat(64),
    f=>f.archive.packageManifestSHA256='a'.repeat(64),f=>f.inputs.runtime[0].sha256='a'.repeat(64),
    f=>f.sourceRows[0].gitBlob='a'.repeat(40),f=>f.inputs.harness[0].sha256='a'.repeat(64),
    f=>f.run.conclusion='failure',f=>f.run.event='pull_request',f=>f.run.head_branch='topic',f=>f.pr.merged=false,
    f=>f.pr.merge_commit_sha='a'.repeat(40),f=>f.artifact.workflow_run.head_sha='a'.repeat(40),
    f=>f.artifact.digest='sha256:'+'b'.repeat(64),f=>f.artifact.name='foreign',f=>f.artifact.id=123
  ];
  for(const mutation of mutations){const f=fixture();mutation(f);assert.throws(()=>qualifyHistoricalEndurance(f),undefined,String(mutation));}
});

test('a newly audited runtime still invalidates the old Endurance package at the changed path',()=>{
  const f=fixture(),path='modules/math/index.js',changed=hash('export const value=2;');
  f.policy.auditedRuntime[path]=changed;
  f.inputs.runtime.find(row=>row.path===path).sha256=changed;
  f.inputs.dependencyAudits.find(row=>row.path===path).sha256=changed;
  assert.throws(()=>qualifyHistoricalEndurance(f),/historical runtime differs at modules\/math\/index\.js/);
  // Matching current paths cannot prove the archived graph complete.
  const omitted=fixture();
  omitted.inputs.runtime=omitted.inputs.runtime.filter(row=>row.path!==path);
  assert.throws(()=>qualifyHistoricalEndurance(omitted),/historical runtime closure changed/);
});

test('every requested browser/toolchain environment field remains binding for historical admission',()=>{
  for(const field of Object.keys(fixture().requestedEnvironment)){
    const f=fixture();f.requestedEnvironment[field]+='-changed';f.inputs.environment=structuredClone(f.requestedEnvironment);
    assert.throws(()=>qualifyHistoricalEndurance(f),/requested historical environment changed/,field);
  }
  const f=fixture();delete f.requestedEnvironment;assert.throws(()=>qualifyHistoricalEndurance(f),/requested historical environment changed/);
});

test('historical admission derives relevant catalogue contracts from original source instead of copying the candidate',()=>{
  for(const mutate of [f=>f.inputs.catalogue.schemaVersion=99,f=>f.inputs.catalogue.modules.math.maturity='stable',
    f=>f.inputs.catalogue.modules.math.entry='modules/other/index.js',f=>delete f.inputs.catalogue.modules.math,
    f=>f.sourceRows.find(row=>row.path==='MODULES.json').gitBlob='f'.repeat(40)]){
    const f=fixture();mutate(f);assert.throws(()=>qualifyHistoricalEndurance(f),/catalogue/,String(mutate));
  }
  const f=fixture(),catalogue=JSON.parse(Buffer.from(f.archive.packageSources['MODULES.json'],'base64'));
  catalogue.modules.unrelated.maturity='stable';
  assert.deepEqual(catalogueProjection(catalogue,f.inputs.runtime),f.inputs.catalogue,'unrelated module metadata remains outside the qualified projection');
});

test('declared Endurance target rejects runtime, browser, operating-system and custom executable changes',async()=>{
  const workflow=await historicalWorkflow();
  const target={nodeMajor:22,playwright:'1.64.0',chromium:'156.0.8078.4',runnerOS:'ubuntu-24.04',arch:'x64',
    browserArgs:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],customExecutable:false};
  assert.equal(enduranceDeclaredTarget(workflow,target).kind,'HISTORICAL_PINNED');
  for(const changed of [workflow.replaceAll("node-version: '22'","node-version: '23'"),
    workflow.replaceAll('ubuntu-24.04','ubuntu-26.04'),workflow.replace('playwright@1.64.0','playwright@1.65.0'),
    workflow.replaceAll('node scripts/lab-endurance-cache.mjs','bun scripts/lab-endurance-cache.mjs'),workflow+'\n# executablePath override\n'])
    assert.throws(()=>enduranceDeclaredTarget(changed,target));
  for(const key of ['nodeMajor','playwright','chromium','runnerOS','arch','customExecutable']){
    const changed=structuredClone(target);changed[key]='different';assert.throws(()=>enduranceDeclaredTarget(workflow,changed));
  }
});
test('current Endurance Bun controls qualify only the original source domain with a separate orchestration observation',async()=>{
  const root=fileURLToPath(new URL('../',import.meta.url));
  const registry=JSON.parse(await readFile(join(root,'scripts/owner-evidence-admissions.json')));
  const result=await withHistoricalControls(root=>declaredEnduranceSourceTarget({root,target:registry.flight.executionTarget,environment:registry.flight.environment}));
  assert.equal(result.kind,BUN_BRIDGE_DOMAIN);assert.equal(result.sourceBridge.historicalExecution.environment.node,'v22.23.5');
  assert.equal(result.sourceBridge.historicalExecution.executed,false);assert.equal(result.sourceBridge.orchestrationQualification.status,'EXECUTED');
  assert.equal(result.sourceBridge.currentHostedEnvironment.status,'NOT RUN');
});

test('historical and regular Endurance invocations cannot diverge in seeds, iterations, groups or module resolution',async()=>{
  const workflow=await historicalWorkflow();
  const target={nodeMajor:22,playwright:'1.64.0',chromium:'156.0.8078.4',runnerOS:'ubuntu-24.04',arch:'x64',
    browserArgs:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],customExecutable:false};
  for(const id of ['historical','endurance'])for(const [before,after] of [
    ["inputs.seed || '7337'","inputs.seed || '7338'"],['--iterations=1000','--iterations=999'],
    ['--seed=$LAB_ENDURANCE_SEED','--seed=1'],['--group=${{ matrix.group }}','--group=combat'],
    ['inputs.full_run == true','false']
  ]){
    const blocks=workflow.split(/(?=^      - )/m),index=blocks.findIndex(block=>block.includes('id: '+id+'\n'));
    assert.ok(index>=0);const old=blocks[index];blocks[index]=old.replace(before,after);assert.notEqual(blocks[index],old);
    assert.throws(()=>enduranceDeclaredTarget(blocks.join(''),target),undefined,id+' '+before);
  }
  for(const mutated of [workflow.replace("group: [racing, combat, creator, visual]","group: [racing, combat, creator]"),
    workflow.replace('NODE_PATH: ${{ runner.temp }}/flight-browser/node_modules','NODE_PATH: /tmp/alternate'),
    workflow.replace('playwright@1.64.0','playwright@1.64.0\n          npm install playwright@1.65.0'),
    workflow.replace('--only-shell chromium','--only-shell firefox')])assert.throws(()=>enduranceDeclaredTarget(mutated,target));
});

test('manual full-run override bypasses historical admission and never claims reuse or browser execution',async()=>{
  const temp=await mkdtemp(join(tmpdir(),'endurance-owner-manual-'));
  try{
    const output=join(temp,'output'),summary=join(temp,'summary');
    const result=spawnSync(process.execPath,['scripts/lab-endurance-cache.mjs','--historical-pinned','--group=racing'],{
      cwd:new URL('../',import.meta.url),encoding:'utf8',timeout:5000,
      env:{...process.env,LAB_ENDURANCE_FORCE_FULL:'true',GITHUB_OUTPUT:output,GITHUB_STEP_SUMMARY:summary}});
    assert.ifError(result.error);assert.equal(result.status,0,result.stderr);
    assert.equal(await readFile(output,'utf8'),'historical-reused=false\npublish=false\n');
    assert.match(await readFile(summary,'utf8'),/NOT RUN; manual full-run override selected, 0 browser cycles/);
    assert.doesNotMatch(result.stdout,/REUSED|PASS/);
  }finally{await rm(temp,{recursive:true,force:true});}
});
