// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {candidateReviewerLogins,qualifyProducerReviews,qualifyOwnerControlledProducer,OWNER_CONTROLLED_MODEL,INDEPENDENT_REVIEW_MODEL} from '../scripts/browser-producer-review.mjs';
const head='a'.repeat(40),before='2026-12-03T12:00:00Z',merged='2026-12-03T13:00:00Z';
function fixture(){
  const user={id:2,login:'reviewer',type:'User'};
  return {pr:{number:158,state:'closed',merged:true,merged_at:merged,head:{sha:head},user:{id:1,login:'author',type:'User'}},
    reviews:[{id:10,state:'APPROVED',user,commit_id:head,submitted_at:before}],requiredApprovals:1,
    reviewerPermissions:{2:{permission:'write',user:{...user}}}};
}
test('producer review admission binds exact head, independent immutable identity and current permission without mutating inputs',()=>{
  const f=fixture(),copy=structuredClone(f),result=qualifyProducerReviews(f);
  assert.equal(result.ok,true);assert.deepEqual(f,copy);
  assert.deepEqual(result.approvals,[{reviewId:10,reviewerId:2,login:'reviewer',commit:head,submittedAt:before,permission:'write'}]);
  assert.deepEqual(candidateReviewerLogins(f.pr,f.reviews),[{id:2,login:'reviewer'}]);
  assert.ok(result.limitations.some(s=>s.includes('do not prove')));
  result.approvals[0].login='changed';assert.equal(f.reviews[0].user.login,'reviewer');
});
test('wrong head, self review, bots, missing permission, read-only roles and post-merge approval cannot qualify',()=>{
  for(const mutate of [
    f=>f.reviews[0].commit_id='b'.repeat(40),f=>f.reviews[0].user.id=1,
    f=>f.reviews[0].user.type='Bot',f=>f.reviewerPermissions={},
    f=>f.reviewerPermissions[2].permission='read',f=>f.reviewerPermissions[2].permission='none',
    f=>f.reviewerPermissions[2].user.id=3,f=>f.reviewerPermissions[2].user.login='substitute',
    f=>f.reviewerPermissions[2].user.type='Bot',f=>f.reviews[0].submitted_at='2026-12-03T14:00:00Z',
    f=>f.reviews=[],f=>f.requiredApprovals=2
  ]){const f=fixture();mutate(f);assert.equal(qualifyProducerReviews(f).ok,false);}
});
test('latest decisive review wins by timestamp and review ID while later comments do not revoke',()=>{
  for(const state of ['CHANGES_REQUESTED','DISMISSED']){
    const f=fixture();f.reviews.unshift({...f.reviews[0],id:11,state,submitted_at:'2026-12-03T12:30:00Z'});
    assert.equal(qualifyProducerReviews(f).ok,false,state);
    f.reviews.push({...f.reviews[1],id:12,submitted_at:'2026-12-03T12:45:00Z'});
    assert.equal(qualifyProducerReviews(f).ok,true,'later independent approval requalifies');
  }
  const f=fixture();f.reviews.push({...f.reviews[0],id:11,state:'COMMENTED',submitted_at:'2026-12-03T14:00:00Z'});
  assert.equal(qualifyProducerReviews(f).ok,true);
  f.reviews.push({...f.reviews[0],id:12,state:'DISMISSED'});assert.equal(qualifyProducerReviews(f).ok,false,'same timestamp uses distinct review ID');
});
test('only distinct qualified reviewers satisfy an approval count; stale latest approval cannot revive an older approval',()=>{
  const f=fixture();f.requiredApprovals=2;
  f.reviews.push({...f.reviews[0],id:11});assert.equal(qualifyProducerReviews(f).ok,false);
  const user={id:3,login:'second',type:'User'};
  f.reviews.push({...f.reviews[0],id:12,user});f.reviewerPermissions[3]={permission:'admin',user};
  assert.equal(qualifyProducerReviews(f).ok,true);
  f.reviews.push({...f.reviews[0],id:13,commit_id:'b'.repeat(40),submitted_at:'2026-12-03T12:30:00Z'});
  assert.equal(qualifyProducerReviews(f).ok,false);
});
test('missing PR fields, malformed dates, duplicate identities, unknown states and pagination uncertainty fail closed',()=>{
  for(const mutate of [
    f=>delete f.pr.merged,f=>f.pr.state='open',f=>f.pr.number=0,f=>f.pr.user.id=0,
    f=>delete f.pr.head,f=>f.pr.merged_at='2026-02-30T12:00:00Z',f=>f.pr.merged_at='not a date',
    f=>f.reviews[0].submitted_at='2026-12-03',f=>f.reviews[0].submitted_at=null,
    f=>f.reviews[0].id=0,f=>f.reviews.push({...f.reviews[0]}),
    f=>f.reviews[0].state='invented',f=>f.reviews[0].user.id=NaN,
    f=>f.reviews.push({...f.reviews[0],id:11,user:{...f.reviews[0].user,login:'other'}}),
    f=>f.reviews.push({...f.reviews[0],id:11,user:{...f.reviews[0].user,id:3}}),
    f=>f.reviews=Array.from({length:100},(_,i)=>({...f.reviews[0],id:i+1}))
  ]){const f=fixture();mutate(f);assert.equal(qualifyProducerReviews(f).ok,false);assert.deepEqual(candidateReviewerLogins(f.pr,f.reviews),[]);}
  for(const count of [0,-1,1.5,100,NaN,Infinity,'1',null])assert.equal(qualifyProducerReviews({...fixture(),requiredApprovals:count}).ok,false);
  assert.equal(qualifyProducerReviews().ok,false);
});
test('pending reviews cannot qualify; permission Map works and rejected data leaves prior acceptance unchanged',()=>{
  const f=fixture();f.reviews.push({...f.reviews[0],id:11,state:'PENDING',submitted_at:null});
  f.reviewerPermissions=new Map([[2,f.reviewerPermissions[2]]]);
  const accepted=qualifyProducerReviews(f);assert.equal(accepted.ok,true);
  f.reviews[0].state='DISMISSED';assert.equal(qualifyProducerReviews(f).ok,false);
  assert.equal(accepted.ok,true);assert.equal(accepted.approvals.length,1);
});
test('owner-controlled producer requires exact merged PR but no external reviewer or human-review claim',()=>{
  const f=fixture(),run={head_sha:'b'.repeat(40)};
  f.pr.merge_commit_sha=run.head_sha;f.pr.base={ref:'main',repo:{full_name:'QSOLKCB/VANILLAJS'}};
  const snapshot=structuredClone(f.pr),r=qualifyOwnerControlledProducer({pr:f.pr,run});
  assert.equal(r.ok,true);assert.equal(r.governanceModel,OWNER_CONTROLLED_MODEL);assert.equal(r.humanReview,false);
  assert.equal(r.requiredApprovals,0);assert.deepEqual(r.approvals,[]);assert.deepEqual(f.pr,snapshot);
  assert.equal(qualifyProducerReviews(f).governanceModel,INDEPENDENT_REVIEW_MODEL);
  for(const mutate of [pr=>pr.merged=false,pr=>pr.state='open',pr=>pr.merge_commit_sha='c'.repeat(40),
    pr=>pr.base.ref='topic',pr=>pr.base.repo.full_name='fork/repo',pr=>pr.head.sha='bad',pr=>pr.merged_at='2026-02-30T12:00:00Z']){
    const pr=structuredClone(f.pr);mutate(pr);assert.equal(qualifyOwnerControlledProducer({pr,run}).ok,false,String(mutate));
  }
});
