// SPDX-License-Identifier: Apache-2.0
// Pure admission of bounded GitHub review records; this is not review authority itself.
const SHA=/^[0-9a-f]{40}$/;
const LOGIN=/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const STATES=new Set(['APPROVED','CHANGES_REQUESTED','DISMISSED','COMMENTED','PENDING']);
const DECISIVE=new Set(['APPROVED','CHANGES_REQUESTED','DISMISSED']);
const LIMITATIONS=Object.freeze([
  'Repository, producer commit, merge binding and applicable protection policy must be verified by the caller.',
  'Collaborator permissions are observed currently; they do not prove the reviewer held that role at merge time.',
  'This record does not retroactively admit historical executions under a later protection policy.'
]);
const positive=value=>Number.isSafeInteger(value)&&value>0;
export const OWNER_CONTROLLED_MODEL='qsol.vanillajs.authority.owner-controlled-main.v1';
export const INDEPENDENT_REVIEW_MODEL='qsol.vanillajs.authority.independent-review-main.v1';
export const authorityModel=value=>value===OWNER_CONTROLLED_MODEL||value===INDEPENDENT_REVIEW_MODEL;
function timestamp(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value))return NaN;
  const milliseconds=Date.parse(value);
  if(!Number.isFinite(milliseconds))return NaN;
  const canonical=value.includes('.')?value.replace(/\.(\d+)Z$/,(_,digits)=>'.'+digits.padEnd(3,'0')+'Z'):value.replace('Z','.000Z');
  return new Date(milliseconds).toISOString()===canonical?milliseconds:NaN;
}
// Owner-controlled governance has no external-review or reviewer-permission
// prerequisite. It does not turn historical evidence into admitted evidence.
export function qualifyOwnerControlledProducer({pr,run}={}){
  const ok=positive(pr?.number)&&pr.merged===true&&pr.state==='closed'&&Number.isFinite(timestamp(pr.merged_at))&&
    SHA.test(pr.head?.sha??'')&&SHA.test(run?.head_sha??'')&&pr.merge_commit_sha===run.head_sha&&
    pr.base?.ref==='main'&&pr.base?.repo?.full_name==='QSOLKCB/VANILLAJS';
  return {ok,governanceModel:OWNER_CONTROLLED_MODEL,classification:'OWNER-CONTROLLED',humanReview:false,
    requiredApprovals:0,approvals:[],head:pr?.head?.sha??null,producerSHA:run?.head_sha??null,
    reason:ok?'exact merged PR producer under owner-controlled policy; no external approval required':'invalid owner-controlled merged PR producer',
    limitations:['This is owner-controlled provenance, not independent human review.',
      'Immutable artifact, producer tree, execution inputs and any separately pinned historical admission remain mandatory.']};
}
function records(pr,reviews){
  const fail=reason=>({reason});
  if(!positive(pr?.number)||pr.merged!==true||pr.state!=='closed'||!positive(pr.user?.id)||
    !SHA.test(pr.head?.sha??'')||!Number.isFinite(timestamp(pr.merged_at)))return fail('incomplete merged PR identity');
  if(!Array.isArray(reviews)||reviews.length>=100)return fail('missing or potentially paginated review inventory');
  const ids=new Set(),users=new Map(),logins=new Map(),latest=new Map(),merged=timestamp(pr.merged_at);
  for(const review of reviews){
    const user=review?.user;
    if(!positive(review?.id)||ids.has(review.id))return fail('missing or duplicate review identity');
    ids.add(review.id);
    if(!positive(user?.id)||!['User','Bot'].includes(user.type)||typeof user.login!=='string'||user.login.length>44||
      !(LOGIN.test(user.login)||(user.type==='Bot'&&LOGIN.test(user.login.replace(/\[bot\]$/,'')))))return fail('invalid reviewer identity');
    const login=user.login.toLowerCase(),identity=login+':'+user.type;
    if(users.has(user.id)&&users.get(user.id)!==identity||logins.has(login)&&logins.get(login)!==user.id)return fail('ambiguous reviewer identity');
    users.set(user.id,identity);logins.set(login,user.id);
    if(!STATES.has(review.state))return fail('unknown review state');
    if(review.state==='PENDING'){
      if(review.submitted_at!==null)return fail('ambiguous pending review');
      continue;
    }
    const time=timestamp(review.submitted_at);
    if(!Number.isFinite(time)||!SHA.test(review.commit_id??''))return fail('invalid submitted review identity');
    if(!DECISIVE.has(review.state))continue;
    const previous=latest.get(user.id);
    if(!previous||time>previous.time||time===previous.time&&review.id>previous.review.id)latest.set(user.id,{review,time});
  }
  const candidates=[...latest.values()].filter(({review,time})=>review.state==='APPROVED'&&
    review.commit_id===pr.head.sha&&time<=merged&&review.user.type==='User'&&review.user.id!==pr.user.id)
    .sort((a,b)=>a.review.user.id-b.review.user.id);
  return {head:pr.head.sha,candidates};
}

// Discovery for read-only collaborator-permission calls. Invalid or truncated
// inventories return no candidates. Final admission must still call the qualifier.
export function candidateReviewerLogins(pr,reviews){
  const result=records(pr,reviews);
  return result.reason?[]:result.candidates.map(({review})=>({id:review.user.id,login:review.user.login}));
}

// Inputs: full merged PR, an entire <100-entry review list, and permission
// responses keyed by immutable numeric user ID. Never mutates caller records.
// Missing, malformed, revoked, stale or ambiguous evidence fails closed.
export function qualifyProducerReviews({pr,reviews,requiredApprovals,reviewerPermissions={}}={}){
  const result={ok:false,governanceModel:INDEPENDENT_REVIEW_MODEL,classification:'INDEPENDENT-REVIEW',humanReview:false,
    reason:'',requiredApprovals,head:pr?.head?.sha??null,approvals:[],limitations:[...LIMITATIONS]};
  if(!positive(requiredApprovals)||requiredApprovals>=100)return {...result,reason:'unsupported required approval count'};
  const parsed=records(pr,reviews);
  if(parsed.reason)return {...result,reason:parsed.reason};
  if(!(reviewerPermissions instanceof Map)&&(!reviewerPermissions||typeof reviewerPermissions!=='object'||Array.isArray(reviewerPermissions)))
    return {...result,reason:'missing reviewer permission inventory'};
  const approvals=[];
  for(const {review} of parsed.candidates){
    const id=review.user.id,permission=reviewerPermissions instanceof Map?reviewerPermissions.get(id):
      Object.hasOwn(reviewerPermissions,id)?reviewerPermissions[id]:undefined;
    if(!permission||!['admin','write'].includes(permission.permission)||permission.user?.type!=='User'||
      permission.user.id!==id||typeof permission.user.login!=='string'||permission.user.login.toLowerCase()!==review.user.login.toLowerCase())continue;
    approvals.push({reviewId:review.id,reviewerId:id,login:review.user.login,commit:review.commit_id,
      submittedAt:review.submitted_at,permission:permission.permission});
  }
  const ok=approvals.length>=requiredApprovals;
  return {...result,ok,humanReview:ok,head:parsed.head,approvals,reason:ok?'independent exact-head approvals with currently observed write authority':
    `independent exact-head approvals with verified permissions ${approvals.length}/${requiredApprovals}: missing, stale or revoked evidence`};
}
