// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {hash,gitBlob,identity} from '../scripts/browser-dependencies.mjs';
import {OWNER_CONTROLLED_MODEL} from '../scripts/browser-receipt-authority.mjs';
import {scopeDisposition,targetedEvidenceRoute,qualifyHistoricalWorkload,qualifyArchivalMeasurement,readVerifiedPackage,PRESERVED_ARTIFACT_POLICY} from '../scripts/ci-historical-workload.mjs';

test('later PRs qualify preserved targeted evidence without inheriting PR159 execution authorization',()=>{
  for(const [workflow,job] of [['alien-math-freeze','browser-race'],['racing-lab','racing-browser'],['dreamline','dreamline']]){
    const input={workflow:'.github/workflows/'+workflow+'.yml',job};
    assert.equal(targetedEvidenceRoute({...input,context:{event:'pull_request',pullRequest:159}}),'PR159_EXECUTION_AUTHORIZATION');
    for(const context of [{event:'pull_request',pullRequest:160},{event:'push'},{event:'workflow_dispatch'},{}])
      assert.equal(targetedEvidenceRoute({...input,context}),'PROMOTED_TARGETED_EVIDENCE');
    assert.equal(targetedEvidenceRoute({...input,job:'other',context:{event:'pull_request',pullRequest:159}}),'OTHER');
  }
  assert.equal(targetedEvidenceRoute({workflow:'.github/workflows/flight-lab.yml',job:'chromium',context:{event:'pull_request',pullRequest:159}}),'OTHER');
  assert.equal(targetedEvidenceRoute(), 'OTHER');
});

const SHA='1'.repeat(40),TREE='2'.repeat(40),NOW=Date.parse('2026-12-05T00:00:00Z');
function fixture(){
  const source='export const original=true;',row={path:'scripts/cad-browser-smoke.mjs',sha256:hash(source),gitBlob:gitBlob(source)};
  const manifest={version:'1.0.0',files:[{path:'modules/math/index.js',bytes:2,sha256:hash('ok')}]};
  const manifestHash=hash(JSON.stringify(manifest,null,2)+'\n');
  const environment={node:'v22.23.5',chromium:'156.0.8078.4',playwright:'1.64.0',runnerImage:'ubuntu-24.04/20261116.376.1'};
  const report={status:'PASS',source:SHA,browser:environment.chromium,manifestSHA256:manifestHash,checked:['real pixels','reject malformed import']};
  const raw=JSON.stringify(report,null,2)+'\n',archiveSHA256='a'.repeat(64);
  const producer={repository:'QSOLKCB/VANILLAJS',run:123,attempt:1,sha:SHA,tree:TREE,event:'push',branch:'main',mergedPR:158};
  const entry={status:'CONDITIONAL_OWNER_ADMISSION',governanceModel:OWNER_CONTROLLED_MODEL,environmentScope:'HISTORICAL_PINNED',ownerDirective:'THIRD-DIMENSION-OWNER-CONTROLLED-2026-12-05',
    workflow:'.github/workflows/cad-lab.yml',job:'browser',harness:row.path,producer,
    execution:{jobId:345,stepNumber:10,stepName:'Real browser acceptance'},artifact:{id:789,name:'cad-original',sha256:archiveSHA256},
    report:{member:'browser-artifacts/cad-001-acceptance.json',sha256:hash(raw),identity:identity(report),sourceField:'source',manifestField:'manifestSHA256',browserField:'browser',checks:report.checked},
    packageManifestSHA256:manifestHash,environment,sourceBindings:[row],limitations:['Original timing remains archival.']};
  entry.targetBindings=[{path:entry.workflow,sha256:hash('declared Node22/Playwright pinned workflow')},
    {path:'.github/actions/historical-execution-scope/action.yml',sha256:hash('admitted owner scope wrapper')}];
  return {entry,run:{id:123,run_attempt:1,head_sha:SHA,path:entry.workflow,repository:{full_name:producer.repository},head_repository:{full_name:producer.repository},status:'completed',conclusion:'success',event:'push',head_branch:'main'},
    job:{id:345,run_id:123,run_attempt:1,head_sha:SHA,name:'browser',status:'completed',conclusion:'success',steps:[{number:10,name:'Real browser acceptance',status:'completed',conclusion:'success'}]},
    artifact:{id:789,name:'cad-original',expired:false,expires_at:'2027-01-01T00:00:00Z',digest:'sha256:'+archiveSHA256,workflow_run:{id:123,head_sha:SHA,head_branch:'main',repository_id:1442976859,head_repository_id:1442976859}},
    report,reportSHA256:hash(raw),archiveSHA256,originalManifest:manifest,currentManifest:structuredClone(manifest),
    originalSources:[row],currentSources:[structuredClone(row)],originalTree:TREE,integratedTree:TREE,
    mergedPR:{number:158,merged:true,state:'closed',merged_at:'2026-11-24T12:22:58Z',base:{ref:'main',repo:{full_name:producer.repository}},merge_commit_sha:SHA},
    requestedEnvironment:structuredClone(environment),currentTargetBindings:structuredClone(entry.targetBindings),authority:{ok:true,governanceModel:OWNER_CONTROLLED_MODEL},now:NOW};
}

