// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {auditAuthority,protectionAccepted,producerAuthority,validateExecution,RECEIPT_KIND,ARCHIVAL_RECEIPT_KIND,
  OWNER_CONTROLLED_MODEL,INDEPENDENT_REVIEW_MODEL} from '../scripts/browser-receipt-authority.mjs';
import {identity} from '../scripts/browser-dependencies.mjs';
const base='repos/QSOLKCB/VANILLAJS/',sha='a'.repeat(40),head='b'.repeat(40),id=28804290;
function fixture(){
  const rules=[{type:'pull_request',parameters:{required_approving_review_count:0,dismiss_stale_reviews_on_push:false}},
    {type:'non_fast_forward'},{type:'deletion'}].map(rule=>({...rule,ruleset_id:id}));
  const source={id,target:'branch',enforcement:'active',conditions:{ref_name:{include:['~DEFAULT_BRANCH'],exclude:[]}},rules:structuredClone(rules)};
  const pr={number:158,state:'closed',merged:true,merged_at:'2026-12-01T00:00:00Z',head:{sha:head},merge_commit_sha:sha,
    base:{ref:'main',repo:{full_name:'QSOLKCB/VANILLAJS'}}};
  const calls=[],api=async path=>{
    calls.push(path);
    if(path===base+'branches/main')return {protected:true};
    if(path===base+'rules/branches/main')return rules;
    if(path===base+'branches/main/protection')throw Error('GitHub 403 classic protection');
    if(path===base+`rulesets/${id}`)return source;
    if(path===base+'pulls/158')return pr;
    throw Error('unexpected endpoint '+path);
  };
  return {rules,source,pr,calls,api,run:{head_sha:sha}};
}
test('owner-controlled zero-approval policy has an explicit versioned identity and unknown bypass visibility',async()=>{
  const f=fixture(),a=await auditAuthority(f.api);
  assert.equal(a.ok,true);assert.equal(a.governanceModel,OWNER_CONTROLLED_MODEL);assert.equal(a.requiredApprovals,0);
  assert.equal(a.configuredApprovalCount,0);assert.equal(a.snapshot.schema,4);assert.equal(a.snapshot.governanceModel,OWNER_CONTROLLED_MODEL);
  assert.deepEqual(a.snapshot.visibility,[{ruleset:id,bypassActors:'NOT_EXPOSED'}]);
  const p=await producerAuthority(f.api,f.pr,f.run,a);
  assert.equal(p.qualification.ok,true);assert.equal(p.qualification.humanReview,false);assert.equal(p.qualification.classification,'OWNER-CONTROLLED');
  assert.deepEqual(p.permissionReads,[]);assert.equal(p.reviewCount,null);
  assert.ok(!f.calls.some(path=>path.includes('/reviews')||path.includes('/collaborators')));
});
test('owner-controlled and independently reviewed policy domains cannot share an authority digest',async()=>{
  const f=fixture();
  for(const list of [f.rules,f.source.rules])Object.assign(list[0].parameters,{required_approving_review_count:1,dismiss_stale_reviews_on_push:true});
  const owner=await auditAuthority(f.api),independent=await auditAuthority(f.api,{model:INDEPENDENT_REVIEW_MODEL});
  assert.equal(owner.ok,true);assert.equal(independent.ok,true);assert.notEqual(owner.policyDigest,independent.policyDigest);
  assert.equal(owner.requiredApprovals,0);assert.equal(owner.configuredApprovalCount,1);assert.equal(independent.requiredApprovals,1);
  assert.ok(owner.trustLimitations.some(reason=>reason.includes('only the owner can change')));
  await assert.rejects(producerAuthority(f.api,f.pr,f.run,independent),/unexpected endpoint/,'stronger producer model still reads reviews');
});
test('zero external approvals do not remove mandatory PR, protected-main, force-push or deletion controls',async()=>{
  for(const mutate of [f=>f.rules.splice(0,1),f=>f.rules.splice(1,1),f=>f.rules.splice(2,1),
    f=>f.rules[0].parameters.required_approving_review_count=-1,f=>f.rules[0].parameters.required_approving_review_count=0.5,
    f=>f.source.enforcement='disabled',f=>f.source.conditions.ref_name.include=['refs/heads/other'],
    f=>f.source.bypass_actors=[{actor_id:1}]]){
    const f=fixture();mutate(f);assert.equal((await auditAuthority(f.api)).ok,false,String(mutate));
  }
  assert.equal(protectionAccepted({protected:false},fixture().rules,null),false);
  assert.equal((await auditAuthority(fixture().api,{model:'invented'})).ok,false);
  assert.equal((await auditAuthority(fixture().api,{model:INDEPENDENT_REVIEW_MODEL})).ok,false);
});
test('classic owner-controlled fallback accepts explicit zero-approval PR rules without weakening force, deletion or bypass controls',()=>{
  const classic={required_pull_request_reviews:{required_approving_review_count:0,dismiss_stale_reviews:false,
    bypass_pull_request_allowances:{users:[],teams:[],apps:[]}},enforce_admins:{enabled:true},allow_force_pushes:{enabled:false},allow_deletions:{enabled:false}};
  assert.equal(protectionAccepted({protected:true},null,classic),true);
  assert.equal(protectionAccepted({protected:true},null,classic,{model:INDEPENDENT_REVIEW_MODEL}),false);
  for(const key of ['allow_force_pushes','allow_deletions'])assert.equal(protectionAccepted({protected:true},null,{...classic,[key]:{enabled:true}}),false);
});
test('owner producer provenance cannot accept another commit, destination or an unmerged PR',async()=>{
  for(const mutate of [pr=>pr.merged=false,pr=>pr.merge_commit_sha='c'.repeat(40),pr=>pr.base.ref='topic',
    pr=>pr.base.repo.full_name='fork/repo',pr=>pr.head.sha='invalid']){
    const f=fixture(),a=await auditAuthority(f.api),associated=structuredClone(f.pr);mutate(f.pr);
    await assert.rejects(producerAuthority(f.api,associated,f.run,a),/identity mismatch/);
  }
});
test('new execution receipts require a named model and never silently promote archival v3',()=>{
  const run={id:1,run_attempt:1,head_sha:sha,event:'push',head_branch:'main',repository:{full_name:'QSOLKCB/VANILLAJS'},
    path:'.github/workflows/flight-lab.yml',status:'completed',conclusion:'success'};
  const receipt={kind:RECEIPT_KIND,governanceModel:OWNER_CONTROLLED_MODEL,repository:run.repository.full_name,
    ref:'refs/heads/main',event:'push',run:'1',attempt:'1',sha,workflow:run.path,
    results:{home:{status:'PASS',executed:true,inputs:{fixture:true},fingerprint:identity({fixture:true})}}};
  assert.equal(validateExecution(receipt,run,receipt.repository,receipt.workflow),true);
  for(const patch of [{kind:ARCHIVAL_RECEIPT_KIND},{governanceModel:undefined},{governanceModel:'invented'},{results:{}}])
    assert.equal(validateExecution({...receipt,...patch},run,receipt.repository,receipt.workflow),false);
});
