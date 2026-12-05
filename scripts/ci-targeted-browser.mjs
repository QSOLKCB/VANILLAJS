import {runtimeIdentity} from './js-runtime.mjs';
// SPDX-License-Identifier: Apache-2.0
// Explicit owner-authorized PR159 scope. Does not authorize any other workload.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,lstat,readdir} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {release} from 'node:os';
import {hash,identity} from './browser-dependencies.mjs';

const ROOT=resolve(import.meta.dirname,'..');
const PROPOSAL='evidence/CI-INVARIANT-002/proposed-targeted-browser-scope.json';
const AUTHORIZATION='scripts/ci-targeted-browser-authorization.json';
const REPOSITORY='QSOLKCB/VANILLAJS';
const names=new Map([
  ['alien-math-freeze.yml',['browser-race','scripts/alien-math-browser-regression.mjs']],
  ['racing-lab.yml',['racing-browser','scripts/racing-smoke.mjs']],
  ['dreamline.yml',['dreamline','scripts/dreamline/offline-play.mjs']]
]);
const need=(v,m)=>assert.ok(v,m);
function git(root,...args){
  const r=spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});
  assert.ifError(r.error);assert.equal(r.status,0,'Git source qualification failed');return r.stdout.trim();
}
export function authorizedTarget({authorization,proposal,proposalSHA256,workflow,job,context}){
  const config=names.get(workflow.split('/').at(-1));
  need(config&&workflow==='.github/workflows/'+workflow.split('/').at(-1)&&job===config[0],'workload outside authorized scope');
  need(authorization?.schema==='qsol.vanillajs.targeted-browser-authorization.v1'&&authorization.status==='OWNER_AUTHORIZED'&&
    authorization.proposalSHA256===proposalSHA256&&authorization.pullRequest===159&&authorization.repository===REPOSITORY,
    'owner authorization missing or proposal changed');
  need(proposal.schema==='qsol.vanillajs.proposed-targeted-browser-scope.v1'&&proposal.repository===REPOSITORY&&proposal.pullRequest===159&&proposal.jobs.length===3,'invalid proposed scope');
  assert.deepEqual(proposal.jobs.map(e=>[e.workflow,e.job,e.harness]).sort(),
    [...names].map(([name,[job,harness]])=>['.github/workflows/'+name,job,harness]).sort(),'proposal exact workload inventory differs');
  const admitted=proposal.jobs.filter(x=>x.workflow===workflow&&x.job===job&&x.harness===config[1]);
  need(admitted.length===1&&/^[a-f0-9]{64}$/.test(admitted[0].harnessSHA256),'workload source admission missing');
  need(context.repository===REPOSITORY&&context.event==='pull_request'&&context.pullRequest===159&&context.ref==='refs/pull/159/merge','targeted authorization applies only to PR159');
  need(context.runnerEnvironment==='github-hosted','personal/self-hosted runner forbidden');
  need(context.workflowPath===workflow&&context.job===job,'actual Actions workflow/job differs');
  return admitted[0];
}
export async function targetedExecutionScope({root=ROOT,workflow,job,context}={}){
  if(!names.has(workflow?.split('/').at(-1)))return null;
  const proposalRaw=await readFile(join(root,PROPOSAL));
  const authorization=JSON.parse(await readFile(join(root,AUTHORIZATION)));
  const entry=authorizedTarget({authorization,proposal:JSON.parse(proposalRaw),proposalSHA256:hash(proposalRaw),workflow,job,context});
  need((await lstat(join(root,entry.harness))).isFile()&&!(await lstat(join(root,entry.harness))).isSymbolicLink(),'nonregular authorized harness');
  need(hash(await readFile(join(root,entry.harness)))===entry.harnessSHA256,'authorized original harness changed');
  return {schema:'qsol.vanillajs.historical-workload-decision.v1',status:'NOT RUN',execute:true,
    executed:false,reused:false,archival:false,cycles:0,required:true,scopeSatisfied:true,humanReview:false,
    authorization:authorization.schema,proposalSHA256:hash(proposalRaw),
    reason:'Explicit owner authorization for this existing PR159 check on GitHub-hosted Chromium; execution remains pending'};
}
export async function actionContext(environment=process.env){
  const event=environment.GITHUB_EVENT_PATH?JSON.parse(await readFile(environment.GITHUB_EVENT_PATH)):{};
  return {repository:environment.GITHUB_REPOSITORY,event:environment.GITHUB_EVENT_NAME,ref:environment.GITHUB_REF,
    pullRequest:event.number,runnerEnvironment:environment.RUNNER_ENVIRONMENT,
    workflowPath:environment.GITHUB_WORKFLOW_REF?.replace(/^QSOLKCB\/VANILLAJS\//,'').split('@')[0],job:environment.GITHUB_JOB,
    candidateSHA:event.pull_request?.head?.sha,workflowSHA:environment.GITHUB_SHA};
}
export function manualExecutionAllowed(context){
  return context.repository===REPOSITORY&&context.event==='workflow_dispatch'&&context.ref==='refs/heads/main'&&context.runnerEnvironment==='github-hosted';
}
export function executionOutcome({started,code,error}){
  return {status:started?(code===0&&!error?'EXECUTED':'FAILED'):'NOT RUN',passed:started&&code===0&&!error,
    executed:started,newWorkloadExecutions:started?1:0};
}
export function browserChildEnvironment(environment){
  return Object.fromEntries(Object.entries(environment).filter(([key])=>!/(?:TOKEN|SECRET|PASSWORD|CREDENTIAL|PRIVATE_KEY|SSH_AUTH_SOCK|GIT_ASKPASS|GIT_CONFIG_)/i.test(key)));
}
async function fileDigest(path){const h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);return h.digest('hex');}
async function hostIdentity(){
  const roots=['scripts','tests','modules','demos','api','offline','MODULES.json','package.json'];
  const untracked=git(ROOT,'ls-files','--others','--',...roots).split('\n').filter(p=>p&&!p.includes('/__pycache__/'));
  assert.deepEqual(untracked,[],'untracked host/runtime input');
  const paths=git(ROOT,'ls-tree','-r','--name-only','HEAD','--',...roots).split('\n'),files=[];
  for(const p of paths){const stat=await lstat(join(ROOT,p));need(stat.isFile()&&!stat.isSymbolicLink(),'nonregular host input');files.push({path:p,sha256:await fileDigest(join(ROOT,p))});}
  return {files,identity:identity(files)};
}
async function packageIdentity(){
  const raw=await readFile(join(ROOT,'dist/manifest.json')),manifest=JSON.parse(raw),seen=[];
  async function visit(path){
    for(const entry of await readdir(join(ROOT,'dist',path),{withFileTypes:true})){
      const p=path?path+'/'+entry.name:entry.name;
      need(!entry.isSymbolicLink(),'package symlink');if(entry.isDirectory())await visit(p);else{need(entry.isFile(),'nonregular package');seen.push(p);}
    }
  }
  await visit('');
  assert.deepEqual(seen.filter(p=>p!=='manifest.json').sort(),manifest.files.map(r=>r.path).sort(),'package inventory differs');
  for(const row of manifest.files){const b=await readFile(join(ROOT,'dist',row.path));need(b.length===row.bytes&&hash(b)===row.sha256,'package member changed: '+row.path);}
  return {manifestSHA256:hash(raw),manifest};
}
async function toolchain(){
  const require=createRequire(import.meta.url),playwright=require('playwright');
  const packagePath=require.resolve('playwright/package.json'),metadata=JSON.parse(await readFile(packagePath));
  need(metadata.version==='1.64.0','targeted Playwright pin differs');
  const corePath=createRequire(packagePath).resolve('playwright-core/package.json');
  const core=JSON.parse(await readFile(corePath));need(core.version===metadata.version,'Playwright/core differ');
  const browserManifest=await readFile(join(dirname(corePath),'browsers.json'));
  const headless=JSON.parse(browserManifest).browsers.find(r=>r.name==='chromium-headless-shell');
  need(process.platform==='linux'&&process.arch==='x64'&&process.env.PLAYWRIGHT_BROWSERS_PATH,'explicit hosted headless path required');
  const binary=join(process.env.PLAYWRIGHT_BROWSERS_PATH,'chromium_headless_shell-'+headless.revision,'chrome-headless-shell-linux64/chrome-headless-shell');
  need((await lstat(binary)).isFile(),'headless executable missing');
  const version=spawnSync(binary,['--version'],{encoding:'utf8',timeout:15000,env:browserChildEnvironment(process.env)});
  assert.ifError(version.error);need(version.status===0&&version.stdout.includes(headless.browserVersion),'actual Chromium executable version differs');
  const libraries=[];
  async function walk(base,path=''){
    for(const e of await readdir(join(base,path),{withFileTypes:true})){
      need(!e.isSymbolicLink(),'tool package symlink');const p=path?path+'/'+e.name:e.name;
      if(e.isDirectory())await walk(base,p);else{need(e.isFile(),'nonregular tooling');libraries.push({package:base===dirname(packagePath)?'playwright':'playwright-core',path:p,sha256:await fileDigest(join(base,p))});}
    }
  }
  await walk(dirname(packagePath));await walk(dirname(corePath));
  return {runtime:runtimeIdentity(),platform:process.platform,arch:process.arch,kernel:release(),
    runner:{environment:process.env.RUNNER_ENVIRONMENT,os:process.env.RUNNER_OS,arch:process.env.RUNNER_ARCH,imageOS:process.env.ImageOS,imageVersion:process.env.ImageVersion},
    playwright:metadata.version,chromium:version.stdout.trim(),chromiumSHA256:await fileDigest(binary),
    browserManifestSHA256:hash(browserManifest),browserRevision:headless.revision,toolFiles: libraries.sort((a,b)=>(a.package+'/'+a.path).localeCompare(b.package+'/'+b.path)),
    nominalFullBrowserPath:playwright.chromium.executablePath(),actualHeadlessExecutable:binary,locale:process.env.LANG??null,timezone:process.env.TZ??null,
    renderer:'Harness requests original mode; actual renderer observations retained in original outputs, no native GPU claim'};
}
async function main(){
  const [workflow]=process.argv.slice(2);need(names.has(workflow)&&process.argv.length===3,'usage: ci-targeted-browser.mjs WORKFLOW.yml');
  const context=await actionContext(),config=names.get(workflow);
  const fullWorkflow='.github/workflows/'+workflow;
  need(context.workflowPath===fullWorkflow&&context.job===config[0],'actual execution workflow/job differs');
  // Existing explicit main manual execution remains usable; PR execution needs
  // the separate bounded owner authorization above.
  if(!manualExecutionAllowed(context))
    await targetedExecutionScope({workflow:fullWorkflow,job:config[0],context});
  const checkoutSHA=git(ROOT,'rev-parse','HEAD'),tree=git(ROOT,'rev-parse','HEAD^{tree}');
  need(checkoutSHA===context.workflowSHA||checkoutSHA===context.candidateSHA,'checkout does not match authenticated event');
  if(context.candidateSHA){
    need(/^[a-f0-9]{40}$/.test(context.candidateSHA),'invalid event candidate identity');
    const present=spawnSync('git',['cat-file','-e',context.candidateSHA+'^{commit}'],{cwd:ROOT,timeout:10000});
    if(present.status!==0)git(ROOT,'fetch','--no-tags','--depth=1','origin',context.candidateSHA);
  }
  git(ROOT,'diff','--exit-code','HEAD','--');
  const folder=join(ROOT,'browser-artifacts','targeted-'+workflow.slice(0,-4));await mkdir(folder,{recursive:true});
  let inputs;
  try{
    inputs={repository:REPOSITORY,workflow:fullWorkflow,job:config[0],harness:config[1],harnessSHA256:hash(await readFile(join(ROOT,config[1]))),
      source:{checkoutSHA,checkoutTree:tree,candidateSHA:context.candidateSHA??checkoutSHA,candidateTree:git(ROOT,'rev-parse',(context.candidateSHA??checkoutSHA)+'^{tree}'),workflowSHA:context.workflowSHA,event:context.event,ref:context.ref,
        run:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT},hostInputs:await hostIdentity(),package:await packageIdentity(),environment:await toolchain()};
  }catch(error){
    await writeFile(join(folder,'execution.json'),JSON.stringify({schema:'qsol.vanillajs.targeted-browser-execution.v1',...executionOutcome({started:false,code:null,error:true}),
      qualification:'FAILED',error:error.message,checkoutSHA,checkoutTree:tree},null,2)+'\n');throw error;
  }
  const startedAt=new Date().toISOString(),start=performance.now();let code=null,signal=null,error=null,started=false;
  try{
    ({code,signal}=await new Promise((done,fail)=>{
      const child=spawn(process.execPath,[config[1]],{cwd:ROOT,env:browserChildEnvironment(process.env),stdio:'inherit'});
      child.once('spawn',()=>{started=true;});
      child.once('error',fail);child.once('exit',(code,signal)=>done({code,signal}));
    }));
  }catch(e){error=e.message;}
  const durationMs=performance.now()-start;
  const result={schema:'qsol.vanillajs.targeted-browser-execution.v1',...executionOutcome({started,code,error}),startedAt,completedAt:new Date().toISOString(),durationMs,exitCode:code,signal,error,
    inputIdentity:identity(inputs),inputs,humanReview:false,
    authority:context.event==='pull_request'?'Owner-authorized PR execution; not an ordinary reusable main receipt':'Explicit owner main dispatch; ordinary reusable receipt admission remains separate',artifactDigest:'External immutable Actions artifact digest must be collected after upload'};
  await writeFile(join(folder,'execution.json'),JSON.stringify(result,null,2)+'\n');
  if(code!==0)process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1;});