test('historical unchanged admission reports REUSED and zero new cycles without altering original report',()=>{
  const f=fixture(),before=structuredClone(f),r=qualifyHistoricalWorkload(f);
  assert.equal(r.status,'REUSED');assert.equal(r.execute,false);assert.equal(r.executed,false);assert.equal(r.cycles,0);
  assert.equal(r.scopeSatisfied,true);assert.equal(r.humanReview,false);assert.deepEqual(r.originalProducer,f.entry.producer);assert.deepEqual(f,before);
});

test('historical admission rejects relevant runtime, newly added asset and forged current manifest',()=>{
  for(const mutate of [f=>f.currentManifest.files[0].sha256='b'.repeat(64),f=>f.currentManifest.files.push({path:'new.png',bytes:0,sha256:hash('')}),f=>f.currentManifest.files.push(f.currentManifest.files[0])]){
    const f=fixture();mutate(f);assert.throws(()=>qualifyHistoricalWorkload(f),/package|member/);
  }
});

test('historical independently bound host closure ignores unrelated repository source',()=>{
  const f=fixture();f.unconsumedRepositoryNotes={before:'old',after:'new'};
  assert.equal(qualifyHistoricalWorkload(f).status,'REUSED');
  // This only proves the pure boundary. The caller independently inventories
  // the complete package and exact audited host/data closure before calling it.
});

test('historical changed harness or host fixture rejects even when package is identical',()=>{
  for(const field of ['sha256','gitBlob']){
    const f=fixture();f.currentSources[0][field]='b'.repeat(field==='sha256'?64:40);
    assert.throws(()=>qualifyHistoricalWorkload(f),/host source/);
  }
});

test('historical missing or duplicate host roots and changed producer source reject',()=>{
  for(const mutate of [f=>f.entry.sourceBindings=[],f=>f.entry.harness='scripts/other.mjs',f=>f.currentSources.push(f.currentSources[0]),f=>f.originalSources[0]={...f.originalSources[0],sha256:'c'.repeat(64)}]){
    const f=fixture();mutate(f);assert.throws(()=>qualifyHistoricalWorkload(f),/source|root|closure/);
  }
});

test('historical environment and browser changes cannot qualify original pinned result',()=>{
  const f=fixture();f.requestedEnvironment.node='v24.0.0';assert.throws(()=>qualifyHistoricalWorkload(f),/domain changed/);
  const other=fixture();other.report.browser='999.0';assert.throws(()=>qualifyHistoricalWorkload(other),/report differs/);
});
test('historical changed declared Node, Playwright, workflow or scope action rejects historical reuse',()=>{
  for(let i=0;i<2;i++){
    const f=fixture();f.currentTargetBindings[i].sha256=hash('changed execution configuration');
    assert.throws(()=>qualifyHistoricalWorkload(f),/execution target changed/);
  }
  const missing=fixture();missing.entry.targetBindings.pop();assert.throws(()=>qualifyHistoricalWorkload(missing),/omitted/);
});
test('historical undeclared Node, timezone and browser executable overrides reject',()=>{
  for(const key of ['NODE_OPTIONS','TZ','PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH']){
    const f=fixture();f.targetEnvironmentOverrides={[key]:'changed'};assert.throws(()=>qualifyHistoricalWorkload(f),/environment override/);
  }
});

test('historical missing evidence, forged report and wrong original package digest reject',()=>{
  for(const mutate of [f=>f.report=null,f=>f.report.checked.pop(),f=>f.reportSHA256='f'.repeat(64),f=>f.entry.packageManifestSHA256='d'.repeat(64)]){
    const f=fixture();mutate(f);assert.throws(()=>qualifyHistoricalWorkload(f),/report|package/);
  }
});

