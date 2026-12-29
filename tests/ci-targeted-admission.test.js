// SPDX-License-Identifier: Apache-2.0
import {test,beforeAll} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {hash,gitBlob} from '../scripts/browser-dependencies.mjs';
import {qualifyTargetedSources,qualifyTargetedAdmission,admittedTargetedWorkload,TARGETED_MANIFEST_SHA256,TARGETED_ADMISSION_DOMAIN} from '../scripts/ci-targeted-admission.mjs';
import {OWNER_CONTROLLED_MODEL} from '../scripts/browser-receipt-authority.mjs';
const root=resolve(import.meta.dirname,'..'),dir='evidence/CI-INVARIANT-002/owner-hosted-30a435c/targeted';
const source='30a435cfb66c30dc2dd1b160ce215c0a4294a998',delivery='75c5ffce268632195692489bbb218eb71b8dd4dc';
const read=path=>readFile(resolve(root,path));
const clone=structuredClone,base=[];
let manifest;
beforeAll(async()=>{
 const raw=await read('scripts/ci-targeted-admissions.json');assert.equal(hash(raw),TARGETED_MANIFEST_SHA256);manifest=JSON.parse(raw);
 const qualificationRaw=await read(manifest.qualification.path),qualification=JSON.parse(qualificationRaw);
 for(const entry of manifest.entries){
  const archive=JSON.parse(execFileSync('python3',['scripts/read-flight-owner-archive.py','--archive',entry.artifact.path,'--member',entry.report.member],{cwd:root,maxBuffer:16*1024*1024}));const member=archive.members[entry.report.member],report=member.json;
  const currentFiles=Object.fromEntries(await Promise.all(entry.closure.map(async r=>[r.path,
    await read(r.path==='modules/math/index.js'?'tests/fixtures/horizon-004-reference/'+r.path:r.path)])));
  // Host fixture bytes are independently checked against immutable execution pins;
  // synthetic promotion inventories make unit tests independent of Git depth.
  for(const row of entry.closure)assert.equal(hash(currentFiles[row.path]),row.sha256);
  const originalFiles=clone(currentFiles),promotedFiles=clone(currentFiles);
  const originalInventory=[...entry.closure.map(row=>({path:row.path,mode:'100644',gitBlob:row.gitBlob})),{path:'scripts/build.js',mode:'100644',gitBlob:gitBlob(await read('scripts/build.js'))},{path:'README.md',mode:'100644',gitBlob:'a'.repeat(40)}];
  const promotedInventory=clone(originalInventory);
  const targetFiles=Object.fromEntries(await Promise.all(entry.targets.map(async r=>[r.path,await read(r.path)])));
  if(entry.workflow==='.github/workflows/racing-lab.yml'){
    targetFiles[entry.workflow]=await read('tests/fixtures/pr159-racing-workflow.yml');
    assert.equal(hash(targetFiles[entry.workflow]),entry.targets.find(r=>r.path===entry.workflow).sha256);
  }
  // Restore only the BUN-002 workflow in the synthetic PR159 fixture. Check
  // its exact pinned identity even in shallow Actions checkouts.
  if(entry.workflow==='.github/workflows/alien-math-freeze.yml'){
    const current=targetFiles[entry.workflow].toString().replace('bun scripts/ci-pr-browser.mjs','bun scripts/ci-targeted-browser.mjs').replace(`          if [[ "$GITHUB_REF" == refs/pull/164/merge || "$GITHUB_REF" == refs/pull/165/merge ]]; then
            bun scripts/ci-pr-scope.mjs browser
          fi
`,'');
    const scoped=`          python3 scripts/browser-tooling.py --root "$RUNNER_TEMP/flight-browser" --verify
          bun scripts/flight-browser-preflight.mjs
          if [[ "$GITHUB_REF" == refs/pull/163/merge ]]; then
            bun scripts/ci-pr163-scope.mjs browser
            bun scripts/alien-math-browser-regression.mjs
          else
            bun scripts/ci-targeted-browser.mjs alien-math-freeze.yml
          fi`;
    assert.equal(current.split(scoped).length,2);
    targetFiles[entry.workflow]=Buffer.from(current.replace(scoped,
      '          bun scripts/flight-browser-preflight.mjs\n          bun scripts/ci-targeted-browser.mjs alien-math-freeze.yml'));
    assert.equal(hash(targetFiles[entry.workflow]),entry.targets.find(r=>r.path===entry.workflow).sha256);
  }
  const run=JSON.parse(await read(dir+'/'+entry.run+'-run-final.json')),jobs=JSON.parse(await read(dir+'/'+entry.run+'-jobs-final.json'));
  // Promotion is explicitly synthetic in unit tests. Original run/job/artifact
  // bytes are real retained observations. Production always reads live GitHub.
  const pr={number:159,merged:true,state:'closed',merged_at:'2026-12-05T10:00:00Z',merge_commit_sha:'f'.repeat(40),head:{sha:delivery,repo:{full_name:'QSOLKCB/VANILLAJS'}},base:{ref:'main',repo:{full_name:'QSOLKCB/VANILLAJS'}}};
  const input={manifest,entry,report,currentManifest:clone(report.inputs.package.manifest),originalFiles,currentFiles,promotedFiles,originalInventory,promotedInventory,promotedRevision:{sha:'f'.repeat(40),tree:'d'.repeat(40)},targetFiles,qualification,qualificationSHA256:hash(qualificationRaw)};
  const admission={manifest,entry,report,run,job:jobs.jobs.find(j=>j.id===entry.jobId),artifact:JSON.parse(await read(entry.metadata.path)),archiveSHA256:archive.archiveSHA256,reportSHA256:member.sha256,logSHA256:hash(await read(entry.log.path)),authority:{ok:true,governanceModel:OWNER_CONTROLLED_MODEL},pr,main:{name:'main',protected:true,commit:{sha:'e'.repeat(40)}},mergeCommit:{sha:pr.merge_commit_sha,tree:{sha:'d'.repeat(40)}},comparison:{url:'https://api.github.com/repos/QSOLKCB/VANILLAJS/compare/'+pr.merge_commit_sha+'...'+ 'e'.repeat(40),ahead_by:1,behind_by:0,total_commits:1,commits:[{sha:'e'.repeat(40)}],status:'ahead',base_commit:{sha:pr.merge_commit_sha},merge_base_commit:{sha:pr.merge_commit_sha}},now:Date.parse('2026-12-05T12:00:00Z')};
  base.push({input,admission});
 }
});
function pair(index=0){const {input,admission}=clone(base[index]);admission.sourceProof=qualifyTargetedSources(input);return {input,admission};}
test('the live PR163 ALIEN workflow cannot authenticate a PR159 execution target',async()=>{
 const {input}=pair(0);
 input.targetFiles[input.entry.workflow]=await read(input.entry.workflow);
 assert.throws(()=>qualifyTargetedSources(input),/declared workflow\/tooling target changed/);
});
test('the live VJS-R002 math dependency cannot authenticate the original Racing host closure',async()=>{
 const path='modules/math/index.js';
 const {input}=pair(base.findIndex(row=>Object.hasOwn(row.input.currentFiles,path)));
 input.currentFiles[path]=await read(path);
 assert.throws(()=>qualifyTargetedSources(input),/host source or new dependency differs: modules\/math/);
});
test('three genuine original ZIPs qualify only with separately synthetic promoted-main authority and zero new executions',()=>{
 for(let i=0;i<3;i++){const {admission}=pair(i),r=qualifyTargetedAdmission(admission);assert.equal(r.status,'REUSED');assert.equal(r.environmentScope,TARGETED_ADMISSION_DOMAIN);assert.equal(r.executed,false);assert.equal(r.execute,false);assert.equal(r.cycles,0);assert.equal(r.humanReview,false);assert.equal(r.originalProducer.candidateSHA,source);assert.equal(r.promotion.deliverySHA,delivery);assert.equal(r.environment.node,i===2?'v24.22.3':'v22.23.5');assert.equal(r.orchestrationQualification.historicalWorkloads,0);}
});
test('actual GitHub identical comparison shape has no fictitious head field',()=>{
 const {admission:a}=pair();a.main.commit.sha=a.pr.merge_commit_sha;a.comparison={url:'https://api.github.com/repos/QSOLKCB/VANILLAJS/compare/'+a.pr.merge_commit_sha+'...'+a.pr.merge_commit_sha,status:'identical',ahead_by:0,behind_by:0,total_commits:0,commits:[],base_commit:{sha:a.pr.merge_commit_sha},merge_base_commit:{sha:a.pr.merge_commit_sha}};assert.equal(qualifyTargetedAdmission(a).status,'REUSED');a.comparison.ahead_by=1;assert.throws(()=>qualifyTargetedAdmission(a));
});
test('unmerged, wrong PR, wrong head, wrong branch and unprotected or nonancestor promotion reject',()=>{
 for(const mutate of [a=>a.pr.merged=false,a=>a.pr.state='open',a=>a.pr.number=160,a=>a.pr.head.sha=source,a=>a.pr.base.ref='feature',a=>a.main.protected=false,a=>a.comparison.status='diverged',a=>a.comparison.commits[0].sha='c'.repeat(40),a=>a.comparison.url='https://api.github.com/repos/QSOLKCB/VANILLAJS/compare/wrong...head',a=>a.comparison.merge_base_commit.sha='a'.repeat(40),a=>a.mergeCommit.sha='b'.repeat(40),a=>a.authority.ok=false,a=>a.authority.governanceModel='other',a=>a.pr.merged_at='2099-01-01']){const {admission}=pair();mutate(admission);assert.throws(()=>qualifyTargetedAdmission(admission));}
});
test('missing, forged and transferred source proof rejects without minting an execution receipt',()=>{
 const a=pair(0),b=pair(1);for(const proof of [undefined,{},clone(a.admission.sourceProof),b.admission.sourceProof])assert.throws(()=>qualifyTargetedAdmission({...a.admission,sourceProof:proof}),/source proof/);
});
test('source proof cannot transfer to a different promoted commit or tree',()=>{
 for(const mutate of [a=>a.mergeCommit.tree.sha='c'.repeat(40),a=>{a.pr.merge_commit_sha='b'.repeat(40);a.mergeCommit.sha=a.pr.merge_commit_sha;a.comparison.base_commit.sha=a.pr.merge_commit_sha;a.comparison.merge_base_commit.sha=a.pr.merge_commit_sha;a.comparison.url='https://api.github.com/repos/QSOLKCB/VANILLAJS/compare/'+a.pr.merge_commit_sha+'...'+a.main.commit.sha;}]){const {admission}=pair();mutate(admission);assert.throws(()=>qualifyTargetedAdmission(admission),/source proof/);}
});
test('wrong run, attempt, branch, job, execution step, self-hosted runner and producer tree reject',()=>{
 for(const mutate of [a=>a.run.id++,a=>a.run.run_attempt++,a=>a.run.head_sha=delivery,a=>a.run.head_branch='main',a=>a.run.event='push',a=>a.job.id++,a=>a.job.run_attempt++,a=>a.job.runner_group_name='Default',a=>a.job.steps.find(s=>s.number===a.entry.executionStep.number).conclusion='skipped',a=>a.report.inputs.source.candidateTree='a'.repeat(40),a=>a.report.inputs.source.checkoutSHA=delivery]){const {admission}=pair();mutate(admission);assert.throws(()=>qualifyTargetedAdmission(admission));}
});
test('forged, expired, missing and wrong-producer artifact or incomplete original execution rejects',()=>{
 for(const mutate of [a=>a.artifact.id++,a=>a.artifact.digest='sha256:'+'0'.repeat(64),a=>a.archiveSHA256='1'.repeat(64),a=>a.reportSHA256='2'.repeat(64),a=>a.logSHA256='3'.repeat(64),a=>a.artifact.expired=true,a=>a.artifact.expires_at='2020-01-01',a=>a.artifact.workflow_run.head_sha=delivery,a=>a.artifact.workflow_run.repository_id++,a=>a.report.passed=false,a=>a.report.executed=false,a=>a.report.newWorkloadExecutions=0,a=>a.report.exitCode=1,a=>a.report.signal='SIGTERM']){const {admission}=pair();mutate(admission);assert.throws(()=>qualifyTargetedAdmission(admission));}
});
test('requested environment changes cannot relabel Node evidence as Bun or substitute Chromium',()=>{
 for(const key of ['node','chromium','chromiumSHA256','playwright','kernel']){const {admission}=pair();admission.requestedEnvironment=clone(admission.report.inputs.environment);admission.requestedEnvironment[key]='changed';assert.throws(()=>qualifyTargetedAdmission(admission),/domain/);}
 const {admission}=pair();admission.report.inputs.environment.node='Bun1.4.5';assert.throws(()=>qualifyTargetedAdmission(admission));
});
test('changed harness, transitive import, unknown dynamic dependency and extra observed host file reject',()=>{
 for(const change of ['root','dependency','dynamic','extra']){const input=clone(base[0].input);const path=change==='dependency'?input.entry.closure[0].path:input.entry.harness;
  if(change==='extra')input.currentFiles['scripts/new-dependency.js']=Buffer.from('export {}');else input.currentFiles[path]=Buffer.from(input.currentFiles[path].toString()+(change==='dynamic'?'\nimport(globalThis.unreviewed);':'\n// changed'));
  assert.throws(()=>qualifyTargetedSources(input));}
});
test('new package asset, changed runtime or service worker and changed manifest version reject',()=>{
 for(const mutate of [m=>m.files.push({path:'new-resource.bin',bytes:1,sha256:'0'.repeat(64)}),m=>m.files.find(r=>r.path==='service-worker.js').sha256='1'.repeat(64),m=>m.files[0].sha256='2'.repeat(64),m=>m.version='changed']){const input=clone(base[0].input);mutate(input.currentManifest);assert.throws(()=>qualifyTargetedSources(input),/package/);}
});
test('new promoted runtime file or changed consumed source rejects while excluded evidence/docs are independently outside build inventory',()=>{
 for(const mutate of [rows=>rows.push({path:'modules/new-resource.js',mode:'100644',gitBlob:'a'.repeat(40)}),rows=>rows.find(r=>r.path==='scripts/build.js').gitBlob='b'.repeat(40)]){const input=clone(base[0].input);mutate(input.promotedInventory);assert.throws(()=>qualifyTargetedSources(input),/promoted/);}
 const input=clone(base[0].input);input.promotedInventory.find(r=>r.path==='README.md').gitBlob='c'.repeat(40);input.promotedInventory.push({path:'evidence/new-note.json',mode:'100644',gitBlob:'d'.repeat(40)});assert.ok(qualifyTargetedSources(input));
});
test('changed declared workflow, tooling, runtime overrides or missing separate Bun observation reject',()=>{
 for(const mutate of [i=>i.targetFiles[i.entry.workflow]=Buffer.from('changed'),i=>i.targetFiles['scripts/ci-targeted-browser.mjs']=Buffer.from('changed'),i=>i.environment={NODE_OPTIONS:'--require bad'},i=>i.environment={BUN_OPTIONS:'--preload bad'},i=>i.forceFull=true,i=>i.qualificationSHA256='0'.repeat(64),i=>i.qualification.historicalWorkloads=3,i=>i.qualification.passed=false,i=>i.qualification.runtime.version='1.4.6',i=>i.qualification.checks.pop()]){const input=clone(base[0].input);mutate(input);assert.throws(()=>qualifyTargetedSources(input));}
});
test('real admission I/O fails at authenticated open PR before archive, browser or source execution',async()=>{
 const calls=[];await assert.rejects(admittedTargetedWorkload({root,workflow:manifest.entries[0].workflow,job:manifest.entries[0].job,authority:{ok:true,governanceModel:OWNER_CONTROLLED_MODEL},api:async path=>{calls.push(path);return {number:159,merged:false,state:'open'};}}),/PR159 owner promotion/);assert.deepEqual(calls,['repos/QSOLKCB/VANILLAJS/pulls/159']);
});
