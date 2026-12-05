// SPDX-License-Identifier: Apache-2.0
// Read-only authority qualification. No artifact downloads, browser launches or receipts.
import {spawnSync} from 'node:child_process';
import {writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {auditAuthority,githubJSON,producerAuthority,protectionAccepted,authorityModel,OWNER_CONTROLLED_MODEL,INDEPENDENT_REVIEW_MODEL} from './browser-receipt-authority.mjs';

export const REPOSITORY='QSOLKCB/VANILLAJS';
export const RULESET=28804290;
export const WORKFLOWS=Object.freeze(['flight-lab.yml','lab-endurance.yml']);
const prefix=`repos/${REPOSITORY}/`,sha=/^[0-9a-f]{40}$/;
const validId=n=>Number.isSafeInteger(n)&&n>0;
const endpoint=path=>typeof path==='string'&&/^repos\/QSOLKCB\/VANILLAJS\/[a-zA-Z0-9_./?=&%-]+$/.test(path);
function failure(path,error){
  // Never serialize arbitrary exception messages: adapters might include credentials.
  const message=String(error?.message??'');
  const localReasons=['bounded endpoint request budget exhausted','workflow token unavailable'];
  const localReason=localReasons.includes(message)?message:null;
  const status=message.match(/(?:GitHub |HTTP |HTTP\s*\()(\d{3})\b/)?.[1]??null;
  return {path,status:'INACCESSIBLE',httpStatus:status===null?null:Number(status),
    reason:status?`GitHub ${status} ${path}`:localReason?`${localReason}: ${path}`:`Read unavailable for ${path}; no response status established`};
}
export function reviewedRuleset(ruleset,rules,model=OWNER_CONTROLLED_MODEL){
  const policy=ruleset?.rules,conditions=ruleset?.conditions?.ref_name;
  const guard=list=>protectionAccepted({protected:true},list,null,{model});
  return ruleset?.id===RULESET&&ruleset.target==='branch'&&ruleset.enforcement==='active'&&
    (!Object.hasOwn(ruleset,'bypass_actors')||(Array.isArray(ruleset.bypass_actors)&&ruleset.bypass_actors.length===0))&&
    Array.isArray(conditions?.include)&&conditions.include.some(v=>['~DEFAULT_BRANCH','refs/heads/main'].includes(v))&&
    Array.isArray(conditions?.exclude)&&conditions.exclude.length===0&&guard(policy)&&guard(rules);
}
function eligible(run,workflow){return validId(run?.id)&&validId(run.run_attempt)&&sha.test(run.head_sha??'')&&
  run.repository?.full_name===REPOSITORY&&run.head_branch==='main'&&['push','workflow_dispatch'].includes(run.event)&&
  run.path===`.github/workflows/${workflow}`&&run.status==='completed'&&run.conclusion==='success';}
function artifactIdentity(a,run){return validId(a?.id)&&typeof a.expired==='boolean'&&
  typeof a.name==='string'&&a.name.length>0&&a.name.length<=256&&
  /^sha256:[0-9a-f]{64}$/.test(a.digest??'')&&Number.isSafeInteger(a.size_in_bytes)&&a.size_in_bytes>0&&
  Number.isFinite(Date.parse(a.created_at))&&Number.isFinite(Date.parse(a.expires_at))&&
  a.workflow_run?.id===run.id&&a.workflow_run?.head_sha===run.head_sha&&a.workflow_run?.head_branch==='main';}
function artifactMetadata(a,run,now){return artifactIdentity(a,run)&&a.expired===false&&Date.parse(a.expires_at)>now;}
function mergedPR(pr,run){return validId(pr?.number)&&pr.state==='closed'&&Number.isFinite(Date.parse(pr.merged_at))&&
  pr.merge_commit_sha===run.head_sha&&pr.base?.ref==='main'&&pr.base?.repo?.full_name===REPOSITORY;}

/** api is a trusted read-only adapter; returned evidence is diagnostic, never a reuse receipt. */
export async function probeAuthority({api,mode='workflow-token',now=Date.now(),context={},governanceModel=OWNER_CONTROLLED_MODEL}={}){
  if(typeof api!=='function'||!['workflow-token','local-gh'].includes(mode)||!Number.isFinite(now)||!authorityModel(governanceModel))throw TypeError('invalid probe configuration');
  const endpoints=[],cache=new Map(),issues=[];let requests=0;
  const read=async path=>{
    if(!endpoint(path))throw Error('unapproved GitHub endpoint');
    if(cache.has(path))return cache.get(path);
    const pending=(async()=>{try{if(++requests>128)throw Error('bounded endpoint request budget exhausted');const data=await api(path);endpoints.push({path,status:'READABLE'});return data;}
      catch(e){const item=failure(path,e);endpoints.push(item);throw Error(item.reason);}})();
    cache.set(path,pending);return pending;
  };
  const optional=async path=>{try{return await read(path);}catch{return null;}};
  const authority=await auditAuthority(read,{model:governanceModel});
  const branch=await optional(prefix+'branches/main');
  const rules=await optional(prefix+'rules/branches/main');
  await optional(prefix+'branches/main/protection');
  const ruleset=await optional(prefix+`rulesets/${RULESET}`);
  if(!authority.ok)issues.push(authority.reason);
  if(branch?.protected!==true)issues.push('main protection is absent or inaccessible; inspect endpoint records');
  if(!reviewedRuleset(ruleset,rules,governanceModel))issues.push('required visible active-main ruleset controls and effective branch rules not established');
  const workflows=[];
  for(const workflow of WORKFLOWS){
    const result={workflow,status:'NOT QUALIFIED',candidate:null,historicalEvidenceAbsentOnly:true,diagnostics:[]};
    const list=await optional(prefix+`actions/workflows/${workflow}/runs?branch=main&status=success&per_page=30`);
    if(!Array.isArray(list?.workflow_runs)||list.workflow_runs.length>30){result.historicalEvidenceAbsentOnly=false;result.diagnostics.push('successful main run inventory missing or exceeds bound');}
    else for(const run of list.workflow_runs){
      if(!eligible(run,workflow)){result.historicalEvidenceAbsentOnly=false;result.diagnostics.push({run:run?.id??null,reason:'ineligible producer branch/event/repository/workflow/outcome'});continue;}
      const artifacts=await optional(prefix+`actions/runs/${run.id}/artifacts?per_page=100`);
      if(!Array.isArray(artifacts?.artifacts)||artifacts.artifacts.length>100){result.historicalEvidenceAbsentOnly=false;result.diagnostics.push({run:run.id,reason:'artifact inventory inaccessible or exceeds bound'});continue;}
      const available=artifacts.artifacts.filter(a=>artifactMetadata(a,run,now));
      if(!available.length){
        if(!artifacts.artifacts.every(a=>artifactIdentity(a,run)&&(a.expired===true||Date.parse(a.expires_at)<=now)))result.historicalEvidenceAbsentOnly=false;
        result.diagnostics.push({run:run.id,reason:'no unexpired artifact with digest and exact producer binding in bounded inventory'});continue;
      }
      // Once an unexpired candidate exists, missing/invalid metadata is not the
      // empty-history bootstrap case and cannot authorize the manual exception.
      result.historicalEvidenceAbsentOnly=false;
      // A direct immutable-ID read tests the endpoint separately from list metadata.
      let artifact=null;
      for(const candidate of available){
        const item=await optional(prefix+`actions/artifacts/${candidate.id}`);
        if(item?.id===candidate.id&&artifactMetadata(item,run,now)&&item.digest===candidate.digest&&item.size_in_bytes===candidate.size_in_bytes){artifact=item;break;}
        result.diagnostics.push({run:run.id,artifact:candidate.id,reason:'artifact direct metadata unavailable or differs from listed identity'});
      }
      if(!artifact)continue;
      const prs=await optional(prefix+`commits/${run.head_sha}/pulls?per_page=100`);
      if(!Array.isArray(prs)||prs.length>100){result.diagnostics.push({run:run.id,reason:'associated merged PR records unavailable or exceed bound'});continue;}
      const pr=prs.find(p=>mergedPR(p,run));
      if(!pr){result.diagnostics.push({run:run.id,reason:'exact producer commit is not bound to a merged PR into this repository main'});continue;}
      let reviewed;
      try{reviewed=await producerAuthority(read,pr,run,authority);}
      catch{result.diagnostics.push({run:run.id,reason:'direct producer PR or review records inaccessible or invalid; inspect endpoint inventory'});continue;}
      const commit=await optional(prefix+`git/commits/${run.head_sha}`);
      if(commit?.sha!==run.head_sha||!sha.test(commit.tree?.sha??'')){result.diagnostics.push({run:run.id,reason:'exact producer commit/tree unavailable or mismatched'});continue;}
      const tree=await optional(prefix+`git/trees/${commit.tree.sha}?recursive=1`);
      if(tree?.sha!==commit.tree.sha||tree.truncated!==false||!Array.isArray(tree.tree)){result.diagnostics.push({run:run.id,reason:'producer recursive tree unavailable, mismatched or truncated'});continue;}
      result.status='METADATA READABLE';result.candidate={run:run.id,attempt:run.run_attempt,event:run.event,
        commit:run.head_sha,tree:commit.tree.sha,mergedPR:pr.number,mergedAt:pr.merged_at,
        producerGovernance:{governanceModel,status:reviewed.qualification.ok?'QUALIFIED':'NOT QUALIFIED',qualification:reviewed.qualification},
        producerReview:{status:governanceModel===OWNER_CONTROLLED_MODEL?'NOT REQUIRED BY OWNER-CONTROLLED POLICY':reviewed.qualification.ok?'QUALIFIED':'NOT QUALIFIED',
          reviewEndpoint:governanceModel===OWNER_CONTROLLED_MODEL?'NOT RUN':'READABLE',reviewCount:reviewed.reviewCount,
          qualification:reviewed.qualification,permissionReads:reviewed.permissionReads},
        artifact:{id:artifact.id,name:artifact.name,digest:artifact.digest,size:artifact.size_in_bytes,createdAt:artifact.created_at,expiresAt:artifact.expires_at}};
      break;
    }
    if(!result.candidate)issues.push(`${workflow}: no qualified metadata candidate within 30 runs / 100 artifacts per run`);
    workflows.push(result);
  }
  const workflowContext=mode==='workflow-token'&&context.actions===true&&context.repository===REPOSITORY&&validId(context.runId);
  if(mode==='workflow-token'&&!workflowContext)issues.push('actual Actions workflow-token execution context not established');
  const ok=issues.length===0;
  const readableAbsenceBoundary=authority.ok&&branch?.protected===true&&reviewedRuleset(ruleset,rules,governanceModel)&&
    workflows.every(workflow=>workflow.candidate!==null||workflow.historicalEvidenceAbsentOnly)&&
    !endpoints.some(item=>item.status==='INACCESSIBLE'&&item.path!==prefix+'branches/main/protection');
  const manualExecutionAuthorized=workflowContext&&context.event==='workflow_dispatch'&&context.ref==='refs/heads/main'&&context.fullRun===true&&readableAbsenceBoundary;
  const preservedContext=context.event==='pull_request'&&/^refs\/pull\/[1-9][0-9]*\/merge$/.test(context.ref??'')||
    ['push','workflow_dispatch'].includes(context.event)&&context.ref==='refs/heads/main';
  // This only permits the next step to evaluate an explicitly pinned preserved
  // copy. That step still establishes original provenance/inputs and rejects
  // missing evidence; only the separate explicit manual gate permits execution.
  const preservedEvidenceEvaluationAuthorized=workflowContext&&!ok&&governanceModel===OWNER_CONTROLLED_MODEL&&
    preservedContext&&readableAbsenceBoundary;
  const executionGateSatisfied=workflowContext&&(ok||manualExecutionAuthorized||preservedEvidenceEvaluationAuthorized);
  return {kind:'qsol.vanillajs.ci-authority-probe.v1',repository:REPOSITORY,status:'EXECUTED',mode,governanceModel,
    observedAt:new Date(now).toISOString(),ok,workflowTokenQualified:ok&&workflowContext,
    manualExecutionAuthorized,preservedEvidenceEvaluationAuthorized,executionGateSatisfied,
    executionGateReason:manualExecutionAuthorized&&!ok?'Explicit main full-run authorizes fresh execution despite absent/expired historical evidence; metadata qualification remains incomplete.':
      preservedEvidenceEvaluationAuthorized?'Readable empty/expired inventories permit only evaluation of separately owner-pinned preserved copies; original metadata qualification remains incomplete and fresh browser execution is not authorized.':
      executionGateSatisfied?'Required metadata access qualified.':'Required metadata access or explicit safe main full-run authorization is outstanding.',
    bounds:{runsPerWorkflow:30,artifactsPerRun:100,endpointRequests:128},
    browser:{status:'NOT RUN',cycles:0},receiptAdmission:false,
    limitations:['Metadata access is not artifact-byte verification, receipt admission or independent approval.',
      'Current policy observation does not establish protection at historical execution time.',
      'Ruleset bypass actors may be withheld by GitHub; omitted fields are NOT_EXPOSED, never an empty bypass policy.',
      'Owner-controlled provenance does not claim independent human review. The optional independent-review model requires separately qualified producer approval.',
      'An explicit main full-run may authorize fresh execution when history is absent or expired; it does not qualify unavailable artifact metadata or admit old receipts.',
      'Preserved-copy evaluation is not receipt admission or permission to execute a browser; the exact owner-pinned original evidence must qualify independently.',
      'Local gh authentication cannot establish Actions workflow-token permissions.'],
    authority:{ok:authority.ok,reason:authority.reason,governanceModel,requiredApprovals:authority.requiredApprovals??null,
      configuredApprovalCount:authority.configuredApprovalCount??null,policyDigest:authority.policyDigest??null,ruleset:RULESET,
      snapshot:authority.snapshot??null,trustLimitations:authority.trustLimitations??[],
      bypassActors:ruleset&&Object.hasOwn(ruleset,'bypass_actors')?'EXPOSED':'NOT_EXPOSED',
      requiredVisiblePolicyObserved:reviewedRuleset(ruleset,rules,governanceModel)},endpoints,workflows,issues};
}
export function ghReadOnly(path){
  if(!endpoint(path))throw Error('unapproved GitHub endpoint');
  const result=spawnSync('gh',['api','--method','GET',path],{encoding:'utf8',timeout:20000,maxBuffer:16*1024*1024});
  if(result.status!==0){const status=result.stderr?.match(/HTTP\s+(\d{3})/)?.[1];throw Error(`GitHub ${status??'unavailable'} ${path}`);}
  try{return JSON.parse(result.stdout);}catch{throw Error('invalid GitHub JSON response');}
}
export function pinnedEvidenceOnly(result){
  return result?.executionGateSatisfied===true&&result.preservedEvidenceEvaluationAuthorized===true&&
    result.workflowTokenQualified===false&&result.manualExecutionAuthorized===false;
}
async function main(){
  const args=process.argv.slice(2);let out='authority-probe.json',mode='workflow-token';
  while(args.length){const arg=args.shift();if(arg==='--out'&&args.length)out=args.shift();else if(arg==='--mode'&&args.length)mode=args.shift();else throw Error('usage: ci-authority-probe.mjs [--mode workflow-token|local-gh] [--out path]');}
  if(!['workflow-token','local-gh'].includes(mode))throw Error('invalid authentication mode');
  const token=process.env.GITHUB_TOKEN;
  const api=mode==='local-gh'?ghReadOnly:path=>{if(!token)throw Error('workflow token unavailable');return githubJSON(path,token);};
  const result=await probeAuthority({api,mode,governanceModel:process.env.CI_AUTHORITY_MODEL??OWNER_CONTROLLED_MODEL,
    context:{actions:process.env.GITHUB_ACTIONS==='true',repository:process.env.GITHUB_REPOSITORY,runId:Number(process.env.GITHUB_RUN_ID),
    event:process.env.GITHUB_EVENT_NAME,ref:process.env.GITHUB_REF,fullRun:process.env.CI_AUTHORITY_FULL_RUN==='true'}});
  const path=resolve(out);await mkdir(dirname(path),{recursive:true});await writeFile(path,JSON.stringify(result,null,2)+'\n');
  if(process.env.GITHUB_OUTPUT)await writeFile(process.env.GITHUB_OUTPUT,'pinned-only='+pinnedEvidenceOnly(result)+'\n',{flag:'a'});
  console.log(`Authority probe EXECUTED; metadata qualified=${result.ok}; workflow token qualified=${result.workflowTokenQualified}; preserved-copy evaluation authorized=${result.preservedEvidenceEvaluationAuthorized}; manual execution authorized=${result.manualExecutionAuthorized}; execution gate satisfied=${result.executionGateSatisfied}; browser NOT RUN (0 cycles); report ${path}`);
  if(mode==='local-gh'?!result.ok:!result.executionGateSatisfied)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{console.error('Authority probe failed before report completion; no browser executed');process.exitCode=1;});