test('historical failed original report cannot be admitted by repinning its digest',()=>{
  const f=fixture();f.report.status='FAIL';f.entry.report.identity=identity(f.report);f.reportSHA256=f.entry.report.sha256=hash(JSON.stringify(f.report));
  assert.throws(()=>qualifyHistoricalWorkload(f),/did not pass/);
});

test('historical artifact expiry, wrong digest, repository and artifact substitution reject',()=>{
  for(const mutate of [f=>f.artifact.expired=true,f=>f.artifact.expires_at='2026-12-04T23:59:59Z',f=>f.archiveSHA256='e'.repeat(64),f=>f.artifact.workflow_run.repository_id=1,f=>f.artifact.id=790]){
    const f=fixture();mutate(f);assert.throws(()=>qualifyHistoricalWorkload(f),/artifact/);
  }
});

test('historical explicit preserved owner archive survives remote expiry with exact original metadata and bytes',()=>{
  const f=fixture();f.originalArtifact=structuredClone(f.artifact);
  Object.assign(f.entry.artifact,{retentionPolicy:PRESERVED_ARTIFACT_POLICY,preservedAt:'2026-12-04T00:00:00Z'});
  f.artifact.expired=true;f.now=Date.parse('2027-02-01T00:00:00Z');
  const r=qualifyHistoricalWorkload(f);assert.equal(r.status,'REUSED');assert.equal(r.artifactRetention,PRESERVED_ARTIFACT_POLICY);assert.equal(r.cycles,0);
});
test('historical preserved archive exception rejects missing, forged or already-expired original evidence',()=>{
  for(const mutate of [f=>delete f.originalArtifact,f=>f.originalArtifact.expired=true,f=>f.originalArtifact.digest='sha256:'+'c'.repeat(64),
    f=>f.entry.artifact.preservedAt='2028-01-01T00:00:00Z',f=>f.originalArtifact.expires_at='2026-12-03T00:00:00Z',f=>f.archiveSHA256='d'.repeat(64)]){
    const f=fixture();f.originalArtifact=structuredClone(f.artifact);Object.assign(f.entry.artifact,{retentionPolicy:PRESERVED_ARTIFACT_POLICY,preservedAt:'2026-12-04T00:00:00Z'});
    f.artifact.expired=true;f.now=Date.parse('2027-02-01T00:00:00Z');mutate(f);assert.throws(()=>qualifyHistoricalWorkload(f),/artifact/);
  }
});

test('historical wrong producer commit, tree, branch and workflow reject',()=>{
  for(const mutate of [f=>f.run.head_sha='3'.repeat(40),f=>f.originalTree='4'.repeat(40),f=>f.run.head_branch='feature',f=>f.run.path='.github/workflows/other.yml']){
    const f=fixture();mutate(f);assert.throws(()=>qualifyHistoricalWorkload(f),/producer|workflow/);
  }
});

test('historical success artifact cannot mask skipped, failed or duplicated execution step',()=>{
  for(const mutate of [f=>f.job.conclusion='failure',f=>f.job.steps[0].conclusion='skipped',f=>f.job.steps.push(f.job.steps[0]),f=>f.job.run_attempt=2]){
    const f=fixture();mutate(f);assert.throws(()=>qualifyHistoricalWorkload(f),/job|execution step/);
  }
});

test('historical owner governance still requires protected main and merged producer integration',()=>{
  for(const mutate of [f=>f.authority.ok=false,f=>f.authority.governanceModel='unprotected',f=>f.mergedPR.merged=false,f=>f.mergedPR.merge_commit_sha='5'.repeat(40),f=>f.entry.status='PENDING']){
    const f=fixture();mutate(f);assert.throws(()=>qualifyHistoricalWorkload(f),/authority|integration|producer|admission/);
  }
});

function historicalPR(){
  const f=fixture(),integrated='6'.repeat(40);
  Object.assign(f.entry.producer,{event:'pull_request',branch:'original-feature',runHeadSHA:SHA,integratedSHA:integrated,integratedTree:TREE});
  f.entry.historicalPRAdmission=true;Object.assign(f.run,{event:'pull_request',head_branch:'original-feature',pull_requests:[{number:158}]});
  f.artifact.workflow_run.head_branch='original-feature';f.mergedPR.merge_commit_sha=integrated;f.mergedPR.head={sha:SHA,ref:'original-feature'};return f;
}
test('historical PR run requires separately pinned exact tree-equal merged main integration',()=>{
  const f=historicalPR();assert.equal(qualifyHistoricalWorkload(f).status,'REUSED');
  assert.equal(qualifyHistoricalWorkload(f).originalProducer.event,'pull_request','historical event is never relabeled as main push');
});

