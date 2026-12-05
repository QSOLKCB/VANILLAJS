// SPDX-License-Identifier: Apache-2.0
// Owner-authorized conditional inference. Never creates an execution receipt.
import assert from 'node:assert/strict';
import {readFile,lstat,readdir} from 'node:fs/promises';
import {resolve,join,dirname,basename} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {hash,gitBlob,identity} from './browser-dependencies.mjs';
import {SUITES,SHARDS,CHECKS,selectedChecks} from './browser-shards.mjs';
import {OWNER_CONTROLLED_MODEL} from './browser-producer-review.mjs';
import {readBunHistoricalBridge,projectBunHistoricalRows,projectBunHistoricalText,assertHistoricalSourceDomain,BUN_BRIDGE_DOMAIN} from './bun-historical-bridge.mjs';
export const OWNER_ADMISSION_KIND='qsol.vanillajs.owner-flight-inference.v1';
export const OWNER_ADMISSION_REGISTRY='scripts/owner-evidence-admissions.json';
const sha=/^[a-f0-9]{64}$/,git=/^[a-f0-9]{40}$/;
function pathOK(path){return typeof path==='string'&&/^[a-zA-Z0-9_./-]+$/.test(path)&&!path.startsWith('/')&&!path.split('/').some(p=>!p||p==='.'||p==='..');}
const objectHash=(type,data)=>createHash('sha1').update(type+' '+data.length+'\0').update(data).digest('hex');
const segment=(source,start,end)=>{assert.equal(source.split(start).length,2,'ambiguous executor section');const tail=source.split(start)[1];assert.ok(tail.includes(end),'missing executor section end');return tail.split(end)[0];};
async function file(root,path,max=80*1024*1024){assert.ok(pathOK(path),'unsafe admission path');const name=join(root,path),stat=await lstat(name);assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=max,'nonregular/oversized admission input');return readFile(name);}
async function pinned(root,row,max){assert.ok(row&&sha.test(row.sha256),'invalid input pin');const bytes=await file(root,row.path,max);assert.equal(hash(bytes),row.sha256,'admission input changed: '+row.path);return bytes;}
async function registry(root){const raw=await file(root,OWNER_ADMISSION_REGISTRY,4*1024*1024),record=JSON.parse(raw);
  assert.equal(record.schema,'qsol.vanillajs.owner-evidence-admissions.v1');assert.equal(record.ownerDirective?.kind,'EXPLICIT_OWNER_DIRECTIVE');
  assert.equal(record.ownerDirective.id,'THIRD-DIMENSION-OWNER-CONTROLLED-2026-12-05');assert.equal(record.ownerDirective.humanReview,false);
  assert.equal(record.flight?.schema,'qsol.vanillajs.owner-flight-admission.v1');assert.equal(record.flight.status,'CONDITIONAL_OWNER_ADMISSION');
  assert.equal(record.flight.governanceModel,OWNER_CONTROLLED_MODEL);assert.equal(record.flight.retentionPolicy,'PINNED_OWNER_ADMITTED_COPY_INDEPENDENT_OF_REMOTE_RETENTION');
  return {record,sha256:hash(raw)};
}
export async function readFlightOwnerAdmission(root=resolve(import.meta.dirname,'..')){return structuredClone((await registry(root)).record.flight);}

/** Validates the intended historical domain without pretending to observe a browser today. */
export async function declaredFlightDomain(root=resolve(import.meta.dirname,'..'),environment=process.env){
  const row=await readFlightOwnerAdmission(root);
  assert.ok(!environment.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'custom Chromium changes the declared domain');
  assert.ok(!environment.TZ||environment.TZ===row.environment.timezone,'timezone override changes the declared domain');
  const currentWorkflow=(await file(root,'.github/workflows/flight-lab.yml')).toString();
  if(currentWorkflow.includes("bun-version: '1.4.5'")){
    const sourceBridge=await readBunHistoricalBridge({root,workflow:row.producer.workflow,originalEnvironment:row.environment,environment});
    return {kind:BUN_BRIDGE_DOMAIN,environment:structuredClone(row.environment),executionTarget:structuredClone(row.executionTarget),sourceBridge};
  }
  for(const path of ['.github/actions/flight-tooling/action.yml','scripts/flight-browser-preflight.mjs']){
    const pin=row.executorSources.find(p=>p.path===path);assert.ok(pin,'missing tooling declaration pin');await pinned(root,pin);
  }
  const workflow=(await file(root,'.github/workflows/flight-lab.yml')).toString();
  const worker=segment(workflow,'\n  chromium:\n','\n  verify:\n');assert.equal(hash(worker),row.workerConfigurationSHA256,'browser worker target changed');
  assert.match(worker,/runs-on: ubuntu-24\.04/);assert.match(worker,/node-version: '22'/);
  assert.deepEqual(row.executionTarget,{nodeMajor:22,playwright:'1.64.0',chromium:'156.0.8078.4',runnerOS:'ubuntu-24.04',arch:'x64',
    browserArgs:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],customExecutable:false});
  return {kind:'ORIGINAL_PINNED_RUNTIME',environment:structuredClone(row.environment),executionTarget:structuredClone(row.executionTarget)};
}

