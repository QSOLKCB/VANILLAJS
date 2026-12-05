// SPDX-License-Identifier: Apache-2.0
// Separately pinned PR executions become eligible only after owner promotion.
// No browser launch, arbitrary cache discovery, or execution receipt creation.
import assert from 'node:assert/strict';
import {readFile,lstat} from 'node:fs/promises';
import {join,resolve,posix} from 'node:path';
import {spawnSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {hash,identity,gitBlob,jsDependencies} from './browser-dependencies.mjs';
import {auditAuthority,OWNER_CONTROLLED_MODEL} from './browser-receipt-authority.mjs';
import {readVerifiedPackage} from './ci-historical-workload.mjs';
import {QUALIFIED_BUN,assertQualifiedBun} from './js-runtime.mjs';
export const TARGETED_ADMISSION_POLICY='qsol.vanillajs.authority.owner-promoted-targeted-evidence.v1';
export const TARGETED_ADMISSION_DOMAIN='ORIGINAL_NODE_PROMOTED_TARGETED_EVIDENCE_WITH_SEPARATE_BUN_ORCHESTRATION_V1';
export const TARGETED_MANIFEST_SHA256='a1449accdcc61efe855507ec5f1ced1fc0f4598ee24983079527c6ceafe8efd9';
const ROOT=resolve(import.meta.dirname,'..'),REPOSITORY='QSOLKCB/VANILLAJS';
const SOURCE='30a435cfb66c30dc2dd1b160ce215c0a4294a998',TREE='4c594275a20729eddf6c11e01ad1b6d9f108d744',CHECKOUT='5dbfdcaa55d386e5d111d70128a266f237f27983',DELIVERY='75c5ffce268632195692489bbb218eb71b8dd4dc';
const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const names=new Map([['.github/workflows/alien-math-freeze.yml','browser-race'],['.github/workflows/racing-lab.yml','racing-browser'],['.github/workflows/dreamline.yml','dreamline']]);
const proofs=new WeakMap(),need=(v,m)=>assert.ok(v,m),same=(a,b,m)=>assert.equal(identity(a),identity(b),m);
const safe=p=>typeof p==='string'&&/^[A-Za-z0-9._/-]+$/.test(p)&&!p.startsWith('/')&&!p.split('/').some(c=>!c||c==='.'||c==='..');
const excluded=new Set(['README.md','ROADMAP.md','docs/CI_INVARIANT_002.md','docs/THIRD-DIMENSION-RECOVERY.md']);
const overrides=['NODE_OPTIONS','BUN_OPTIONS','TZ','PLAYWRIGHT_CHROMIUM_EXECUTABLE','PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'];
function selected(manifest,entry){
  need(hash(JSON.stringify(manifest,null,2)+'\n')===TARGETED_MANIFEST_SHA256,'targeted admission manifest identity differs');
  need(manifest?.schema==='qsol.vanillajs.owner-promoted-targeted-admissions.v1'&&manifest.policy===TARGETED_ADMISSION_POLICY&&manifest.status==='CONDITIONAL_ON_OWNER_PROMOTION','unadmitted targeted policy');
  need(manifest.ownerDirective==='THIRD-DIMENSION-OWNER-CONTROLLED-2026-12-05'&&manifest.repository===REPOSITORY&&manifest.pullRequest===159&&manifest.domain===TARGETED_ADMISSION_DOMAIN,'targeted owner policy identity differs');
  same(manifest.producer,{sha:SOURCE,tree:TREE,syntheticCheckout:CHECKOUT,deliverySHA:DELIVERY},'pinned original producer differs');
  same(manifest.promotionExcludedPaths,[...excluded],'promotion exclusions changed');need(manifest.promotionExcludedPrefix==='evidence/','promotion excluded namespace changed');
  need(manifest.entries?.length===3&&new Set(manifest.entries.map(e=>e.workflow)).size===3,'exact three-workload inventory required');
  for(const e of manifest.entries)need(names.get(e.workflow)===e.job,'unadmitted targeted workload');
  const found=manifest.entries.find(e=>e.workflow===entry?.workflow&&e.job===entry?.job);need(found,'workload outside targeted admission');same(found,entry,'transferred targeted admission entry');
}
function inventory(rows){
  need(Array.isArray(rows)&&rows.length>0&&rows.length<=10000,'source inventory quota');const seen=new Set();
  for(const row of rows){need(safe(row.path)&&!seen.has(row.path)&&SHA.test(row.gitBlob)&&row.mode==='100644','invalid or executable/symlink source inventory');seen.add(row.path);}
  return rows.filter(row=>!excluded.has(row.path)&&!row.path.startsWith('evidence/')).sort((a,b)=>a.path.localeCompare(b.path));
}
/** Private, input-bound source proof. Only actual byte checks create a handle. */
export function qualifyTargetedSources({manifest,entry,report,currentManifest,originalFiles,currentFiles,promotedFiles,originalInventory,promotedInventory,promotedRevision,targetFiles,qualification,qualificationSHA256,environment={},runtime=QUALIFIED_BUN,forceFull=false}){
  selected(manifest,entry);need(!forceFull,'manual full-run override cannot reuse');same(runtime,QUALIFIED_BUN,'unqualified Bun runtime');
  need(!overrides.some(key=>environment[key]),'unadmitted target execution environment override');
  need(report?.inputIdentity===identity(report.inputs)&&report.inputIdentity===entry.report.inputIdentity,'original input identity differs');
  same(currentManifest,report.inputs.package.manifest,'complete current offline package differs');
  need(hash(JSON.stringify(currentManifest,null,2)+'\n')===entry.packageManifestSHA256&&report.inputs.package.manifestSHA256===entry.packageManifestSHA256,'complete package digest differs');
  const original=inventory(originalInventory),promoted=inventory(promotedInventory);same(promoted,original,'promoted executable/package source inventory differs from original producer');
  // Explicit original build excludes only these documentation/evidence paths.
  // All other tracked sources, including public docs, generators and workflows,
  // must match; this is complete inventory equality, not a changed-file heuristic.
  need(Array.isArray(entry.closure)&&entry.closure.length>0&&entry.closure.length<=64,'bounded host closure required');
  const paths=entry.closure.map(r=>r.path).sort();need(paths.includes(entry.harness)&&new Set(paths).size===paths.length,'harness omitted or duplicate host source');
  for(const files of [originalFiles,currentFiles,promotedFiles])same(Object.keys(files).sort(),paths,'observed host closure inventory differs');
  const consumed=new Set();
  for(const row of entry.closure){
    need(safe(row.path)&&DIGEST.test(row.sha256)&&SHA.test(row.gitBlob),'invalid host closure pin');
    for(const files of [originalFiles,currentFiles,promotedFiles])need(hash(files[row.path])===row.sha256&&gitBlob(files[row.path])===row.gitBlob,'host source or new dependency differs: '+row.path);
    const d=jsDependencies(Buffer.from(currentFiles[row.path]).toString());same(d.imports,row.imports,'host import closure changed');same(d.issues,row.issues,'unreviewed dynamic/resource boundary changed');
    for(const spec of d.imports){if(spec.startsWith('node:'))continue;need(spec.startsWith('.'),'unadmitted host import namespace');
      // These two literals occur inside page.evaluate, so their origin is the
      // admitted /demos/dreamline document, not the Node harness directory.
      const base=row.path==='scripts/dreamline/offline-play.mjs'?'demos/dreamline':posix.dirname(row.path);
      const target=posix.normalize(posix.join(base,spec));need(paths.includes(target),'host closure edge escaped inventory');consumed.add(target);}
    const expectedIssues=row.path===entry.harness&&entry.job!=='dreamline'?['unmodeled URL resource','unmodeled execution/resource require']:[];
    same(d.issues,expectedIssues,'unknown dynamic execution or resource boundary');
    const binding=report.inputs.hostInputs.files.find(r=>r.path===row.path)??report.inputs.package.manifest.files.find(r=>r.path===row.path);
    need(binding?.sha256===row.sha256,'source not bound by original execution or package');
  }
  same([...consumed,entry.harness].sort(),paths,'disconnected or missing host closure member');
  same(Object.keys(targetFiles).sort(),entry.targets.map(r=>r.path).sort(),'declared execution target inventory differs');
  for(const row of entry.targets)need(hash(targetFiles[row.path])===row.sha256,'declared workflow/tooling target changed: '+row.path);
  need(qualificationSHA256===manifest.qualification.sha256,'separate Bun fixture bytes changed');
  need(qualification?.kind==='qsol.vanillajs.bun-browser-qualification.v1'&&qualification.status==='EXECUTED'&&qualification.passed===true&&qualification.historicalWorkloads===0,'separate Bun orchestration fixture did not execute successfully');
  same(qualification.runtime,QUALIFIED_BUN,'separate fixture runtime differs');same(qualification.checks,manifest.qualification.checks,'separate fixture check inventory differs');need(qualification.checks.length===7,'seven original fixture checks required');
  need(qualification.platform==='linux'&&qualification.arch==='x64'&&qualification.playwright==='1.64.0'&&qualification.chromium==='156.0.8078.4','separate fixture execution domain differs');
  need(qualification.browserExecutable?.revision==='1248'&&qualification.browserExecutable.sha256===report.inputs.environment.chromiumSHA256,'separate fixture browser binary differs');
  need(qualification.tooling?.status==='VERIFIED'&&qualification.tooling.nodeExecutableRequired===false&&qualification.tooling.npmRequired===false&&qualification.tooling.lifecycleScriptsExecuted===false,'separate fixture tooling admission differs');
  need(SHA.test(promotedRevision?.sha??'')&&SHA.test(promotedRevision?.tree??''),'promoted source revision missing');
  const proof=Object.freeze({kind:'TARGETED_SOURCE_PROOF',workflow:entry.workflow});proofs.set(proof,{manifest:identity(manifest),promotion:structuredClone(promotedRevision),entry:identity(entry),inputs:report.inputIdentity,package:entry.packageManifestSHA256});return proof;
}
export function qualifyTargetedAdmission({manifest,entry,run,job,artifact,report,archiveSHA256,reportSHA256,logSHA256,authority,pr,main,mergeCommit,comparison,sourceProof,requestedEnvironment=report?.inputs?.environment,now=Date.now()}){
  selected(manifest,entry);
  need(authority?.ok===true&&authority.governanceModel===OWNER_CONTROLLED_MODEL,'current protected-main owner authority unavailable');
  need(pr?.number===159&&pr.merged===true&&pr.state==='closed'&&Number.isFinite(Date.parse(pr.merged_at)),'PR159 owner promotion to protected main is required; no browser execution authorized');
  need(pr.base?.ref==='main'&&pr.base?.repo?.full_name===REPOSITORY&&pr.head?.repo?.full_name===REPOSITORY&&pr.head?.sha===DELIVERY&&SHA.test(pr.merge_commit_sha??''),'owner-promoted PR identity differs');
  need(main?.name==='main'&&main.protected===true&&SHA.test(main.commit?.sha??'')&&mergeCommit?.sha===pr.merge_commit_sha&&SHA.test(mergeCommit.tree?.sha??''),'protected-main integration commit unavailable');
  // GitHub's compare response has no head_commit field. Bind the authenticated
  // endpoint URL to both exact revisions, then check its ancestry/count shape.
  need(comparison?.url==='https://api.github.com/repos/'+REPOSITORY+'/compare/'+pr.merge_commit_sha+'...'+main.commit.sha&&
    comparison.base_commit?.sha===pr.merge_commit_sha&&comparison.merge_base_commit?.sha===pr.merge_commit_sha&&comparison.behind_by===0&&
    Number.isSafeInteger(comparison.ahead_by)&&comparison.ahead_by>=0&&comparison.total_commits===comparison.ahead_by&&Array.isArray(comparison.commits)&&comparison.commits.length<=250,
    'promoted commit is not an ancestor of protected main');
  if(main.commit.sha===pr.merge_commit_sha)need(comparison.status==='identical'&&comparison.ahead_by===0&&comparison.commits.length===0,'identical protected-main comparison differs');
  else{need(comparison.status==='ahead'&&comparison.ahead_by>0&&comparison.commits.length>0,'protected main is not ahead of promoted commit');
    if(comparison.commits.length===comparison.total_commits)need(comparison.commits.at(-1)?.sha===main.commit.sha,'comparison terminal main commit differs');}
  const proof=proofs.get(sourceProof);need(proof&&proof.manifest===identity(manifest)&&proof.promotion.sha===pr.merge_commit_sha&&proof.promotion.tree===mergeCommit.tree.sha&&proof.entry===identity(entry)&&proof.inputs===report?.inputIdentity&&proof.package===entry.packageManifestSHA256,'missing, forged or transferred source proof');
  need(Number.isFinite(now)&&Date.parse(pr.merged_at)<=now,'invalid promotion time');
  need(run?.id===entry.run&&run.run_attempt===1&&run.path===entry.workflow&&run.event==='pull_request'&&run.head_sha===SOURCE&&run.head_branch==='codex/ci-invariant-002'&&run.status==='completed'&&run.conclusion==='success'&&run.repository?.full_name===REPOSITORY&&run.head_repository?.full_name===REPOSITORY,'original successful run differs');
  need(job?.id===entry.jobId&&job.run_id===entry.run&&job.run_attempt===1&&job.head_sha===SOURCE&&job.name===entry.job&&job.status==='completed'&&job.conclusion==='success','original successful job differs');
  need(job.runner_group_name==='GitHub Actions'&&job.runner_name?.startsWith('GitHub Actions'),'original runner was not GitHub-hosted');
  const steps=job.steps?.filter(s=>s.number===entry.executionStep.number&&s.name===entry.executionStep.name);need(steps?.length===1&&steps[0].status==='completed'&&steps[0].conclusion==='success','original browser step did not execute successfully');
  need(artifact?.id===entry.artifact.id&&artifact.name===entry.artifact.name&&artifact.expired===false&&Date.parse(artifact.expires_at)>now&&artifact.workflow_run?.id===entry.run&&artifact.workflow_run.head_sha===SOURCE&&artifact.workflow_run.head_branch==='codex/ci-invariant-002'&&artifact.workflow_run.repository_id===1442976859&&artifact.workflow_run.head_repository_id===1442976859,'original artifact expired or wrong producer');
  need(artifact.digest==='sha256:'+entry.artifact.sha256&&archiveSHA256===entry.artifact.sha256&&reportSHA256===entry.report.sha256&&logSHA256===entry.log.sha256,'original immutable evidence digest differs');
  need(report?.schema==='qsol.vanillajs.targeted-browser-execution.v1'&&report.status==='EXECUTED'&&report.passed===true&&report.executed===true&&report.newWorkloadExecutions===1&&report.exitCode===0&&report.signal===null&&report.error===null,'original browser execution did not pass');
  const i=report.inputs,s=i?.source;
  need(i?.repository===REPOSITORY&&i.workflow===entry.workflow&&i.job===entry.job&&i.harness===entry.harness&&i.harnessSHA256===entry.closure.find(r=>r.path===entry.harness).sha256,'original workload identity differs');
  need(s?.candidateSHA===SOURCE&&s.candidateTree===TREE&&s.checkoutSHA===(entry.job==='dreamline'?SOURCE:CHECKOUT)&&s.checkoutTree===TREE&&s.workflowSHA===CHECKOUT&&s.event==='pull_request'&&s.ref==='refs/pull/159/merge'&&s.run===String(entry.run)&&s.attempt==='1','original producer/checkout/tree differs');
  need(identity(i)===report.inputIdentity&&report.inputIdentity===entry.report.inputIdentity,'original execution input identity differs');
  need(identity(i.environment)===entry.environmentSHA256,'original execution environment differs');same(requestedEnvironment,i.environment,'requested original execution domain differs');
  need(i.environment.node===entry.originalNode&&i.environment.playwright==='1.64.0'&&i.environment.chromium==='Google Chrome for Testing 156.0.8078.4'&&i.environment.runner?.environment==='github-hosted','original runtime/browser attribution differs');
  return {schema:'qsol.vanillajs.historical-workload-decision.v1',status:'REUSED',execute:false,executed:false,reused:true,archival:false,required:true,scopeSatisfied:true,cycles:0,humanReview:false,
    policy:TARGETED_ADMISSION_POLICY,governanceModel:OWNER_CONTROLLED_MODEL,environmentScope:TARGETED_ADMISSION_DOMAIN,workflow:entry.workflow,job:entry.job,
    reason:'Owner-promoted exact PR159 execution; unchanged complete package and closed host inputs in the original Node/Chromium domain',originalProducer:structuredClone(s),originalArtifact:{id:artifact.id,digest:artifact.digest},originalReport:{member:entry.report.member,sha256:reportSHA256},environment:structuredClone(i.environment),promotion:{pullRequest:159,deliverySHA:DELIVERY,integratedSHA:pr.merge_commit_sha,integratedTree:mergeCommit.tree.sha,mainSHA:main.commit.sha},
    orchestrationQualification:{status:'EXECUTED',scope:'LOCAL_SOFTWARE_CHROMIUM_SYNTHETIC_ONLY',artifact:structuredClone(manifest.qualification),runtime:QUALIFIED_BUN,historicalWorkloads:0},performance:'ARCHIVAL; no new timing or hardware claim',limitations:manifest.limitations};
}
async function regular(root,path,max=16*1024*1024){need(safe(path),'unsafe admission path');let p=root;for(const part of path.split('/')){p=join(p,part);need(!(await lstat(p)).isSymbolicLink(),'admission symlink');}const st=await lstat(p);need(st.isFile()&&st.size<=max,'admission file type/size');return readFile(p);}
function command(root,name,args,maxBuffer=16*1024*1024){const r=spawnSync(name,args,{cwd:root,encoding:null,maxBuffer,timeout:30000});assert.ifError(r.error);need(r.status===0,'bounded source/evidence read failed: '+String(r.stderr).slice(0,200));return r.stdout;}
const git=(root,...args)=>command(root,'git',args);
async function ensureCommit(root,sha){need(SHA.test(sha),'unsafe source revision');const r=spawnSync('git',['cat-file','-e',sha+'^{commit}'],{cwd:root,stdio:'ignore',timeout:10000});if(r.status!==0)git(root,'fetch','--no-tags','--depth=1','origin',sha);}
function treeInventory(root,sha){return git(root,'ls-tree','-r','--full-tree',sha).toString().trim().split('\n').map(line=>{const m=/^(\d+) blob ([a-f0-9]{40})\t(.+)$/.exec(line);need(m,'unsupported source tree entry');return {mode:m[1],gitBlob:m[2],path:m[3]};});}
export async function admittedTargetedWorkload({root=ROOT,workflow,job,api,authority,environment=process.env,now=Date.now()}={}){
  need(typeof api==='function'&&names.get(workflow)===job,'explicit targeted workflow/job and metadata reader required');
  const raw=await regular(root,'scripts/ci-targeted-admissions.json');need(hash(raw)===TARGETED_MANIFEST_SHA256,'targeted admission manifest changed');const manifest=JSON.parse(raw),entry=manifest.entries.find(e=>e.workflow===workflow);selected(manifest,entry);
  const prefix='repos/'+REPOSITORY+'/';authority??=await auditAuthority(api,{model:OWNER_CONTROLLED_MODEL});need(authority.ok&&authority.governanceModel===OWNER_CONTROLLED_MODEL,'current protected-main owner authority unavailable');
  const pr=await api(prefix+'pulls/159');
  need(pr?.number===159&&pr.merged===true&&pr.state==='closed','PR159 owner promotion to protected main is required; no browser execution authorized');
  need(SHA.test(pr.merge_commit_sha??''),'promoted merge SHA missing');
  const main=await api(prefix+'branches/main');need(SHA.test(main.commit?.sha??''),'main source identity missing');
  const [mergeCommit,comparison,run,jobMetadata,artifact]=await Promise.all([api(prefix+'git/commits/'+pr.merge_commit_sha),api(prefix+'compare/'+pr.merge_commit_sha+'...'+main.commit.sha),api(prefix+'actions/runs/'+entry.run),api(prefix+'actions/jobs/'+entry.jobId),api(prefix+'actions/artifacts/'+entry.artifact.id)]);
  for(const sha of [SOURCE,DELIVERY,pr.merge_commit_sha])await ensureCommit(root,sha);
  need(git(root,'rev-parse',SOURCE+'^{tree}').toString().trim()===TREE,'original Git producer tree differs');
  need(git(root,'rev-parse',pr.merge_commit_sha+'^{tree}').toString().trim()===mergeCommit.tree.sha,'promoted Git/API tree differs');
  // DELIVERY is the exact, known direct child of SOURCE. Inspect the commit
  // object itself; merge-base cannot cross Actions depth-one shallow markers.
  const deliveryParents=git(root,'cat-file','-p',DELIVERY).toString().split('\n\n')[0].split('\n').filter(line=>line.startsWith('parent '));
  same(deliveryParents,['parent '+SOURCE],'pinned delivery ancestry differs');
  const originalInventory=treeInventory(root,SOURCE),promotedInventory=treeInventory(root,pr.merge_commit_sha);
  for(const pin of [manifest.authorization,manifest.proposal,entry.log,entry.metadata])need(hash(await regular(root,pin.path))===pin.sha256,'sealed original evidence changed: '+pin.path);
  const log=gunzipSync(await regular(root,entry.log.path),{maxOutputLength:16*1024*1024}).toString();need(log.includes(entry.job==='dreamline'?SOURCE:CHECKOUT),'original checkout absent from execution log');
  const archive=JSON.parse(command(root,'python3',['scripts/read-flight-owner-archive.py','--archive',entry.artifact.path,'--member',entry.report.member]));const member=archive.members[entry.report.member],report=member.json;
  const files=async revision=>Object.fromEntries(await Promise.all(entry.closure.map(async row=>[row.path,revision?git(root,'show',revision+':'+row.path):await regular(root,row.path)])));
  const [originalFiles,currentFiles,promotedFiles,currentManifest]=await Promise.all([files(SOURCE),files(null),files(pr.merge_commit_sha),readVerifiedPackage(root)]);
  const targetFiles=Object.fromEntries(await Promise.all(entry.targets.map(async row=>[row.path,await regular(root,row.path)])));
  const qualificationRaw=await regular(root,manifest.qualification.path),qualification=JSON.parse(qualificationRaw);
  for(const pin of manifest.qualification.sourceBindings)need(hash(await regular(root,pin.path))===pin.sha256,'separate fixture source changed: '+pin.path);
  need(hash(git(root,'show',SOURCE+':'+workflow))===entry.originalWorkflow.sha256,'original execution workflow changed');
  const sourceProof=qualifyTargetedSources({manifest,entry,report,currentManifest,originalFiles,currentFiles,promotedFiles,originalInventory,promotedInventory,promotedRevision:{sha:pr.merge_commit_sha,tree:mergeCommit.tree.sha},targetFiles,qualification,qualificationSHA256:hash(qualificationRaw),environment,runtime:assertQualifiedBun()});
  return qualifyTargetedAdmission({manifest,entry,run,job:jobMetadata,artifact,report,archiveSHA256:archive.archiveSHA256,reportSHA256:member.sha256,logSHA256:hash(await regular(root,entry.log.path)),authority,pr,main,mergeCommit,comparison,sourceProof,now});
}
