// SPDX-License-Identifier: Apache-2.0
// Consolidates the shared VOIDWARD functional obligation; never executes a
// browser or turns the original Flight report into a focused execution receipt.
import assert from 'node:assert/strict';
import {readFile,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {hash,gitBlob,identity} from './browser-dependencies.mjs';
import {auditAuthority,OWNER_CONTROLLED_MODEL} from './browser-receipt-authority.mjs';
import {admitFlightHistorical,declaredFlightDomain,readFlightOwnerAdmission,verifyOwnerProducerProof,OWNER_ADMISSION_KIND} from './browser-owner-admission.mjs';
import {readBunHistoricalBridge,projectBunHistoricalRows,BUN_BRIDGE_DOMAIN} from './bun-historical-bridge.mjs';

const prefix='VANILLAJS/VANILLAJS/browser-artifacts/flight-shard-1-worlds/voidward/';
const freeze=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
// This separately named, deliberately narrow admission is an explicit part of
// the owner-authorized coverage consolidation. Source pins freeze the bridge:
// both callers invoke the same function in a new dedicated Chromium process.
// HTTP differences are NOT declared universally irrelevant. The executable,
// document, stylesheet, JSON and text-pack responses consumed by this scenario
// have equal bytes/status/MIME. Other precache responses are checked as bytes;
// the one differing consumed SVG is the unasserted tab favicon. The original
// offline/functional assertions, not standalone server equivalence, are reused.
export const VOIDWARD_COVERAGE_ADMISSION=freeze({
  schema:'qsol.vanillajs.voidward-coverage-admission.v1',
  status:'CONDITIONAL_OWNER_COVERAGE_ADMISSION',ownerDirective:'THIRD-DIMENSION-OWNER-CONTROLLED-2026-12-05',
  workflow:'.github/workflows/voidward-focused.yml',job:'acceptance',
  targetSHA256:'9bf44eef74070dcd08d0dc3d408cd4318fc764fdef9018878de4f026eb43482f',
  check:'worlds/verifyVoidwardLab',inputContract:'COMPLETE_FLIGHT_PACKAGE_AND_EXECUTOR_V1',
  sourceBindings:[
    {path:'scripts/browser-voidward.js',sha256:'a96f63b6a5ef8407dc668fe84c2f9e0a35e7bd098f4d132e6ec699901fcdbe60',gitBlob:'99f2c95319ec697b11332f01416c14a7117a3260'},
    {path:'scripts/voidward-focused-ci.mjs',sha256:'808000b8b7bebae1947b5ff0f9aef8a551b8594c4a219f316b1a9e23371f358f',gitBlob:'b16f3c615c4413b65bb21b2fd75110adb245f5d4'},
    {path:'scripts/browser-check.js',sha256:'ed71734a7f1f81c33a6b3457abd7d1ece20b33f6c0de2b700a691fc07f23258a',gitBlob:'48f1ab01f648ddb3f57e23c531b64413e8557203'}
  ],
  producer:{repository:'QSOLKCB/VANILLAJS',workflow:'.github/workflows/flight-lab.yml',run:'45392966295',attempt:'1',sha:'3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff',tree:'9544dfaf1eb59508136a1fc1c553e65f99d034f2',mergedPR:158},
  artifact:{id:14919539148,sha256:'c162b2f56f7370641ccfc70e154fd8eb9e1e08a73b8b452e7a6a2b030b25908f'},
  reports:[
    {member:prefix+'expansion-result.json',sha256:'0d387282fd8a31dd6dbe3dd9a0d000767853f3d49dfdbaf21e7acbad23cd6f59',identity:'636fb0f59632f3ef780d470c0b124e061b4429d4fe9dfd129cfb1060966299a5'},
    {member:prefix+'offline-diagnostics.json',sha256:'c6cebee0b723962d989c322404af34732485cf714492134ee97dcb5c2911a438',identity:'84698bdbba43cca03879a82230c6d7c596134557595da7771720f9fe14a22c76'},
    {member:prefix+'performance-raw.json',sha256:'7f769ca940a3b3c532b5a65c41d2b601097fd1dfba3387954db013a447377227',identity:'74861fde1b30eb066cdeb0dbf0a18e085cdfa131cd2fd0253705d577d500b8f6'}
  ],
  checks:['all-campaign-empires','editor-handoff-transaction','player-orders','group-orders','ship-refit-construction','diplomacy-combat','creator-roundtrip','legacy-save-migration','large-save-roundtrip','campaign-progress','large-list-filtering','audio-preferences','keyboard-responsive-touch','offline','render-parity-performance'],
  bridge:{origin:'/VANILLAJS/ on a fresh 127.0.0.1 port',browser:'Dedicated child Chromium; headless SwiftShader; no caller context reused',
    context:{viewport:{width:1440,height:1000},reducedMotion:'reduce',acceptDownloads:true},
    options:{launchOptions:'same default',traceGPU:false,originalOut:'browser-artifacts/voidward',focusedOut:'browser-artifacts/voidward-focused'},
    out:'Write-only artifacts; downloads read Playwright temporary paths and fixtures read exact source/package files',
    serviceWorker:'Real service worker; entire package and manifest byte-equal, including all 1106 precached members',
    responseProjection:'Equal bytes/status for package members; equal MIME for consumed HTML/JS/CSS/JSON/TXT; unasserted favicon and unused precache MIME excluded'},
  limitations:[
    'The 15 original shared-function assertions are consolidated; the focused wrapper did not execute in this inference.',
    'Standalone HTTP error bodies, nonfunctional MIME differences, output-directory availability and focused console formatting are NOT RUN browser observations outside this shared assertion scope.',
    'Original timings, memory, screenshots and scheduling observations remain ARCHIVAL; no current-host performance, GPU or pixel claim.',
    'Any package inventory/byte, executor closure, requested target, wrapper, function or admission policy change requires requalification.'
  ]
});
const R=VOIDWARD_COVERAGE_ADMISSION;
const missing=reason=>({schema:'qsol.vanillajs.voidward-coverage-inference.v1',status:'NOT RUN',ok:false,required:true,
  scopeSatisfied:false,execute:false,executed:false,reused:false,cycles:0,reason});

/** Pure gate. The I/O entry point always obtains a complete Flight admission. */
export function qualifyVoidwardCoverage({flightAdmission,authority,domain,currentSources,originalTree,workflowSHA256,archive,forceFull=false,targetOverrides={}}={}){
  assert.equal(forceFull,false,'manual full-run override');assert.deepEqual(targetOverrides,{},'unadmitted execution environment override');
  assert.equal(authority?.ok,true,'current owner authority required');assert.equal(authority.governanceModel,OWNER_CONTROLLED_MODEL);
  assert.match(authority.policyDigest,/^[a-f0-9]{64}$/);
  assert.equal(flightAdmission?.kind,OWNER_ADMISSION_KIND,'complete owner Flight admission required');
  assert.equal(flightAdmission.status,'REUSED');assert.equal(flightAdmission.reuse,true);assert.equal(flightAdmission.executed,false);
  assert.equal(flightAdmission.newCycles,0);assert.equal(flightAdmission.newChecks,0);assert.equal(flightAdmission.originalChecks,52);
  assert.equal(flightAdmission.governanceModel,OWNER_CONTROLLED_MODEL);assert.equal(flightAdmission.humanReview,false);
  assert.equal(flightAdmission.ownerDirective,R.ownerDirective);assert.equal(flightAdmission.authorityDigest,authority.policyDigest,'current authority policy differs');
  assert.deepEqual(flightAdmission.producer,R.producer,'original Flight producer differs');
  assert.deepEqual(flightAdmission.domain,domain,'requested runtime differs from qualified Flight domain');
  assert.ok(['ORIGINAL_PINNED_RUNTIME',BUN_BRIDGE_DOMAIN].includes(domain?.kind));assert.equal(domain.environment?.node,'v22.23.5');assert.equal(domain.environment.chromium,'156.0.8078.4');
  assert.ok(flightAdmission.artifacts.some(a=>a.id===R.artifact.id&&a.sha256===R.artifact.sha256),'original Flight artifact not admitted');
  assert.equal(workflowSHA256,R.targetSHA256,'focused execution target changed');
  assert.deepEqual(currentSources,R.sourceBindings,'shared function or wrapper changed');
  for(const row of R.sourceBindings){assert.equal(originalTree?.get(row.path)?.sha,row.gitBlob,'wrapper not bound to original producer');assert.equal(originalTree.get(row.path).type,'blob');}
  assert.equal(archive?.archiveSHA256,R.artifact.sha256,'original archive changed');
  assert.deepEqual(Object.keys(archive.members).sort(),R.reports.map(r=>r.member).sort(),'original report inventory differs');
  for(const pin of R.reports){const member=archive.members[pin.member];assert.equal(member.sha256,pin.sha256,'original report bytes changed');assert.equal(identity(member.json),pin.identity,'complete original report changed');}
  const [report,offline,performance]=R.reports.map(pin=>archive.members[pin.member].json);
  assert.equal(report.status,'PASS');assert.deepEqual(Object.keys(report.checks),R.checks);
  assert.ok(Object.values(report.checks).every(c=>c.status==='PASS'&&Number.isSafeInteger(c.elapsedMs)&&c.elapsedMs>=0),'original shared checks incomplete');
  assert.deepEqual(report.environment,{node:domain.environment.node,browser:domain.environment.chromium});
  for(const name of ['pageErrors','httpFailures','externalRequests'])assert.deepEqual(report[name],[],name+' in original report');
  assert.equal(offline.status,'PASS');assert.deepEqual(offline.cacheAdmission,{found:true,expected:1106,present:1106,missing:[],missingCount:0});
  assert.deepEqual(performance,report.performance);assert.deepEqual(performance.map(p=>p.campaign),['machine-dawn','grand-frontier']);
  for(const observation of performance){assert.deepEqual(observation.failures,[]);assert.equal(observation.parity.status,'PASS');}
  return {schema:'qsol.vanillajs.voidward-coverage-inference.v1',status:'REUSED',ok:true,required:true,scopeSatisfied:true,
    execute:false,executed:false,reused:true,cycles:0,humanReview:false,governanceModel:OWNER_CONTROLLED_MODEL,
    authorityDigest:authority.policyDigest,ownerDirective:R.ownerDirective,workflow:R.workflow,job:R.job,
    scope:'SHARED_VERIFY_VOIDWARD_LAB_FUNCTIONAL_ASSERTIONS_V1',originalChecks:R.checks.length,newChecks:0,
    inputContract:R.inputContract,environmentScope:'HISTORICAL_PINNED',environment:structuredClone(domain),
    originalProducer:structuredClone(R.producer),originalArtifact:structuredClone(R.artifact),originalReports:structuredClone(R.reports),
    originalReport:structuredClone(report),originalOfflineReport:structuredClone(offline),
    originalPerformance:{status:'ARCHIVAL',observations:structuredClone(performance)},
    flightAdmission:structuredClone(flightAdmission),bridge:structuredClone(R.bridge),limitations:structuredClone(R.limitations),
    standaloneWrapper:{status:'NOT RUN',executed:false,cycles:0},
    reason:'Owner-admitted Flight execution covers the identical shared VOIDWARD functional assertions; no new focused browser execution'};
}

async function regular(root,path,maximum=2*1024*1024){
  assert.ok(typeof path==='string'&&/^[A-Za-z0-9._/-]+$/.test(path)&&!path.startsWith('/')&&!path.split('/').some(p=>!p||p==='.'||p==='..'),'unsafe coverage input path');
  const full=join(root,path),stat=await lstat(full);assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=maximum,'nonregular/oversized coverage input');return readFile(full);
}
export async function admitVoidwardCoverage({root=resolve(import.meta.dirname,'..'),api,authority,domain,profiles,forceFull=false,environment=process.env}={}){
  try{
    assert.equal(forceFull,false,'manual full-run override');
    const targetOverrides=Object.fromEntries(['NODE_OPTIONS','BUN_OPTIONS','TZ','PLAYWRIGHT_CHROMIUM_EXECUTABLE','PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'].filter(k=>environment[k]).map(k=>[k,environment[k]]));
    assert.deepEqual(targetOverrides,{},'unadmitted execution environment override');
    authority??=await auditAuthority(api,{model:OWNER_CONTROLLED_MODEL});assert.equal(authority?.ok,true,'current owner authority required');
    domain??=await declaredFlightDomain(root,environment);
    if(!profiles){assert.equal(resolve(root),resolve(import.meta.dirname,'..'),'explicit profiles required for alternate root');profiles=(await (await import('./browser-suite-cache.mjs')).sourceProfile({environment:domain.environment})).profiles;}
    const flightAdmission=await admitFlightHistorical({root,profiles,authority,domain,api});
    assert.equal(flightAdmission.reuse,true,'Flight admission unavailable: '+flightAdmission.reason);
    const row=await readFlightOwnerAdmission(root),proofBytes=await regular(root,row.producerProof.path,4*1024*1024);
    assert.equal(hash(proofBytes),row.producerProof.sha256,'original producer proof changed');
    const originalTree=verifyOwnerProducerProof(JSON.parse(proofBytes),R.producer);
    let currentSources=await Promise.all(R.sourceBindings.map(async pin=>{const bytes=await regular(root,pin.path);return {path:pin.path,sha256:hash(bytes),gitBlob:gitBlob(bytes)};}));
    let workflowSHA256=hash(await regular(root,R.workflow));
    let sourceBridge;
    if(domain.kind===BUN_BRIDGE_DOMAIN){
      sourceBridge=await readBunHistoricalBridge({root,workflow:R.workflow,originalEnvironment:domain.environment,environment});
      currentSources=projectBunHistoricalRows(sourceBridge,currentSources);
      workflowSHA256=projectBunHistoricalRows(sourceBridge,[{path:R.workflow,sha256:workflowSHA256}])[0].sha256;
    }
    const read=spawnSync('python3',[join(root,'scripts/read-flight-owner-archive.py'),'--archive',join(root,row.evidenceArchive.path),...R.reports.flatMap(pin=>['--member',pin.member])],{encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});
    assert.equal(read.status,0,'bounded original VOIDWARD report inspection failed');
    const result=qualifyVoidwardCoverage({flightAdmission,authority,domain,currentSources,originalTree,workflowSHA256,archive:JSON.parse(read.stdout),targetOverrides});
    return sourceBridge?{...result,sourceBridge,environmentScope:BUN_BRIDGE_DOMAIN}:result;
  }catch(error){return missing(String(error.message).split('\n')[0]);}
}