/** Independently reconstruct every original Git tree and commit object identity. */
export function verifyOwnerProducerProof(proof,producer){
  assert.equal(proof.objectFormat,'sha1');assert.equal(proof.commit,producer.sha);assert.equal(proof.tree,producer.tree);
  assert.match(producer.sha,git);assert.match(producer.tree,git);
  const commit=Buffer.from(proof.commitRaw,'base64');assert.equal(objectHash('commit',commit),producer.sha,'producer commit proof');
  assert.equal(commit.toString().split('\n')[0],'tree '+producer.tree);
  assert.ok(Array.isArray(proof.entries)&&proof.entries.length>0&&proof.entries.length<=20000,'producer tree inventory bound');
  const all=new Map(),directories=new Map([['',[]]]);
  for(const entry of proof.entries){
    assert.ok(pathOK(entry.path)&&!all.has(entry.path)&&git.test(entry.sha),'invalid producer tree entry');
    assert.ok(['blob','tree'].includes(entry.type)&&['040000','100644','100755','120000'].includes(entry.mode),'unsupported producer tree object');
    assert.equal(entry.type==='tree',entry.mode==='040000');all.set(entry.path,entry);
    if(entry.type==='tree')directories.set(entry.path,[]);
  }
  for(const entry of all.values()){const parent=dirname(entry.path)==='.'?'':dirname(entry.path);assert.ok(directories.has(parent),'missing producer parent tree');directories.get(parent).push(entry);}
  for(const [path,entries] of directories){
    entries.sort((a,b)=>Buffer.compare(Buffer.from(basename(a.path)+(a.type==='tree'?'/':'')),Buffer.from(basename(b.path)+(b.type==='tree'?'/':''))));
    const data=Buffer.concat(entries.flatMap(entry=>[Buffer.from(entry.mode.replace(/^0/,'')+' '+basename(entry.path)+'\0'),Buffer.from(entry.sha,'hex')]));
    assert.equal(objectHash('tree',data),path?all.get(path).sha:producer.tree,'producer tree proof: '+path);
  }
  return all;
}

