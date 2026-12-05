// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {hash,identity} from '../scripts/browser-dependencies.mjs';
import {endurancePlan} from '../scripts/lab-endurance-plan.mjs';
import {ENDURANCE_DOMAIN,EXECUTION_PINS,REGISTER_SHA256,dependencyClosure,manifestObservation,executionFingerprint} from '../scripts/lab-endurance-identity.mjs';

const register=await readFile(new URL('../offline/register.js',import.meta.url),'utf8');
function fixture(){
  const sources={
    'demos/horizon-lab/index.html':'<script type="module" src="./app.js"></script><link rel="stylesheet" href="./style.css">',
    'demos/horizon-lab/app.js':'import {value} from "../../modules/math/index.js"; export const state=value;',
    'demos/horizon-lab/style.css':'body{background-image:url("./asset.svg")}',
    'demos/horizon-lab/asset.svg':'<svg/>',
    'demos/racing-lab/index.html':'<script type="module" src="./app.js"></script>',
    'demos/racing-lab/app.js':'export const state=1;',
    'modules/math/index.js':'export const value=1;',
    'demos/unrelated/app.js':'export const unrelated=1;'
  };
  const policy={auditedRuntime:Object.fromEntries(Object.entries(sources).filter(([p])=>p.endsWith('.js')).map(([p,s])=>[p,hash(s)])),opaqueRuntime:{}};
  return {sources,plan:endurancePlan(['--group=racing']),policy};
}
const closure=f=>dependencyClosure({...f,files:Object.entries(f.sources).map(([path,bytes])=>({path,sha256:hash(bytes)}))});

test('group identity binds transitive imports, styles and all selected lab assets',()=>{
  const f=fixture(),first=closure(f);
  assert.equal(first.runtime.length,7);
  assert.ok(first.runtime.some(row=>row.path==='modules/math/index.js'));
  assert.ok(first.edges.some(([from,to])=>from==='demos/horizon-lab/style.css'&&to==='demos/horizon-lab/asset.svg'));
  const second=closure(f);assert.deepEqual(first,second);
  f.sources['demos/unrelated/app.js']='export const unrelated="a much longer unrelated implementation";';
  assert.deepEqual(first,closure(f),'independently unreachable code cannot affect this qualified group');
  f.sources['demos/horizon-lab/asset.svg']='<svg><rect/></svg>';
  assert.notEqual(identity(first),identity(closure(f)),'relevant asset content must invalidate');
});

test('new selected-root assets, source and stylesheet changes invalidate the group',()=>{
  for(const mutation of [
    f=>f.sources['demos/horizon-lab/new.png']='new asset',
    f=>f.sources['demos/horizon-lab/style.css']='body{color:red}',
    f=>{f.sources['modules/math/index.js']='export const value=2;';f.policy.auditedRuntime['modules/math/index.js']=hash(f.sources['modules/math/index.js']);}
  ]){
    const f=fixture(),first=closure(f);mutation(f);assert.notEqual(identity(first),identity(closure(f)));
  }
});

test('unknown imports, resources, namespaces and unqualified executable changes fail closed',()=>{
  for(const source of ['import(name);','fetch("./asset.svg");','new Worker("./worker.js");',
    'import "../../modules/missing/index.js";','import "https://example.org/a.js";',
    'document.createElement("script");','import "./runtime-unknown/app.js";']){
    const f=fixture();f.sources['demos/horizon-lab/app.js']=source;
    f.policy.auditedRuntime['demos/horizon-lab/app.js']=hash(source);
    assert.throws(()=>closure(f),undefined,source);
  }
  const f=fixture();f.sources['modules/math/index.js']='export const value=99;';
  assert.throws(()=>closure(f),/unqualified executable/);
  const g=fixture();delete g.sources['demos/horizon-lab/asset.svg'];assert.throws(()=>closure(g),/missing endurance dependency/);
});

test('generated namespace copies keep their own paths and original audited module identities',()=>{
  const f=fixture(),prefix='demos/horizon-lab/runtime-'+'a'.repeat(64)+'/';
  f.sources[prefix+'demos/horizon-lab/app.js']=f.sources['demos/horizon-lab/app.js'];
  f.sources[prefix+'modules/math/index.js']=f.sources['modules/math/index.js'];
  const value=closure(f);
  assert.ok(value.runtime.some(row=>row.path===prefix+'modules/math/index.js'));
  assert.ok(value.edges.some(([from,to])=>from===prefix+'demos/horizon-lab/app.js'&&to===prefix+'modules/math/index.js'));
  f.sources[prefix+'modules/math/index.js']='export const value=99;';assert.throws(()=>closure(f),/unqualified executable/);
});

test('opaque executable exceptions bind exact bytes and explicit dependencies',()=>{
  const f=fixture(),path='demos/horizon-lab/app.js',source='fetch(chosen);';
  f.sources[path]=source;f.policy.auditedRuntime[path]=hash(source);
  f.policy.opaqueRuntime[path]={sha256:hash(source),roots:['demos/horizon-lab/asset.svg'],reason:'Known fixed test fixture consumer with explicit authored asset.'};
  assert.ok(closure(f).runtime.some(row=>row.path==='demos/horizon-lab/asset.svg'));
  f.policy.opaqueRuntime[path].sha256='0'.repeat(64);assert.throws(()=>closure(f),/stale explicit dependency/);
});

