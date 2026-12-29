// SPDX-License-Identifier: Apache-2.0
// Fresh executions only. PR and protected-main events have distinct proofs.
// A push never inherits PR results or authorizes a historical replay.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,lstatSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {hash,identity} from './browser-dependencies.mjs';
import {githubJSON} from './browser-receipt-authority.mjs';
import {qualifyOwnerControlledProducer} from './browser-producer-review.mjs';
import {assertQualifiedBun} from './js-runtime.mjs';
import {assertLiveBrowserEnvironment} from './flight-browser-preflight.mjs';
import {endurancePlan} from './lab-endurance-plan.mjs';
import {CHECKS,SHARDS} from './browser-shards.mjs';

const ROOT=resolve(import.meta.dirname,'..'),REPO='QSOLKCB/VANILLAJS';
const PROPOSAL='scripts/ci-pr-browser-scope.json';
const DECISION='scripts/ci-pr-browser-authorization.json';
const AUTHORIZATION_BASIS='AGENTS.md routine PR verification and scoped post-merge CI';
const MAIN='refs/heads/main';
// Rebinding the candidate cannot silently expand the approved job or tool inventory.
const INVENTORY='a76fab846a1e1aac0c9a2e3437d147778d9266b18296cc7ef523a25d4a477e2c';
const headCheckouts=['.github/workflows/material-001.yml','.github/workflows/replay-transport-001.yml'];
const git=(...args)=>execFileSync('git',args,{cwd:ROOT,encoding:'utf8',timeout:15000,maxBuffer:4*1024*1024});
const read=path=>{
  const file=join(ROOT,path),stat=lstatSync(file);
  assert.ok(stat.isFile()&&stat.size<=2**21,'invalid scope input '+path);
  return readFileSync(file);
};

// Routing only. Authorization below also verifies source, job and event provenance.
export function hasHostedScope(env=process.env){
  if(env.GITHUB_EVENT_NAME==='push')return env.GITHUB_REF===MAIN;
  const decision=JSON.parse(read(DECISION));
  return env.GITHUB_EVENT_NAME==='pull_request'&&env.GITHUB_REF==='refs/pull/'+decision.pullRequest+'/merge';
}

export function standaloneInScope(workflow,job){
  const bytes=read(PROPOSAL);
  return JSON.parse(bytes).jobs.some(row=>row.workflow===workflow&&row.job===job);
}

// Git modes, object IDs and paths cover every tracked file except the decision
// containing this digest. The decision itself has a closed field inventory.
export function sourceDigest(listing){
  const rows=listing.split('\0'),kept=rows.filter(line=>!line.endsWith('\t'+DECISION));
  assert.equal(kept.length,rows.length-1,'missing or duplicate owner decision');
  return hash(kept.join('\0'));
}

function validatePR({env,event,authorization,checkout,parents,request},scope){
  const pr=event.pull_request;
  assert.equal(env.GITHUB_EVENT_NAME,'pull_request');
  assert.equal(env.GITHUB_REF,'refs/pull/'+scope.pullRequest+'/merge');
  assert.equal(event.number,scope.pullRequest);
  if(event.action==='opened'){
    assert.equal(authorization.previousHead,scope.base,'initial scope must start at the base');
  }else{
    assert.equal(event.action,'synchronize');
    assert.equal(event.before,authorization.previousHead);
  }
  assert.equal(pr.head.repo.full_name,REPO);assert.equal(pr.base.repo.full_name,REPO);
  assert.equal(pr.base.ref,'main');assert.equal(pr.base.sha,scope.base);
  assert.equal(pr.head.ref,scope.branch);assert.match(pr.head.sha,/^[0-9a-f]{40}$/);
  if(headCheckouts.includes(request.workflow)){
    assert.equal(checkout,pr.head.sha);assert.deepEqual(parents,[authorization.previousHead]);
  }else{
    assert.equal(checkout,env.GITHUB_SHA);assert.deepEqual(parents,[scope.base,pr.head.sha]);
  }
}

