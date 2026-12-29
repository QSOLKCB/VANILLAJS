// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasHostedScope,mergeEvidence,validateScope} from '../scripts/ci-pr-scope.mjs';
import {hash} from '../scripts/browser-dependencies.mjs';
import {SHARDS} from '../scripts/browser-shards.mjs';
import {endurancePlan} from '../scripts/lab-endurance-plan.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const proposal=read('scripts/ci-pr-browser-scope.json'),scope=JSON.parse(proposal);
const decision=JSON.parse(read('scripts/ci-pr-browser-authorization.json'));
const main='refs/heads/main',sha='1'.repeat(40),head='2'.repeat(40),tree='3'.repeat(40);
const repo=()=>({full_name:scope.repository});
function fixture(request={kind:'flight',workflow:scope.flight.workflow,job:'prepare'}){
  const mergedPR={number:scope.pullRequest,state:'closed',merged:true,merged_at:'2026-12-29T04:33:42Z',
    merge_commit_sha:sha,head:{sha:head,ref:scope.branch,repo:repo()},base:{ref:'main',repo:repo()}};
  return {proposal,authorization:structuredClone(decision),source:decision.sourceSHA256,manifest:scope.packageManifestSHA256,
    mergedPR,tree,checkout:sha,parents:[scope.base,head],request,
    headCommit:{sha:head,tree:{sha:tree},parents:[{sha:decision.previousHead}]},
    env:{GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:scope.repository,GITHUB_REF:main,GITHUB_REF_PROTECTED:'true',
      GITHUB_EVENT_NAME:'push',GITHUB_SHA:sha,GITHUB_JOB:request.job,GITHUB_RUN_ATTEMPT:'1',GITHUB_RUN_ID:'202',
      GITHUB_WORKFLOW_REF:scope.repository+'/'+request.workflow+'@'+main,
      RUNNER_ENVIRONMENT:'github-hosted',RUNNER_OS:'Linux',RUNNER_ARCH:'X64'},
    event:{ref:main,repository:repo(),before:scope.base,after:sha,head_commit:{id:sha},created:false,deleted:false,forced:false}};
}

test('fresh scoped main execution verifies every worker, standalone job and Endurance group after merge or squash',()=>{
  const requests=[...scope.jobs.map(({workflow,job})=>({kind:'standalone',workflow,job})),
    {kind:'flight',workflow:scope.flight.workflow,job:'prepare'},
    ...SHARDS.map(shard=>({kind:'flight',workflow:scope.flight.workflow,job:scope.flight.job,shard})),
    ...Object.keys(scope.endurance.groups).map(group=>({kind:'endurance',workflow:scope.endurance.workflow,
      job:scope.endurance.job,plan:endurancePlan(['--group='+group])}))];
  for(const request of requests){
    const f=fixture(request);
    assert.ok(hasHostedScope(f.env));
    const pins=validateScope(f);
    f.parents=[scope.base];
    assert.deepEqual(validateScope(f),pins);
    for(const pin of pins)assert.equal(hash(read(pin.path)),pin.sha256,pin.path);
  }
});

test('a main push needs live merged PR and head commit records, while PR validation makes no metadata request',async()=>{
  const f=fixture(),paths=[];
  const api=async path=>{paths.push(path);return path.includes('/pulls/')?f.mergedPR:f.headCommit;};
  const proof=await mergeEvidence(f.env,decision,api);
  assert.deepEqual(paths,['repos/'+scope.repository+'/pulls/'+scope.pullRequest,'repos/'+scope.repository+'/git/commits/'+head]);
  assert.deepEqual(proof,{mergedPR:f.mergedPR,headCommit:f.headCommit});
  await assert.rejects(mergeEvidence(f.env,decision,async()=>{throw Error('unavailable');}),/unavailable/);
  await assert.rejects(mergeEvidence(f.env,decision,async()=>({...f.mergedPR,merged:false})),/unverified main push/);
  assert.deepEqual(await mergeEvidence({...f.env,GITHUB_EVENT_NAME:'pull_request'},decision,assert.fail),{});
});

