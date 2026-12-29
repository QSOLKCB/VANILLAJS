// SPDX-License-Identifier: Apache-2.0
// Independent static/fixture qualification only. No Chromium or HTTP listener.
import {test} from 'bun:test';
import {withHistoricalControls} from './fixtures/historical-ci-controls.mjs';
import {readBunHistoricalBridge,projectBunHistoricalText} from '../scripts/bun-historical-bridge.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve,extname,sep} from 'node:path';
import {spawnSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import {hash,identity} from '../scripts/browser-dependencies.mjs';
import {SUITES} from '../scripts/browser-shards.mjs';
import {OWNER_CONTROLLED_MODEL} from '../scripts/browser-receipt-authority.mjs';
import {qualifyFlightHistorical,verifyOwnerProducerProof} from '../scripts/browser-owner-admission.mjs';
import {VOIDWARD_COVERAGE_ADMISSION as R,qualifyVoidwardCoverage,admitVoidwardCoverage} from '../scripts/ci-voidward-admission.mjs';
const root=resolve(import.meta.dirname,'..'),read=path=>readFile(join(root,path),'utf8').then(JSON.parse);
const archive=(...args)=>{
  const result=spawnSync('python3',['scripts/read-flight-owner-archive.py',...args],{cwd:root,encoding:'utf8',timeout:30000,maxBuffer:16*1024*1024});
  assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);
};
const fixturePromise=(async()=>{
  const record=await read('scripts/owner-evidence-admissions.json'),row=record.flight;
  const full=archive('--input',row.inputArchive.path,'--evidence',row.evidenceArchive.path);
  const reports=archive('--archive',row.evidenceArchive.path,...R.reports.flatMap(r=>['--member',r.member]));
  const proof=await read(row.producerProof.path),metadata={run:await read(row.runMetadata.path),artifacts:await read(row.artifactMetadata.path),
    jobs:await read(row.jobsMetadata.path),pr:(await read(row.prMetadata.path)).responses['pulls/158']};
  // Synthetic current observations test the pure gate. They are never published
  // as live authority, a current package inspection or browser evidence.
  const authority={ok:true,governanceModel:OWNER_CONTROLLED_MODEL,policyDigest:'a'.repeat(64)};
  const domain={kind:'ORIGINAL_PINNED_RUNTIME',environment:structuredClone(row.environment),executionTarget:structuredClone(row.executionTarget)};
  const profiles=Object.fromEntries(SUITES.map(suite=>{const inputs={suite,environment:structuredClone(row.environment),synthetic:true};return [suite,{inputs,fingerprint:identity(inputs),issues:[]}];}));
  const flightInput={record,archive:full,metadata,proof,currentPackage:structuredClone(full.packageFiles),currentSources:structuredClone(row.executorSources),profiles,authority,domain};
  return {flightInput,full,input:{flightAdmission:qualifyFlightHistorical(flightInput),authority,domain,
    currentSources:structuredClone(R.sourceBindings),originalTree:verifyOwnerProducerProof(proof,row.producer),
    workflowSHA256:R.targetSHA256,archive:{archiveSHA256:reports.archiveSHA256,members:reports.members}}};
})();
const fixture=async()=>structuredClone((await fixturePromise).input);

test('original Flight evidence consolidates exactly 15 VOIDWARD assertions with zero new browser cycles',async()=>{
  const input=await fixture(),before=structuredClone(input),result=qualifyVoidwardCoverage(input);
  assert.equal(result.status,'REUSED');assert.equal(result.reused,true);assert.equal(result.scopeSatisfied,true);
  assert.equal(result.execute,false);assert.equal(result.executed,false);assert.equal(result.cycles,0);assert.equal(result.newChecks,0);
  assert.equal(result.originalChecks,15);assert.deepEqual(result.originalProducer,R.producer);
  assert.equal(result.environmentScope,'HISTORICAL_PINNED');assert.equal(result.originalPerformance.status,'ARCHIVAL');
  assert.equal(result.standaloneWrapper.status,'NOT RUN');assert.equal(result.originalReport.environment.node,'v22.23.5');
  assert.equal(result.originalOfflineReport.cacheAdmission.present,1106);assert.deepEqual(input,before);
  assert.equal(Object.hasOwn(result,'receipt'),false,'no focused execution receipt manufactured');
});