test('historical PR API head and actual synthetic merge checkout remain distinct identities',()=>{
  const f=historicalPR();f.entry.producer.runHeadSHA='9'.repeat(40);
  f.run.head_sha=f.job.head_sha=f.artifact.workflow_run.head_sha=f.mergedPR.head.sha=f.entry.producer.runHeadSHA;
  f.run.pull_requests=[];
  const r=qualifyHistoricalWorkload(f);assert.equal(r.originalProducer.sha,SHA);assert.notEqual(r.originalProducer.sha,r.originalProducer.runHeadSHA);
  f.report.source=f.run.head_sha;assert.throws(()=>qualifyHistoricalWorkload(f),/report differs/);
});

test('historical arbitrary PR cache, wrong PR, branch or integrated tree never qualifies',()=>{
  for(const mutate of [f=>delete f.entry.historicalPRAdmission,f=>f.run.pull_requests=[{number:157}],f=>f.integratedTree='7'.repeat(40),f=>f.entry.producer.integratedTree='8'.repeat(40),f=>f.run.head_branch='poison',f=>f.run.head_repository.full_name='attacker/fork']){
    const f=historicalPR();mutate(f);assert.throws(()=>qualifyHistoricalWorkload(f),/integration|workflow/);
  }
});

test('historical manual full dispatch only authorizes main in owner repository and never reports executed PASS',()=>{
  const context={event:'workflow_dispatch',ref:'refs/heads/main',repository:'QSOLKCB/VANILLAJS'};
  const r=scopeDisposition(context);assert.equal(r.execute,true);assert.equal(r.status,'NOT RUN');assert.equal(r.cycles,0);
  for(const changed of [{event:'pull_request'},{ref:'refs/heads/feature'},{repository:'attacker/fork'}])assert.equal(scopeDisposition({...context,...changed}).execute,false);
});

test('historical measurement scheduling distinguishes unobserved, archival and active missing obligations',()=>{
  const context={event:'pull_request',ref:'refs/pull/1/merge',repository:'QSOLKCB/VANILLAJS'};
  const missing=scopeDisposition(context);assert.equal(missing.required,true);assert.equal(missing.scopeSatisfied,false);
  const research=scopeDisposition({...context,classification:'MEASUREMENT_PROGRAMME'});
  assert.equal(research.status,'NOT RUN');assert.equal(research.required,false);assert.equal(research.scopeSatisfied,true);assert.equal(research.execute,false);
  const archive=scopeDisposition({...context,classification:'MEASUREMENT_PROGRAMME',qualified:true});assert.equal(archive.status,'ARCHIVAL');assert.equal(archive.reused,false);assert.equal(archive.cycles,0);
});

function measurement(){
  const f=fixture();Object.assign(f.entry,{workflow:'.github/workflows/gc-profile-001.yml',classification:'MEASUREMENT_PROGRAMME',status:'CONDITIONAL_ARCHIVAL_ADMISSION'});
  f.run.path=f.entry.workflow;f.entry.producer.runHeadSHA=SHA;return f;
}
test('historical measurement archive verifies original evidence without granting current acceptance',()=>{
  const f=measurement(),r=qualifyArchivalMeasurement(f);
  assert.equal(r.status,'ARCHIVAL');assert.equal(r.required,false);assert.equal(r.reused,false);assert.equal(r.executed,false);assert.equal(r.execute,false);assert.equal(r.cycles,0);
  assert.equal(r.originalReportStatus,'PASS','retains original status separately from archival disposition');
});
test('historical archival classification cannot hide an active functional workload or changed original report',()=>{
  const f=measurement();f.entry.workflow='.github/workflows/cad-lab.yml';assert.throws(()=>qualifyArchivalMeasurement(f),/archival measurement admission/);
  const changed=measurement();changed.report.checked.pop();assert.throws(()=>qualifyArchivalMeasurement(changed),/archived measurement changed/);
  const expired=measurement();expired.artifact.expired=true;assert.throws(()=>qualifyArchivalMeasurement(expired),/artifact/);
});

