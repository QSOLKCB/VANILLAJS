// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import {historicalControl,withHistoricalControls} from './fixtures/historical-ci-controls.mjs';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {qualifyFlightHistorical,verifyOwnerProducerProof,declaredFlightDomain,admitFlightHistorical,OWNER_ADMISSION_KIND} from '../scripts/browser-owner-admission.mjs';
import {OWNER_CONTROLLED_MODEL} from '../scripts/browser-producer-review.mjs';
import {SUITES} from '../scripts/browser-shards.mjs';
import {identity} from '../scripts/browser-dependencies.mjs';
import {validateHistoricalPlan,verifiedShards,PROFILE} from '../scripts/browser-suite-cache.mjs';
import {verifyBunSourceDelta,BUN_BRIDGE_MANIFEST,BUN_BRIDGE_DOMAIN} from '../scripts/bun-historical-bridge.mjs';
const root=resolve(import.meta.dirname,'..'),read=path=>readFile(join(root,path),'utf8').then(JSON.parse);
const fixturePromise=(async()=>{
  const record=await read('scripts/owner-evidence-admissions.json'),row=record.flight;
  const archiveProcess=spawnSync('python3',['scripts/read-flight-owner-archive.py','--input',row.inputArchive.path,'--evidence',row.evidenceArchive.path],{cwd:root,encoding:'utf8',timeout:30000,maxBuffer:16*1024*1024});
  assert.equal(archiveProcess.status,0,archiveProcess.stderr);const archive=JSON.parse(archiveProcess.stdout);
  const metadata={run:await read(row.runMetadata.path),artifacts:await read(row.artifactMetadata.path),jobs:await read(row.jobsMetadata.path),pr:(await read(row.prMetadata.path)).responses['pulls/158']};
  const profiles=Object.fromEntries(SUITES.map(suite=>{const inputs={suite,environment:structuredClone(row.environment),fixture:'synthetic current profile, not browser evidence'};return [suite,{inputs,fingerprint:identity(inputs),issues:[]}];}));
  return {record,archive,metadata,proof:await read(row.producerProof.path),currentPackage:structuredClone(archive.packageFiles),currentSources:structuredClone(row.executorSources),profiles,
    authority:{ok:true,governanceModel:OWNER_CONTROLLED_MODEL,policyDigest:'a'.repeat(64)},
    domain:{kind:'ORIGINAL_PINNED_RUNTIME',environment:structuredClone(row.environment),executionTarget:structuredClone(row.executionTarget)}};
})();
const fixture=async()=>structuredClone(await fixturePromise);
test('owner admission uses all original 52 checks without creating an execution receipt or replacing producer identity',async()=>{
  const f=await fixture(),before=structuredClone(f),r=qualifyFlightHistorical(f);
  assert.equal(r.kind,OWNER_ADMISSION_KIND);assert.equal(r.status,'REUSED');assert.equal(r.executed,false);assert.equal(r.newCycles,0);assert.equal(r.newChecks,0);assert.equal(r.originalChecks,52);
  assert.equal(r.humanReview,false);assert.equal(r.producer.sha,'3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff');
  assert.equal(Object.keys(r.fingerprints).length,7);assert.equal(Object.hasOwn(r,'results'),false,'never synthesize execution PASS rows');assert.deepEqual(f,before);
});
test('owner admission rejects missing evidence, wrong producer/branch/attempt, forged artifact and incomplete checks',async()=>{
  for(const mutate of [f=>f.archive.checks.pop(),f=>f.archive.checks[0].passed.pop(),f=>f.archive.checks[0].passed.push(f.archive.checks[0].passed[0]),
    f=>f.archive.checks[0].source.sha='b'.repeat(40),f=>f.archive.checks[0].source.ref='refs/pull/159/merge',f=>f.archive.checks[0].source.attempt='2',
    f=>f.archive.checks[0].inputSHA256='b'.repeat(64),f=>f.archive.checks[0].environment='b'.repeat(64),
    f=>f.archive.evidenceArchiveSHA256='b'.repeat(64),f=>f.archive.inputTGZSHA256='b'.repeat(64),
    f=>f.metadata.run.conclusion='failure',f=>f.metadata.pr.merge_commit_sha='b'.repeat(40),
    f=>f.metadata.jobs.jobs.find(j=>j.name==='Chromium / play').conclusion='failure']){
    const f=await fixture();mutate(f);assert.throws(()=>qualifyFlightHistorical(f),undefined,String(mutate));
  }
});
test('relevant source, new assets, unknown closure and any changed runtime declaration reject',async()=>{
  for(const mutate of [f=>f.currentPackage[0].sha256='b'.repeat(64),f=>f.currentPackage.push({path:'new-asset.glb',bytes:1,sha256:'b'.repeat(64),gitBlob:'b'.repeat(40)}),
    f=>f.currentSources[0].sha256='b'.repeat(64),f=>f.currentSources.pop(),f=>f.profiles.home.issues.push('unknown dynamic import'),
    f=>f.domain.kind='CURRENT_HOST',f=>f.domain.environment.chromium='other',f=>f.domain.executionTarget.nodeMajor=24,
    f=>f.domain.executionTarget.browserArgs.push('--other'),f=>f.profiles.home.fingerprint='b'.repeat(64),f=>f.forceFull=true]){
    const f=await fixture();mutate(f);assert.throws(()=>qualifyFlightHistorical(f),undefined,String(mutate));
  }
});
test('only separately named explicit owner admission may use preserved expired copies',async()=>{
  const f=await fixture();f.metadata.artifacts.artifacts.forEach(a=>a.expired=true);
  assert.equal(qualifyFlightHistorical(f).status,'REUSED','owner retention policy is separate from expired live cache authority');
  for(const mutate of [x=>x.record.ownerDirective.humanReview=true,x=>x.record.ownerDirective.id='invented',x=>x.record.flight.status='NOT ADMITTED',
    x=>x.authority.ok=false,x=>x.authority.governanceModel='qsol.vanillajs.authority.independent-review-main.v1',x=>x.record.flight.retentionPolicy='AUTO_CACHE']){
    const x=await fixture();mutate(x);assert.throws(()=>qualifyFlightHistorical(x));
  }
});
test('producer commit and complete nested tree proof reject substituted objects and duplicate paths',async()=>{
  for(const mutate of [f=>f.proof.commitRaw=Buffer.from('forged').toString('base64'),f=>f.proof.tree='b'.repeat(40),
    f=>f.proof.entries[0].sha='b'.repeat(40),f=>f.proof.entries.push(f.proof.entries[0]),f=>f.proof.entries[0].path='../escape']){
    const f=await fixture();mutate(f);assert.throws(()=>verifyOwnerProducerProof(f.proof,f.record.flight.producer));
  }
});
test('declared domain validates tooling and worker configuration without launching Chromium',async()=>{
  const f=await fixture(),dir=await mkdtemp(join(tmpdir(),'flight-owner-domain-'));
  try{
    const bridge=await read(BUN_BRIDGE_MANIFEST);
    for(const path of ['scripts/owner-evidence-admissions.json','.github/workflows/flight-lab.yml','.github/actions/flight-tooling/action.yml','scripts/flight-browser-preflight.mjs']){
      const actual=await historicalControl(path),delta=bridge.files.find(row=>row.path===path);
      // Exercise the original Node-target negative matrix against its exact
      // frozen declarations. The current Bun domain is qualified separately.
      await mkdir(dirname(join(dir,path)),{recursive:true});await writeFile(join(dir,path),delta?verifyBunSourceDelta(delta,actual):actual);
    }
    assert.deepEqual(await declaredFlightDomain(dir,{}),f.domain);
    await assert.rejects(declaredFlightDomain(dir,{PLAYWRIGHT_CHROMIUM_EXECUTABLE:'/custom'}));
    await assert.rejects(declaredFlightDomain(dir,{TZ:'Pacific/Auckland'}));
    await writeFile(join(dir,'.github/workflows/flight-lab.yml'),(await readFile(join(dir,'.github/workflows/flight-lab.yml'),'utf8')).replace("node-version: '22'","node-version: '24'"));
    // The first Node declaration may belong to a CPU job; direct worker mutation is decisive.
    await writeFile(join(dir,'.github/actions/flight-tooling/action.yml'),'changed tooling');await assert.rejects(declaredFlightDomain(dir,{}));
    assert.equal((await admitFlightHistorical({root:dir,forceFull:true})).status,'NOT RUN');
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('current Bun source domain retains original Flight execution identity and separately qualified orchestration',async()=>{
  const domain=await withHistoricalControls(dir=>declaredFlightDomain(dir,{})),f=await fixture();assert.equal(domain.kind,BUN_BRIDGE_DOMAIN);
  assert.deepEqual(domain.environment,f.domain.environment);assert.equal(domain.sourceBridge.historicalExecution.executed,false);
  assert.equal(domain.sourceBridge.orchestrationQualification.status,'EXECUTED');
  assert.equal(qualifyFlightHistorical({...f,domain}).executed,false);
});
const schedulingFixture=async()=>{
  const f=await fixture(),snapshot={schema:4,governanceModel:OWNER_CONTROLLED_MODEL,synthetic:'scheduler contract fixture only'};
  f.authority.snapshot=snapshot;f.authority.policyDigest=identity(snapshot);
  const result=qualifyFlightHistorical(f),context={repository:'QSOLKCB/VANILLAJS',ref:'refs/pull/159/merge',event:'pull_request',run:'123456',attempt:'1',sha:'c'.repeat(40)};
  const data={protocol:PROFILE,workflow:f.record.flight.producer.workflow,source:structuredClone(context),authority:f.authority,profiles:f.profiles,
    ownerAdmission:result,executionDomain:f.domain,
    plan:Object.fromEntries(SUITES.map(suite=>[suite,{reuse:true,reason:result.reason,runs:[result.producer.run],changed:[],evidenceKind:OWNER_ADMISSION_KIND}]))};
  return {data,context,admission:f.record.flight};
};
test('Bun source scheduling retains explicit archival attribution and rejects forged fresh or changed target claims',async()=>{
  const f=await schedulingFixture(),domain=await withHistoricalControls(dir=>declaredFlightDomain(dir,{}));
  f.data.executionDomain=structuredClone(domain);f.data.ownerAdmission.domain=structuredClone(domain);
  assert.equal(validateHistoricalPlan(f.data,f.context,f.admission),f.data);
  for(const mutate of [d=>d.sourceBridge.historicalExecution.executed=true,d=>d.sourceBridge.historicalExecution.environment.node='Bun',
    d=>d.sourceBridge.orchestrationQualification.status='REUSED',d=>d.sourceBridge.orchestrationQualification.artifact.sha256='0'.repeat(64),
    d=>d.sourceBridge.requestedTarget.chromium='different',d=>d.sourceBridge.requestedTarget.runtime.version='1.4.6',
    d=>d.sourceBridge.currentHostedEnvironment.status='PASS',d=>d.sourceBridge.manifestSHA256='0'.repeat(64)]){
    const changed=structuredClone(f.data);mutate(changed.executionDomain);changed.ownerAdmission.domain=structuredClone(changed.executionDomain);
    assert.throws(()=>validateHistoricalPlan(changed,f.context,f.admission));
  }
});
test('historical scheduling requests no workers and cannot mint a fresh execution witness',async()=>{
  const {data,context,admission}=await schedulingFixture();
  assert.equal(validateHistoricalPlan(data,context,admission),data);
  assert.deepEqual(verifiedShards(data,[],'d'.repeat(64),context),[]);
  const folder=await mkdtemp(join(tmpdir(),'flight-history-plan-'));
  try{
    await mkdir(join(folder,'flight-suite-evidence'));await writeFile(join(folder,'flight-suite-evidence/plan.json'),JSON.stringify(data));
    const output=join(folder,'output'),result=spawnSync(process.execPath,['scripts/browser-suite-cache.mjs','prepare'],{cwd:root,encoding:'utf8',timeout:10000,
      env:{...process.env,GITHUB_TOKEN:'',GH_TOKEN:'',RUNNER_TEMP:folder,GITHUB_OUTPUT:output,BROWSER_HISTORY_REUSED:'true',BROWSER_FORCE_FULL:'false',
        GITHUB_REPOSITORY:context.repository,GITHUB_REF:context.ref,GITHUB_EVENT_NAME:context.event,GITHUB_RUN_ID:context.run,GITHUB_RUN_ATTEMPT:context.attempt,GITHUB_SHA:context.sha}});
    assert.equal(result.status,0,result.stderr);assert.equal(await readFile(output,'utf8'),'shards=[]\n');
    await assert.rejects(readFile(join(folder,'flight-suite-evidence/execution.json')),{code:'ENOENT'});
  }finally{await rm(folder,{recursive:true,force:true});}
});
test('historical scheduling rejects transferred, future, malformed and falsely fresh plans',async()=>{
  for(const mutate of [x=>x.data.source.run='999',x=>x.data.source.sha='d'.repeat(40),x=>x.data.source.attempt='2',x=>x.data.source.attempt='0',
    x=>x.data.source.ref='refs/heads/main',x=>x.data.source.event='push',x=>x.data.protocol='future-protocol',x=>x.data.workflow='other',
    x=>x.data.ownerAdmission.kind='qsol.browser.execution.v4',x=>x.data.ownerAdmission.status='EXECUTED',x=>x.data.ownerAdmission.reuse=false,
    x=>x.data.ownerAdmission.executed=true,x=>x.data.ownerAdmission.newChecks=1,x=>x.data.ownerAdmission.newCycles=1,x=>x.data.ownerAdmission.originalChecks=51,
    x=>x.data.ownerAdmission.humanReview=true,x=>x.data.ownerAdmission.producer.sha=x.context.sha,x=>x.data.ownerAdmission.authorityDigest='f'.repeat(64),
    x=>x.data.authority.snapshot.synthetic='changed policy',x=>x.data.authority.ok=false,x=>x.data.executionDomain.kind='CURRENT_HOST',
    x=>x.data.profiles.home.inputs.fixture='tampered',x=>x.data.profiles.home.issues.push('unknown import'),x=>delete x.data.plan.home,
    x=>x.data.plan.home.runs=['999'],x=>x.data.plan.home.evidenceKind='qsol.browser.execution.v4',x=>x.data.ownerAdmission.fingerprints.home='f'.repeat(64)]){
    const x=await schedulingFixture();mutate(x);assert.throws(()=>validateHistoricalPlan(x.data,x.context,x.admission),undefined,String(mutate));
  }
});
test('manual full override rejects historical scheduling and prepare-history performs no admission work',async()=>{
  const {data,context,admission}=await schedulingFixture();assert.throws(()=>validateHistoricalPlan(data,context,admission,true),/manual full-run/);
  const folder=await mkdtemp(join(tmpdir(),'flight-history-manual-'));
  try{
    const result=spawnSync(process.execPath,['scripts/browser-suite-cache.mjs','prepare-history'],{cwd:root,encoding:'utf8',timeout:10000,
      env:{...process.env,GITHUB_TOKEN:'',GH_TOKEN:'',RUNNER_TEMP:folder,GITHUB_OUTPUT:join(folder,'output'),BROWSER_HISTORY_REUSED:'true',BROWSER_FORCE_FULL:'true'}});
    assert.equal(result.status,0,result.stderr);assert.equal(await readFile(join(folder,'output'),'utf8'),'reused=false\n');
    const report=JSON.parse(await readFile(join(folder,'flight-suite-evidence/owner-admission.json'),'utf8'));
    assert.equal(report.status,'NOT RUN');assert.equal(report.reuse,false);assert.equal(report.newCycles,0);assert.match(report.reason,/manual full-browser/);
    await assert.rejects(readFile(join(folder,'flight-suite-evidence/plan.json')),{code:'ENOENT'});
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('live PR controls cannot qualify the old Flight domain',async()=>{
  await assert.rejects(declaredFlightDomain(root,{}),/candidate source pin/);
});
