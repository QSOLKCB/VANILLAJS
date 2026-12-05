// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {applyLiveProfile,LIVE_PROFILE} from '../scripts/browser-cache-profile.mjs';
import {hash,identity,closures} from '../scripts/browser-dependencies.mjs';
import {decide} from '../scripts/browser-receipt-authority.mjs';
import {executionPlan,inheritVerifiedCopyAudits,REQUIRED_PASSES,SUITES} from '../scripts/browser-suite-cache.mjs';
const root=new URL('../',import.meta.url);
const baseBytes=await readFile(new URL('scripts/browser-reuse-policy.json',root),'utf8');
const live=JSON.parse(await readFile(new URL(LIVE_PROFILE,root),'utf8'));
test('live browser profile extends frozen policy without changing protection or whole-package boundaries',()=>{
  const base=JSON.parse(baseBytes),before=JSON.stringify(base),policy=applyLiveProfile(baseBytes,live);
  assert.equal(JSON.stringify(base),before);assert.equal(base.qualification,3);
  assert.equal(policy.qualification,1);assert.equal(REQUIRED_PASSES,policy.qualification);
  assert.equal(policy.repository,base.repository);assert.equal(policy.workflow,base.workflow);
  for(const [name,suite]of Object.entries(base.suites)){
    assert.equal(policy.suites[name].serviceWorker,true);
    assert.deepEqual(policy.suites[name].consumes,suite.consumes);
    for(const path of suite.roots)assert.ok(policy.suites[name].roots.includes(path));
    for(const path of suite.scripts)assert.ok(policy.suites[name].scripts.includes(path));
  }
  for(const path of base.shared)assert.ok(policy.shared.includes(path));
  assert.ok(policy.shared.includes(LIVE_PROFILE));
  assert.ok(policy.suites.editor.scripts.includes('scripts/browser-tutorial.js'));
});
test('the live offline-worker pin admits only the inspected bytes and preserves the frozen pin',async()=>{
  const path='scripts/service-worker.template.js';
  const policy=applyLiveProfile(baseBytes,live),template=await readFile(new URL(path,root),'utf8');
  assert.equal(policy.workerTemplateSHA256,hash(template));
  assert.ok(policy.shared.includes(path));
  const archived={...live};delete archived.workerTemplateSHA256;
  assert.equal(applyLiveProfile(baseBytes,archived).workerTemplateSHA256,JSON.parse(baseBytes).workerTemplateSHA256);
  assert.throws(()=>applyLiveProfile(baseBytes,{...live,workerTemplateSHA256:'invalid'}));
  const inputs={files:[{path:'service-worker.js',sha256:hash('generated')}],sources:{'service-worker.js':'generated'},environment:{},
    policy:{suites:{home:{consumes:['home'],roots:['service-worker.js'],serviceWorker:true}},contracts:{},workerTemplateSHA256:policy.workerTemplateSHA256}};
  const changed=closures({...inputs,extra:{[path]:template+'\n'}});
  assert.ok(changed.home.issues.includes('unreviewed worker template'));
});
test('live profile rejects invented fields, changed frozen identity, unsafe paths and mismatched opaque pins',()=>{
  const cases=[x=>x.unknown=true,x=>delete x.qualification,x=>x.qualification=0,x=>x.qualification=2,x=>x.qualification=3,x=>x.qualification='1',x=>x.schema='qsol.browser.live-profile.v1',x=>x.suites.editor.serviceWorker=false,x=>x.basePolicySHA256='0'.repeat(64),x=>x.shared.push('../outside.js'),x=>x.suites.unknown={roots:[],scripts:[]},x=>x.opaqueRuntime[Object.keys(x.opaqueRuntime)[0]].sha256='0'.repeat(64),x=>x.opaqueHarness[Object.keys(x.opaqueHarness)[0]].reason='ignore'];
  for(const mutate of cases){const changed=structuredClone(live);mutate(changed);assert.throws(()=>applyLiveProfile(baseBytes,changed));}
  const changedBase=JSON.parse(baseBytes);changedBase.suites.editor.serviceWorker=false;
  const changedBytes=JSON.stringify(changedBase),changed=structuredClone(live);changed.basePolicySHA256=hash(changedBytes);
  assert.throws(()=>applyLiveProfile(changedBytes,changed),/whole-package/);
  const changedQualification=JSON.parse(baseBytes);changedQualification.qualification=1;
  const changedQualificationBytes=JSON.stringify(changedQualification);
  assert.throws(()=>applyLiveProfile(changedQualificationBytes,{...live,basePolicySHA256:hash(changedQualificationBytes)}),/frozen qualification/);
});
test('live contract extensions add obligations without replacing frozen requirements',()=>{
  const base=JSON.parse(baseBytes),prefix=Object.keys(base.contracts)[0],
    extended={...live,contracts:{[prefix]:['docs/new-contract.md'],'modules/new/':['tests/new.test.js']}},
    policy=applyLiveProfile(baseBytes,extended);
  assert.deepEqual(policy.contracts[prefix],[...base.contracts[prefix],'docs/new-contract.md']);
  assert.deepEqual(policy.contracts['modules/new/'],['tests/new.test.js']);
  const archived={...live};delete archived.contracts;
  assert.deepEqual(applyLiveProfile(baseBytes,archived).contracts,base.contracts);
  for(const contracts of [null,[],{'../escape/':['test.js']},{'modules/new':['test.js']},
    {'modules/new/':[]},{'modules/new/':['../escape.js']},{'modules/new/':['same.js','same.js']}])
    assert.throws(()=>applyLiveProfile(baseBytes,{...live,contracts}));
});
test('one-run live qualification still requires an exact authenticated source and environment match',()=>{
  const qualification=applyLiveProfile(baseBytes,live).qualification;
  const profile={fingerprint:hash('reviewed package and browser environment'),issues:[]},authority={ok:true};
  const execution={run:42,fingerprint:profile.fingerprint};
  const input={profile,authority,qualification,executions:[execution]};
  assert.equal(decide({...input,executions:[]}).reuse,false);
  assert.equal(decide(input).reuse,true);
  assert.deepEqual(decide(input).runs,['42']);
  assert.match(decide(input).reason,/one authenticated main execution/);
  assert.equal(decide({...input,profile:{...profile,fingerprint:hash('changed source or environment')}}).reuse,false);
  assert.equal(decide({...input,authority:{ok:false,reason:'unprotected main'}}).reuse,false);
  assert.equal(decide({...input,forceFull:true}).reuse,false);
  assert.equal(decide({...input,profile:{...profile,issues:['unknown import']}}).reuse,false);
  for(const invalid of [0,2,4,-1,1.5,'1',null,NaN,Infinity]){
    const decision=decide({...input,qualification:invalid});
    assert.equal(decision.reuse,false);assert.match(decision.reason,/unsupported qualification/);
  }
  // Existing frozen-oracle callers retain the historical threshold by default.
  const {qualification:unused,...historical}=input;
  assert.equal(decide(historical).reuse,false);
  assert.equal(decide({...historical,executions:[1,2,3].map(run=>({...execution,run}))}).reuse,true);
});
test('live policy identity invalidates old qualification receipts and reaches all seven suite decisions',()=>{
  const policy=applyLiveProfile(baseBytes,live),historical={...policy,qualification:3};
  const liveClosures=closures({files:[],sources:{},policy,environment:{fixture:true}});
  const historicalClosures=closures({files:[],sources:{},policy:historical,environment:{fixture:true}});
  for(const group of SUITES)assert.notEqual(liveClosures[group].fingerprint,historicalClosures[group].fingerprint);
  const profilesFor=p=>Object.fromEntries(SUITES.map(group=>{
    const inputs={policy:identity(p),tests:[group],environment:{fixture:'browser'}};
    return [group,{inputs,fingerprint:identity(inputs),issues:[]}];
  }));
  const profiles=profilesFor(policy),previous=profilesFor(historical),authority={ok:true};
  const receipt=p=>({run:42,results:Object.fromEntries(SUITES.map(group=>[group,{fingerprint:p[group].fingerprint,inputs:p[group].inputs}]))});
  const plan=(receipts,force=false,qualification=policy.qualification)=>executionPlan(profiles,authority,receipts,force,qualification);
  assert.notEqual(profiles.editor.fingerprint,previous.editor.fingerprint);
  for(const decision of Object.values(plan([])))assert.equal(decision.reuse,false);
  for(const decision of Object.values(plan([receipt(previous)])))assert.equal(decision.reuse,false);
  for(const decision of Object.values(plan([receipt(profiles)])))assert.equal(decision.reuse,true);
  for(const decision of Object.values(plan([receipt(profiles)],true)))assert.equal(decision.reuse,false);
  for(const decision of Object.values(plan([receipt(profiles)],false,2)))assert.equal(decision.reuse,false);
  for(const decision of Object.values(executionPlan(profiles,authority,[receipt(profiles)])))assert.equal(decision.reuse,false);
});
test('exact opaque source pin can describe reviewed local resources; changed or unknown source still executes',()=>{
  const sources={'demos/example/app.js':"fetch('./data.json');",'demos/example/data.json':'{}','service-worker.js':'// generated','index.html':'','offline/register.js':'// local'};
  const policy={suites:{editor:{roots:['demos/example/'],scripts:[],consumes:['editor'],serviceWorker:true}},contracts:{},auditedRuntime:{'demos/example/app.js':hash(sources['demos/example/app.js']),'offline/register.js':hash(sources['offline/register.js'])},opaqueRuntime:{'demos/example/app.js':{sha256:hash(sources['demos/example/app.js']),roots:['demos/example/data.json']}},workerTemplateSHA256:hash('template')};
  const profile=()=>closures({files:Object.entries(sources).map(([path,s])=>({path,sha256:hash(s)})),sources,policy,extra:{'scripts/service-worker.template.js':'template'},environment:{fixture:true}}).editor;
  const first=profile();assert.deepEqual(first.issues,[]);
  assert.equal(decide({profile:first,authority:{ok:false,reason:'unprotected main'},executions:[1,2,3].map(run=>({run,fingerprint:first.fingerprint}))}).reuse,false);
  sources['demos/example/app.js']="fetch('./unknown.json');";
  assert.ok(profile().issues.some(x=>x.includes('unreviewed executable')));
  sources['new-runtime.js']='export const x=1;';assert.ok(profile().issues.some(x=>x.includes('unclassified package member')));
});
test('an active editor import of a dormant builder copy invalidates its reviewed executable pin',()=>{
  const start='demos/editor/start.js',original='demos/4x-game-lab/voidward/js/app.js',copy='demos/editor/runtime-'+('a'.repeat(64))+'/'+original;
  const sources={[start]:'export const ready=true;',[original]:'export const world=true;',[copy]:"import '../vendor/not-copied.js';",'service-worker.js':'// generated','index.html':'','offline/register.js':'// local'};
  const policy={suites:{editor:{roots:['demos/editor/','demos/4x-game-lab/'],consumes:['editor'],serviceWorker:true}},contracts:{},auditedRuntime:Object.fromEntries(Object.entries(sources).filter(([p])=>p.endsWith('.js')).map(([p,s])=>[p,hash(s)])),opaqueRuntime:{[copy]:{sha256:hash(sources[copy]),roots:[original]}},workerTemplateSHA256:hash('template')};
  const compute=()=>closures({files:Object.entries(sources).map(([path,s])=>({path,sha256:hash(s)})),sources,policy,extra:{'scripts/service-worker.template.js':'template'},environment:{fixture:true}}).editor;
  assert.deepEqual(compute().issues,[]);
  sources[start]="import './"+copy.slice('demos/editor/'.length)+"';";
  assert.ok(compute().issues.includes('unreviewed executable closure: '+start));
});

