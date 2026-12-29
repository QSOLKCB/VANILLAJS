// SPDX-License-Identifier: Apache-2.0
// OPT-INV-001: reuse complete observations only when every execution input matches.
// Authority is an immutable successful owner-controlled main run, never a PR cache.
import assert from 'node:assert/strict';
import {authorizeHosted,hasHostedScope,verifyPRBrowser} from './ci-pr-scope.mjs';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {assertLiveBrowserEnvironment} from './flight-browser-preflight.mjs';
import {githubJSON,downloadArtifact,unpackArtifact,producerAllowed,auditAuthority,mergedPRForRun,producerAuthority} from './browser-receipt-authority.mjs';
import {endurancePlan} from './lab-endurance-plan.mjs';
import {executionDisposition,browserEnvironment} from './ci-execution-scope.mjs';
import {executionInputs,executionFingerprint,functionalInputs,reportComplete} from './lab-endurance-identity.mjs';
import {historicalEnduranceAdmission,declaredEnduranceSourceTarget} from './lab-endurance-owner-admission.mjs';
export {executionInputs,executionFingerprint,reportComplete};

const ROOT=resolve(import.meta.dirname,'..');
export const REPOSITORY='QSOLKCB/VANILLAJS';
export const WORKFLOW='.github/workflows/lab-endurance.yml';
export const KIND='qsol.vanillajs.lab-endurance-execution.v3';
// Original v1/v2 bytes remain archival; separate explicit historical admission
// is required. Never relabel them as new owner-authorized executions.
export const ARCHIVAL_KIND='qsol.vanillajs.lab-endurance-execution.v1';
export const ARCHIVAL_KINDS=Object.freeze([ARCHIVAL_KIND,'qsol.vanillajs.lab-endurance-execution.v2']);
export {mergedPRForRun};
// All local imports of these harnesses are covered; the closure is regression-tested.
export const HARNESS=Object.freeze([
  WORKFLOW,'scripts/lab-endurance-cache.mjs','scripts/lab-endurance.mjs',
  'scripts/lab-endurance-plan.mjs','scripts/flight-browser-preflight.mjs',
  'scripts/browser-dependencies.mjs','scripts/browser-receipt-authority.mjs',
  'scripts/browser-receipt-codec.mjs','scripts/browser-package-provenance.mjs',
  'scripts/pursuit-package.mjs','scripts/ci-pr163-scope.mjs','scripts/ci-pr-scope.mjs'
  ,'scripts/ci-execution-scope.mjs','scripts/browser-producer-review.mjs',
  'scripts/lab-endurance-identity.mjs','scripts/lab-endurance-owner-admission.mjs','scripts/browser-cache-profile.mjs',
  'scripts/browser-owner-admission.mjs','scripts/browser-shards.mjs','scripts/js-runtime.mjs',
  'scripts/bun-historical-bridge.mjs','scripts/bun-historical-bridge.json','scripts/browser-tooling.py','scripts/browser-tooling-pins.json'
].sort());
const sha256=/^[a-f0-9]{64}$/;
export const artifactName=(group,run,attempt)=>`lab-endurance-main-${group}-${run}-${attempt}`;

