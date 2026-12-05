// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {probeAuthority,reviewedRuleset,REPOSITORY,RULESET,WORKFLOWS,ghReadOnly} from '../scripts/ci-authority-probe.mjs';
import {OWNER_CONTROLLED_MODEL,INDEPENDENT_REVIEW_MODEL} from '../scripts/browser-receipt-authority.mjs';
const base=`repos/${REPOSITORY}/`,commit='a'.repeat(40),tree='b'.repeat(40),digest='sha256:'+'c'.repeat(64),now=Date.parse('2026-12-05T00:00:00Z');
function fixture(){
  const controls=[{type:'pull_request',parameters:{required_approving_review_count:1,dismiss_stale_reviews_on_push:true}},{type:'non_fast_forward'},{type:'deletion'}].map(r=>({...r,ruleset_id:RULESET}));
  const map=new Map([[base+'branches/main',{protected:true}],[base+'rules/branches/main',controls],
    [base+'branches/main/protection',new Error('GitHub 404 classic protection')],
    [base+`rulesets/${RULESET}`,{id:RULESET,target:'branch',enforcement:'active',bypass_actors:[],conditions:{ref_name:{include:['~DEFAULT_BRANCH'],exclude:[]}},rules:structuredClone(controls)}],
    [base+`commits/${commit}/pulls?per_page=100`,[{number:158,state:'closed',merged_at:'2026-12-01T00:00:00Z',merge_commit_sha:commit,base:{ref:'main',repo:{full_name:REPOSITORY}}}]],
    [base+`git/commits/${commit}`,{sha:commit,tree:{sha:tree}}],[base+`git/trees/${tree}?recursive=1`,{sha:tree,truncated:false,tree:[]}]]);
  map.set(base+'pulls/158',{...map.get(base+`commits/${commit}/pulls?per_page=100`)[0],merged:true,
    user:{id:1,login:'author',type:'User'},head:{sha:'d'.repeat(40)}});
  map.set(base+'pulls/158/reviews?per_page=100',[]);
  WORKFLOWS.forEach((workflow,i)=>{
    const id=10+i,artifact={id:100+i,name:'original-browser-report',expired:false,digest,size_in_bytes:123,
      created_at:'2026-12-01T00:00:00Z',expires_at:'2027-01-01T00:00:00Z',workflow_run:{id,head_sha:commit,head_branch:'main'}};
    map.set(base+`actions/workflows/${workflow}/runs?branch=main&status=success&per_page=30`,{workflow_runs:[{id,run_attempt:1,head_sha:commit,head_branch:'main',event:'push',path:'.github/workflows/'+workflow,status:'completed',conclusion:'success',repository:{full_name:REPOSITORY}}]});
    map.set(base+`actions/runs/${id}/artifacts?per_page=100`,{artifacts:[structuredClone(artifact)]});map.set(base+`actions/artifacts/${artifact.id}`,artifact);
  });
  const calls=[];
  const api=async path=>{calls.push(path);assert.ok(!path.endsWith('/zip'),'probe must never download an artifact');if(!map.has(path))throw Error('GitHub 404 '+path);const v=map.get(path);if(v instanceof Error)throw v;return structuredClone(v);};
  const run=options=>probeAuthority({api,now,governanceModel:INDEPENDENT_REVIEW_MODEL,context:{actions:true,repository:REPOSITORY,runId:99},...options});
  return {map,calls,run};
}
test('authority metadata probe reads both workflows with zero browser cycles and no receipt admission',async()=>{
  const f=fixture(),r=await f.run();assert.equal(r.ok,true);assert.equal(r.workflowTokenQualified,true);assert.equal(r.status,'EXECUTED');
  assert.deepEqual(r.browser,{status:'NOT RUN',cycles:0});assert.equal(r.receiptAdmission,false);assert.equal(r.workflows.length,2);
  assert.ok(r.workflows.every(w=>w.candidate.commit===commit&&w.candidate.tree===tree&&w.candidate.mergedPR===158));
  assert.ok(r.workflows.every(w=>w.candidate.producerReview.status==='NOT QUALIFIED'&&w.candidate.producerReview.reviewEndpoint==='READABLE'));
  assert.equal(f.calls.filter(x=>x===base+`git/commits/${commit}`).length,1,'shared source read is cached');
  assert.ok(r.endpoints.some(e=>e.path.endsWith('/protection')&&e.status==='INACCESSIBLE'&&e.httpStatus===404));
});
for(const [name,change] of [
  ['disabled ruleset',r=>r.enforcement='disabled'],['bypass actor',r=>r.bypass_actors.push({actor_id:1})],
  ['wrong branch',r=>r.conditions.ref_name.include=['refs/heads/development']],['excluded branch',r=>r.conditions.ref_name.exclude=['refs/heads/main']],
  ['no approval',r=>r.rules[0].parameters.required_approving_review_count=0],['stale approval retained',r=>r.rules[0].parameters.dismiss_stale_reviews_on_push=false],
  ['force pushes allowed',r=>r.rules=r.rules.filter(x=>x.type!=='non_fast_forward')],['deletion allowed',r=>r.rules=r.rules.filter(x=>x.type!=='deletion')]
])test(`authority rejects ${name}`,async()=>{const f=fixture();change(f.map.get(base+`rulesets/${RULESET}`));const r=await f.run();assert.equal(r.ok,false);assert.equal(r.authority.requiredVisiblePolicyObserved,false);});
test('actual read-only bypass omission qualifies visible controls without claiming complete policy access',async()=>{
  const f=fixture();delete f.map.get(base+`rulesets/${RULESET}`).bypass_actors;
  const r=await f.run();assert.equal(r.ok,true);assert.equal(r.authority.requiredVisiblePolicyObserved,true);
  assert.equal(r.authority.bypassActors,'NOT_EXPOSED');assert.equal(r.authority.snapshot.schema,4);
  assert.ok(r.authority.trustLimitations.some(reason=>reason.includes('no empty-bypass claim')));
  assert.ok(r.workflows.every(w=>w.candidate.producerReview.status==='NOT QUALIFIED'));
});
test('owner-controlled probe admits zero-approval protected PR policy without calling review or permission endpoints',async()=>{
  const f=fixture();
  for(const rules of [f.map.get(base+'rules/branches/main'),f.map.get(base+`rulesets/${RULESET}`).rules]){
    rules[0].parameters.required_approving_review_count=0;rules[0].parameters.dismiss_stale_reviews_on_push=false;
  }
  f.map.set(base+'pulls/158/reviews?per_page=100',new Error('GitHub 403 optional review access'));
  const r=await f.run({governanceModel:OWNER_CONTROLLED_MODEL});assert.equal(r.ok,true);assert.equal(r.workflowTokenQualified,true);
  assert.equal(r.authority.governanceModel,OWNER_CONTROLLED_MODEL);assert.equal(r.authority.requiredApprovals,0);
  assert.equal(r.authority.configuredApprovalCount,0);assert.equal(r.authority.snapshot.schema,4);
  assert.ok(r.workflows.every(w=>w.candidate.producerGovernance.status==='QUALIFIED'&&w.candidate.producerGovernance.qualification.humanReview===false));
  assert.ok(r.workflows.every(w=>w.candidate.producerReview.reviewEndpoint==='NOT RUN'));
  assert.ok(!f.calls.some(path=>path.includes('/reviews?')||path.includes('/collaborators/')));
  const stronger=await f.run();assert.equal(stronger.ok,false,'independent review remains an explicitly stronger policy');
});
test('owner-controlled probe records stronger live approval setting without falsely claiming it removed a merge requirement',async()=>{
  const f=fixture(),r=await f.run({governanceModel:OWNER_CONTROLLED_MODEL});
  assert.equal(r.ok,true);assert.equal(r.authority.requiredApprovals,0);assert.equal(r.authority.configuredApprovalCount,1);
  assert.ok(r.authority.trustLimitations.some(reason=>reason.includes('only the owner can change')));
});
test('owner-controlled provenance still rejects missing merged PR and source identity',async()=>{
  for(const change of [f=>f.map.get(base+'pulls/158').merged=false,
    f=>f.map.get(base+'pulls/158').merge_commit_sha='f'.repeat(40),
    f=>f.map.get(base+`git/commits/${commit}`).sha='f'.repeat(40)]){
    const f=fixture();change(f);assert.equal((await f.run({governanceModel:OWNER_CONTROLLED_MODEL})).ok,false);
  }
});
test('review endpoint denial is an access failure, while readable empty reviews are not admission',async()=>{
  const f=fixture();f.map.set(base+'pulls/158/reviews?per_page=100',new Error('GitHub 403 denied SECRET_VALUE'));
  const r=await f.run();assert.equal(r.ok,false);assert.ok(!JSON.stringify(r).includes('SECRET_VALUE'));
  assert.ok(r.endpoints.some(e=>e.path.includes('/reviews?')&&e.httpStatus===403));
});
test('effective rules must independently contain the required controls',async()=>{const f=fixture();f.map.set(base+'rules/branches/main',[{type:'pull_request',parameters:{required_approving_review_count:1}}]);assert.equal((await f.run()).ok,false);});
test('inaccessible rules endpoint is recorded as inaccessible rather than no protection',async()=>{const f=fixture();f.map.set(base+'rules/branches/main',new Error('GitHub 403 denied SECRET_VALUE'));const r=await f.run();assert.equal(r.ok,false);const e=r.endpoints.find(e=>e.path.endsWith('/rules/branches/main'));assert.equal(e.httpStatus,403);assert.equal(e.status,'INACCESSIBLE');assert.ok(!JSON.stringify(r).includes('SECRET_VALUE'));});
test('missing workflow evidence fails qualification',async()=>{const f=fixture();f.map.set(base+'actions/workflows/flight-lab.yml/runs?branch=main&status=success&per_page=30',{workflow_runs:[]});assert.equal((await f.run()).ok,false);});
const manualContext={actions:true,repository:REPOSITORY,runId:99,event:'workflow_dispatch',ref:'refs/heads/main',fullRun:true};
function absentHistory(f,kind){
  for(const [i,workflow] of WORKFLOWS.entries()){
    if(kind==='runs')f.map.set(base+`actions/workflows/${workflow}/runs?branch=main&status=success&per_page=30`,{workflow_runs:[]});
    else if(kind==='artifacts')f.map.set(base+`actions/runs/${10+i}/artifacts?per_page=100`,{artifacts:[]});
    else f.map.get(base+`actions/runs/${10+i}/artifacts?per_page=100`).artifacts.forEach(a=>{
      if(kind==='expired')a.expired=true;else a.expires_at='2026-12-04T00:00:00Z';
    });
  }
}
test('explicit main full-run breaks empty or expired history bootstrap without qualifying metadata',async()=>{
  for(const kind of ['runs','artifacts','expired','past-expiry']){
    const f=fixture();absentHistory(f,kind);const r=await f.run({context:manualContext});
    assert.equal(r.ok,false,kind);assert.equal(r.workflowTokenQualified,false,kind);
    assert.equal(r.manualExecutionAuthorized,true,kind);assert.equal(r.executionGateSatisfied,true,kind);
    assert.equal(r.receiptAdmission,false);assert.deepEqual(r.browser,{status:'NOT RUN',cycles:0});
    assert.ok(r.workflows.every(w=>w.candidate===null&&w.historicalEvidenceAbsentOnly));
    assert.match(r.executionGateReason,/metadata qualification remains incomplete/);
  }
});
test('manual full-run can recover one missing workflow while preserving the other metadata observation',async()=>{
  const f=fixture();f.map.set(base+'actions/runs/10/artifacts?per_page=100',{artifacts:[]});
  const r=await f.run({context:manualContext});assert.equal(r.ok,false);assert.equal(r.workflowTokenQualified,false);
  assert.equal(r.executionGateSatisfied,true);assert.equal(r.workflows[0].candidate,null);assert.ok(r.workflows[1].candidate);
});
const preservedContext={actions:true,repository:REPOSITORY,runId:99,event:'pull_request',ref:'refs/pull/159/merge'};
test('owner automatic empty or expired history permits only pinned-copy evaluation with zero browser cycles',async()=>{
  for(const kind of ['runs','artifacts','expired','past-expiry']){
    const f=fixture();absentHistory(f,kind);
    const r=await f.run({governanceModel:OWNER_CONTROLLED_MODEL,context:preservedContext});
    assert.equal(r.ok,false,kind);assert.equal(r.workflowTokenQualified,false,kind);assert.equal(r.manualExecutionAuthorized,false,kind);
    assert.equal(r.preservedEvidenceEvaluationAuthorized,true,kind);assert.equal(r.executionGateSatisfied,true,kind);
    assert.equal(r.receiptAdmission,false);assert.deepEqual(r.browser,{status:'NOT RUN',cycles:0});
    assert.ok(r.workflows.every(w=>w.candidate===null&&w.historicalEvidenceAbsentOnly));
    assert.match(r.executionGateReason,/only evaluation.*fresh browser execution is not authorized/);
  }
});
test('owner preserved-copy evaluation permits automatic main but rejects wrong branches, events and credential domains',async()=>{
  for(const patch of [{event:'push',ref:'refs/heads/main'},{event:'workflow_dispatch',ref:'refs/heads/main',fullRun:false}]){
    const f=fixture();absentHistory(f,'artifacts');const r=await f.run({governanceModel:OWNER_CONTROLLED_MODEL,context:{...preservedContext,...patch}});
    assert.equal(r.preservedEvidenceEvaluationAuthorized,true);assert.equal(r.manualExecutionAuthorized,false);
  }
  for(const patch of [{event:'push',ref:'refs/heads/feature'},{ref:'refs/heads/main'},{ref:'refs/pull/0/merge'},
    {event:'pull_request_target'},{event:'workflow_dispatch',ref:'refs/heads/feature'},{actions:false},{repository:'fork/repo'},{runId:0}]){
    const f=fixture();absentHistory(f,'artifacts');const r=await f.run({governanceModel:OWNER_CONTROLLED_MODEL,context:{...preservedContext,...patch}});
    assert.equal(r.preservedEvidenceEvaluationAuthorized,false,JSON.stringify(patch));assert.equal(r.executionGateSatisfied,false);
  }
  for(const options of [{mode:'local-gh',governanceModel:OWNER_CONTROLLED_MODEL},{governanceModel:INDEPENDENT_REVIEW_MODEL}]){
    const f=fixture();absentHistory(f,'artifacts');const r=await f.run({...options,context:preservedContext});
    assert.equal(r.preservedEvidenceEvaluationAuthorized,false);assert.equal(r.executionGateSatisfied,false);
  }
});
test('owner preserved-copy evaluation rejects inaccessible endpoints, malformed expired rows and wrong producers',async()=>{
  for(const change of [
    f=>f.map.set(base+'actions/runs/10/artifacts?per_page=100',new Error('GitHub 403 hidden SECRET')),
    f=>f.map.set(base+'actions/workflows/flight-lab.yml/runs?branch=main&status=success&per_page=30',{workflow_runs:null}),
    f=>f.map.set(base+'actions/runs/10/artifacts?per_page=100',{artifacts:null}),
    f=>delete f.map.get(base+'actions/runs/10/artifacts?per_page=100').artifacts[0].digest,
    f=>Object.assign(f.map.get(base+'actions/runs/10/artifacts?per_page=100').artifacts[0],{expired:false,digest:'forged'}),
    f=>f.map.get(base+'actions/runs/10/artifacts?per_page=100').artifacts[0].workflow_run.head_sha='f'.repeat(40),
    f=>f.map.get(base+'actions/runs/10/artifacts?per_page=100').artifacts[0].workflow_run.head_branch='feature',
    f=>f.map.get(base+'actions/runs/10/artifacts?per_page=100').artifacts[0].expires_at='invalid',
    f=>f.map.get(base+'actions/workflows/flight-lab.yml/runs?branch=main&status=success&per_page=30').workflow_runs[0].event='pull_request',
    f=>f.map.set(base+'rules/branches/main',new Error('GitHub 403 hidden SECRET')),
    f=>f.map.get(base+`rulesets/${RULESET}`).enforcement='disabled',
    f=>f.map.get(base+`rulesets/${RULESET}`).bypass_actors.push({actor_id:1}),
    f=>f.map.get(base+`rulesets/${RULESET}`).rules=f.map.get(base+`rulesets/${RULESET}`).rules.filter(row=>row.type!=='deletion')
  ]){
    const f=fixture();absentHistory(f,'expired');change(f);const r=await f.run({governanceModel:OWNER_CONTROLLED_MODEL,context:preservedContext});
    assert.equal(r.ok,false);assert.equal(r.preservedEvidenceEvaluationAuthorized,false,String(change));assert.equal(r.executionGateSatisfied,false);
    assert.equal(r.receiptAdmission,false);assert.ok(!JSON.stringify(r).includes('SECRET'));
  }
});
test('empty history cannot authorize PR, push, other branch, local credentials or implicit full-run',async()=>{
  for(const patch of [{event:'pull_request'},{event:'push'},{ref:'refs/heads/topic'},{fullRun:false},{fullRun:undefined},
    {fullRun:'true'},{actions:false},{repository:'fork/repo'},{runId:0}]){
    const f=fixture();absentHistory(f,'artifacts');const r=await f.run({context:{...manualContext,...patch}});
    assert.equal(r.ok,false);assert.equal(r.manualExecutionAuthorized,false,JSON.stringify(patch));assert.equal(r.executionGateSatisfied,false);
  }
  const f=fixture();absentHistory(f,'artifacts');const r=await f.run({mode:'local-gh',context:manualContext});
  assert.equal(r.manualExecutionAuthorized,false);assert.equal(r.executionGateSatisfied,false);
});
test('manual authorization cannot hide inaccessible or malformed mandatory metadata and policy',async()=>{
  for(const change of [
    f=>f.map.set(base+'actions/runs/10/artifacts?per_page=100',new Error('GitHub 403 denied SECRET')),
    f=>f.map.set(base+'actions/workflows/flight-lab.yml/runs?branch=main&status=success&per_page=30',new Error('GitHub 403 denied SECRET')),
    f=>f.map.set(base+'actions/runs/10/artifacts?per_page=100',{artifacts:null}),
    f=>f.map.set(base+'rules/branches/main',new Error('GitHub 403 denied SECRET')),
    f=>f.map.get(base+`rulesets/${RULESET}`).enforcement='disabled',
    f=>f.map.get(base+`rulesets/${RULESET}`).bypass_actors.push({actor_id:1})
  ]){
    const f=fixture();absentHistory(f,'artifacts');change(f);const r=await f.run({context:manualContext});
    assert.equal(r.ok,false);assert.equal(r.manualExecutionAuthorized,false,String(change));assert.equal(r.executionGateSatisfied,false);
    assert.ok(!JSON.stringify(r).includes('SECRET'));
  }
});
test('manual bootstrap applies only to absent history, never unexpired forged or unreadable candidates',async()=>{
  for(const change of [
    f=>f.map.get(base+'actions/runs/10/artifacts?per_page=100').artifacts[0].digest='forged',
    f=>f.map.get(base+'actions/artifacts/100').digest='sha256:'+'d'.repeat(64),
    f=>f.map.set(base+'pulls/158/reviews?per_page=100',new Error('GitHub 403 denied')),
    f=>f.map.get(base+`git/trees/${tree}?recursive=1`).truncated=true
  ]){
    const f=fixture();change(f);const r=await f.run({context:manualContext});
    assert.equal(r.ok,false);assert.equal(r.manualExecutionAuthorized,false,String(change));assert.equal(r.executionGateSatisfied,false);
  }
});
for(const [name,change] of [
  ['expired',a=>a.expired=true],['past expiry',a=>a.expires_at='2026-01-01T00:00:00Z'],['missing digest',a=>delete a.digest],
  ['forged digest format',a=>a.digest='sha256:fake'],['wrong producer',a=>a.workflow_run.head_sha='d'.repeat(40)],['wrong branch',a=>a.workflow_run.head_branch='feature']
])test(`artifact metadata rejects ${name}`,async()=>{const f=fixture();change(f.map.get(base+'actions/runs/10/artifacts?per_page=100').artifacts[0]);assert.equal((await f.run()).ok,false);});
test('direct artifact metadata mismatch rejects a listing-only identity',async()=>{const f=fixture();f.map.get(base+'actions/artifacts/100').digest='sha256:'+'d'.repeat(64);assert.equal((await f.run()).ok,false);});
test('PR-produced runs cannot qualify metadata authority',async()=>{const f=fixture();f.map.get(base+'actions/workflows/flight-lab.yml/runs?branch=main&status=success&per_page=30').workflow_runs[0].event='pull_request';assert.equal((await f.run()).ok,false);});
test('merged PR must bind exact producer and destination repository',async()=>{const f=fixture();f.map.get(base+`commits/${commit}/pulls?per_page=100`)[0].merge_commit_sha='d'.repeat(40);assert.equal((await f.run()).ok,false);});
test('wrong commit object cannot supply a producer tree',async()=>{const f=fixture();f.map.get(base+`git/commits/${commit}`).sha='d'.repeat(40);assert.equal((await f.run()).ok,false);});
test('truncated recursive tree fails qualification',async()=>{const f=fixture();f.map.get(base+`git/trees/${tree}?recursive=1`).truncated=true;assert.equal((await f.run()).ok,false);});
test('continues to older candidate after newest metadata fails',async()=>{
  const f=fixture(),p=base+'actions/workflows/flight-lab.yml/runs?branch=main&status=success&per_page=30',runs=f.map.get(p).workflow_runs;
  runs.unshift({...structuredClone(runs[0]),id:20});f.map.set(base+'actions/runs/20/artifacts?per_page=100',{artifacts:[]});
  const r=await f.run();assert.equal(r.ok,true);assert.equal(r.workflows[0].candidate.run,10);assert.ok(r.workflows[0].diagnostics.length);
});
test('run scan bound rejects oversized results',async()=>{const f=fixture(),runs=f.map.get(base+'actions/workflows/flight-lab.yml/runs?branch=main&status=success&per_page=30').workflow_runs;runs.push(...Array(30).fill(runs[0]));assert.equal((await f.run()).ok,false);});
test('local gh observations never qualify the Actions token',async()=>{const r=await fixture().run({mode:'local-gh'});assert.equal(r.ok,true);assert.equal(r.workflowTokenQualified,false);});
test('workflow token label without actual Actions context fails',async()=>{assert.equal((await fixture().run({context:{}})).ok,false);});
test('API failures preserve endpoint inventory without secret text',async()=>{const r=await probeAuthority({api:()=>{throw Error('secret-token=unprintable');},mode:'local-gh',now});assert.equal(r.ok,false);assert.ok(r.endpoints.length>=6);assert.ok(r.endpoints.every(e=>e.status==='INACCESSIBLE'));assert.ok(!JSON.stringify(r).includes('unprintable'));});
test('read-only gh adapter rejects endpoints outside repository before subprocess',()=>{assert.throws(()=>ghReadOnly('repos/other/repository/actions/runs'));assert.throws(()=>ghReadOnly(base+'branches/main;env'));});
test('ruleset helper rejects missing controls without throwing',()=>{assert.equal(reviewedRuleset(null,[]),false);assert.equal(reviewedRuleset({},null),false);});

test('total live endpoint requests are bounded when artifact reads repeatedly fail',async()=>{
  const f=fixture();
  for(const id of [10,11]){
    const list=f.map.get(base+`actions/runs/${id}/artifacts?per_page=100`),template=list.artifacts[0];
    list.artifacts=Array.from({length:100},(_,i)=>({...structuredClone(template),id:id*1000+i}));
  }
  const r=await f.run();assert.equal(r.ok,false);assert.ok(f.calls.length<=128);
  assert.ok(r.endpoints.some(e=>e.reason?.includes('request budget exhausted')));
});
