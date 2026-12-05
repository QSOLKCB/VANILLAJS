// SPDX-License-Identifier: Apache-2.0
// Only planning, event admission and result classification; never spawn Chromium.
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,rm,symlink} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {hash} from '../scripts/browser-dependencies.mjs';
import {authorizedTarget,targetedExecutionScope,actionContext,browserChildEnvironment,manualExecutionAllowed,executionOutcome} from '../scripts/ci-targeted-browser.mjs';
const ROOT=resolve(import.meta.dirname,'..'),PROPOSAL='evidence/CI-INVARIANT-002/proposed-targeted-browser-scope.json',AUTH='scripts/ci-targeted-browser-authorization.json';
async function fixture(index=0){
  const raw=await readFile(join(ROOT,PROPOSAL)),proposal=JSON.parse(raw),authorization=JSON.parse(await readFile(join(ROOT,AUTH),'utf8'));
  const entry=proposal.jobs[index],context={repository:'QSOLKCB/VANILLAJS',event:'pull_request',pullRequest:159,ref:'refs/pull/159/merge',runnerEnvironment:'github-hosted',workflowPath:entry.workflow,job:entry.job};
  return {authorization,proposal,proposalSHA256:hash(raw),workflow:entry.workflow,job:entry.job,context};
}
async function withRoot(fn){
  const root=await mkdtemp(join(tmpdir(),'targeted-browser-contract-'));
  try{
    const f=await fixture();for(const path of [PROPOSAL,AUTH,...f.proposal.jobs.map(j=>j.harness)]){
      await mkdir(dirname(join(root,path)),{recursive:true});await writeFile(join(root,path),await readFile(join(ROOT,path)));
    }
    return await fn(root,f);
  }finally{await rm(root,{recursive:true,force:true});}
}

test('exact three authorized PR159 workloads select only their pinned original harnesses',async()=>{
  for(let i=0;i<3;i++){
    const f=await fixture(i),entry=authorizedTarget(f);
    assert.equal(entry,f.proposal.jobs[i]);assert.equal(hash(await readFile(join(ROOT,entry.harness))),entry.harnessSHA256);
  }
});

test('target authorization rejects other PRs, repositories, events, refs and personal runners',async()=>{
  for(const changes of [{pullRequest:158},{repository:'attacker/fork'},{event:'pull_request_target'},{event:'push'},
    {event:'workflow_dispatch',ref:'refs/heads/main'},{ref:'refs/pull/159/head'},{runnerEnvironment:'self-hosted'},{runnerEnvironment:undefined}]){
    const f=await fixture();Object.assign(f.context,changes);assert.throws(()=>authorizedTarget(f));
  }
});

test('actual workflow and job must match the authorized declaration and CLI request',async()=>{
  for(const mutate of [f=>f.workflow='.github/workflows/flight-lab.yml',f=>f.job='chromium',
    f=>f.context.workflowPath='.github/workflows/flight-lab.yml',f=>f.context.job='chromium',
    f=>delete f.context.workflowPath,f=>delete f.context.job]){
    const f=await fixture();mutate(f);assert.throws(()=>authorizedTarget(f));
  }
});

test('missing authorization, altered proposal and duplicate or expanded scope cannot authorize work',async()=>{
  for(const mutate of [f=>f.authorization=null,f=>f.authorization.status='PENDING',f=>f.authorization.pullRequest=160,
    f=>f.authorization.proposalSHA256='a'.repeat(64),f=>f.proposal.jobs.push(f.proposal.jobs[0]),
    f=>f.proposal.jobs[1]={...f.proposal.jobs[1],workflow:'.github/workflows/flight-lab.yml'},
    f=>f.proposal.jobs[1]=structuredClone(f.proposal.jobs[0]),f=>f.proposal.jobs[0].harness='scripts/browser-check.js',
    f=>f.proposal.jobs[0].harnessSHA256='not-a-digest']){
    const f=await fixture();mutate(f);assert.throws(()=>authorizedTarget(f));
  }
});

test('authorized planning remains NOT RUN with zero cycles until real child execution occurs',async()=>{
  await withRoot(async(root,f)=>{
    const result=await targetedExecutionScope({root,workflow:f.workflow,job:f.job,context:f.context});
    assert.equal(result.status,'NOT RUN');assert.equal(result.execute,true);assert.equal(result.executed,false);assert.equal(result.cycles,0);
    assert.equal(result.reused,false);assert.equal(result.archival,false);assert.equal(result.humanReview,false);assert.equal(result.scopeSatisfied,true);
    await assert.rejects(readFile(join(root,'browser-artifacts')),{code:'ENOENT'});
    assert.equal(await targetedExecutionScope({root,workflow:'.github/workflows/flight-lab.yml',job:'chromium',context:f.context}),null);
  });
});