export function eligibleRun(run){
  return run?.repository?.full_name===REPOSITORY&&run.head_branch==='main'&&
    ['push','workflow_dispatch'].includes(run.event)&&run.path===WORKFLOW&&
    run.status==='completed'&&run.conclusion==='success'&&/^[a-f0-9]{40}$/.test(run.head_sha);
}
export function validateExecution(receipt,run,inputs,tree,authority){
  try{
    assert.ok(authority?.ok,'current authority required');assert.match(authority.policyDigest,sha256);
    assert.equal(receipt.authorityDigest,authority.policyDigest,'owner authority policy changed or absent');
    assert.equal(receipt.governanceModel,authority.governanceModel,'governance model changed or absent');
    assert.ok(eligibleRun(run));assert.equal(receipt.kind,KIND);assert.equal(receipt.executed,true);
    assert.equal(receipt.repository,REPOSITORY);assert.equal(receipt.workflow,WORKFLOW);
    assert.equal(receipt.ref,'refs/heads/main');assert.equal(receipt.event,run.event);
    assert.equal(receipt.run,String(run.id));assert.equal(receipt.attempt,String(run.run_attempt));
    assert.equal(receipt.sha,run.head_sha);
    assert.equal(receipt.fingerprint,executionFingerprint(receipt.inputs));
    assert.equal(receipt.fingerprint,executionFingerprint(inputs));
    assert.deepEqual(functionalInputs(receipt.inputs),functionalInputs(inputs));
    assert.ok(reportComplete(receipt.report,receipt.inputs,run.head_sha),'incomplete original execution');
    assert.equal(tree.truncated,false);
    const files=new Map(tree.tree.filter(f=>f.type==='blob'&&f.mode==='100644').map(f=>[f.path,f.sha]));
    for(const file of [...receipt.inputs.harness,...receipt.inputs.sourceBindings,...receipt.inputs.buildBindings,...receipt.inputs.requirements]){
      assert.match(file.path,/^[a-zA-Z0-9._/-]+$/);assert.ok(!file.path.startsWith('/')&&!file.path.split('/').includes('..'));
      assert.match(file.sha256,sha256);assert.match(file.gitBlob,/^[a-f0-9]{40}$/);
      assert.equal(files.get(file.path),file.gitBlob,'producer source mismatch: '+file.path);
    }
    return true;
  }catch{return false;}
}
export async function findExecution({inputs,forceFull=false,token,allowHistorical=true,
  api=path=>githubJSON(path,token),download=id=>downloadArtifact(id,token),unpack=unpackArtifact}={}){
  const diagnostics=[];
  if(forceFull)return {reason:'manual full-run override',diagnostics};
  if(!token)return {reason:'GitHub authentication unavailable',diagnostics};
  try{
    const authority=await auditAuthority(api);
    if(!authority.ok)return {reason:'unverified current authority: '+authority.reason,authority,diagnostics};
    if(allowHistorical)try{
      assert.equal(authority.governanceModel,'qsol.vanillajs.authority.owner-controlled-main.v1','historical owner governance required');
      const historical=await historicalEnduranceAdmission({root:ROOT,inputs,requestedEnvironment:inputs.environment});
      return {...historical,authority,pr:158,producerAuthority:{classification:'OWNER-CONTROLLED-HISTORICAL-ADMISSION',humanReview:false},diagnostics};
    }catch(error){diagnostics.push('owner historical admission: '+error.message);}
    const list=await api(`repos/${REPOSITORY}/actions/workflows/lab-endurance.yml/runs?branch=main&status=success&per_page=30`);
    for(const run of list.workflow_runs??[]){
      if(!eligibleRun(run))continue;
      try{
        const artifacts=await api(`repos/${REPOSITORY}/actions/runs/${run.id}/artifacts?per_page=100`);
        const name=artifactName(inputs.plan.group,run.id,run.run_attempt);
        const matches=(artifacts.artifacts??[]).filter(a=>a.name===name&&!a.expired);
        if(matches.length!==1)continue;
        const artifact=matches[0];
        assert.equal(artifact.workflow_run?.id,run.id);assert.equal(artifact.workflow_run?.head_sha,run.head_sha);
        assert.equal(artifact.workflow_run?.head_branch,'main');
        const receipt=unpack(await download(artifact.id),artifact.digest);
        if(ARCHIVAL_KINDS.includes(receipt.kind))throw Error('ARCHIVAL legacy receipt requires separate owner historical admission');
        assert.equal(receipt.authorityDigest,authority.policyDigest,'owner authority policy changed or absent');
        assert.equal(receipt.governanceModel,authority.governanceModel,'governance model changed or absent');
        if(receipt.fingerprint!==executionFingerprint(inputs))continue;
        const prs=await api(`repos/${REPOSITORY}/commits/${run.head_sha}/pulls?per_page=100`);
        assert.ok(Array.isArray(prs)&&prs.length<=100,'invalid merged PR inventory');
        const pr=prs.find(pr=>mergedPRForRun(pr,run));
        assert.ok(pr,'producer main commit is not tied to a merged PR');
        const reviewed=await producerAuthority(api,pr,run,authority);
        assert.ok(reviewed.qualification.ok,'producer authority not qualified: '+reviewed.qualification.reason);
        const commit=await api(`repos/${REPOSITORY}/git/commits/${run.head_sha}`);
        assert.equal(commit.sha,run.head_sha,'producer commit mismatch');
        assert.match(commit.tree?.sha,/^[a-f0-9]{40}$/);
        const tree=await api(`repos/${REPOSITORY}/git/trees/${commit.tree.sha}?recursive=1`);
        assert.equal(tree.sha,commit.tree.sha,'producer tree mismatch');
        assert.ok(validateExecution(receipt,run,inputs,tree,authority),'execution/source binding rejected');
        return {receipt,authority,pr:pr.number,producerAuthority:reviewed.qualification,artifact:artifact.id,artifactDigest:artifact.digest,
          reason:'functional inputs match an authenticated owner-controlled main execution associated with PR #'+pr.number,diagnostics};
      }catch(error){diagnostics.push(String(run.id)+': '+error.message);}
    }
    return {reason:'no complete authenticated main execution matches every input',diagnostics};
  }catch(error){return {reason:'evidence lookup unavailable: '+error.message,diagnostics};}
}
async function summary(text){
  console.log(text);
  if(process.env.GITHUB_STEP_SUMMARY)await writeFile(process.env.GITHUB_STEP_SUMMARY,text+'\n',{flag:'a'});
}
async function historicalOnly(plan){
  const output=async reused=>{
    if(process.env.GITHUB_OUTPUT)await writeFile(process.env.GITHUB_OUTPUT,`historical-reused=${reused}\npublish=false\n`,{flag:'a'});
  };
  if(process.env.LAB_ENDURANCE_FORCE_FULL==='true'){
    await output(false);await summary(`Endurance ${plan.group}: historical admission NOT RUN; manual full-run override selected, 0 browser cycles in this step.`);return;
  }
  const out=join(ROOT,'browser-artifacts/lab-endurance');await mkdir(out,{recursive:true});
  try{
    const {declaredFlightDomain}=await import('./browser-owner-admission.mjs');
    const domain=await declaredFlightDomain(ROOT);
    await declaredEnduranceSourceTarget({root:ROOT,target:domain.executionTarget,environment:domain.environment});
    const inputs=await executionInputs(ROOT,plan,domain.environment);
    const decision=await historicalEnduranceAdmission({root:ROOT,inputs,requestedEnvironment:domain.environment});
    await writeFile(join(out,plan.group+'-reuse.json'),JSON.stringify(decision,null,2)+'\n');
    await output(true);
    await summary(`Endurance ${plan.group}: REUSED; 0 new browser cycles; ${decision.environmentScope} owner admission. Original Node environment and complete report preserved. Performance observations remain ARCHIVAL. [Original execution](${decision.producerURL}).`);
  }catch(error){
    // Only boundary qualification failures may fall through to another evidence
    // path. Programming errors and unexpected failures remain visible failures.
    if(error.code!=='ERR_ASSERTION'&&error.code!=='ENOENT'&&error.name!=='OwnerAdmissionError')throw error;
    await writeFile(join(out,plan.group+'-historical-not-run.json'),JSON.stringify({status:'NOT RUN',executed:false,cycles:0,
      reason:error.message,obligation:'Further qualified evidence or authorized execution is required'},null,2)+'\n');
    await output(false);await summary(`Endurance ${plan.group}: historical admission NOT RUN; 0 browser cycles. ${error.message}`);
  }
}
async function main(){
  const args=process.argv.slice(2),historical=args.filter(arg=>arg==='--historical-pinned');
  assert.ok(historical.length<=1,'duplicate historical-domain option');
  const plan=endurancePlan(args.filter(arg=>arg!=='--historical-pinned'));
  if(historical.length)return historicalOnly(plan);
  const temp=process.env.RUNNER_TEMP;
  assert.ok(temp,'RUNNER_TEMP required for verified browser environment');
  const environment=JSON.parse(await readFile(join(temp,'flight-browser-environment.json'),'utf8'));
  assertLiveBrowserEnvironment(environment);
  const inputs=await executionInputs(ROOT,plan,environment);
  let binding;
  if(hasHostedScope()){
    binding=await authorizeHosted({kind:'endurance',workflow:WORKFLOW,job:'headless-endurance',plan});
    verifyPRBrowser();
    const authority=await auditAuthority(path=>githubJSON(path,process.env.GITHUB_TOKEN));
    assert.ok(authority.ok,'current Endurance authority required');
  }else if(process.env.GITHUB_REF==='refs/pull/163/merge'){
    const {authorizePR163,verifyPR163Browser}=await import('./ci-pr163-scope.mjs');
    binding=authorizePR163({kind:'endurance',workflow:WORKFLOW,job:'headless-endurance',plan});
    verifyPR163Browser();
    const authority=await auditAuthority(path=>githubJSON(path,process.env.GITHUB_TOKEN));
    assert.ok(authority.ok,'current Endurance authority required');
  }
  const decision=binding?{reason:'scoped '+process.env.GITHUB_EVENT_NAME+' group',diagnostics:[]}:await findExecution({inputs,token:process.env.GITHUB_TOKEN,
    forceFull:process.env.LAB_ENDURANCE_FORCE_FULL==='true'});
  for(const reason of decision.diagnostics)console.log('ENDURANCE RECEIPT REJECTED: '+reason);
  const out=join(ROOT,'browser-artifacts/lab-endurance');await mkdir(out,{recursive:true});
  if(decision.receipt){
    const {receipt}=decision,url=`https://github.com/${REPOSITORY}/actions/runs/${receipt.run}`;
    // Preserve the original report unchanged; explicitly distinguish inference
    // here from the browser cycles actually executed in the producer run.
    await writeFile(join(out,plan.group+'-reuse.json'),JSON.stringify({status:'REUSED',executed:false,
      cycles:0,environmentScope:decision.environmentScope??'EXACT_ORIGINAL_ENVIRONMENT',performance:'ARCHIVAL; no current timing or screenshot claim',
      domain:decision.domain??inputs.domain,projectionFingerprint:decision.projectionFingerprint??receipt.fingerprint,
      artifactDigest:decision.artifactDigest??('sha256:'+decision.artifactSHA256),inputArchiveSHA256:decision.inputArchiveSHA256??null,
      reason:decision.reason,producerURL:url,mergedPR:decision.pr,producerAuthority:decision.producerAuthority,artifact:decision.artifact,receipt},null,2)+'\n');
    await summary(`Endurance ${plan.group}: REUSED; 0 new cycles. ${decision.reason}. [Original execution](${url}).\n`+
      receipt.report.labs.map(l=>`- ${l.lab}: ${l.completed} original cycles; SHA-256 \`${l.digestSHA256}\``).join('\n'));
    return;
  }
  const disposition=binding?'EXECUTE':executionDisposition({fullRun:process.env.LAB_ENDURANCE_FORCE_FULL==='true',
    event:process.env.GITHUB_EVENT_NAME,ref:process.env.GITHUB_REF});
  if(disposition==='NOT RUN'){
    await writeFile(join(out,plan.group+'-not-run.json'),JSON.stringify({status:'NOT RUN',executed:false,
      cycles:0,reason:decision.reason,diagnostics:decision.diagnostics},null,2)+'\n');
    await summary(`Endurance ${plan.group}: NOT RUN; 0 new cycles. ${decision.reason}. Owner historical admission or explicit manual main full-run authorization is outstanding.`);
    throw Error('Unfulfilled endurance obligation: no automatic historical execution on missing evidence');
  }
  console.log('Endurance '+plan.group+': EXECUTE — '+decision.reason);
  // Never pass the read-only GitHub token to the browser runner.
  const env=browserEnvironment(process.env);
  const result=spawnSync(process.execPath,['scripts/lab-endurance.mjs',...process.argv.slice(2)],{cwd:ROOT,env,stdio:'inherit'});
  if(result.error||result.status!==0)throw Error('Endurance browser execution failed');
  const report=JSON.parse(await readFile(join(out,plan.group+'.json'),'utf8'));
  assert.ok(reportComplete(report,inputs,process.env.GITHUB_SHA??null),'incomplete endurance report');
  if(binding)await writeFile(join(out,plan.group+'-execution.json'),JSON.stringify({binding,environment,status:'EXECUTED',cycles:plan.iterations*plan.labs.length})+'\n');
  await summary(`Endurance ${plan.group}: EXECUTED ${plan.labs.length} labs × ${plan.iterations} browser cycles; ${decision.reason}.`);
  const source={repository:process.env.GITHUB_REPOSITORY,ref:process.env.GITHUB_REF,event:process.env.GITHUB_EVENT_NAME};
  if(producerAllowed(source)){
    const authority=await auditAuthority(path=>githubJSON(path,process.env.GITHUB_TOKEN));
    assert.ok(authority.ok,'executed report retained but receipt issuance rejected: '+authority.reason);
    assert.match(process.env.GITHUB_SHA,/^[a-f0-9]{40}$/);
    assert.match(process.env.GITHUB_RUN_ID,/^[1-9]\d*$/);assert.match(process.env.GITHUB_RUN_ATTEMPT,/^[1-9]\d*$/);
    const receipt={kind:KIND,executed:true,governanceModel:authority.governanceModel,authorityDigest:authority.policyDigest,...source,workflow:WORKFLOW,run:process.env.GITHUB_RUN_ID,
      attempt:process.env.GITHUB_RUN_ATTEMPT,sha:process.env.GITHUB_SHA,fingerprint:executionFingerprint(inputs),inputs,report};
    const folder=join(temp,'lab-endurance-execution',plan.group);await mkdir(folder,{recursive:true});
    await writeFile(join(folder,'execution.json'),JSON.stringify(receipt)+'\n');
    if(process.env.GITHUB_OUTPUT)await writeFile(process.env.GITHUB_OUTPUT,'publish=true\n',{flag:'a'});
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
  main().catch(error=>{console.error(error.stack);process.exitCode=1;});
