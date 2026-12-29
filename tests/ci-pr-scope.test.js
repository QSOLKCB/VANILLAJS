// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sourceDigest,standaloneInScope,validateScope} from '../scripts/ci-pr-scope.mjs';
import {hash} from '../scripts/browser-dependencies.mjs';
import {SHARDS} from '../scripts/browser-shards.mjs';
import {endurancePlan} from '../scripts/lab-endurance-plan.mjs';
import {producerAllowed} from '../scripts/browser-receipt-authority.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const proposal=read('scripts/ci-pr-browser-scope.json'),scope=JSON.parse(proposal);
const decision=JSON.parse(read('scripts/ci-pr-browser-authorization.json'));
const repo={full_name:scope.repository};
const head='a'.repeat(40),merge='b'.repeat(40),ref='refs/pull/'+scope.pullRequest+'/merge';
function fixture(request={kind:'standalone',...scope.jobs[0]}){
  const {workflow,job}=request;
  const headOnly=['material-001.yml','replay-transport-001.yml'].includes(workflow.split('/').at(-1));
  return {proposal,authorization:structuredClone(decision),source:decision.sourceSHA256,manifest:scope.packageManifestSHA256,
    request:structuredClone(request),checkout:headOnly?head:merge,parents:headOnly?[decision.previousHead]:[scope.base,head],
    event:{action:'synchronize',number:scope.pullRequest,before:decision.previousHead,pull_request:{
      base:{repo:{...repo},sha:scope.base,ref:'main'},head:{repo:{...repo},sha:head,ref:scope.branch}}},
    env:{GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:scope.repository,GITHUB_EVENT_NAME:'pull_request',GITHUB_REF:ref,
      GITHUB_SHA:merge,GITHUB_JOB:job,GITHUB_WORKFLOW_REF:scope.repository+'/'+workflow+'@'+ref,
      GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',RUNNER_ENVIRONMENT:'github-hosted',RUNNER_OS:'Linux',RUNNER_ARCH:'X64'}};
}

test('current PR allows only the confirmed standalone jobs, disjoint Flight shards and four full groups',()=>{
  const verify=request=>{
    const work=fixture(request);
    const pins=validateScope(work);
    for(const pin of pins)assert.equal(hash(read(pin.path)),pin.sha256,pin.path);
    assert.equal(producerAllowed({repository:work.env.GITHUB_REPOSITORY,event:work.env.GITHUB_EVENT_NAME,ref}),false);
  };
  assert.equal(new Set(scope.jobs.map(row=>row.workflow)).size,15);
  for(const {workflow,job,harness} of scope.jobs){
    assert.equal(standaloneInScope(workflow,job),true);
    assert.equal(standaloneInScope(workflow,job+'-other'),false);
    const yaml=read(workflow).toString(),gate=yaml.indexOf('id: historical-scope');
    const tools=yaml.indexOf('python3 scripts/browser-tooling.py --root "$RUNNER_TEMP/flight-browser" --verify');
    const preflight=yaml.indexOf('bun scripts/flight-browser-preflight.mjs');
    assert.ok(gate>0&&tools>gate&&preflight>tools&&(yaml.indexOf('bun '+harness)>preflight||yaml.indexOf('bun scripts/ci-pr-browser.mjs')>preflight),workflow);
    verify({kind:'standalone',workflow,job});
  }
  const {workflow,job}=scope.flight;
  verify({kind:'flight',workflow,job:'prepare'});
  for(const shard of SHARDS)verify({kind:'flight',workflow,job,shard});
  let total=0;
  for(const group of ['racing','combat','creator','visual']){
    const plan=endurancePlan(['--group='+group]);
    verify({kind:'endurance',workflow:scope.endurance.workflow,job:scope.endurance.job,plan});
    total+=plan.iterations*plan.labs.length;
  }
  assert.equal(total,8000);
});

test('current PR authority fails closed on transferred or missing inputs, stale decisions and repeat attempts',()=>{
  for(const mutate of [
    f=>delete f.authorization,f=>f.authorization.promote=true,f=>f.authorization.status='PENDING',
    f=>f.proposal=Buffer.concat([proposal,Buffer.from(' ')]),f=>f.source='1'.repeat(64),f=>f.manifest='1'.repeat(64),
    f=>f.checkout=head,f=>f.parents.reverse(),f=>f.event.before='0'.repeat(40),f=>f.event.action='reopened',
    f=>f.event.pull_request.head.repo.full_name='fork/VANILLAJS',f=>f.event.pull_request.base.ref='topic',
    f=>f.event.pull_request.base.sha=head,f=>f.event.number=159,f=>f.env.GITHUB_EVENT_NAME='push',
    f=>f.env.GITHUB_REPOSITORY='fork/VANILLAJS',f=>f.env.GITHUB_REF='refs/heads/main',
    f=>f.env.GITHUB_JOB='capsule',f=>f.env.GITHUB_WORKFLOW_REF+='x',f=>f.env.GITHUB_RUN_ATTEMPT='2',
    f=>f.env.RUNNER_ENVIRONMENT='self-hosted',f=>f.env.RUNNER_OS='Windows',f=>f.env.RUNNER_ARCH='ARM64',
    f=>f.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE='/tmp/browser',f=>f.env.BUN_OPTIONS='--preload other'
  ]){
    const f=fixture();mutate(f);assert.throws(()=>validateScope(f),assert.AssertionError,String(mutate));
  }
});

test('no implicit current PR permission for unrelated jobs, altered lab plans or unknown shards',()=>{
  for(const workflow of ['dreamline','voidward-focused','other']){
    assert.throws(()=>validateScope(fixture({kind:'standalone',workflow:'.github/workflows/'+workflow+'.yml',job:'browser'})));
  }
  const f=scope.flight,e=scope.endurance;
  assert.throws(()=>validateScope(fixture({kind:'flight',workflow:f.workflow,job:f.job,shard:'extra'})));
  const racing=endurancePlan(['--group=racing']);
  for(const plan of [{...racing,seed:1},{...racing,iterations:999},{...racing,labs:['horizon']}]){
    assert.throws(()=>validateScope(fixture({kind:'endurance',workflow:e.workflow,job:e.job,plan})));
  }
});

test('source binding includes paths, modes, objects and added files and requires one decision',()=>{
  const file='100644 blob '+'a'.repeat(40)+'\tscripts/run.mjs\0';
  const auth='100644 blob '+'b'.repeat(40)+'\tscripts/ci-pr-browser-authorization.json\0';
  const expected=sourceDigest(file+auth);
  for(const change of [file.replace('run','extra'),file.replace('100644','100755'),file.replace('aaa','aba'),file+file])
    assert.notEqual(sourceDigest(change+auth),expected);
  assert.throws(()=>sourceDigest(file));assert.throws(()=>sourceDigest(file+auth+auth));
});