test('only exact audited sources seed generated runtime copies',()=>{
  const original='demos/horizon-lab/race-model.js',digest=hash('approved code'),
    source={[original]:'approved code'},path='demos/horizon-lab/runtime-'+('a'.repeat(64))+'/'+original,
    policy={auditedRuntime:{[original]:digest}};
  source[path]=source[original];
  const inputs={policy,files:[{path}],sources:source,
    packageProvenance:{packages:[{lab:'horizon-lab',version:'a'.repeat(64)}]}};
  inheritVerifiedCopyAudits(inputs);assert.equal(policy.auditedRuntime[path],digest);
  delete policy.auditedRuntime[path];source[path]='changed generated copy';
  inheritVerifiedCopyAudits(inputs);assert.equal(policy.auditedRuntime[path],undefined);
  source[path]=source[original];policy.auditedRuntime[original]=hash('stale approved source');
  inheritVerifiedCopyAudits(inputs);assert.equal(policy.auditedRuntime[path],undefined);
});

test('copy-specific opaque reviews survive a verified namespace rename, not changed resources or new code',()=>{
  const original='demos/editor/resource.js',asset='demos/editor/data.json',
    oldPrefix='demos/editor/runtime-'+('a'.repeat(64))+'/',
    prefix='demos/editor/runtime-'+('b'.repeat(64))+'/',
    code="fetch('./data.json');",digest=hash(code),prior=oldPrefix+original,target=prefix+original;
  function fixture(){
    return {policy:{auditedRuntime:{[original]:digest,[prior]:digest},opaqueRuntime:{[prior]:{
      sha256:digest,roots:[oldPrefix+asset,'modules/math/index.js'],
      reason:'Reviewed copied fetch uses its namespace-local JSON; math stays an explicit original root.'}}},
      files:[{path:target},{path:prefix+asset}],sources:{[original]:code,[target]:code,[prefix+asset]:'{}'},
      packageProvenance:{packages:[{lab:'editor',version:'b'.repeat(64)}]}};
  }
  const f=fixture();inheritVerifiedCopyAudits(f);
  assert.deepEqual(f.policy.opaqueRuntime[target].roots,[prefix+asset,'modules/math/index.js']);
  assert.equal(f.policy.auditedRuntime[target],digest);
  // The old review and original source retain their identities; this is not a
  // fresh review or a generated new execution witness.
  assert.deepEqual(f.policy.opaqueRuntime[prior].roots,[oldPrefix+asset,'modules/math/index.js']);
  for(const mutate of [
    x=>x.sources[target]+="import(name);",
    x=>x.sources[original]+="import(name);",
    x=>x.policy.auditedRuntime[prior]=hash('different review'),
    x=>x.packageProvenance.packages[0].version='c'.repeat(64),
    x=>x.files=x.files.filter(r=>r.path!==target)
  ]){
    const changed=fixture();mutate(changed);inheritVerifiedCopyAudits(changed);
    assert.equal(changed.policy.opaqueRuntime[target],undefined,String(mutate));
  }
  const unknown=prefix+'demos/editor/new.js';f.files.push({path:unknown});f.sources[unknown]='import(name);';
  inheritVerifiedCopyAudits(f);assert.equal(f.policy.auditedRuntime[unknown],undefined);
});

