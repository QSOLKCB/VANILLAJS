// SPDX-License-Identifier: Apache-2.0
// Static acceptance-boundary qualification only: no network or browser launch.
import assert from "node:assert/strict";
import {resolve,join} from "node:path";
import {spawnSync} from "node:child_process";
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
assert.equal(process.argv.length,3,'usage: bun tests/helpers/qualify-bun-historical-source.mjs NEW_OUTPUT_DIRECTORY');
const root=resolve(import.meta.dirname,'../..'),out=resolve(process.argv[2]);
assert.notEqual(out,root);await mkdir(out,{recursive:false});
const load=path=>import(root+'/scripts/'+path),read=async path=>JSON.parse(await readFile(root+'/'+path));
const {declaredFlightDomain,admitFlightHistorical}=await load('browser-owner-admission.mjs');
const {sourceProfile}=await load('browser-suite-cache.mjs');
const {identity}=await load('browser-dependencies.mjs');
const {OWNER_CONTROLLED_MODEL}=await load('browser-producer-review.mjs');
const {historicalWorkloadAdmission}=await load('ci-historical-workload.mjs');
const {admitVoidwardCoverage}=await load('ci-voidward-admission.mjs');
const {historicalEnduranceAdmission}=await load('lab-endurance-owner-admission.mjs');
const {executionInputs}=await load('lab-endurance-cache.mjs');
const {endurancePlan}=await load('lab-endurance-plan.mjs');
const snapshot={schema:4,governanceModel:OWNER_CONTROLLED_MODEL,synthetic:'BOUNDED SOURCE QUALIFICATION ONLY; NO LIVE AUTHORITY ASSERTED'};
const authority={ok:true,governanceModel:OWNER_CONTROLLED_MODEL,snapshot,policyDigest:identity(snapshot)};
const domain=await declaredFlightDomain(root,{}),{profiles}=await sourceProfile({environment:domain.environment});
const git=args=>{const r=spawnSync('git',args,{cwd:root,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const {assertQualifiedBun}=await load('js-runtime.mjs');
const report={runtime:assertQualifiedBun(),candidate:{sha:git(['rev-parse','HEAD']),tree:git(['rev-parse','HEAD^{tree}']),dirty:!!git(['status','--porcelain'])},schema:'qsol.vanillajs.bun-historical-source-local-audit.v1',kind:'LOCAL_STATIC_BOUNDARY_QUALIFICATION',authority:'SYNTHETIC_UNIT_FIXTURE_ONLY; actual GitHub authority remains a CI obligation',browserStatus:'NOT RUN',historicalCycles:0,domain:domain.kind,profiles:Object.fromEntries(Object.entries(profiles).map(([key,value])=>[key,{issues:value.issues,fingerprint:value.fingerprint}])),observations:[]};
async function observe(scope,fn){try{const x=await fn();report.observations.push({scope,status:x.status,executed:x.executed,cycles:x.cycles??x.newCycles??0,reason:x.reason,domain:x.environmentScope??x.domain?.kind});if(x.status!=='REUSED')throw Error(x.reason);}catch(error){report.failed=true;report.observations.push({scope,status:'FAILED',error:error.stack});}}
await observe('Flight',()=>admitFlightHistorical({root,profiles,domain,authority}));
for(const group of ['racing','combat','creator','visual'])await observe('Endurance/'+group,async()=>historicalEnduranceAdmission({root,inputs:await executionInputs(root,endurancePlan(['--group='+group]),domain.environment),requestedEnvironment:domain.environment}));
for(const registry of ['scripts/ci-owner-workload-admissions.json','scripts/ci-small-workload-admissions.json'])for(const entry of (await read(registry)).entries){
 if(entry.status!=='CONDITIONAL_OWNER_ADMISSION')continue;
 const meta=await read(entry.metadata.path),pr=await read(entry.mergedPRMetadata.path);
 const api=async endpoint=>{
  if(endpoint.endsWith('/actions/runs/'+entry.producer.run))return meta.run;
  if(endpoint.endsWith('/actions/jobs/'+entry.execution.jobId))return meta.jobs.jobs.find(j=>j.id===entry.execution.jobId);
  if(endpoint.endsWith('/actions/artifacts/'+entry.artifact.id))return meta.artifacts.artifacts.find(a=>a.id===entry.artifact.id);
  if(endpoint.endsWith('/pulls/'+entry.producer.mergedPR))return pr;
  throw Error('unexpected synthetic API endpoint '+endpoint);
 };
 await observe(entry.workflow,()=>historicalWorkloadAdmission({root,entry,api,authority}));
}
await observe('VOIDWARD',()=>admitVoidwardCoverage({root,authority,profiles,domain,environment:{}}));
report.status=report.failed?'FAILED':'EXECUTED';report.passed=!report.failed;report.count=report.observations.filter(x=>x.status==='REUSED').length;
report.sourceBindings={};for(const path of ['tests/helpers/qualify-bun-historical-source.mjs','scripts/bun-historical-bridge.mjs','scripts/bun-historical-bridge.json','scripts/browser-owner-admission.mjs','scripts/browser-suite-cache.mjs','scripts/lab-endurance-owner-admission.mjs','scripts/lab-endurance-cache.mjs','scripts/ci-historical-workload.mjs','scripts/ci-small-workload-admission.mjs','scripts/ci-voidward-admission.mjs','scripts/browser-cache-profile.json','dist/manifest.json'])report.sourceBindings[path]=createHash('sha256').update(await readFile(join(root,path))).digest('hex');
await writeFile(out+'/local-static-qualification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));if(report.failed)process.exitCode=1;