export function qualifyFlightHistorical({record,archive,metadata,proof,currentPackage,currentSources,profiles,authority,domain,forceFull=false}){
  assert.equal(forceFull,false,'manual full-run override');assert.equal(authority?.ok,true,'current authority required');
  assert.equal(authority.governanceModel,OWNER_CONTROLLED_MODEL,'owner admission requires selected owner-controlled policy');assert.match(authority.policyDigest,sha);
  const row=record.flight,producer=row.producer;
  assert.equal(record.schema,'qsol.vanillajs.owner-evidence-admissions.v1');assert.equal(record.ownerDirective?.kind,'EXPLICIT_OWNER_DIRECTIVE');
  assert.equal(record.ownerDirective.id,'THIRD-DIMENSION-OWNER-CONTROLLED-2026-12-05');assert.equal(record.ownerDirective.humanReview,false);
  assert.equal(row.schema,'qsol.vanillajs.owner-flight-admission.v1');assert.equal(row.status,'CONDITIONAL_OWNER_ADMISSION');assert.equal(row.governanceModel,OWNER_CONTROLLED_MODEL);
  assert.equal(row.retentionPolicy,'PINNED_OWNER_ADMITTED_COPY_INDEPENDENT_OF_REMOTE_RETENTION');
  assertHistoricalSourceDomain(domain,{kind:'ORIGINAL_PINNED_RUNTIME',environment:row.environment,executionTarget:row.executionTarget});
  assert.equal(producer.repository,'QSOLKCB/VANILLAJS');assert.equal(producer.workflow,'.github/workflows/flight-lab.yml');
  const {run,artifacts,jobs,pr}=metadata;
  assert.equal(String(run.id),producer.run);assert.equal(String(run.run_attempt),producer.attempt);assert.equal(run.head_sha,producer.sha);
  assert.equal(run.head_commit?.tree_id,producer.tree);assert.equal(run.repository?.full_name,producer.repository);assert.equal(run.path,producer.workflow);
  assert.equal(run.head_branch,'main');assert.equal(run.event,'push');assert.equal(run.status,'completed');assert.equal(run.conclusion,'success');
  assert.equal(pr.number,producer.mergedPR);assert.equal(pr.merged,true);assert.equal(pr.merge_commit_sha,producer.sha);assert.equal(pr.base?.ref,'main');assert.equal(pr.base?.repo?.full_name,producer.repository);
  for(const [pin,digest] of [[row.inputArchive,archive.inputArchiveSHA256],[row.evidenceArchive,archive.evidenceArchiveSHA256]]){
    assert.equal(digest,pin.sha256,'original artifact bytes changed');const matches=artifacts.artifacts.filter(a=>a.id===pin.artifactId);assert.equal(matches.length,1);
    const artifact=matches[0];assert.equal(artifact.name,pin.name);assert.equal(artifact.digest,'sha256:'+pin.sha256);
    assert.equal(String(artifact.workflow_run?.id),producer.run);assert.equal(artifact.workflow_run?.head_sha,producer.sha);assert.equal(artifact.workflow_run?.head_branch,'main');
  }
  assert.equal(archive.inputTGZSHA256,row.inputTGZSHA256);assert.equal(archive.plan.sha256,row.planSHA256);assert.equal(archive.packageManifestSHA256,row.packageManifestSHA256);
  const ordered=rows=>[...rows].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  assert.equal(archive.packageFiles.length,row.packageFiles);assert.deepEqual(ordered(currentPackage),ordered(archive.packageFiles),'current package bytes/inventory differ');
  assert.deepEqual(archive.plan.source,{repository:producer.repository,ref:'refs/heads/main',event:'push',run:producer.run,attempt:producer.attempt,sha:producer.sha});
  assert.equal(archive.plan.workflow,producer.workflow);assert.deepEqual(archive.plan.environment,row.environment);
  const tree=verifyOwnerProducerProof(proof,producer),sources=new Map(currentSources.map(source=>[source.path,source]));
  assert.equal(currentSources.length,row.executorSources.length);assert.equal(sources.size,row.executorSources.length);assert.equal(new Set(row.executorSources.map(p=>p.path)).size,row.executorSources.length);
  for(const pin of row.executorSources){assert.equal(tree.get(pin.path)?.sha,pin.gitBlob,'executor not bound to producer tree');assert.equal(tree.get(pin.path)?.type,'blob');assert.deepEqual(sources.get(pin.path),pin,'actual browser executor/source changed');}
  const original=Buffer.from(row.executorBridge.originalSourceBase64,'base64');assert.equal(gitBlob(original),row.executorBridge.originalGitBlob);assert.equal(tree.get(row.executorBridge.source)?.sha,row.executorBridge.originalGitBlob);
  for(const section of row.executorBridge.sections)assert.equal(hash(segment(original.toString(),section.start,section.end)),section.originalSHA256,'original executor bridge mismatch');
  assert.deepEqual(Object.keys(profiles).sort(),[...SUITES].sort());assert.deepEqual(Object.keys(archive.plan.profiles).sort(),[...SUITES].sort());
  for(const suite of SUITES){assert.deepEqual(profiles[suite].issues,[],'unknown current closure');assert.deepEqual(profiles[suite].inputs.environment,row.environment);assert.equal(identity(profiles[suite].inputs),profiles[suite].fingerprint);assert.equal(archive.plan.decisions[suite].reuse,false,'original workload was not executed');}
  assert.deepEqual(archive.checks.map(c=>c.shard).sort(),[...SHARDS].sort(),'incomplete original shard inventory');
  for(const report of archive.checks){
    assert.deepEqual(report.source,archive.plan.source);assert.equal(report.inputSHA256,row.inputTGZSHA256);assert.equal(report.environment,identity(row.environment));
    assert.deepEqual(report.passed.map(p=>p.id),selectedChecks(SUITES,report.shard).map(p=>p.id),'incomplete/duplicate original checks');
    assert.ok(report.passed.every(p=>Number.isSafeInteger(p.ms)&&p.ms>=0),'invalid original check duration');
    const found=jobs.jobs.filter(job=>job.name==='Chromium / '+report.shard);assert.equal(found.length,1);assert.equal(found[0].conclusion,'success');assert.equal(String(found[0].run_id),producer.run);
  }
  for(const name of ['prepare','verify']){const found=jobs.jobs.filter(job=>job.name===name);assert.equal(found.length,1);assert.equal(found[0].conclusion,'success');}
  return {kind:OWNER_ADMISSION_KIND,status:'REUSED',reuse:true,executed:false,newCycles:0,newChecks:0,originalChecks:CHECKS.length,
    governanceModel:OWNER_CONTROLLED_MODEL,humanReview:false,ownerDirective:record.ownerDirective.id,producer:structuredClone(producer),
    authorityDigest:authority.policyDigest,domain:structuredClone(domain),artifacts:[row.inputArchive,row.evidenceArchive].map(p=>({id:p.artifactId,sha256:p.sha256})),
    fingerprints:Object.fromEntries(SUITES.map(suite=>[suite,profiles[suite].fingerprint])),
    limitations:structuredClone(row.limitations),reason:domain.sourceBridge?
      'Owner-admitted source evidence in the original Node domain; exact bounded Bun source projection and separate synthetic orchestration qualification. No historical scenario executed under Bun.':
      'Owner-admitted original execution: exact package, executor, complete checks and declared historical runtime match; no new execution.'};
}

