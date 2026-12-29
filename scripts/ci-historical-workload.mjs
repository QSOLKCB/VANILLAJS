// SPDX-License-Identifier: Apache-2.0
// Owner-pinned historical admission only. No browser, cache lookup, execution
// receipt creation, or discovery of arbitrary PR-produced artifacts occurs here.
import assert from 'node:assert/strict';
import {readBunHistoricalBridge,projectBunHistoricalRows,BUN_BRIDGE_DOMAIN} from './bun-historical-bridge.mjs';
import {readFile,lstat,readdir,writeFile,appendFile,mkdir} from 'node:fs/promises';
import {resolve,join,relative,dirname,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {hash,gitBlob,identity} from './browser-dependencies.mjs';
import {auditAuthority,githubJSON,OWNER_CONTROLLED_MODEL} from './browser-receipt-authority.mjs';
import {targetedExecutionScope,actionContext} from './ci-targeted-browser.mjs';
import {authorizeHosted,hasHostedScope,standaloneInScope as currentStandaloneInScope} from './ci-pr-scope.mjs';
import {authorizePR163,standaloneInScope} from './ci-pr163-scope.mjs';

export const HISTORICAL_WORKLOAD_SCHEMA='qsol.vanillajs.owner-workload-admissions.v1';
export const PRESERVED_ARTIFACT_POLICY='qsol.vanillajs.owner-preserved-artifact.v1';
const REPOSITORY='QSOLKCB/VANILLAJS',SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const MEASUREMENT_WORKFLOWS=new Set(['fps-lab-chromium-benchmark','gc-profile-001','horizon-frame-comparison'].map(name=>'.github/workflows/'+name+'.yml'));
const TARGET_OVERRIDES=['NODE_OPTIONS','BUN_OPTIONS','TZ','PLAYWRIGHT_CHROMIUM_EXECUTABLE','PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'];
const safe=p=>typeof p==='string'&&/^[A-Za-z0-9._/-]+$/.test(p)&&!p.startsWith('/')&&!p.split('/').some(x=>!x||x==='.'||x==='..');
const positive=x=>Number.isSafeInteger(x)&&x>0;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const need=(condition,message)=>{if(!condition)throw Error(message);};
const same=(a,b,message)=>need(identity(a)===identity(b),message);
const baseResult=(required=true)=>({schema:'qsol.vanillajs.historical-workload-decision.v1',status:'NOT RUN',
  execute:false,reused:false,archival:false,required,scopeSatisfied:!required,executed:false,cycles:0,humanReview:false});

// Execution authorization belongs to its exact PR. Other consumers must qualify
// the resulting evidence separately; they must never inherit permission to run.
export function targetedEvidenceRoute({workflow,job,context}={}){
  const jobs={
    '.github/workflows/alien-math-freeze.yml':'browser-race',
    '.github/workflows/racing-lab.yml':'racing-browser',
    '.github/workflows/dreamline.yml':'dreamline'
  };
  if(!Object.hasOwn(jobs,workflow??'')||jobs[workflow]!==job)return 'OTHER';
  return context?.event==='pull_request'&&context.pullRequest===159?
    'PR159_EXECUTION_AUTHORIZATION':'PROMOTED_TARGETED_EVIDENCE';
}

export function scopeDisposition({event,ref,repository,classification='ACTIVE_REGRESSION',qualified=false}={}){
  const result=baseResult(classification!=='MEASUREMENT_PROGRAMME');
  if(repository!==REPOSITORY)return {...result,reason:'repository is outside the owner admission boundary'};
  if(event==='workflow_dispatch'&&ref==='refs/heads/main')return {...result,execute:true,scopeSatisfied:true,
    reason:'Explicit owner main dispatch authorizes execution; no test has executed yet'};
  if(qualified)return {...result,status:result.required?'REUSED':'ARCHIVAL',reused:result.required,archival:!result.required,scopeSatisfied:true,
    reason:result.required?'Exact owner-pinned historical inputs qualified':'Original measurement integrity qualified; no new observation'};
  return {...result,reason:result.required?'Active browser obligation lacks qualified evidence':'Measurement has no admitted archival report; no current performance claim'};
}

function inventory(manifest){
  need(object(manifest)&&typeof manifest.version==='string'&&manifest.version.length<64&&Array.isArray(manifest.files)&&manifest.files.length>0&&manifest.files.length<=4096,'invalid package manifest');
  const paths=new Set();let bytes=0;
  for(const row of manifest.files){
    need(object(row)&&safe(row.path)&&row.path!=='manifest.json'&&!paths.has(row.path)&&DIGEST.test(row.sha256)&&Number.isSafeInteger(row.bytes)&&row.bytes>=0&&row.bytes<=16*1024*1024,'invalid package member');
    paths.add(row.path);bytes+=row.bytes;
  }
  need(bytes<=16*1024*1024,'package exceeds admitted offline budget');
  return manifest;
}
function sourceBindings(rows,label){
  need(Array.isArray(rows)&&rows.length>0&&rows.length<=4096,label+' source inventory missing');
  const paths=new Set();
  for(const row of rows){need(object(row)&&safe(row.path)&&!paths.has(row.path)&&DIGEST.test(row.sha256)&&SHA.test(row.gitBlob),label+' invalid source binding');paths.add(row.path);}
  return [...rows].sort((a,b)=>a.path.localeCompare(b.path));
}
function targetBindings(rows){
  need(Array.isArray(rows)&&rows.length>0&&rows.length<=64,'declared execution target bindings missing');
  const seen=new Set();for(const row of rows){need(object(row)&&safe(row.path)&&DIGEST.test(row.sha256)&&!seen.has(row.path),'invalid declared execution target binding');seen.add(row.path);}
  return [...rows].sort((a,b)=>a.path.localeCompare(b.path));
}
export function artifactRetentionAccepted({pin,artifact,originalArtifact,now=Date.now()}={}){
  if(artifact?.expired===false&&Number.isFinite(Date.parse(artifact.expires_at))&&Date.parse(artifact.expires_at)>now)return true;
  // A durable, separately owner-pinned original archive is not an Actions cache.
  // Default discovery still rejects expired artifacts. This exception requires
  // original nonexpired API metadata sealed alongside the original ZIP bytes.
  const observed=Date.parse(pin?.preservedAt);
  return pin?.retentionPolicy===PRESERVED_ARTIFACT_POLICY&&Number.isFinite(observed)&&observed<=now&&
    originalArtifact?.expired===false&&Number.isFinite(Date.parse(originalArtifact.expires_at))&&Date.parse(originalArtifact.expires_at)>observed&&
    originalArtifact.id===pin.id&&originalArtifact.name===pin.name&&originalArtifact.digest==='sha256:'+pin.sha256&&
    originalArtifact.id===artifact?.id&&originalArtifact.digest===artifact.digest&&identity(originalArtifact.workflow_run)===identity(artifact.workflow_run);
}

// The entry is a separately reviewed owner decision. All actual GitHub records,
// artifact bytes, original report, package and host sources are supplied as
// independent observations by the I/O layer below. Invalid evidence throws.
export function qualifyHistoricalWorkload({entry,run,job,artifact,report,reportSHA256,archiveSHA256,
  originalManifest,currentManifest,originalSources,currentSources,originalTree,integratedTree,
  mergedPR,requestedEnvironment,authority,originalArtifact,smallInputs,smallReportValidator,currentTargetBindings,targetEnvironmentOverrides={},now=Date.now()}={}){
  need(object(entry)&&entry.status==='CONDITIONAL_OWNER_ADMISSION','no explicit conditional owner admission');
  need(entry.governanceModel===OWNER_CONTROLLED_MODEL&&entry.environmentScope==='HISTORICAL_PINNED','unsupported authority or environment scope');
  need(entry.ownerDirective==='THIRD-DIMENSION-OWNER-CONTROLLED-2026-12-05','missing exact owner directive');
  need(authority?.ok===true&&authority.governanceModel===OWNER_CONTROLLED_MODEL,'current protected-main owner authority unavailable');
  need(Number.isFinite(now),'invalid qualification time');
  const targets=targetBindings(entry.targetBindings);
  need(targets.some(r=>r.path===entry.workflow)&&targets.some(r=>r.path==='.github/actions/historical-execution-scope/action.yml'),'declared workflow or execution scope action omitted');
  same(targetBindings(currentTargetBindings),targets,'declared workflow, tooling or execution target changed');
  same(targetEnvironmentOverrides,entry.allowedEnvironmentOverrides??{},'unadmitted target execution environment override');
  const p=entry.producer;
  need(object(p)&&p.repository===REPOSITORY&&SHA.test(p.sha)&&SHA.test(p.tree)&&positive(p.run)&&positive(p.attempt)&&positive(p.mergedPR),'invalid pinned producer');
  need(safe(entry.workflow)&&entry.workflow.startsWith('.github/workflows/')&&entry.workflow.endsWith('.yml')&&typeof entry.job==='string','invalid workload identity');
  const runHead=p.event==='pull_request'?p.runHeadSHA:p.sha;
  need(SHA.test(runHead??''),'original API run head missing');
  need(run?.id===p.run&&run.run_attempt===p.attempt&&run.head_sha===runHead&&run.path===entry.workflow&&run.repository?.full_name===REPOSITORY&&run.head_repository?.full_name===REPOSITORY&&
    run.status==='completed'&&run.conclusion==='success'&&run.event===p.event&&run.head_branch===p.branch,'original successful workflow identity differs');
  need(originalTree===p.tree,'original producer tree differs');
  need(mergedPR?.number===p.mergedPR&&mergedPR.merged===true&&mergedPR.state==='closed'&&Number.isFinite(Date.parse(mergedPR.merged_at))&&
    mergedPR.base?.ref==='main'&&mergedPR.base?.repo?.full_name===REPOSITORY,'producer integration PR is not merged to main');
  if(p.event==='pull_request'){
    need(entry.historicalPRAdmission===true&&SHA.test(p.integratedSHA)&&p.integratedTree===p.tree&&integratedTree===p.tree&&
      mergedPR.merge_commit_sha===p.integratedSHA&&mergedPR.head?.sha===runHead&&mergedPR.head?.ref===p.branch&&
      Array.isArray(run.pull_requests)&&(run.pull_requests.length===0||run.pull_requests.some(pr=>pr.number===p.mergedPR)),
      'historical PR lacks exact tree-equal main integration');
  }else{
    need(['push','workflow_dispatch'].includes(p.event)&&p.branch==='main'&&mergedPR.merge_commit_sha===p.sha,'producer is not an admitted main execution');
  }
  need(job?.id===entry.execution.jobId&&job.run_id===p.run&&job.run_attempt===p.attempt&&job.head_sha===runHead&&job.name===entry.job&&job.status==='completed'&&job.conclusion==='success','original browser job incomplete or substituted');
  need(Array.isArray(job.steps)&&job.steps.length<=100,'missing original execution steps');
  const steps=job.steps.filter(s=>s.number===entry.execution.stepNumber&&s.name===entry.execution.stepName);
  need(steps.length===1&&steps[0].status==='completed'&&steps[0].conclusion==='success','original browser execution step was not successful');
  need(artifact?.id===entry.artifact.id&&artifact.name===entry.artifact.name&&artifactRetentionAccepted({pin:entry.artifact,artifact,originalArtifact,now})&&
    artifact.workflow_run?.id===p.run&&artifact.workflow_run?.head_sha===runHead&&artifact.workflow_run?.head_branch===p.branch&&
    artifact.workflow_run?.repository_id===1442976859&&artifact.workflow_run?.head_repository_id===1442976859,'immutable artifact expired or belongs to another producer');
  need(DIGEST.test(entry.artifact.sha256)&&artifact.digest==='sha256:'+entry.artifact.sha256&&archiveSHA256===entry.artifact.sha256,'immutable artifact digest differs');
  need(DIGEST.test(entry.report.sha256)&&reportSHA256===entry.report.sha256&&identity(report)===entry.report.identity,'complete original report differs');
  need(object(report)&&report[entry.report.sourceField]===p.sha,'original report source differs');
  const subset=entry.inputContract==='PINNED_CLOSED_PACKAGE_SUBSET_V1';
  if(subset){
    need(typeof smallReportValidator==='function'&&smallReportValidator(entry,report)===true,'small workload terminal report incomplete');
  }else if(entry.workflow.endsWith('/material-001.yml')){
    need(report.dirty===false&&report.offlineFromServiceWorker===true&&report.savedTick===1&&report.offlineTick===1,'material terminal acceptance incomplete');
  }else if(entry.workflow.endsWith('/replay-transport-001.yml')){
    need(report.processCount===2&&report.originStopped===true&&report.wrongBuildRejected===true&&report.priorReceiptPreserved===true&&report.route?.local==='host'&&report.route?.remote==='host'&&report.racingChunks>=2,'transport terminal acceptance incomplete');
  }else{
    need(report.status==='PASS','original terminal report did not pass');
    const checks=report.checks??report.checked;
    need(Array.isArray(checks)&&checks.length>0&&checks.length<=100&&checks.every(x=>typeof x==='string')&&new Set(checks).size===checks.length,'complete original named checks missing');
    same(checks,entry.report.checks,'original check inventory differs');
  }
  same(requestedEnvironment,entry.environment,'requested original execution domain changed');
  need(object(entry.environment)&&entry.environment.node&&entry.environment.chromium&&entry.environment.playwright&&entry.environment.runnerImage,'original environment incomplete');
  if(entry.report.browserField)need(report[entry.report.browserField]===entry.environment.chromium,'original browser identity differs');
  if(subset){
    need(smallInputs?.ok===true&&smallInputs.contract==='PINNED_CLOSED_PACKAGE_SUBSET_V1'&&DIGEST.test(smallInputs.fingerprint),'small workload input qualification incomplete');
    const inputs=smallInputs.inputs;
    need(object(inputs)&&inputs.contract===entry.inputContract&&identity(inputs)===smallInputs.fingerprint,'small workload input qualification fingerprint differs');
    same(Object.keys(inputs).sort(),['catalogue','contract','edges','environment','files','hostSources'],'small workload input qualification shape differs');
    need(object(entry.subset)&&Array.isArray(entry.subset.files)&&entry.subset.files.length>0&&entry.subset.files.length<=128,'small workload admitted subset missing');
    same(inputs.files,entry.subset.files,'small workload qualified files differ from admitted subset');
    same(inputs.catalogue,entry.subset.catalogue,'small workload qualified catalogue differs');
    same(inputs.environment,requestedEnvironment,'small workload qualified environment differs');
    same(inputs.hostSources,entry.sourceBindings,'small workload qualified host inputs differ');
    const paths=new Set(inputs.files.map(r=>r.path));
    need(Array.isArray(inputs.edges)&&inputs.edges.length<=512&&inputs.edges.every(e=>Array.isArray(e)&&e.length===2&&e.every(p=>paths.has(p))),'small workload dependency edges escape admitted subset');
  }else{
    need(entry.inputContract===undefined||entry.inputContract==='COMPLETE_PACKAGE_V1','unknown workload input contract');
    need(report[entry.report.manifestField]===entry.packageManifestSHA256,'original report package differs');
    inventory(originalManifest);inventory(currentManifest);
    same(originalManifest,currentManifest,'complete current offline package differs from original');
    need(hash(JSON.stringify(originalManifest,null,2)+'\n')===entry.packageManifestSHA256,'original package manifest encoding/digest differs');
  }
  const admitted=sourceBindings(entry.sourceBindings,'admitted');
  need(admitted.some(r=>r.path===entry.harness),'harness root omitted');
  same(sourceBindings(originalSources,'producer'),admitted,'producer host sources differ from admitted closure');
  same(sourceBindings(currentSources,'candidate'),admitted,'current host source, fixture, contract or harness changed');
  return {...baseResult(),status:'REUSED',reused:true,scopeSatisfied:true,reason:subset?'Owner-admitted unchanged closed package subset and host inputs in the original execution domain':'Owner-admitted unchanged complete package and host inputs in the original execution domain',
    governanceModel:OWNER_CONTROLLED_MODEL,environmentScope:'HISTORICAL_PINNED',environment:entry.environment,
    originalProducer:p,originalArtifact:{id:artifact.id,digest:artifact.digest},originalReport:{path:entry.report.member,sha256:reportSHA256},
    artifactRetention:entry.artifact.retentionPolicy??'LIVE_IMMUTABLE_ARTIFACT',inputContract:entry.inputContract??'COMPLETE_PACKAGE_V1',
    performance:'ARCHIVAL; no current timings, native GPU claim or fresh browser PASS',limitations:entry.limitations};
}

// An archival measurement is never a current-source acceptance result. Its
// original PR provenance may be retained without admitting that PR as a cache
// producer or claiming that any current rendering input is invariant.
export function qualifyArchivalMeasurement({entry,run,job,artifact,report,archiveSHA256,reportSHA256,originalArtifact,now=Date.now()}={}){
  need(MEASUREMENT_WORKFLOWS.has(entry?.workflow)&&entry.classification==='MEASUREMENT_PROGRAMME'&&entry.status==='CONDITIONAL_ARCHIVAL_ADMISSION'&&
    entry.ownerDirective==='THIRD-DIMENSION-OWNER-CONTROLLED-2026-12-05','no explicit archival measurement admission');
  const p=entry.producer;
  need(p?.repository===REPOSITORY&&SHA.test(p.sha)&&SHA.test(p.tree)&&SHA.test(p.runHeadSHA)&&positive(p.run)&&positive(p.attempt),'invalid archival producer');
  need(run?.id===p.run&&run.run_attempt===p.attempt&&run.head_sha===p.runHeadSHA&&run.head_branch===p.branch&&run.event===p.event&&
    run.path===entry.workflow&&run.repository?.full_name===REPOSITORY&&run.head_repository?.full_name===REPOSITORY&&run.status==='completed'&&run.conclusion==='success','archival workflow identity differs');
  need(job?.id===entry.execution.jobId&&job.run_id===p.run&&job.run_attempt===p.attempt&&job.head_sha===p.runHeadSHA&&job.name===entry.job&&job.status==='completed'&&job.conclusion==='success','archival job incomplete');
  const steps=job.steps?.filter(s=>s.number===entry.execution.stepNumber&&s.name===entry.execution.stepName);
  need(steps?.length===1&&steps[0].status==='completed'&&steps[0].conclusion==='success','archival measurement step incomplete');
  need(artifact?.id===entry.artifact.id&&artifact.name===entry.artifact.name&&artifactRetentionAccepted({pin:entry.artifact,artifact,originalArtifact,now})&&
    artifact.workflow_run?.id===p.run&&artifact.workflow_run?.head_sha===p.runHeadSHA&&artifact.workflow_run?.head_branch===p.branch&&artifact.digest==='sha256:'+entry.artifact.sha256&&
    archiveSHA256===entry.artifact.sha256,'archival artifact expired or changed');
  need(reportSHA256===entry.report.sha256&&identity(report)===entry.report.identity&&report[entry.report.sourceField]===p.sha,'complete archived measurement changed');
  return {...baseResult(false),status:'ARCHIVAL',archival:true,scopeSatisfied:true,reason:'Preserved original measurement integrity and provenance verified; no current observation or functional PASS',
    originalProducer:p,originalArtifact:{id:artifact.id,digest:artifact.digest},originalReport:{path:entry.report.member,sha256:reportSHA256},
    originalReportStatus:report.status??'OBSERVATIONS',performance:'ARCHIVAL; raw distributions refer only to the original execution',limitations:entry.limitations};
}

async function regular(root,path,max=16*1024*1024){
  need(safe(path),'unsafe local evidence/source path');
  let part=root;for(const name of path.split('/')){part=join(part,name);const stat=await lstat(part);need(!stat.isSymbolicLink(),'symbolic evidence/source path');}
  const stat=await lstat(part);need(stat.isFile()&&stat.size<=max,'nonregular or oversized local input');return readFile(part);
}
async function sealed(root,record,max){
  need(object(record)&&DIGEST.test(record.sha256),'missing pinned local input');
  const bytes=await regular(root,record.path,max);need(hash(bytes)===record.sha256,'sealed evidence changed: '+record.path);return bytes;
}
export async function readVerifiedPackage(root){
  const bytes=await regular(root,'dist/manifest.json'),manifest=inventory(JSON.parse(bytes));
  need(bytes.equals(Buffer.from(JSON.stringify(manifest,null,2)+'\n')),'noncanonical current manifest');
  const names=[];let size=0;
  async function walk(path){
    for(const entry of await readdir(join(root,path),{withFileTypes:true})){
      const child=path+'/'+entry.name;need(!entry.isSymbolicLink(),'package symlink');
      if(entry.isDirectory())await walk(child);else{need(entry.isFile(),'nonregular package member');names.push(child.slice(5));need(names.length<=4097,'package member bound');}
    }
  }
  await walk('dist');same(names.sort(),['manifest.json',...manifest.files.map(f=>f.path)].sort(),'current package inventory differs');
  for(const row of manifest.files){const data=await regular(root,'dist/'+row.path);size+=data.length;need(size<=16*1024*1024&&data.length===row.bytes&&hash(data)===row.sha256,'current package member bytes differ: '+row.path);}
  return manifest;
}
function command(root,args,maxBuffer=16*1024*1024){
  const result=spawnSync(args[0],args.slice(1),{cwd:root,encoding:null,maxBuffer,timeout:30000});
  assert.ifError(result.error);need(result.status===0,'bounded evidence reader failed: '+String(result.stderr).slice(0,300));return result.stdout;
}
function archiveMembers(root,entry){
  const args=['python3','scripts/read-flight-owner-archive.py','--archive',entry.artifact.path,'--member',entry.report.member];
  if(entry.packageManifestSHA256)args.push('--member','dist/manifest.json');
  return JSON.parse(command(root,args));
}
async function retainedArtifactMetadata(api,prefix,entry,original){
  try{return await api(prefix+'actions/artifacts/'+entry.artifact.id);}
  catch(error){
    if(entry.artifact.retentionPolicy===PRESERVED_ARTIFACT_POLICY&&/^GitHub 404 /.test(error.message)&&original)
      return {...original,expired:true,remoteMetadata:'NOT_FOUND; exact sealed original API metadata retained'};
    throw error;
  }
}

export async function historicalWorkloadAdmission({root,entry,api,authority,requestedEnvironment=entry?.environment,now=Date.now()}={}){
  need(root&&entry&&typeof api==='function','root, pinned admission and metadata API required');
  let currentTargetBindings=[];
  for(const row of targetBindings(entry.targetBindings))currentTargetBindings.push({path:row.path,sha256:hash(await regular(root,row.path))});
  const workflow=(await regular(root,entry.workflow)).toString();
  const sourceBridge=workflow.includes("bun-version: '1.4.5'")?await readBunHistoricalBridge({root,workflow:entry.workflow,originalEnvironment:requestedEnvironment}):undefined;
  if(sourceBridge)currentTargetBindings=projectBunHistoricalRows(sourceBridge,currentTargetBindings);
  const targetEnvironmentOverrides=Object.fromEntries(TARGET_OVERRIDES.filter(key=>process.env[key]!==undefined).map(key=>[key,process.env[key]]));
  const metadata=JSON.parse(await sealed(root,entry.metadata,2*1024*1024));
  const originalPR=JSON.parse(await sealed(root,entry.mergedPRMetadata,2*1024*1024));
  await sealed(root,entry.artifact,80*1024*1024);
  const log=gunzipSync(await sealed(root,entry.execution.log,8*1024*1024),{maxOutputLength:16*1024*1024}).toString('utf8');
  need(Array.isArray(entry.environmentLogMarkers)&&entry.environmentLogMarkers.length>=3&&entry.environmentLogMarkers.every(x=>typeof x==='string'&&x.length>0&&log.includes(x)),'original environment log evidence missing');
  const prefix='repos/'+REPOSITORY+'/',p=entry.producer;
  const originalArtifact=metadata.artifacts.artifacts.find(a=>a.id===entry.artifact.id);
  const [run,job,artifact,pr]=await Promise.all([
    api(prefix+'actions/runs/'+p.run),api(prefix+'actions/jobs/'+entry.execution.jobId),
    retainedArtifactMetadata(api,prefix,entry,originalArtifact),api(prefix+'pulls/'+p.mergedPR)]);
  for(const key of ['number','merged','state','merged_at','merge_commit_sha'])need(pr[key]===originalPR[key],'preserved merged PR metadata differs: '+key);
  // Preserve archived raw metadata, while independently re-reading immutable
  // endpoint identities. Mutable retention fields are checked by qualification.
  for(const key of ['id','head_sha','path','event','head_branch','run_attempt'])need(run[key]===metadata.run[key],'original run metadata changed: '+key);
  const archivedJob=metadata.jobs.jobs.find(j=>j.id===entry.execution.jobId);
  need(archivedJob&&archivedJob.conclusion==='success','archived job missing or failed');
  const archivedArtifact=metadata.artifacts.artifacts.find(a=>a.id===entry.artifact.id);
  need(archivedArtifact?.digest===artifact.digest,'archived artifact metadata differs');
  const contents=archiveMembers(root,entry),original=contents.members['dist/manifest.json'],reported=contents.members[entry.report.member];
  if(entry.packageManifestSHA256)need(original.sha256===entry.packageManifestSHA256,'original manifest bytes differ');
  const git=(...args)=>command(root,['git',...args]);
  const producerWorkflow=git('show',p.sha+':'+entry.workflow);
  need(hash(producerWorkflow)===entry.execution.originalWorkflowSHA256&&producerWorkflow.toString('utf8').includes('node '+entry.harness),'original workflow invocation differs');
  const originalTree=git('rev-parse',p.sha+'^{tree}').toString().trim();
  const integratedTree=p.event==='pull_request'?git('rev-parse',p.integratedSHA+'^{tree}').toString().trim():originalTree;
  const originalSources=[];let currentSources=[];
  for(const row of sourceBindings(entry.sourceBindings,'admitted')){
    const old=git('show',p.sha+':'+row.path),current=await regular(root,row.path);
    originalSources.push({path:row.path,sha256:hash(old),gitBlob:gitBlob(old)});
    currentSources.push({path:row.path,sha256:hash(current),gitBlob:gitBlob(current)});
  }
  if(sourceBridge)currentSources=projectBunHistoricalRows(sourceBridge,currentSources);
  let currentManifest,smallInputs,smallReportValidator;
  if(entry.inputContract==='PINNED_CLOSED_PACKAGE_SUBSET_V1'){
    const small=await import('./ci-small-workload-admission.mjs');
    smallInputs=await small.qualifySmallInputs({entry,root,producerSHA:p.sha,report:reported.json,requestedEnvironment,sourceBridge});
    smallReportValidator=small.qualifySmallReport;
  }else currentManifest=await readVerifiedPackage(root);
  authority??=await auditAuthority(api,{model:OWNER_CONTROLLED_MODEL});
  const result=qualifyHistoricalWorkload({entry,run,job,artifact,report:reported.json,reportSHA256:reported.sha256,
    archiveSHA256:contents.archiveSHA256,originalManifest:original?.json,currentManifest,originalSources,currentSources,
    originalTree,integratedTree,mergedPR:pr,requestedEnvironment,authority,originalArtifact,smallInputs,smallReportValidator,currentTargetBindings,targetEnvironmentOverrides,now});
  return sourceBridge?{...result,sourceBridge,environmentScope:BUN_BRIDGE_DOMAIN}:result;
}

export async function archivalMeasurementAdmission({root,entry,api,now=Date.now()}={}){
  const metadata=JSON.parse(await sealed(root,entry.metadata,2*1024*1024));
  const checkout=JSON.parse(await sealed(root,entry.checkoutMetadata,2*1024*1024));
  need(checkout.sha===entry.producer.sha&&checkout.tree?.sha===entry.producer.tree&&
    (checkout.sha===entry.producer.runHeadSHA||checkout.parents?.some(p=>p.sha===entry.producer.runHeadSHA)),'archival checkout/tree provenance differs');
  await sealed(root,entry.artifact,80*1024*1024);
  const log=gunzipSync(await sealed(root,entry.execution.log,8*1024*1024),{maxOutputLength:16*1024*1024}).toString('utf8');
  need(log.includes(entry.producer.sha),'original checkout absent from archived log');
  const prefix='repos/'+REPOSITORY+'/',p=entry.producer;
  const originalArtifact=metadata.artifacts.artifacts.find(a=>a.id===entry.artifact.id);
  const [run,job,artifact]=await Promise.all([api(prefix+'actions/runs/'+p.run),api(prefix+'actions/jobs/'+entry.execution.jobId),retainedArtifactMetadata(api,prefix,entry,originalArtifact)]);
  for(const key of ['id','head_sha','path','event','head_branch','run_attempt'])need(run[key]===metadata.run[key],'archived metadata changed: '+key);
  need(metadata.artifacts.artifacts.some(a=>a.id===artifact.id&&a.digest===artifact.digest),'preserved archival artifact metadata differs');
  const contents=JSON.parse(command(root,['python3','scripts/read-flight-owner-archive.py','--archive',entry.artifact.path,'--member',entry.report.member]));
  const member=contents.members[entry.report.member];
  return qualifyArchivalMeasurement({entry,run,job,artifact,report:member.json,archiveSHA256:contents.archiveSHA256,reportSHA256:member.sha256,originalArtifact,now});
}

async function main(){
  const args=process.argv.slice(2),options={registry:'scripts/ci-owner-workload-admissions.json',out:'historical-workload-decision.json'};
  while(args.length){const key=args.shift();need(['--workflow','--job','--registry','--out'].includes(key)&&args.length,'invalid historical workload arguments');options[key.slice(2)]=args.shift();}
  const temporaryOutput=isAbsolute(options.out)&&process.env.RUNNER_TEMP&&
    safe(relative(resolve(process.env.RUNNER_TEMP),resolve(options.out)));
  need(/^[a-z0-9-]+\.yml$/.test(options.workflow??'')&&/^[a-z0-9-]+$/.test(options.job??'')&&(safe(options.out)||temporaryOutput),'explicit safe workflow, job and output required');
  const root=resolve(import.meta.dirname,'..'),registry=JSON.parse(await regular(root,options.registry,2*1024*1024));
  need(registry.schema===HISTORICAL_WORKLOAD_SCHEMA&&registry.governanceModel===OWNER_CONTROLLED_MODEL&&Array.isArray(registry.entries)&&registry.entries.length<=64,'invalid owner workload registry');
  const entries=registry.entries.filter(r=>r.workflow==='.github/workflows/'+options.workflow&&r.job===options.job);need(entries.length===1,'workload must have exactly one explicit registry entry');
  need(entries[0].classification===(MEASUREMENT_WORKFLOWS.has(entries[0].workflow)?'MEASUREMENT_PROGRAMME':'ACTIVE_REGRESSION'),'workload classification differs from source-audited scheduling boundary');
  let entry=entries[0];
  if(entry.status==='PENDING'&&['blit-001.yml','copper-001.yml','fx-pipe-001.yml'].includes(options.workflow)){
    try{
      const extra=JSON.parse(await regular(root,'scripts/ci-small-workload-admissions.json',2*1024*1024));
      need(extra.schema==='qsol.vanillajs.owner-small-workload-admissions.v1'&&Array.isArray(extra.entries),'invalid small workload registry');
      const matches=extra.entries.filter(e=>e.workflow===entry.workflow&&e.job===entry.job);need(matches.length===1,'small workload entry ambiguous or absent');entry=matches[0];
      need(entry.classification==='ACTIVE_REGRESSION','small workload cannot become observational');
    }catch(error){if(error.code!=='ENOENT')throw error;}
  }
  const context={event:process.env.GITHUB_EVENT_NAME,ref:process.env.GITHUB_REF,repository:process.env.GITHUB_REPOSITORY,classification:entry.classification};
  let result=scopeDisposition(context);
  if(!result.execute&&context.repository===REPOSITORY){
    try{
      const token=process.env.GITHUB_TOKEN;need(token,'workflow token unavailable for authority/immutable metadata qualification');
      const api=path=>githubJSON(path,token);
      const actualContext=await actionContext();
      const route=targetedEvidenceRoute({workflow:entry.workflow,job:entry.job,context:actualContext});
      const scoped=route==='PR159_EXECUTION_AUTHORIZATION'?
        await targetedExecutionScope({root,workflow:entry.workflow,job:entry.job,context:actualContext}):null;
      if(hasHostedScope()&&currentStandaloneInScope(entry.workflow,entry.job)){
        const binding=await authorizeHosted({kind:'standalone',workflow:entry.workflow,job:entry.job});
        const authority=await auditAuthority(api,{model:OWNER_CONTROLLED_MODEL});
        need(authority.ok,'current owner-controlled protection qualification failed');
        result={...baseResult(),execute:true,scopeSatisfied:true,authority,binding,
          reason:'Scoped '+binding.event+' execution pending. No historical result admitted.'};
      }else if(actualContext.event==='pull_request'&&actualContext.pullRequest===163&&standaloneInScope(entry.workflow,entry.job)){
        const binding=authorizePR163({kind:'standalone',workflow:entry.workflow,job:entry.job});
        const authority=await auditAuthority(api,{model:OWNER_CONTROLLED_MODEL});
        need(authority.ok,'current owner-controlled protection qualification failed');
        result={...baseResult(),execute:true,scopeSatisfied:true,authority,binding,
          reason:'Owner-authorized PR163 execution pending. No historical result admitted.'};
      }else if(route==='PROMOTED_TARGETED_EVIDENCE'){
        const {admittedTargetedWorkload}=await import('./ci-targeted-admission.mjs');
        result=await admittedTargetedWorkload({root,workflow:entry.workflow,job:entry.job,api});
      }else if(scoped){
        const authority=await auditAuthority(api,{model:OWNER_CONTROLLED_MODEL});
        need(authority.ok,'current owner-controlled protection qualification failed');
        result={...scoped,authority};
      }else if(entry.workflow==='.github/workflows/voidward-focused.yml'&&entry.job==='acceptance'){
        const {admitVoidwardCoverage}=await import('./ci-voidward-admission.mjs');
        result=await admitVoidwardCoverage({root,api});
      }else{
        need(['CONDITIONAL_OWNER_ADMISSION','CONDITIONAL_ARCHIVAL_ADMISSION'].includes(entry.status),entry.outstanding??'No owner-pinned complete historical evidence');
        result=entry.classification==='MEASUREMENT_PROGRAMME'?await archivalMeasurementAdmission({root,entry,api}):await historicalWorkloadAdmission({root,entry,api});
      }
    }catch(error){result={...result,reason:error.message};}
  }
  result={...result,workflow:entry.workflow,job:entry.job};
  const output=resolve(root,options.out);await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify(result,null,2)+'\n');
  if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,`execute=${result.execute}\nstatus=${result.status}\ndisposition=${result.status}\nrequired=${result.required}\nscope-satisfied=${result.scopeSatisfied}\nreport=${options.out}\n`);
  const summary=`${entry.workflow}/${entry.job}: ${result.status}; ${result.cycles} new browser cycles. ${result.reason}`;
  if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
  console.log(summary);if(result.required&&!result.execute&&!result.reused)process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error('Historical workload NOT RUN: '+error.message);process.exitCode=1;});
