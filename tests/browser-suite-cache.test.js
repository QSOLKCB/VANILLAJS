// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {QUALIFIED_BUN} from '../scripts/js-runtime.mjs';
import {hash,gitBlob,identity,jsDependencies,assetDependencies,closures,resolveLocal,validateInventory} from '../scripts/browser-dependencies.mjs';
import {sourceProfile,SUITES,executionReceipt,executionPlan} from '../scripts/browser-suite-cache.mjs';
import {decide,producerAllowed,validateExecution,sourceBoundToTree,unpackArtifact,auditAuthority,loadMainExecutions,RECEIPT_KIND,ARTIFACT_PREFIX,OWNER_CONTROLLED_MODEL,INDEPENDENT_REVIEW_MODEL} from '../scripts/browser-receipt-authority.mjs';
const environment={node:'22',playwright:'1.64.0',chromium:'156',platform:'linux',arch:'x64',imageVersion:'image1'};
function fixture(){
  const files={'modules/math/index.js':'export const x=1;','modules/navigation/index.js':'export const route=1;','index.html':'<script type="module" src="./demos/home/app.js"></script>','service-worker.js':'// generated','offline/register.js':'// registration'};
  const suites={};for(const group of SUITES){suites[group]={roots:['demos/'+group+'/'],consumes:['donor','editor'].includes(group)?['donor','editor']:[group],serviceWorker:group!=='worlds'};files['demos/'+group+'/app.js']=`import {x} from '../../modules/${group==='worlds'?'navigation':'math'}/index.js';`;}
  const policy={suites,contracts:{'modules/math/':['oracle.py','contract.md','fixture.json']},opaqueRuntime:{'offline/register.js':{sha256:hash(files['offline/register.js']),roots:[]}},workerTemplateSHA256:hash('template')};
  const extra={'oracle.py':'oracle 1','contract.md':'contract 1','fixture.json':'domain 1','scripts/service-worker.template.js':'template',shared:[],tests:Object.fromEntries(SUITES.map(g=>[g,[]]))};
  return {files,policy,extra};
}
function compute(f,env=environment){return closures({files:Object.entries(f.files).map(([path,s])=>({path,sha256:hash(s)})),sources:f.files,policy:f.policy,extra:f.extra,environment:env});}
const changed=(a,b)=>SUITES.filter(g=>a[g].fingerprint!==b[g].fingerprint);
const trusted={ok:true,reason:'fixture authority, not live GitHub'};
const qualify=p=>[1,2,3].map(run=>({run,fingerprint:p.fingerprint}));
test('Bun and JavaScriptCore identity changes reject Node execution reuse without rewriting historical inputs',()=>{
  const original=compute(fixture()),oldBytes=JSON.stringify(original);
  const currentEnvironment={...environment,schema:'qsol.browser.environment.v2',runtime:QUALIFIED_BUN};delete currentEnvironment.node;
  const current=compute(fixture(),currentEnvironment);
  assert.deepEqual(changed(original,current),SUITES);
  for(const group of SUITES)assert.equal(decide({profile:current[group],authority:trusted,executions:qualify(original[group])}).reuse,false);
  for(const key of Object.keys(QUALIFIED_BUN)){
    const altered=structuredClone(currentEnvironment);altered.runtime[key]='changed';
    assert.deepEqual(changed(current,compute(fixture(),altered)),SUITES);
  }
  assert.equal(JSON.stringify(original),oldBytes);
});
test('A/K: three distinct qualified executions reuse; retries and reuse never add evidence',()=>{
  const p=compute(fixture()).worlds;assert.equal(decide({profile:p,authority:trusted,executions:qualify(p)}).reuse,true);
  for(const runs of [[],[1],[1,2],[1,1,1]])assert.equal(decide({profile:p,authority:trusted,executions:runs.map(run=>({run,fingerprint:p.fingerprint}))}).reuse,false);
});
test('B/C: documentation ignored; standalone unreachable math invalidates worker scopes only',()=>{
  const f=fixture(),a=compute(f);f.extra['unrelated.md']='edited';assert.deepEqual(changed(a,compute(f)),[]);
  f.files['modules/unreachable/index.js']='export const exact=1n;';assert.deepEqual(changed(a,compute(f)),SUITES.filter(g=>g!=='worlds'));
});
test('D: reachable runtime invalidates every consumer',()=>{
  const f=fixture(),a=compute(f);f.files['modules/navigation/index.js']='export const route=2;';assert.deepEqual(changed(a,compute(f)),SUITES);
  const b=compute(f);f.files['modules/math/index.js']='export const x=2;';assert.deepEqual(changed(b,compute(f)),SUITES.filter(g=>g!=='worlds'));
});
test('E: oracle code, mathematical contract and domain identity are bound, not expected value alone',()=>{
  for(const file of ['oracle.py','contract.md','fixture.json']){const f=fixture(),a=compute(f);f.extra[file]+='changed';assert.deepEqual(changed(a,compute(f)),SUITES.filter(g=>g!=='worlds'));}
});
test('F: unknown imports, missing source, new unclassified packages and unsupported syntax fail closed',()=>{
  for(const code of ["import(name);","import('./missing.js');","import x from 'external';","import('./math.js',{});","new Worker(url);","eval(code);","document.createElement(tag);","new URL('./data.json',import.meta.url);","import('\\x2e/hidden.js');"]){
    const f=fixture();f.files['demos/worlds/app.js']=code;const p=compute(f).worlds;
    assert.ok(p.issues.length,code);assert.equal(decide({profile:p,authority:trusted,executions:qualify(p)}).reuse,false);
  }
  const f=fixture();f.files['new-shared.js']='export const x=1;';for(const p of Object.values(compute(f)))assert.ok(p.issues.some(x=>x.includes('unclassified')));
  assert.throws(()=>resolveLocal('modules/a.js','../../escape.js'));
  assert.throws(()=>validateInventory([{path:'../x',sha256:'a'.repeat(64)}]));
});
test('G/H: scoped harness and all execution environment inputs invalidate identities',()=>{
  const f=fixture(),a=compute(f);f.extra.tests.worlds=[{path:'test.js',sha256:hash('new requirement')}];assert.deepEqual(changed(a,compute(f)),['worlds']);
  for(const key of Object.keys(environment))assert.deepEqual(changed(a,compute(f,{...environment,[key]:'changed'})),SUITES);
  f.extra.shared=[{path:'verifier.js',sha256:hash('changed verifier')}];assert.deepEqual(changed(a,compute(f)),SUITES);
});
test('M: cross-suite imports and generated service-worker/index dependencies are explicit',()=>{
  for(const path of ['demos/editor/app.js','demos/donor/app.js','service-worker.js','index.html']){
    const f=fixture(),a=compute(f);f.files[path]+='\n//changed';assert.deepEqual(changed(a,compute(f)),SUITES.filter(g=>g!=='worlds'));
  }
  const f=fixture();f.policy.suites.donor.serviceWorker=false;f.policy.suites.editor.serviceWorker=false;
  const a=compute(f);f.files['demos/editor/app.js']+='\n//change';const groups=changed(a,compute(f));assert.ok(groups.includes('donor')&&groups.includes('editor'));
});
test('literal static/re-export/dynamic imports, comments, strings, cycles and resource syntax',()=>{
  assert.deepEqual(jsDependencies(`// import('bad')\nconst text="import('bad')";import x from './a.js';export {x} from './b.js';await import('./c.js');`).imports,['./a.js','./b.js','./c.js']);
  assert.ok(jsDependencies('const x=`${import(name)}`').issues.length);
  assert.deepEqual(assetDependencies('x.html','<script type="module" src="./a.js"></script><link rel="stylesheet" href="a.css">').imports,['./a.js','./a.css']);
  assert.ok(assetDependencies('x.html','<script>import(x)</script>').issues.length);
  const f=fixture();f.files['modules/navigation/index.js']="import './cycle.js';";f.files['modules/navigation/cycle.js']="export * from './index.js';";assert.deepEqual(compute(f).worlds.issues,[]);
});
function authenticatedFixture(model=OWNER_CONTROLLED_MODEL){
  const row={path:'scripts/browser-suite-cache.mjs',sha256:hash('verified'),gitBlob:gitBlob('verified')};
  const inputs={shared:[row],tests:[],runtime:[],requirements:[]};
  const run={id:1,run_attempt:1,head_sha:'a'.repeat(40),event:'push',head_branch:'main',repository:{full_name:'QSOLKCB/VANILLAJS'},path:'.github/workflows/flight-lab.yml',status:'completed',conclusion:'success'};
  const receipt={kind:RECEIPT_KIND,governanceModel:model,repository:run.repository.full_name,ref:'refs/heads/main',event:run.event,run:'1',attempt:'1',sha:run.head_sha,workflow:run.path,results:{worlds:{status:'PASS',executed:true,inputs,fingerprint:identity(inputs)}}};
  return {run,receipt,tree:{truncated:false,tree:[{path:row.path,type:'blob',mode:'100644',sha:row.gitBlob}]}};
}
test('I/J: forged metadata, PR producer, source tree substitution, failed/reused run cannot authenticate',()=>{
  const {run,receipt,tree}=authenticatedFixture();assert.equal(validateExecution(receipt,run,receipt.repository,receipt.workflow),true);assert.equal(sourceBoundToTree(receipt,tree),true);
  for(const patch of [{ref:'refs/pull/66/merge'},{event:'pull_request'},{repository:'fork/repo'},{sha:'b'.repeat(40)},{run:'2'},{attempt:'2'}])assert.equal(validateExecution({...receipt,...patch},run,receipt.repository,receipt.workflow),false);
  assert.equal(validateExecution(receipt,{...run,conclusion:'failure'},receipt.repository,receipt.workflow),false);
  const bad=structuredClone(receipt);bad.results.worlds.inputs.shared[0].sha256=hash('forged');assert.equal(validateExecution(bad,run,receipt.repository,receipt.workflow),false);
  assert.equal(sourceBoundToTree(receipt,{...tree,truncated:true}),false);assert.equal(sourceBoundToTree(receipt,{tree:[]}),false);
  assert.equal(producerAllowed({repository:receipt.repository,ref:'refs/pull/66/merge',event:'pull_request'}),false);
  assert.throws(()=>executionReceipt({repository:receipt.repository,ref:'refs/pull/66/merge',event:'pull_request'},compute(fixture()),SUITES));
});
const zip=(data,name='execution.json')=>{const p=spawnSync('python3',['-c',"import io,sys,zipfile\nb=io.BytesIO()\nwith zipfile.ZipFile(b,'w') as z:z.writestr(sys.argv[1],sys.stdin.buffer.read())\nsys.stdout.buffer.write(b.getvalue())",name],{input:JSON.stringify(data)});assert.equal(p.status,0);return p.stdout;};
test('I: corrupt, oversized, wrong digest or wrong ZIP membership never authenticates',()=>{
  const {receipt}=authenticatedFixture(),bytes=zip(receipt);assert.deepEqual(unpackArtifact(bytes,'sha256:'+hash(bytes)),receipt);
  assert.throws(()=>unpackArtifact(bytes,'sha256:'+'0'.repeat(64)));
  const wrong=zip(receipt,'../execution.json');assert.throws(()=>unpackArtifact(wrong,'sha256:'+hash(wrong)));
  assert.throws(()=>unpackArtifact(Buffer.from('bad zip'),'sha256:'+hash('bad zip')));
  assert.throws(()=>unpackArtifact(Buffer.alloc(1048577),'sha256:'+'0'.repeat(64)));
});
function reviewedPolicy(){
  const rules=[{type:'pull_request',parameters:{required_approving_review_count:1,dismiss_stale_reviews_on_push:true}},
    {type:'non_fast_forward'},{type:'deletion'}].map(rule=>({...rule,ruleset_id:28804290}));
  const rulesets=[{id:28804290,target:'branch',enforcement:'active',bypass_actors:[],conditions:{ref_name:{include:['~DEFAULT_BRANCH'],exclude:[]}},rules:structuredClone(rules)}];
  return {rules,classic:{},rulesets};
}
test('trust audit fails closed on absent protection, unreadable API or no required review',async()=>{
  assert.equal((await auditAuthority(async()=>({protected:false}))).ok,false);
  assert.equal((await auditAuthority(async path=>{
    if(path.endsWith('/branches/main'))
      return {name:'main',protected:false,commit:{sha:'a'.repeat(40)}};
    throw Error('unprotected main must fail before looking for receipts');
  })).ok,false,'success on unprotected main cannot establish approved review');
  assert.equal((await auditAuthority(async path=>{
    if(path.endsWith('/rules/branches/main'))
      return reviewedPolicy().rules;
    if(path.endsWith('/rulesets/28804290'))return reviewedPolicy().rulesets[0];
    if(path.endsWith('/branches/main'))return {name:'main',protected:true};
    throw Error('classic unavailable');
  })).ok,true);
  assert.equal((await auditAuthority(async()=>{throw Error('401');})).ok,false);
  assert.equal((await auditAuthority(async()=>({protected:true}))).ok,false);
  const policy={repository:'QSOLKCB/VANILLAJS',workflow:'.github/workflows/flight-lab.yml'};
  const loaded=await loadMainExecutions({policy,api:async()=>({protected:false}),download:()=>{throw Error('must not download');}});assert.deepEqual(loaded.executions,[]);
});
function immutableFixture(hiddenBypass=false,model=INDEPENDENT_REVIEW_MODEL){
  const {run,receipt,tree}=authenticatedFixture(model),policy=reviewedPolicy();
  if(hiddenBypass)delete policy.rulesets[0].bypass_actors;
  tree.sha='b'.repeat(40);
  receipt.authorityDigest=identity({schema:4,governanceModel:model,...policy,visibility:[{ruleset:28804290,bypassActors:hiddenBypass?'NOT_EXPOSED':'OBSERVED_EMPTY'}]});const bytes=zip(receipt);
  const pr={number:158,state:'closed',merged:true,user:{id:1,login:'author',type:'User'},head:{sha:'c'.repeat(40)},
    merged_at:'2026-12-01T00:00:00Z',merge_commit_sha:run.head_sha,base:{ref:'main',repo:{full_name:receipt.repository}}};
  const reviewer={id:2,login:'reviewer',type:'User'},reviews=[{id:3,user:reviewer,state:'APPROVED',
    commit_id:pr.head.sha,submitted_at:'2026-11-30T00:00:00Z'}];
  const api=async p=>{
    if(p.endsWith('branches/main'))return p.includes('/rules/')?policy.rules:{protected:true};
    if(p.endsWith('/rulesets/28804290'))return policy.rulesets[0];
    if(p.endsWith('/protection'))return policy.classic;
    if(p.includes('/runs?'))return {workflow_runs:[run]};
    if(p.includes('/artifacts?'))return {artifacts:[{id:9,name:ARTIFACT_PREFIX+'1-1',expired:false,digest:'sha256:'+hash(bytes),workflow_run:{id:1,head_sha:run.head_sha,head_branch:'main'}}]};
    if(p.includes('/pulls?'))return [pr];
    if(p.endsWith('/pulls/158'))return pr;
    if(p.includes('/reviews?'))return reviews;
    if(p.endsWith('/collaborators/reviewer/permission'))return {permission:'write',user:reviewer};
    if(p.includes('/git/commits/'))return {sha:run.head_sha,tree:{sha:tree.sha}};
    if(p.includes('/git/trees/'))return tree;
    throw Error(p);
  };
  return {run,receipt,tree,policy,pr,reviews,bytes,api,load:patch=>loadMainExecutions({policy:{repository:receipt.repository,workflow:receipt.workflow,authorityModel:model},api,download:async()=>bytes,...patch})};
}
test('immutable artifact is selected by authoritative run, never restored cache metadata',async()=>{
  const f=immutableFixture();
  const loaded=await f.load();assert.equal(loaded.authority.ok,true);assert.equal(loaded.executions.length,1);
  assert.equal(loaded.producerReviews[0].qualification.approvals[0].reviewId,3);
  assert.equal(loaded.producerReviews[0].qualification.head,f.pr.head.sha);
  const corrupt=await f.load({download:async()=>Buffer.from('forged PR cache')});assert.equal(corrupt.executions.length,0);
  const missing=await f.load({api:async p=>p.includes('/artifacts?')?{artifacts:[]}:f.api(p)});assert.equal(missing.executions.length,0);
});
test('full source policies bind approval changes and reject new bypass or inactive rules',async()=>{
  for(const mutate of [p=>p.rulesets[0].rules[0].parameters.dismiss_stale_reviews_on_push=false,
    p=>p.rulesets[0].conditions.ref_name.include=['refs/heads/main'],
    p=>p.rulesets[0].rules[0].parameters.required_approving_review_count=2,
    p=>p.rulesets[0].bypass_actors.push({actor_id:1}),p=>p.rulesets[0].enforcement='disabled']){
    const f=immutableFixture();mutate(f.policy);assert.equal((await f.load()).executions.length,0,String(mutate));
  }
});
test('unreadable ruleset source cannot qualify even alongside classic approval controls',async()=>{
  const f=immutableFixture();f.policy.classic={required_pull_request_reviews:{required_approving_review_count:1}};
  const r=await f.load({api:async p=>{if(p.includes('/rulesets/'))throw Error('GitHub 403 '+p);return f.api(p);}});
  assert.equal(r.authority.ok,false);assert.equal(r.executions.length,0);assert.match(r.authority.reason,/403/);
});
test('classic review protection remains a fallback with no effective rules source',async()=>{
  const r=await auditAuthority(async p=>{if(p.endsWith('/rules/branches/main'))throw Error('GitHub 404 '+p);if(p.endsWith('/protection'))return classicPolicy();return {protected:true};});
  assert.equal(r.ok,true);assert.match(r.policyDigest,/^[a-f0-9]{64}$/);
});
function classicPolicy(){
  return {required_pull_request_reviews:{required_approving_review_count:1,dismiss_stale_reviews:true,
    bypass_pull_request_allowances:{users:[],teams:[],apps:[]}},enforce_admins:{enabled:true},
    allow_force_pushes:{enabled:false},allow_deletions:{enabled:false}};
}
test('direct authority audit rejects incomplete effective protection controls before receipt lookup',async()=>{
  for(const mutate of [p=>p.rules[0].parameters.dismiss_stale_reviews_on_push=false,
    p=>p.rules[0].parameters.required_approving_review_count=0,
    p=>p.rules[0].parameters.required_approving_review_count=1.5,
    p=>p.rules.splice(1,1),p=>p.rules.splice(2,1)]){
    const f=immutableFixture();mutate(f.policy);
    const r=await f.load({download:()=>{throw Error('weak policy must fail before artifact download');}});
    assert.equal(r.authority.ok,false,String(mutate));assert.deepEqual(r.executions,[]);
  }
});
test('classic fallback requires explicit no-bypass and all equivalent review controls',async()=>{
  for(const mutate of [p=>p.required_pull_request_reviews.dismiss_stale_reviews=false,
    p=>p.required_pull_request_reviews.required_approving_review_count=0,
    p=>p.enforce_admins.enabled=false,p=>p.allow_force_pushes.enabled=true,p=>p.allow_deletions.enabled=true,
    p=>delete p.required_pull_request_reviews.bypass_pull_request_allowances,
    ...['users','teams','apps'].map(key=>p=>p.required_pull_request_reviews.bypass_pull_request_allowances[key].push({id:1}))]){
    const classic=classicPolicy();mutate(classic);
    const r=await auditAuthority(async p=>{if(p.endsWith('/rules/branches/main'))throw Error('GitHub 404 '+p);if(p.endsWith('/protection'))return classic;return {protected:true};},{model:INDEPENDENT_REVIEW_MODEL});
    assert.equal(r.ok,false,String(mutate));
  }
});
test('read-only ruleset omission is unknown bypass visibility, never an empty policy claim',async()=>{
  const f=immutableFixture();delete f.policy.rulesets[0].bypass_actors;
  const a=await auditAuthority(f.api,{model:INDEPENDENT_REVIEW_MODEL});assert.equal(a.ok,true);assert.equal(a.snapshot.schema,4);
  assert.deepEqual(a.snapshot.visibility,[{ruleset:28804290,bypassActors:'NOT_EXPOSED'}]);
  assert.equal(Object.hasOwn(a.snapshot.rulesets[0],'bypass_actors'),false);
  assert.ok(a.trustLimitations.some(reason=>reason.includes('no empty-bypass claim')));
  assert.notEqual(a.policyDigest,f.receipt.authorityDigest,'different visibility is a different authority domain');
});
test('limited policy visibility admits reuse only with actual independent producer approval',async()=>{
  const f=immutableFixture(true),r=await f.load();assert.equal(r.authority.ok,true);assert.equal(r.executions.length,1);
  assert.deepEqual(r.authority.snapshot.visibility,[{ruleset:28804290,bypassActors:'NOT_EXPOSED'}]);
  f.reviews.length=0;const missing=await f.load();assert.equal(missing.executions.length,0);
  assert.match(missing.diagnostics.join(' '),/independent exact-head approvals/);
});
test('merged Flight producer without qualified independent exact-head approval cannot be reused',async()=>{
  for(const mutate of [f=>f.reviews.length=0,f=>f.reviews[0].commit_id='d'.repeat(40),
    f=>f.reviews[0].user=f.pr.user,f=>f.reviews[0].user.type='Bot',f=>f.reviews[0].state='DISMISSED',
    f=>f.reviews[0].submitted_at='2026-12-02T00:00:00Z']){
    const f=immutableFixture();mutate(f);const r=await f.load();
    assert.equal(r.executions.length,0,String(mutate));assert.match(r.diagnostics.join(' '),/approval/);
  }
});
test('inaccessible reviewer permissions reject admission while preserving read-only policy access',async()=>{
  const f=immutableFixture(),r=await f.load({api:p=>p.includes('/collaborators/')?Promise.reject(Error('GitHub 403 '+p)):f.api(p)});
  assert.equal(r.authority.ok,true);assert.equal(r.executions.length,0);assert.match(r.diagnostics.join(' '),/approval/);
});
test('effective rules without immutable source IDs fail closed',async()=>{
  const f=immutableFixture();delete f.policy.rules[0].ruleset_id;assert.equal((await f.load()).authority.ok,false);
});
test('direct push without exact merged PR binding cannot supply Flight evidence',async()=>{
  for(const mutate of [p=>p.merged_at=null,p=>p.merge_commit_sha='f'.repeat(40),p=>p.base.ref='topic',p=>p.base.repo.full_name='fork/other']){
    const f=immutableFixture();mutate(f.pr);const r=await f.load();assert.equal(r.executions.length,0);assert.match(r.diagnostics.join(' '),/merged PR/);
  }
});
test('L: manual full-browser selects all seven regardless of qualification',()=>{
  const profiles=compute(fixture()),receipts=[1,2,3].map(run=>({run,results:Object.fromEntries(SUITES.map(g=>[g,{fingerprint:profiles[g].fingerprint,inputs:profiles[g].inputs}]))}));
  assert.equal(Object.values(executionPlan(profiles,trusted,receipts)).filter(x=>x.reuse).length,7);
  assert.equal(Object.values(executionPlan(profiles,trusted,receipts,true)).filter(x=>x.reuse).length,0);
});
test('workflow retains mandatory gates, main-only artifact publication and no PR-scoped witness restore',async()=>{
  const yaml=await readFile(new URL('../.github/workflows/flight-lab.yml',import.meta.url),'utf8');
  const tooling=await readFile(new URL('../.github/actions/flight-tooling/action.yml',import.meta.url),'utf8');
  for(const command of ['bun test --timeout 120000 ./tests/*.test.js','bun scripts/check.js','bun scripts/build.js','bun scripts/verify-offline.js','scripts/ci_invariant_oracle.py --check','full_browser:'])assert.ok(yaml.includes(command),command);
  assert.match(tooling,/run: bun scripts\/flight-browser-preflight\.mjs/);
  assert.equal(yaml.split('uses: ./.github/actions/flight-tooling').length-1,2);
  assert.doesNotMatch(yaml+tooling,/actions\/cache\/(restore|save)@/);
  assert.match(yaml,/github.ref == 'refs\/heads\/main'.*BROWSER_PUBLISH_EXECUTION/);
});

