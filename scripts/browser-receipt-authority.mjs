// SPDX-License-Identifier: Apache-2.0
// Actions caches are NOT an authority. Read immutable, digest-verified artifacts
// directly from successful main workflow runs; PR cache shadowing is irrelevant.
import {spawnSync} from 'node:child_process';
import {hash,gitBlob,identity} from './browser-dependencies.mjs';
import {packageSourceBound,provenanceHTMLRecords} from './browser-package-provenance.mjs';
import {decodeReceipt} from './browser-receipt-codec.mjs';
import {candidateReviewerLogins,qualifyProducerReviews,qualifyOwnerControlledProducer,authorityModel,OWNER_CONTROLLED_MODEL,INDEPENDENT_REVIEW_MODEL} from './browser-producer-review.mjs';
export {OWNER_CONTROLLED_MODEL,INDEPENDENT_REVIEW_MODEL,authorityModel};
export const RECEIPT_KIND='qsol.browser.execution.v4';
export const ARCHIVAL_RECEIPT_KIND='qsol.browser.execution.v3';
export const ARTIFACT_PREFIX='ci-invariant-main-';
export function producerAllowed({repository,ref,event}){
  return repository==='QSOLKCB/VANILLAJS'&&ref==='refs/heads/main'&&['push','workflow_dispatch'].includes(event);
}
export function validateExecution(receipt,run,repository,workflow){
  return Boolean(receipt&&receipt.kind===RECEIPT_KIND&&producerAllowed(receipt)&&
    authorityModel(receipt.governanceModel)&&
    receipt.repository===repository&&receipt.workflow===workflow&&
    String(receipt.run)===String(run.id)&&String(receipt.attempt)===String(run.run_attempt)&&
    receipt.sha===run.head_sha&&receipt.event===run.event&&run.head_branch==='main'&&
    run.repository?.full_name===repository&&run.path===workflow&&
    run.status==='completed'&&run.conclusion==='success'&&
    /^[a-f0-9]{40}$/.test(receipt.sha)&&receipt.results&&typeof receipt.results==='object'&&Object.keys(receipt.results).length>0&&
    Object.values(receipt.results).every(r=>r?.status==='PASS'&&r.executed===true&&
      /^[a-f0-9]{64}$/.test(r.fingerprint)&&r.inputs&&identity(r.inputs)===r.fingerprint));
}
// The historical three-run oracle keeps its default; live CI supplies the
// reviewed profile's explicit threshold. No other threshold is supported.
export function decide({profile,executions=[],forceFull=false,authority,qualification=3}){
  if(forceFull)return {reuse:false,reason:'manual full-browser override',runs:[]};
  if(qualification!==1&&qualification!==3)return {reuse:false,reason:'unsupported qualification threshold',runs:[]};
  if(profile.issues.length)return {reuse:false,reason:'unsupported dependency analysis: '+profile.issues.join('; '),runs:[]};
  if(!authority?.ok)return {reuse:false,reason:'unverified authority: '+(authority?.reason??'no authority'),runs:[]};
  const runs=[...new Set(executions.filter(e=>e.fingerprint===profile.fingerprint).map(e=>String(e.run)))];
  const qualified=runs.length>=qualification;
  return {reuse:qualified,reason:qualified?(qualification===1?'one authenticated main execution matches every input':'three distinct authenticated main executions match every input'):`qualification ${runs.length}/${qualification}: exact source/environment executions missing`,runs:runs.slice(0,qualification)};
}
export function changedInputs(before,after){
  const changes=[];for(const name of new Set([...Object.keys(before??{}),...Object.keys(after??{})]))
    if(identity(before?.[name]??null)!==identity(after?.[name]??null))changes.push(name);
  for(const name of ['runtime','requirements','shared','tests']){
    const a=new Map((before?.[name]??[]).map(f=>[f.path,f.sha256])),b=new Map((after?.[name]??[]).map(f=>[f.path,f.sha256]));
    for(const p of new Set([...a.keys(),...b.keys()]))if(a.get(p)!==b.get(p))changes.push(name+': '+p);
  }
  return changes;
}
export async function githubJSON(path,token){
  if(!/^repos\/QSOLKCB\/VANILLAJS\/[a-zA-Z0-9_./?=&%-]+$/.test(path))throw Error('unapproved GitHub endpoint');
  const r=await fetch('https://api.github.com/'+path,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('GitHub '+r.status+' '+path);return r.json();
}
export function protectionAccepted(branch,rules,classic,{model=OWNER_CONTROLLED_MODEL}={}){
  if(branch?.protected!==true||!authorityModel(model))return false;
  const independent=model===INDEPENDENT_REVIEW_MODEL,min=independent?1:0;
  // Require the owner's complete minimum policy even when called without the
  // workflow probe. Effective ruleset sources are separately read and bound.
  const effective=Array.isArray(rules)&&rules.some(r=>r.type==='pull_request'&&
    Number.isSafeInteger(r.parameters?.required_approving_review_count)&&r.parameters.required_approving_review_count>=min&&
    (!independent||r.parameters.dismiss_stale_reviews_on_push===true))&&
    rules.some(r=>r.type==='non_fast_forward')&&rules.some(r=>r.type==='deletion');
  const review=classic?.required_pull_request_reviews,bypass=review?.bypass_pull_request_allowances;
  const legacy=Number.isSafeInteger(review?.required_approving_review_count)&&review.required_approving_review_count>=min&&
    (!independent||review.dismiss_stale_reviews===true)&&classic.enforce_admins?.enabled===true&&
    classic.allow_force_pushes?.enabled===false&&classic.allow_deletions?.enabled===false&&
    bypass&&['users','teams','apps'].every(key=>Array.isArray(bypass[key])&&bypass[key].length===0);
  return Boolean(effective||legacy);
}
export async function auditAuthority(api,{model=OWNER_CONTROLLED_MODEL}={}){
  const endpoints=[];
  const read=async path=>{try{const data=await api(path);endpoints.push({path,status:'READABLE'});return data;}
    catch(error){endpoints.push({path,status:'INACCESSIBLE',reason:error.message});throw error;}};
  try{
    if(!authorityModel(model))throw Error('unsupported authority governance model');
    const branch=await read('repos/QSOLKCB/VANILLAJS/branches/main');
    // Direct pushes do not establish the mandatory merged-PR producer contract.
    if(branch?.protected!==true)return {ok:false,reason:'main is not protected; no reusable receipt authority',endpoints};
    let rules=null,classic=null;try{rules=await read('repos/QSOLKCB/VANILLAJS/rules/branches/main');}catch{}
    try{classic=await read('repos/QSOLKCB/VANILLAJS/branches/main/protection');}catch{}
    if(rules!==null&&(!Array.isArray(rules)||rules.length>100))throw Error('invalid or oversized effective rule inventory');
    const ids=[...new Set((rules??[]).map(rule=>rule.ruleset_id))].sort((a,b)=>a-b);
    if(ids.length>32||ids.some(id=>!Number.isSafeInteger(id)||id<=0))throw Error('effective rules have unqualified ruleset sources');
    const rulesets=[],visibility=[];
    for(const id of ids){
      const source=await read(`repos/QSOLKCB/VANILLAJS/rulesets/${id}`);
      const refs=source?.conditions?.ref_name;
      if(source?.id!==id||source.target!=='branch'||source.enforcement!=='active'||
        !Array.isArray(source.rules)||!Array.isArray(refs?.include)||
        !refs.include.some(ref=>['~DEFAULT_BRANCH','refs/heads/main'].includes(ref))||
        !Array.isArray(refs.exclude)||refs.exclude.length!==0)
        throw Error('ruleset '+id+' is not a readable active main branch policy');
      const exposed=Object.hasOwn(source,'bypass_actors');
      if(exposed&&(!Array.isArray(source.bypass_actors)||source.bypass_actors.length!==0))
        throw Error('ruleset '+id+' has observed bypass actors or invalid bypass metadata');
      // GitHub deliberately withholds bypass_actors from read-only tokens.
      // Absence is unknown, never evidence of an empty bypass configuration.
      visibility.push({ruleset:id,bypassActors:exposed?'OBSERVED_EMPTY':'NOT_EXPOSED'});
      rulesets.push(source);
    }
    if(!protectionAccepted(branch,rules,classic,{model}))return {ok:false,reason:'required protected-main PR controls cannot be established',endpoints};
    const configuredApprovalCount=Math.max(0,...(rules??[]).filter(rule=>rule.type==='pull_request').map(rule=>rule.parameters?.required_approving_review_count??0),
      classic?.required_pull_request_reviews?.required_approving_review_count??0);
    if(!Number.isSafeInteger(configuredApprovalCount)||configuredApprovalCount>100)throw Error('unsupported review count');
    const independent=model===INDEPENDENT_REVIEW_MODEL,requiredApprovals=independent?configuredApprovalCount:0;
    const snapshot={schema:4,governanceModel:model,rules,classic,rulesets,visibility};
    const trustLimitations=['Current policy observation does not establish historical enforcement.',
      'Owner-controlled provenance is not independent human review; historical admission requires its own exact pinned decision.'];
    if(independent)trustLimitations.push('The selected independent-review model additionally requires qualified exact-head human approval.');
    if(!independent&&configuredApprovalCount>0)trustLimitations.push('GitHub currently requires '+configuredApprovalCount+' approval(s) to merge; only the owner can change that administrative setting.');
    if(visibility.some(row=>row.bypassActors==='NOT_EXPOSED'))trustLimitations.push('Workflow-token ruleset responses do not expose bypass actors; no empty-bypass claim is made.');
    return {ok:true,governanceModel:model,reason:independent?'Protected main and independent-review controls observed; exact producer review still required':
      'Protected main and mandatory PR controls observed under owner-controlled authority; no external review required by this evidence policy',
      policyDigest:identity(snapshot),snapshot,requiredApprovals,configuredApprovalCount,trustLimitations,endpoints};
  }catch(e){return {ok:false,reason:e.message,endpoints};}
}
const unzip=`import io,json,sys,zipfile
raw=sys.stdin.buffer.read(1048577)
if len(raw)>1048576: raise ValueError('archive too large')
with zipfile.ZipFile(io.BytesIO(raw)) as z:
 names=z.namelist()
 if names!=['execution.json']: raise ValueError('unexpected archive members')
 info=z.getinfo('execution.json')
 if info.file_size>524288 or info.flag_bits&1: raise ValueError('invalid receipt size/encryption')
 data=z.read(info)
 if len(data)>524288: raise ValueError('oversized receipt')
 json.loads(data)
 sys.stdout.buffer.write(data)
`;
export function unpackArtifact(bytes,digest){
  if(bytes.length>1048576||!/^sha256:[0-9a-f]{64}$/.test(digest)||'sha256:'+hash(bytes)!==digest)throw Error('artifact digest/size mismatch');
  const p=spawnSync('python3',['-c',unzip],{input:bytes,maxBuffer:1048576});
  if(p.status!==0)throw Error('invalid artifact archive');return decodeReceipt(JSON.parse(p.stdout.toString('utf8')));
}
export async function downloadArtifact(id,token){
  if(!Number.isSafeInteger(id)||id<=0)throw Error('invalid artifact id');
  const r=await fetch(`https://api.github.com/repos/QSOLKCB/VANILLAJS/actions/artifacts/${id}/zip`,{headers:{Authorization:'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(20000)});
  if(r.status!==302)throw Error('artifact download unavailable');
  const url=new URL(r.headers.get('location'));if(url.protocol!=='https:')throw Error('invalid archive redirect');
  // Never send the GitHub token to the storage host.
  const blob=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!blob.ok||Number(blob.headers.get('content-length'))>1048576)throw Error('artifact too large/unavailable');
  const reader=blob.body.getReader(),chunks=[];let size=0;
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1048576){await reader.cancel();throw Error('oversized archive');}chunks.push(Buffer.from(value));}
  return Buffer.concat(chunks);
}
export function sourceBoundToTree(receipt,tree,htmlSources=new Map()){
  if(tree?.truncated||!Array.isArray(tree?.tree))return false;
  const entries=new Map(tree.tree.filter(e=>e.type==='blob'&&e.mode==='100644').map(e=>[e.path,e.sha]));
  const rows=Object.values(receipt.results);
  return rows.length>0&&rows.every(r=>['shared','tests','runtime','requirements'].every(kind=>
    kind==='runtime'&&r.inputs.packageProvenance!==undefined?packageSourceBound(r.inputs,entries,htmlSources):
    Array.isArray(r.inputs[kind])&&r.inputs[kind].every(f=>
      ['service-worker.js','.nojekyll'].includes(f.path)&&kind==='runtime'||
      /^[a-f0-9]{40}$/.test(f.gitBlob??'')&&entries.get(f.path)===f.gitBlob)));
}
export function mergedPRForRun(pr,run){
  return Number.isSafeInteger(pr?.number)&&pr.number>0&&pr.state==='closed'&&Boolean(pr.merged_at)&&
    pr.merge_commit_sha===run.head_sha&&pr.base?.ref==='main'&&pr.base?.repo?.full_name==='QSOLKCB/VANILLAJS';
}
/** Read actual reviews; a merged PR alone never establishes independent approval. */
export async function producerReviewAuthority(api,associated,run,requiredApprovals){
  if(!mergedPRForRun(associated,run))throw Error('producer main commit is not tied to a merged PR');
  const prefix='repos/QSOLKCB/VANILLAJS/',pr=await api(`${prefix}pulls/${associated.number}`);
  if(pr?.number!==associated.number||pr.merged!==true||!mergedPRForRun(pr,run))throw Error('direct producer PR identity mismatch');
  const reviews=await api(`${prefix}pulls/${pr.number}/reviews?per_page=100`);
  const reviewers=candidateReviewerLogins(pr,reviews),permissions={},permissionReads=[];
  if(reviewers.length>32)throw Error('producer reviewer inventory exceeds bound');
  for(const reviewer of reviewers){
    if(!/^[a-zA-Z0-9-]{1,39}$/.test(reviewer.login))throw Error('invalid reviewer login');
    try{permissions[reviewer.id]=await api(`${prefix}collaborators/${reviewer.login}/permission`);permissionReads.push({reviewerId:reviewer.id,status:'READABLE'});}
    catch{permissionReads.push({reviewerId:reviewer.id,status:'INACCESSIBLE'});}
  }
  const qualification=qualifyProducerReviews({pr,reviews,requiredApprovals,reviewerPermissions:permissions});
  return {pr,qualification,reviewCount:Array.isArray(reviews)?reviews.length:null,permissionReads};
}
export async function producerAuthority(api,associated,run,authority){
  if(!authority?.ok||!authorityModel(authority.governanceModel))throw Error('qualified governance model required');
  if(authority.governanceModel===INDEPENDENT_REVIEW_MODEL)return producerReviewAuthority(api,associated,run,authority.requiredApprovals);
  if(!mergedPRForRun(associated,run))throw Error('producer main commit is not tied to a merged PR');
  const pr=await api(`repos/QSOLKCB/VANILLAJS/pulls/${associated.number}`);
  if(pr?.number!==associated.number)throw Error('direct producer PR identity mismatch');
  const qualification=qualifyOwnerControlledProducer({pr,run});
  if(!qualification.ok)throw Error('direct producer PR identity mismatch');
  return {pr,qualification,reviewCount:null,permissionReads:[]};
}
export async function loadMainExecutions({token,policy,api=path=>githubJSON(path,token),download=id=>downloadArtifact(id,token)}={}){
  const authority=await auditAuthority(api,{model:policy.authorityModel??OWNER_CONTROLLED_MODEL}),executions=[],diagnostics=[],producerReviews=[];
  if(!authority.ok)return {authority,executions,diagnostics,producerReviews};
  try{
    const runs=await api('repos/QSOLKCB/VANILLAJS/actions/workflows/flight-lab.yml/runs?branch=main&status=success&per_page=30');
    for(const run of runs.workflow_runs??[]){
      if(!['push','workflow_dispatch'].includes(run.event)||run.head_branch!=='main'||run.repository?.full_name!==policy.repository||run.path!==policy.workflow||run.status!=='completed'||run.conclusion!=='success')continue;
      const list=await api(`repos/QSOLKCB/VANILLAJS/actions/runs/${run.id}/artifacts?per_page=100`);
      const expected=ARTIFACT_PREFIX+run.id+'-'+run.run_attempt;
      const candidates=(list.artifacts??[]).filter(a=>a.name===expected&&!a.expired);
      if(candidates.length!==1){diagnostics.push(run.id+': missing/ambiguous immutable execution artifact');continue;}
      const a=candidates[0];
      try{
        if(a.workflow_run?.id!==run.id||a.workflow_run?.head_sha!==run.head_sha||a.workflow_run?.head_branch!=='main')throw Error('artifact run binding mismatch');
        const receipt=unpackArtifact(await download(a.id),a.digest);
        if(receipt.kind===ARCHIVAL_RECEIPT_KIND)throw Error('ARCHIVAL v3 receipt requires separately pinned historical admission');
        if(!validateExecution(receipt,run,policy.repository,policy.workflow)||receipt.governanceModel!==authority.governanceModel||receipt.authorityDigest!==authority.policyDigest)throw Error('invalid receipt or changed protection controls/governance model');
        const prs=await api(`repos/QSOLKCB/VANILLAJS/commits/${run.head_sha}/pulls?per_page=100`);
        if(!Array.isArray(prs)||prs.length>100)throw Error('invalid producer PR inventory');
        const pr=prs.find(pr=>mergedPRForRun(pr,run));
        const reviewed=await producerAuthority(api,pr,run,authority);
        if(!reviewed.qualification.ok)throw Error('producer governance qualification failed: '+reviewed.qualification.reason);
        const commit=await api(`repos/QSOLKCB/VANILLAJS/git/commits/${run.head_sha}`);
        if(commit?.sha!==run.head_sha||! /^[a-f0-9]{40}$/.test(commit.tree?.sha??''))throw Error('producer commit/tree identity mismatch');
        const tree=await api(`repos/QSOLKCB/VANILLAJS/git/trees/${commit.tree.sha}?recursive=1`);
        if(tree?.sha!==commit.tree.sha)throw Error('producer tree identity mismatch');
        const htmlSources=new Map();
        for(const f of provenanceHTMLRecords(receipt)){
          if(tree.truncated||!tree.tree?.some(e=>e.path===f.path&&e.type==='blob'&&e.mode==='100644'&&e.sha===f.gitBlob))throw Error('HTML source not bound to Git tree');
          const blob=await api(`repos/QSOLKCB/VANILLAJS/git/blobs/${f.gitBlob}`);
          if(blob.sha!==f.gitBlob||blob.encoding!=='base64'||!Number.isSafeInteger(blob.size)||blob.size>131072||typeof blob.content!=='string'||blob.content.length>180224)throw Error('invalid source HTML blob');
          const bytes=Buffer.from(blob.content,'base64');
          if(bytes.length!==blob.size||gitBlob(bytes)!==f.gitBlob||hash(bytes)!==f.sha256)throw Error('HTML source blob digest mismatch');
          htmlSources.set(f.path,bytes);
        }
        if(!sourceBoundToTree(receipt,tree,htmlSources))throw Error('GitHub source tree does not bind receipt inputs');
        executions.push(receipt);
        producerReviews.push({run:run.id,attempt:run.run_attempt,sha:run.head_sha,pr:pr.number,qualification:reviewed.qualification});
      }catch(e){diagnostics.push(run.id+': '+e.message);}
    }
  }catch(e){diagnostics.push('authority lookup incomplete: '+e.message);return {authority:{ok:false,reason:e.message},executions:[],diagnostics,producerReviews:[]};}
  return {authority,executions,diagnostics,producerReviews};
}