test('historical small-input contract requires both an independent input qualifier and terminal-report validator',()=>{
  const f=fixture();f.entry.inputContract='PINNED_CLOSED_PACKAGE_SUBSET_V1';
  assert.throws(()=>qualifyHistoricalWorkload(f),/terminal report/);
  f.smallReportValidator=()=>true;assert.throws(()=>qualifyHistoricalWorkload(f),/input qualification/);
  attachSmallInputs(f);
  assert.equal(qualifyHistoricalWorkload(f).inputContract,'PINNED_CLOSED_PACKAGE_SUBSET_V1');
  f.smallReportValidator=()=>false;assert.throws(()=>qualifyHistoricalWorkload(f),/terminal report/);
});

function attachSmallInputs(f){
  f.entry.inputContract='PINNED_CLOSED_PACKAGE_SUBSET_V1';
  f.entry.subset={files:[{path:'modules/blit/index.js',sha256:hash('original fixture')}],catalogue:{schemaVersion:1,modules:{blit:{entry:'modules/blit/index.js'}}}};
  const inputs={contract:f.entry.inputContract,files:structuredClone(f.entry.subset.files),edges:[],catalogue:structuredClone(f.entry.subset.catalogue),environment:structuredClone(f.entry.environment),hostSources:structuredClone(f.entry.sourceBindings)};
  f.smallInputs={ok:true,contract:f.entry.inputContract,inputs,fingerprint:identity(inputs)};f.smallReportValidator=()=>true;return f;
}

test('historical small-input qualification rejects stale fingerprints and transferred input proofs',()=>{
  for(const mutate of [f=>f.smallInputs.fingerprint='a'.repeat(64),f=>f.smallInputs.inputs.files[0].sha256=hash('other fixture'),
    f=>f.smallInputs.inputs.catalogue.schemaVersion=2,f=>f.smallInputs.inputs.environment.node='v24.0.0',
    f=>f.smallInputs.inputs.hostSources[0].sha256=hash('other harness')]){
    const f=attachSmallInputs(fixture());mutate(f);
    if(f.smallInputs.fingerprint!=='a'.repeat(64))f.smallInputs.fingerprint=identity(f.smallInputs.inputs);
    assert.throws(()=>qualifyHistoricalWorkload(f),/qualification fingerprint|qualified files|qualified catalogue|qualified environment|qualified host/);
  }
});

test('historical small-input proof rejects missing fields and edges outside the exact admitted closure',()=>{
  for(const mutate of [f=>delete f.smallInputs.inputs.catalogue,f=>f.smallInputs.inputs.edges=[['modules/blit/index.js','unadmitted.js']]]){
    const f=attachSmallInputs(fixture());mutate(f);f.smallInputs.fingerprint=identity(f.smallInputs.inputs);
    assert.throws(()=>qualifyHistoricalWorkload(f),/shape differs|edges escape/);
  }
});

test('historical package reader checks actual member bytes and new assets without browser execution',async()=>{
  const root=await mkdtemp(join(tmpdir(),'historical-package-'));
  try{
    await mkdir(join(root,'dist/modules/math'),{recursive:true});await writeFile(join(root,'dist/modules/math/index.js'),'ok');
    const manifest=fixture().currentManifest;await writeFile(join(root,'dist/manifest.json'),JSON.stringify(manifest,null,2)+'\n');
    assert.deepEqual(await readVerifiedPackage(root),manifest);
    await writeFile(join(root,'dist/modules/math/index.js'),'no');await assert.rejects(readVerifiedPackage(root),/member bytes/);
    await writeFile(join(root,'dist/modules/math/index.js'),'ok');await writeFile(join(root,'dist/new-asset.png'),'new');await assert.rejects(readVerifiedPackage(root),/inventory differs/);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('historical package reader rejects symlink substitution',async()=>{
  const root=await mkdtemp(join(tmpdir(),'historical-symlink-'));
  try{
    await mkdir(join(root,'dist/modules/math'),{recursive:true});await writeFile(join(root,'source.js'),'ok');await symlink(join(root,'source.js'),join(root,'dist/modules/math/index.js'));
    await writeFile(join(root,'dist/manifest.json'),JSON.stringify(fixture().currentManifest,null,2)+'\n');await assert.rejects(readVerifiedPackage(root),/symlink/);
  }finally{await rm(root,{recursive:true,force:true});}
});