// A GitHub merge or squash must install exactly the scoped head tree. Read the
// head from GitHub because shallow checkouts need not contain its commit object.
function validateMerge({env,event,authorization,checkout,parents,tree,mergedPR:pr,headCommit},scope){
  assert.equal(env.GITHUB_REF,MAIN);assert.equal(env.GITHUB_REF_PROTECTED,'true');
  assert.equal(event.ref,MAIN);assert.equal(event.repository.full_name,REPO);
  assert.equal(event.before,scope.base);assert.equal(event.after,env.GITHUB_SHA);
  assert.equal(event.head_commit.id,checkout);assert.equal(checkout,env.GITHUB_SHA);
  assert.equal(event.forced,false);assert.equal(event.deleted,false);assert.equal(event.created,false);
  assert.ok(qualifyOwnerControlledProducer({pr,run:{head_sha:checkout}}).ok,'exact merged PR required');
  assert.equal(pr.number,scope.pullRequest);assert.equal(pr.head.repo.full_name,REPO);
  assert.equal(pr.head.ref,scope.branch);assert.equal(headCommit.sha,pr.head.sha);
  assert.match(tree,/^[0-9a-f]{40}$/);assert.equal(headCommit.tree.sha,tree,'merged tree differs from scoped PR');
  assert.deepEqual(headCommit.parents.map(p=>p.sha),[authorization.previousHead],'unexpected PR head parent');
  assert.deepEqual(parents,parents.length===1?[scope.base]:[scope.base,pr.head.sha],'unexpected main parents');
}

export function validateScope(input){
  const {env,authorization,proposal,source,manifest,request}=input;
  const proposalHash=hash(proposal);
  assert.equal(proposalHash,authorization?.proposalSHA256,'unapproved proposal');
  assert.match(source??'',/^[a-f0-9]{64}$/,'invalid source binding');
  const scope=JSON.parse(proposal);
  assert.ok(Number.isSafeInteger(scope.pullRequest)&&scope.pullRequest>165,'legacy PR outside standing policy');
  assert.match(scope.base,/^[a-f0-9]{40}$/);assert.ok(scope.branch&&scope.branch!=='main');
  assert.equal(scope.repository,REPO);assert.equal(scope.status,'TASK_SCOPED');
  assert.equal(scope.schema,'qsol.vanillajs.pr-browser-scope.v1');
  assert.equal(identity([scope.tooling,scope.jobs,scope.flight,scope.endurance]),INVENTORY,'workload or tooling changed');
  assert.match(authorization.previousHead??'',/^[a-f0-9]{40}$/);
  assert.deepEqual(authorization,{
    schema:'qsol.vanillajs.pr-browser-execution.v1',status:'TASK_AUTHORIZED',basis:AUTHORIZATION_BASIS,
    repository:REPO,pullRequest:scope.pullRequest,proposalSHA256:proposalHash,sourceSHA256:source,
    previousHead:authorization.previousHead,runAttempt:1,postMerge:'EXACT_MERGED_TREE',promote:false
  },'missing or changed task authorization or source');
  assert.equal(env.GITHUB_ACTIONS,'true');assert.equal(env.GITHUB_REPOSITORY,REPO);
  assert.match(env.GITHUB_SHA??'',/^[0-9a-f]{40}$/);
  assert.equal(env.GITHUB_RUN_ATTEMPT,'1','new attempts require separate authorization');
  assert.match(env.GITHUB_RUN_ID??'',/^[1-9]\d*$/);
  assert.equal(env.RUNNER_ENVIRONMENT,'github-hosted');assert.equal(env.RUNNER_OS,'Linux');assert.equal(env.RUNNER_ARCH,'X64');
  for(const key of ['NODE_OPTIONS','BUN_OPTIONS','PLAYWRIGHT_CHROMIUM_EXECUTABLE','PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'])
    assert.ok(!env[key],'unexpected runtime override '+key);
  assert.equal(manifest,scope.packageManifestSHA256,'unapproved package');
  const {kind,workflow,job}=request;
  assert.equal(env.GITHUB_WORKFLOW_REF,REPO+'/'+workflow+'@'+env.GITHUB_REF);
  assert.equal(env.GITHUB_JOB,job);
  if(env.GITHUB_EVENT_NAME==='push')validateMerge(input,scope);
  else validatePR(input,scope);
  let pins=[...scope.tooling];
  if(kind==='standalone'){
    const entries=scope.jobs.filter(row=>row.workflow===workflow&&row.job===job);
    assert.equal(entries.length,1,'standalone job outside current PR authorization');
    pins.push({path:entries[0].harness,sha256:entries[0].harnessSHA256});
  }else if(kind==='endurance'){
    const e=scope.endurance;
    assert.equal(workflow,e.workflow);assert.equal(job,e.job);
    const {group}=request.plan;
    assert.ok(Object.hasOwn(e.groups,group),'group outside current PR authorization');
    assert.deepEqual(request.plan,{group,labs:e.groups[group],iterations:e.iterationsPerLab,seed:e.seed});
    pins.push(e.inventory,e.harness);
  }else{
    assert.equal(kind,'flight');assert.equal(workflow,scope.flight.workflow);
    assert.equal(CHECKS.length,scope.flight.checks);
    if(job===scope.flight.job)assert.ok(SHARDS.includes(request.shard),'unknown Flight shard');
    else assert.equal(job,'prepare');
    pins.push(scope.flight.inventory,scope.flight.dispatcher);
  }
  return pins;
}