async function packageRows(root,prefix=''){
  const rows=[];for(const entry of await readdir(join(root,'dist',prefix),{withFileTypes:true})){
    const path=prefix+entry.name;assert.ok(!entry.isSymbolicLink(),'current package symlink');
    if(entry.isDirectory())rows.push(...await packageRows(root,path+'/'));
    else if(path!=='manifest.json'){const bytes=await file(root,'dist/'+path);rows.push({path,bytes:bytes.length,sha256:hash(bytes),gitBlob:gitBlob(bytes)});}
  }return rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export async function admitFlightHistorical({root=resolve(import.meta.dirname,'..'),profiles,authority,domain,forceFull=false,api}={}){
  try{
    assert.equal(forceFull,false,'manual full-run override');const loaded=await registry(root),record=loaded.record,row=record.flight;
    const observedDomain=await declaredFlightDomain(root);assert.deepEqual(domain,observedDomain,'declared target configuration changed');
    const bunBridge=observedDomain.sourceBridge;
    const metadata={};for(const [key,pin] of Object.entries({run:row.runMetadata,artifacts:row.artifactMetadata,jobs:row.jobsMetadata,pr:row.prMetadata}))metadata[key]=JSON.parse(await pinned(root,pin));
    metadata.pr=metadata.pr.responses['pulls/'+row.producer.mergedPR];const proof=JSON.parse(await pinned(root,row.producerProof));
    await pinned(root,row.inputArchive);await pinned(root,row.evidenceArchive);
    const read=spawnSync('python3',[join(root,'scripts/read-flight-owner-archive.py'),'--input',join(root,row.inputArchive.path),'--evidence',join(root,row.evidenceArchive.path)],{encoding:'utf8',timeout:30000,maxBuffer:16*1024*1024});
    assert.equal(read.status,0,'bounded original archive inspection failed');const archive=JSON.parse(read.stdout);
    assert.equal(hash(await file(root,'dist/manifest.json')),row.packageManifestSHA256,'current package manifest differs');
    let currentSources=await Promise.all(row.executorSources.map(async pin=>{const bytes=await file(root,pin.path);return {path:pin.path,sha256:hash(bytes),gitBlob:gitBlob(bytes)};}));
    if(bunBridge)currentSources=projectBunHistoricalRows(bunBridge,currentSources);
    const wrapper=(await file(root,row.executorBridge.source)).toString();
    const bridge=bunBridge?projectBunHistoricalText(bunBridge,row.executorBridge.source,wrapper):wrapper;assert.equal(hash(bridge),row.executorBridge.admittedSourceSHA256,'current execution wrapper changed');
    for(const section of row.executorBridge.sections)assert.equal(hash(segment(bridge,section.start,section.end)),section.admittedSHA256,'current execution bridge changed');
    for(const pin of row.executorBridge.admittedDependencies)await pinned(root,pin);
    const live=[];
    if(api)for(const pin of [row.inputArchive,row.evidenceArchive]){
      let data;try{data=await api(`repos/QSOLKCB/VANILLAJS/actions/artifacts/${pin.artifactId}`);}catch{live.push({artifact:pin.artifactId,status:'UNAVAILABLE; PINNED OWNER-ADMITTED COPY'});continue;}
      assert.equal(data.id,pin.artifactId);assert.equal(data.digest,'sha256:'+pin.sha256);assert.equal(data.workflow_run?.head_sha,row.producer.sha);assert.equal(String(data.workflow_run?.id),row.producer.run);
      live.push({artifact:pin.artifactId,status:data.expired?'EXPIRED; PINNED OWNER-ADMITTED COPY':'LIVE METADATA MATCH'});
    }
    const result=qualifyFlightHistorical({record,archive,metadata,proof,currentPackage:await packageRows(root),currentSources,profiles,authority,domain});
    return {...result,admissionRecordSHA256:loaded.sha256,liveArtifactObservations:live};
  }catch(error){return {kind:OWNER_ADMISSION_KIND,status:'NOT RUN',reuse:false,executed:false,newCycles:0,reason:String(error.message).split('\n')[0]};}
}