test('missing, forged and incomplete original reports cannot be covered by a generic Flight success',async()=>{
  const mutations=[f=>f.archive.archiveSHA256='0'.repeat(64),f=>delete f.archive.members[R.reports[0].member],
    f=>f.archive.members[R.reports[0].member].sha256='0'.repeat(64),
    f=>f.archive.members[R.reports[0].member].json.status='FAIL',
    f=>delete f.archive.members[R.reports[0].member].json.checks.offline,
    f=>f.archive.members[R.reports[0].member].json.checks.offline.status='NOT_RUN',
    f=>f.archive.members[R.reports[0].member].json.pageErrors.push('failure'),
    f=>f.archive.members[R.reports[1].member].json.cacheAdmission.missingCount=1,
    f=>f.archive.members[R.reports[2].member].json[0].failures.push({error:'parity failed'}),
    f=>f.archive.members['invented.json']={json:{status:'PASS'},sha256:'0'.repeat(64)}];
  for(const mutate of mutations){const f=await fixture();mutate(f);assert.throws(()=>qualifyVoidwardCoverage(f),undefined,String(mutate));}
});

test('wrong producer, poisoned PR evidence, current authority changes and unqualified Flight results reject',async()=>{
  const mutations=[f=>f.flightAdmission.producer.sha='1'.repeat(40),f=>f.flightAdmission.producer.workflow='.github/workflows/voidward-focused.yml',
    f=>f.flightAdmission.producer.run='123',f=>f.flightAdmission.producer.mergedPR=159,f=>f.flightAdmission.status='PASS',
    f=>f.flightAdmission.reuse=false,f=>f.flightAdmission.originalChecks=51,f=>f.flightAdmission.executed=true,
    f=>f.flightAdmission.artifacts=[],f=>f.flightAdmission.ownerDirective='invented',f=>f.authority.ok=false,
    f=>f.authority.policyDigest='b'.repeat(64),f=>f.authority.governanceModel='unqualified'];
  for(const mutate of mutations){const f=await fixture();mutate(f);assert.throws(()=>qualifyVoidwardCoverage(f),undefined,String(mutate));}
});

test('changed wrapper, workload, target, source binding, runtime and full-run override reject',async()=>{
  const mutations=[f=>f.currentSources[0].sha256='0'.repeat(64),f=>f.currentSources[1].sha256='0'.repeat(64),
    f=>f.currentSources[2].sha256='0'.repeat(64),f=>f.currentSources.pop(),
    f=>f.originalTree.get('scripts/voidward-focused-ci.mjs').sha='0'.repeat(40),f=>f.workflowSHA256='0'.repeat(64),
    f=>f.domain.environment.chromium='157',f=>f.domain.executionTarget.nodeMajor=24,
    f=>f.domain.executionTarget.browserArgs.push('--changed'),f=>f.domain.environment.imageVersion='current',
    f=>f.forceFull=true,f=>f.targetOverrides={PLAYWRIGHT_CHROMIUM_EXECUTABLE:'/different'},f=>f.targetOverrides={NODE_OPTIONS:'--import=other'}];
  for(const mutate of mutations){const f=await fixture();mutate(f);assert.throws(()=>qualifyVoidwardCoverage(f),undefined,String(mutate));}
});

test('the upstream gate rejects changed or newly added package resources before coverage consolidation',async()=>{
  const original=(await fixturePromise).flightInput;
  for(const mutate of [f=>f.currentPackage[0].sha256='0'.repeat(64),
    f=>f.currentPackage.push({path:'unused/new-asset.svg',bytes:1,sha256:'0'.repeat(64),gitBlob:'0'.repeat(40)}),
    f=>f.currentSources.pop(),f=>f.profiles.worlds.issues.push('unknown dynamic import')]){
    const f=structuredClone(original);mutate(f);assert.throws(()=>qualifyFlightHistorical(f));
  }
});

test('the I/O gate returns NOT RUN without touching archives when manual-full, authority or target overrides reject',async()=>{
  for(const options of [{forceFull:true},{authority:{ok:false}},{environment:{NODE_OPTIONS:'--import=other'}},
    {environment:{TZ:'Pacific/Auckland'}},{environment:{PLAYWRIGHT_CHROMIUM_EXECUTABLE:'/different'}}]){
    const result=await admitVoidwardCoverage({root:'/absent-static-fixture',environment:{},...options});
    assert.equal(result.status,'NOT RUN');assert.equal(result.executed,false);assert.equal(result.reused,false);assert.equal(result.scopeSatisfied,false);assert.equal(result.cycles,0);
  }
});

function serverHandler(source,focused){
  let handler;
  const start=source.indexOf(focused?'const types=':'const server=createServer('),end=source.indexOf('\nawait new Promise',start);
  assert.ok(start>=0&&end>start);
  // Only the current, exact-pinned local HTTP callback is evaluated, with fake
  // filesystem and createServer. No archived program, network or browser runs.
  runInNewContext(source.slice(start,end),{root:'/virtual/dist',URL,resolve,extname,sep,
    createServer:callback=>{handler=callback;return {};},readFile:async path=>{
      if(path.endsWith('/missing.txt'))throw Error('synthetic missing file');
      return Buffer.from('independently supplied bytes: '+path);
    }},{timeout:1000});
  assert.equal(typeof handler,'function');return async url=>{
    const result={status:200,headers:{},body:undefined};
    await handler({url},{writeHead:status=>{result.status=status;},setHeader:(key,value)=>{result.headers[key]=value;},end:body=>{result.body=body;}});return result;
  };
}

