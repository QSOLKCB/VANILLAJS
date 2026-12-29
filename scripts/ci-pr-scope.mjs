// SPDX-License-Identifier: Apache-2.0
// A task-specific current PR execution binding. No historical evidence is admitted.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,lstatSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {hash} from './browser-dependencies.mjs';
import {assertQualifiedBun} from './js-runtime.mjs';
import {assertLiveBrowserEnvironment} from './flight-browser-preflight.mjs';
import {endurancePlan} from './lab-endurance-plan.mjs';
import {CHECKS,SHARDS} from './browser-shards.mjs';

const ROOT=resolve(import.meta.dirname,'..'),REPO='QSOLKCB/VANILLAJS';
const PROPOSAL='scripts/ci-pr-browser-scope.json';
const DECISION='scripts/ci-pr-browser-authorization.json';
const AUTHORIZATION_BASIS='Owner task: sort out the CI issues on PRs #164 and #165';
const headCheckouts=['.github/workflows/material-001.yml','.github/workflows/replay-transport-001.yml'];
const git=(...args)=>execFileSync('git',args,{cwd:ROOT,encoding:'utf8',timeout:15000,maxBuffer:4*1024*1024});
const read=path=>{
  const file=join(ROOT,path),stat=lstatSync(file);
  assert.ok(stat.isFile()&&stat.size<=2**21,'invalid scope input '+path);
  return readFileSync(file);
};

// This is a routing hint only. authorizePR performs the full fail-closed check.
export function hasPRScope(env=process.env){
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

export function validateScope({env,event,authorization,proposal,checkout,parents,source,manifest,request}){
  assert.equal(hash(proposal),authorization?.proposalSHA256,'unapproved proposal');
  const proposalHash=hash(proposal);
  assert.match(source??'',/^[a-f0-9]{64}$/,'invalid source binding');
  const scope=JSON.parse(proposal),pr=event.pull_request;
  assert.ok([164,165].includes(scope.pullRequest),'PR outside assigned CI task');
  assert.equal(scope.repository,REPO);assert.equal(scope.status,'TASK_SCOPED');
  assert.equal(scope.schema,'qsol.vanillajs.pr-browser-scope.v1');
  const ref='refs/pull/'+scope.pullRequest+'/merge';
  assert.match(authorization.previousHead??'',/^[a-f0-9]{40}$/);
  assert.deepEqual(authorization,{
    schema:'qsol.vanillajs.pr-browser-execution.v1',status:'TASK_AUTHORIZED',basis:AUTHORIZATION_BASIS,
    repository:REPO,pullRequest:scope.pullRequest,proposalSHA256:proposalHash,sourceSHA256:source,
    previousHead:authorization.previousHead,runAttempt:1,promote:false
  },'missing or changed current PR authorization or source');
  assert.equal(env.GITHUB_ACTIONS,'true');assert.equal(env.GITHUB_REPOSITORY,REPO);
  assert.equal(env.GITHUB_EVENT_NAME,'pull_request');assert.equal(env.GITHUB_REF,ref);
  assert.equal(event.action,'synchronize');assert.equal(event.number,scope.pullRequest);
  assert.equal(event.before,authorization.previousHead);assert.equal(pr.head.repo.full_name,REPO);
  assert.equal(pr.base.repo.full_name,REPO);assert.equal(pr.base.ref,'main');assert.equal(pr.base.sha,scope.base);
  assert.equal(pr.head.ref,scope.branch);
  assert.match(pr.head.sha,/^[0-9a-f]{40}$/);assert.match(env.GITHUB_SHA??'',/^[0-9a-f]{40}$/);
  assert.equal(env.GITHUB_RUN_ATTEMPT,'1','new attempts require separate authorization');
  assert.match(env.GITHUB_RUN_ID??'',/^[1-9]\d*$/);
  assert.equal(env.RUNNER_ENVIRONMENT,'github-hosted');assert.equal(env.RUNNER_OS,'Linux');assert.equal(env.RUNNER_ARCH,'X64');
  for(const key of ['NODE_OPTIONS','BUN_OPTIONS','PLAYWRIGHT_CHROMIUM_EXECUTABLE','PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'])
    assert.ok(!env[key],'unexpected runtime override '+key);
  assert.equal(manifest,scope.packageManifestSHA256,'unapproved package');
  const {kind,workflow,job}=request;
  assert.equal(env.GITHUB_WORKFLOW_REF,REPO+'/'+workflow+'@'+ref);
  assert.equal(env.GITHUB_JOB,job);
  if(headCheckouts.includes(workflow)){
    assert.equal(checkout,pr.head.sha);assert.deepEqual(parents,[authorization.previousHead]);
  }else{
    assert.equal(checkout,env.GITHUB_SHA);assert.deepEqual(parents,[scope.base,pr.head.sha]);
  }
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

export function authorizePR(request){
  const env=process.env;
  assertQualifiedBun();
  const os=readFileSync('/etc/os-release','utf8');
  assert.match(os,/^ID=ubuntu$/m);assert.match(os,/^VERSION_ID="24\.04"$/m);
  const event=JSON.parse(readFileSync(env.GITHUB_EVENT_PATH));
  const checkout=git('rev-parse','HEAD').trim(),tree=git('rev-parse','HEAD^{tree}').trim();
  const parents=git('cat-file','-p','HEAD').split('\n\n')[0].split('\n').filter(s=>s.startsWith('parent ')).map(s=>s.slice(7));
  const source=sourceDigest(git('ls-tree','-rz','HEAD')),manifest=hash(read('dist/manifest.json'));
  const pins=validateScope({request,env,event,checkout,parents,source,manifest,
    authorization:JSON.parse(read(DECISION)),proposal:read(PROPOSAL)});
  git('diff','--exit-code','--quiet','HEAD','--');
  const unknown=git('ls-files','--others','--','scripts','modules','api','demos','tests','offline','.github')
    .split('\n').filter(p=>p&&!p.includes('/__pycache__/'));
  assert.deepEqual(unknown,[],'untracked browser execution input');
  for(const pin of pins)assert.equal(hash(read(pin.path)),pin.sha256,'changed current PR input '+pin.path);
  const binding={pullRequest:event.number,basis:AUTHORIZATION_BASIS,proposalSHA256:hash(read(PROPOSAL)),sourceSHA256:source,manifest,checkout,tree,
    candidate:event.pull_request.head.sha,run:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT,request};
  console.log('Current PR task scope verified. Browser execution pending.',JSON.stringify(binding));
  return binding;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [mode,group,...extra]=process.argv.slice(2);
    assert.equal(extra.length,0);
    if(mode==='endurance')authorizePR({kind:mode,workflow:'.github/workflows/lab-endurance.yml',job:'headless-endurance',
      plan:endurancePlan(['--group='+group])});
    else if(mode==='flight')authorizePR({kind:mode,workflow:'.github/workflows/flight-lab.yml',job:group?'chromium':'prepare',shard:group});
    else {assert.equal(mode,'browser');assert.equal(group,undefined);verifyPRBrowser();}
  }catch(error){
    console.error('Browser NOT RUN (0 workload cycles). Explicit current PR scope rejected.',error.message);
    process.exitCode=1;
  }
}