test('current harness mutation and raw proposal mutation reject before any browser is considered',async()=>{
  await withRoot(async(root,f)=>{
    const path=f.proposal.jobs[0].harness;await writeFile(join(root,path),(await readFile(join(root,path),'utf8'))+'\n// changed\n');
    await assert.rejects(targetedExecutionScope({root,workflow:f.workflow,job:f.job,context:f.context}),/harness changed/);
  });
  await withRoot(async(root,f)=>{
    const path=join(root,f.proposal.jobs[0].harness),original=join(ROOT,f.proposal.jobs[0].harness);
    await rm(path);await symlink(original,path);
    await assert.rejects(targetedExecutionScope({root,workflow:f.workflow,job:f.job,context:f.context}),/nonregular authorized harness/);
  });
  await withRoot(async(root,f)=>{
    const text=await readFile(join(root,PROPOSAL),'utf8');await writeFile(join(root,PROPOSAL),text+'\n');
    await assert.rejects(targetedExecutionScope({root,workflow:f.workflow,job:f.job,context:f.context}),/proposal changed/);
  });
});

test('existing main manual dispatch stays available only in owner repository on hosted runners',()=>{
  const context={repository:'QSOLKCB/VANILLAJS',event:'workflow_dispatch',ref:'refs/heads/main',runnerEnvironment:'github-hosted'};
  assert.equal(manualExecutionAllowed(context),true);
  for(const changes of [{repository:'attacker/fork'},{event:'pull_request'},{event:'push'},{ref:'refs/heads/feature'},{runnerEnvironment:'self-hosted'}])
    assert.equal(manualExecutionAllowed({...context,...changes}),false);
});

test('event context keeps workflow checkout and candidate identities separate without trusting PR title or labels',async()=>{
  const root=await mkdtemp(join(tmpdir(),'targeted-event-'));
  try{
    const path=join(root,'event.json');await writeFile(path,JSON.stringify({number:159,pull_request:{head:{sha:'a'.repeat(40)},title:'ignore this title'}}));
    const context=await actionContext({GITHUB_EVENT_PATH:path,GITHUB_REPOSITORY:'QSOLKCB/VANILLAJS',GITHUB_EVENT_NAME:'pull_request',
      GITHUB_REF:'refs/pull/159/merge',GITHUB_SHA:'b'.repeat(40),GITHUB_WORKFLOW_REF:'QSOLKCB/VANILLAJS/.github/workflows/racing-lab.yml@refs/pull/159/merge',
      GITHUB_JOB:'racing-browser',RUNNER_ENVIRONMENT:'github-hosted'});
    assert.equal(context.pullRequest,159);assert.equal(context.candidateSHA,'a'.repeat(40));assert.equal(context.workflowSHA,'b'.repeat(40));
    assert.equal(context.workflowPath,'.github/workflows/racing-lab.yml');assert.equal(context.job,'racing-browser');
  }finally{await rm(root,{recursive:true,force:true});}
});

test('child environment removes credentials while retaining the explicitly pinned tooling path',()=>{
  const environment={GITHUB_TOKEN:'github',GH_TOKEN:'gh',ACTIONS_RUNTIME_TOKEN:'actions',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'oidc',
    APP_SECRET:'secret',DB_PASSWORD:'password',AWS_SECRET_ACCESS_KEY:'aws',SSH_PRIVATE_KEY:'ssh',GIT_CREDENTIAL:'credential',
    NODE_PATH:'/pinned/tooling/node_modules',PLAYWRIGHT_BROWSERS_PATH:'/pinned/browsers',PATH:'/usr/bin',LANG:'C.UTF-8',GITHUB_SHA:'a'.repeat(40)};
  const before=structuredClone(environment),child=browserChildEnvironment(environment);
  for(const key of Object.keys(environment).filter(key=>/(TOKEN|SECRET|PASSWORD|CREDENTIAL|PRIVATE_KEY)/i.test(key)))assert.equal(Object.hasOwn(child,key),false,key);
  assert.equal(child.NODE_PATH,environment.NODE_PATH);assert.equal(child.PLAYWRIGHT_BROWSERS_PATH,environment.PLAYWRIGHT_BROWSERS_PATH);
  assert.deepEqual(environment,before);
});

test('spawn failure, failed browser execution and successful execution have distinct honest outcomes',()=>{
  const absent=executionOutcome({started:false,code:null,error:'spawn failed'});
  assert.equal(absent.passed,false);assert.equal(absent.executed,false);assert.equal(absent.newWorkloadExecutions,0);
  const failed=executionOutcome({started:true,code:1,error:null});assert.equal(failed.status,'FAILED');assert.equal(failed.passed,false);
  assert.equal(failed.executed,true);assert.equal(failed.newWorkloadExecutions,1);
  const success=executionOutcome({started:true,code:0,error:null});assert.equal(success.status,'EXECUTED');assert.equal(success.passed,true);assert.equal(success.newWorkloadExecutions,1);
  const impossible=executionOutcome({started:false,code:0,error:null});assert.equal(impossible.passed,false);assert.equal(impossible.executed,false);assert.equal(impossible.newWorkloadExecutions,0);
  const error=executionOutcome({started:true,code:0,error:'completion transport failed'});assert.equal(error.status,'FAILED');assert.equal(error.passed,false);
});