const manifest=extra=>Buffer.from(JSON.stringify({version:'1.0.0',files:[{path:'service-worker.js',bytes:1,sha256:'a'.repeat(64)},...extra]}));
test('manifest projection requires exact registration source and valid bounded worker-bearing input',()=>{
  assert.equal(hash(register),REGISTER_SHA256);
  const first=manifestObservation(manifest([]),register);
  assert.deepEqual(first,manifestObservation(manifest([{path:'unrelated/data.json',bytes:400,sha256:'b'.repeat(64)}]),register));
  for(const raw of [Buffer.from('{}'),Buffer.from('{'),Buffer.from(JSON.stringify({files:[]})),Buffer.alloc(2*1024*1024+1)])
    assert.throws(()=>manifestObservation(raw,register));
  assert.throws(()=>manifestObservation(manifest([]),register+'\n'),/unqualified offline registration/);
});

async function registrationObservation(raw,{block=true}={}){
  const requests=[],dataset={},pending=[];
  const context={location:{protocol:'http:',hostname:'127.0.0.1'},URL,
    document:{documentElement:{dataset}},
    navigator:{serviceWorker:{register:async(url,options)=>{
      requests.push(['register',String(url),options.scope]);
      if(block)throw Error('Service Worker registration blocked by Playwright');return {};
    }}},
    fetch:(url,options)=>{
      requests.push(['fetch',String(url),options.cache]);
      const response=Promise.resolve({ok:true,json:async()=>JSON.parse(raw)});pending.push(response);return response;
    }};
  // Only replace import.meta.url, which vm's classic-script parser cannot read.
  // The exact source hash is asserted separately; no production code is altered.
  assert.equal(register.split('import.meta.url').length,2);
  runInNewContext(register.replace('import.meta.url','"http://127.0.0.1/VANILLAJS/offline/register.js"'),context,{timeout:1000});
  await Promise.allSettled(pending);for(let i=0;i<8;i++)await Promise.resolve();
  return {requests,dataset};
}
test('independent evaluation of exact register source confirms unrelated manifest rows cannot alter its DOM observation',async()=>{
  const baseline=await registrationObservation(manifest([]));
  assert.deepEqual(baseline,{requests:[['fetch','http://127.0.0.1/VANILLAJS/manifest.json','no-store'],
    ['register','http://127.0.0.1/VANILLAJS/service-worker.js','/VANILLAJS/']],dataset:{offlineWorker:'unavailable'}});
  for(const count of [1,17,1000]){
    const extra=Array.from({length:count},(_,i)=>({path:`unrelated/${i}.json`,bytes:i+1,sha256:hash(String(i))}));
    assert.deepEqual(await registrationObservation(manifest(extra)),baseline);
  }
  assert.notDeepEqual(await registrationObservation(JSON.stringify({files:[]})),baseline,'worker predicate is relevant');
  assert.notDeepEqual(await registrationObservation(manifest([]),{block:false}),baseline,'service worker execution domain is relevant');
});

test('original runner bytes enforce blocked workers and unchanged observation semantics',async()=>{
  for(const [path,pin] of Object.entries(EXECUTION_PINS))assert.equal(hash(await readFile(new URL('../'+path,import.meta.url))),pin,path);
  const runner=await readFile(new URL('../scripts/lab-endurance.mjs',import.meta.url),'utf8');
  assert.match(runner,/serviceWorkers:'block'/);assert.match(runner,/viewport:\{width:1200,height:900\}/);
  assert.match(runner,/reducedMotion:'reduce'/);assert.match(runner,/--use-angle=swiftshader/);
  assert.match(runner,/--enable-unsafe-swiftshader/);
});

test('fingerprint preserves complete environment identity and original manifest attribution separately',()=>{
  const inputs={schema:2,domain:ENDURANCE_DOMAIN,plan:endurancePlan(['--group=racing']),
    packageManifestSHA256:'a'.repeat(64),buildBindings:[{path:'scripts/build.js',sha256:'b'.repeat(64)}],
    environment:{chromium:'156',node:'v22.18.0',imageVersion:'original',playwright:'1.64.0',platform:'linux',arch:'x64',renderer:'headless-swiftshader'}};
  const first=executionFingerprint(inputs),other=structuredClone(inputs);other.packageManifestSHA256='b'.repeat(64);
  assert.equal(executionFingerprint(other),first);
  for(const field of Object.keys(inputs.environment)){
    const changed=structuredClone(inputs);changed.environment[field]+='-different';
    assert.notEqual(executionFingerprint(changed),first,field);
  }
  const wrongDomain=structuredClone(inputs);wrongDomain.domain='unqualified';assert.throws(()=>executionFingerprint(wrongDomain));
});