export function verifyPRBrowser(){
  const observation=assertLiveBrowserEnvironment(JSON.parse(readFileSync(join(process.env.RUNNER_TEMP,'flight-browser-environment.json'))));
  assert.equal(observation.chromium,'156.0.8078.4');
  assert.equal(observation.browserManifestSHA256,'2cfd419f71ac6475d81e1301fa86c34cf2a2a6bae2a0da4b5a2b18310216b6bf');
  return observation;
}

export async function mergeEvidence(env,decision,api){
  if(env.GITHUB_EVENT_NAME!=='push')return {};
  assert.equal(env.GITHUB_REPOSITORY,REPO);assert.equal(env.GITHUB_REF,MAIN);
  assert.ok(Number.isSafeInteger(decision.pullRequest)&&decision.pullRequest>165);
  const mergedPR=await api('repos/'+REPO+'/pulls/'+decision.pullRequest);
  assert.ok(qualifyOwnerControlledProducer({pr:mergedPR,run:{head_sha:env.GITHUB_SHA}}).ok,'unverified main push');
  const headCommit=await api('repos/'+REPO+'/git/commits/'+mergedPR.head.sha);
  return {mergedPR,headCommit};
}

export async function authorizeHosted(request){
  const env=process.env;
  assertQualifiedBun();
  const os=readFileSync('/etc/os-release','utf8');
  assert.match(os,/^ID=ubuntu$/m);assert.match(os,/^VERSION_ID="24\.04"$/m);
  const event=JSON.parse(readFileSync(env.GITHUB_EVENT_PATH));
  const checkout=git('rev-parse','HEAD').trim(),tree=git('rev-parse','HEAD^{tree}').trim();
  const parents=git('cat-file','-p','HEAD').split('\n\n')[0].split('\n').filter(s=>s.startsWith('parent ')).map(s=>s.slice(7));
  const source=sourceDigest(git('ls-tree','-rz','HEAD')),manifest=hash(read('dist/manifest.json'));
  const authorization=JSON.parse(read(DECISION)),proposal=read(PROPOSAL);
  const evidence=await mergeEvidence(env,authorization,path=>{
    assert.ok(env.GITHUB_TOKEN,'read-only token required to verify the merged PR');
    return githubJSON(path,env.GITHUB_TOKEN);
  });
  const pins=validateScope({request,env,event,checkout,parents,source,manifest,tree,authorization,proposal,...evidence});
  git('diff','--exit-code','--quiet','HEAD','--');
  const unknown=git('ls-files','--others','--','scripts','modules','api','demos','tests','offline','.github')
    .split('\n').filter(p=>p&&!p.includes('/__pycache__/'));
  assert.deepEqual(unknown,[],'untracked browser execution input');
  for(const pin of pins)assert.equal(hash(read(pin.path)),pin.sha256,'changed current PR input '+pin.path);
  const binding={event:env.GITHUB_EVENT_NAME,pullRequest:authorization.pullRequest,basis:AUTHORIZATION_BASIS,proposalSHA256:hash(proposal),sourceSHA256:source,manifest,checkout,tree,
    candidate:(evidence.mergedPR??event.pull_request).head.sha,run:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT,request};
  console.log('Hosted task scope verified. Browser execution pending.',JSON.stringify(binding));
  return binding;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [mode,group,...extra]=process.argv.slice(2);
    assert.equal(extra.length,0);
    if(mode==='endurance')await authorizeHosted({kind:mode,workflow:'.github/workflows/lab-endurance.yml',job:'headless-endurance',
      plan:endurancePlan(['--group='+group])});
    else if(mode==='flight')await authorizeHosted({kind:mode,workflow:'.github/workflows/flight-lab.yml',job:group?'chromium':'prepare',shard:group});
    else {assert.equal(mode,'browser');assert.equal(group,undefined);verifyPRBrowser();}
  }catch(error){
    console.error('Browser NOT RUN (0 workload cycles). Explicit hosted scope rejected.',error.message);
    process.exitCode=1;
  }
}