test('the scoped PR opening is bound to its base, branch, number and checkout',()=>{
  const f=fixture(),ref='refs/pull/'+scope.pullRequest+'/merge';
  f.env.GITHUB_EVENT_NAME='pull_request';f.env.GITHUB_REF=ref;
  f.env.GITHUB_WORKFLOW_REF=scope.repository+'/'+scope.flight.workflow+'@'+ref;
  f.authorization.previousHead=scope.base;
  f.event={action:'opened',number:scope.pullRequest,pull_request:{head:f.mergedPR.head,base:{...f.mergedPR.base,sha:scope.base}}};
  assert.ok(hasHostedScope(f.env));validateScope(f);
  f.authorization.previousHead=head;
  assert.throws(()=>validateScope(f),/initial scope/);
});

test('reject unrelated pushes, stale or altered trees, wrong parentage, repeat attempts and enlarged scopes',()=>{
  for(const mutate of [
    f=>delete f.mergedPR,f=>f.mergedPR.merged=false,f=>f.mergedPR.number++,f=>f.mergedPR.merge_commit_sha=head,
    f=>f.mergedPR.head.ref='unrelated',f=>f.mergedPR.head.repo.full_name='other/VANILLAJS',f=>f.mergedPR.base.ref='topic',
    f=>f.headCommit.sha=sha,f=>f.headCommit.parents=[],f=>f.headCommit.tree.sha=head,
    f=>f.env.GITHUB_REF_PROTECTED='false',f=>f.env.GITHUB_REF='refs/heads/topic',f=>f.env.GITHUB_EVENT_NAME='schedule',
    f=>f.event.repository.full_name='fork/VANILLAJS',f=>f.event.ref='refs/heads/topic',f=>f.event.forced=true,
    f=>f.event.created=true,f=>f.event.deleted=true,f=>f.event.before=head,f=>f.event.after=head,f=>f.event.head_commit.id=head,
    f=>f.parents=[],f=>f.parents.reverse(),f=>f.parents.push(tree),f=>f.checkout=head,
    f=>f.source='a'.repeat(64),f=>f.manifest='b'.repeat(64),f=>f.env.GITHUB_RUN_ATTEMPT='2',
    f=>f.env.RUNNER_ENVIRONMENT='self-hosted',f=>f.env.GITHUB_JOB='deploy',f=>f.env.GITHUB_WORKFLOW_REF+='x',
    f=>delete f.authorization.postMerge,f=>f.authorization.promote=true,
    f=>{const changed=JSON.parse(proposal);changed.endurance.iterationsPerLab++;
      f.proposal=JSON.stringify(changed);f.authorization.proposalSHA256=hash(f.proposal);}
  ]){
    const f=fixture();mutate(f);assert.throws(()=>validateScope(f),assert.AssertionError,String(mutate));
  }
});

test('hosted event routing keeps the exact preflight, authority and worker checks connected',()=>{
  for(const {workflow} of scope.jobs){
    const yaml=read(workflow);
    assert.doesNotMatch(yaml,/refs\/pull\/16[45]\/merge/);
    if(workflow.endsWith('/racing-lab.yml'))assert.match(yaml,/bun scripts\/ci-pr-browser.mjs racing-lab.yml/);
    else assert.ok(yaml.includes('if [[ "$GITHUB_EVENT_NAME" == pull_request || "$GITHUB_EVENT_NAME" == push ]]; then\n            bun scripts/ci-pr-scope.mjs browser'),workflow);
  }
  const flight=read(scope.flight.workflow),worker=flight.split('\n  chromium:\n')[1].split('\n  verify:\n')[0];
  const parts=worker.split("github.event_name == 'push' && github.ref == 'refs/heads/main'");
  assert.equal(parts.length,3);
  assert.ok(parts[1].indexOf('bun scripts/ci-pr-scope.mjs flight "$SHARD"')>=0);
  assert.ok(parts[1].indexOf('uses: ./.github/actions/flight-tooling')>parts[1].indexOf('bun scripts/ci-pr-scope.mjs flight'));
  assert.ok(parts[2].includes('bun scripts/ci-pr-scope.mjs browser'));
  for(const yaml of [flight,read(scope.endurance.workflow)]){
    const step=yaml.split('id: explicit-execution-scope')[1].split('\n      - ')[0];
    assert.ok(step.includes("github.event_name == 'push' && github.token"));
    assert.ok(step.includes('scope=scripts/ci-pr-scope.mjs'));
  }
});