test('relocated opaque resource roots remain dependencies and missing or newly added assets cannot qualify',()=>{
  const source='modules/example/index.js',asset='modules/example/data.json',
    prior='demos/editor/runtime-'+('a'.repeat(64))+'/',prefix='demos/editor/runtime-'+('b'.repeat(64))+'/',
    code="fetch('./data.json');",digest=hash(code),sources={[source]:code,[prefix+source]:code,[prefix+asset]:'{}'},
    policy={suites:{editor:{roots:[prefix],consumes:['editor'],serviceWorker:false}},contracts:{},
      auditedRuntime:{[source]:digest,[prior+source]:digest},opaqueRuntime:{[prior+source]:{
        sha256:digest,roots:[prior+asset],reason:'Reviewed copied resource uses only its namespace-local JSON.'}}};
  const inputs={policy,sources,files:Object.entries(sources).map(([path,s])=>({path,sha256:hash(s)})),
    packageProvenance:{packages:[{lab:'editor',version:'b'.repeat(64)}]}};
  inheritVerifiedCopyAudits(inputs);
  const profile=()=>closures({...inputs,environment:{fixture:true}}).editor;
  const before=profile();assert.deepEqual(before.issues,[]);
  sources[prefix+asset]='{"changed":true}';inputs.files.find(f=>f.path===prefix+asset).sha256=hash(sources[prefix+asset]);
  assert.notEqual(profile().fingerprint,before.fingerprint);
  inputs.files=inputs.files.filter(f=>f.path!==prefix+asset);
  assert.ok(profile().issues.includes('missing runtime: '+prefix+asset));
  const added=prefix+'demos/editor/new.js';sources[added]='import(name);';inputs.files.push({path:added,sha256:hash(sources[added])});
  const after=profile();assert.ok(after.issues.includes('unreviewed executable closure: '+added));
  assert.equal(decide({profile:after,authority:{ok:true},executions:[{run:1,fingerprint:after.fingerprint}],qualification:1}).reuse,false);
});