test('seven hosted workers retain timeout headroom and only a complete plan can stage Pages',async()=>{
  const yaml=await readFile(new URL('../.github/workflows/flight-lab.yml',import.meta.url),'utf8');
  const browser=yaml.split('\n  chromium:\n')[1].split('\n  verify:\n')[0];
  const verify=yaml.split('\n  verify:\n')[1].split('\n  deploy:\n')[0];
  const deploy=yaml.split('\n  deploy:\n')[1];
  assert.match(browser,/timeout-minutes: 45/);
  assert.match(browser,/fail-fast: false\n      max-parallel: 7/);
  assert.match(browser,/run: bun scripts\/browser-suite-cache\.mjs worker "\$SHARD"/);
  assert.match(verify,/needs: \[prepare, chromium\]\n    if: always\(\)/);
  assert.match(verify,/run: bun scripts\/browser-suite-cache\.mjs finish/);
  const gate=verify.split('        run: |\n')[1].split('\n      - uses:')[0];
  for(const prepared of ['success','failure','cancelled','skipped'])
    for(const workers of ['success','failure','cancelled','skipped'])
      for(const shards of ['[]','["play"]','']){
        const ran=spawnSync('bash',['-c',gate],{env:{PREPARED:prepared,WORKERS:workers,SHARDS:shards}});
        assert.equal(ran.status===0,prepared==='success'&&(shards==='[]'?workers==='skipped':Boolean(shards)&&workers==='success'));
      }
  assert.doesNotMatch(yaml,/continue-on-error:/,'verification failures must fail the job');
  assert.match(verify,/- name: Publish immutable real executions on verified main only\n        if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request' && env\.BROWSER_PUBLISH_EXECUTION == 'true'\n/);
  assert.match(verify,/- name: Stage verified Pages artifact\n        if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'\n/);
  assert.match(deploy,/^    if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'\n    needs: verify\n/m);
  assert.doesNotMatch(deploy,/always\(\)|failure\(\)|cancelled\(\)/,'deployment keeps the implicit success gate');
});

test('independent Python fixture agrees on finite closure and qualification cases',async()=>{
  const input=JSON.parse(await readFile(new URL('./fixtures/ci-invariant-001-input.json',import.meta.url),'utf8'));
  const expected=JSON.parse(await readFile(new URL('./fixtures/ci-invariant-001-expected.json',import.meta.url),'utf8'));
  assert.equal(expected.inputSHA256,hash(await readFile(new URL('./fixtures/ci-invariant-001-input.json',import.meta.url))));
  for(const group of input.groups){
    const visited=new Set([group]);let count=-1;
    while(count!==visited.size){count=visited.size;for(const node of [...visited])for(const dependency of input.graph[node])visited.add(dependency);}
    const closure=input.workerConsumers.includes(group)?Object.keys(input.graph).sort():[...visited].sort();
    assert.deepEqual(closure,expected.closures[group]);
  }
  const profile=compute(fixture()).worlds;
  input.qualificationCases.forEach((runs,i)=>assert.equal(decide({profile,authority:trusted,executions:runs.map(run=>({run,fingerprint:profile.fingerprint}))}).reuse,expected.qualifies[i]));
});

test('changed reachable executable cannot qualify until its closure audit is reviewed',()=>{
  const f=fixture();f.policy.auditedRuntime=Object.fromEntries(Object.entries(f.files).filter(([p])=>p.endsWith('.js')).map(([p,s])=>[p,hash(s)]));
  assert.deepEqual(compute(f).worlds.issues,[]);
  f.files['modules/navigation/index.js']+='\n// changed';const p=compute(f).worlds;
  assert.ok(p.issues.some(i=>i.includes('unreviewed executable')));
  assert.equal(decide({profile:p,authority:trusted,executions:qualify(p)}).reuse,false);
});