test('both actual HTTP wrappers serve equal package bytes/status and equal MIME for consumed code/document/data types',async()=>{
  const flight=await readFile(join(root,'scripts/browser-check.js'),'utf8'),focused=await readFile(join(root,'scripts/voidward-focused-ci.mjs'),'utf8');
  assert.equal(hash(flight),R.sourceBindings[2].sha256);assert.equal(hash(focused),R.sourceBindings[1].sha256);
  const a=serverHandler(flight,false),b=serverHandler(focused,true),manifest=(await fixturePromise).full.packageManifest;
  let count=0,mimeDifferences=0;
  for(const row of manifest.files){
    const url='/VANILLAJS/'+row.path,[left,right]=await Promise.all([a(url),b(url)]);
    assert.equal(left.status,200);assert.equal(right.status,200);assert.deepEqual(left.body,right.body,row.path);count++;
    if(['.html','.js','.css','.json','.txt'].includes(extname(row.path)))assert.deepEqual(left.headers,right.headers,row.path);
    else if(identity(left.headers)!==identity(right.headers))mimeDifferences++;
  }
  assert.equal(count,1107);assert.ok(mimeDifferences>0,'the projection must disclose real MIME differences');
  assert.equal((await a('/VANILLAJS/icon.svg')).headers['Content-Type'],'text/plain');
  assert.equal((await b('/VANILLAJS/icon.svg')).headers['Content-Type'],'image/svg+xml');
  for(const url of ['/outside/index.html','/VANILLAJS/%2e%2e%2fsecret','/VANILLAJS/missing.txt']){
    const [left,right]=await Promise.all([a(url),b(url)]);assert.ok(left.status>=400);assert.equal(left.status,right.status);
  }
  assert.notEqual((await a('/VANILLAJS/missing.txt')).body,(await b('/VANILLAJS/missing.txt')).body,'error-body equivalence is deliberately unclaimed');
});

test('the current shared scenario isolates Chromium and reads downloads/fixtures independently from the artifact sink',async()=>{
  const current=await readFile(join(root,'scripts/browser-voidward.js'),'utf8');
  const environment=(await fixture()).domain.environment;
  const bridge=await withHistoricalControls(root=>readBunHistoricalBridge({root,workflow:R.workflow,originalEnvironment:environment,environment:{}}));
  const source=projectBunHistoricalText(bridge,'scripts/browser-voidward.js',current);assert.equal(hash(source),R.sourceBindings[0].sha256);
  const options=[...new Set([...source.matchAll(/options\.([A-Za-z]+)/g)].map(m=>m[1]))].sort();
  assert.deepEqual(options,['launchOptions','out','traceGPU']);
  assert.match(source,/callerBrowser\.browserType\(\)\.launch\(voidwardLaunchOptions\(options\)\)/);
  assert.match(source,/browser\.newContext\(\{viewport:\{width:1440,height:1000\},reducedMotion:'reduce',acceptDownloads:true\}\)/);
  const reads=source.split('\n').filter(line=>line.includes('fs.readFile('));assert.equal(reads.length,6);
  assert.ok(reads.every(line=>!line.includes('path.join(out')&&!line.includes('path.resolve(out')),'artifact output must never become an input');
  assert.ok(reads.some(line=>line.includes('fs.readFile(await file.path()')),'downloads use Playwright-owned temporary paths');
  assert.ok(reads.some(line=>line.includes("'dist/manifest.json'")),'the entire offline manifest remains an input');
  const focused=await readFile(join(root,'scripts/voidward-focused-ci.mjs'),'utf8');
  assert.match(focused,/verifyVoidwardLab\(browser,base,\{out:'browser-artifacts\/voidward-focused'\}\)/);
});

test('favicon MIME and unused precache payload MIME are explicitly outside the shared assertion projection',async()=>{
  const html=await readFile(join(root,'demos/4x-game-lab/voidward/index.html'),'utf8');
  assert.match(html,/<link rel="icon" href="icon\.svg" type="image\/svg\+xml">/);
  const worker=await readFile(join(root,'scripts/service-worker.template.js'),'utf8');
  assert.match(worker,/await response\.arrayBuffer\(\)/);assert.match(worker,/raw\.byteLength!==entry\.bytes/);assert.match(worker,/shaHex\(raw\)/);
  assert.doesNotMatch(worker,/headers\.get\(['"]Content-Type/);
  const f=await fixture(),result=qualifyVoidwardCoverage(f);
  assert.match(result.bridge.responseProjection,/favicon.*MIME excluded/);
  assert.ok(result.limitations.some(x=>x.includes('nonfunctional MIME differences')));
});
