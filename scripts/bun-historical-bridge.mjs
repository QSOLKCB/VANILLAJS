// SPDX-License-Identifier: Apache-2.0
// A bounded source projection, never an execution receipt or browser launcher.
import assert from 'node:assert/strict';
import {readFile,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {assertQualifiedBun,QUALIFIED_BUN} from './js-runtime.mjs';

export const BUN_BRIDGE_SCHEMA='qsol.vanillajs.bun-historical-source-bridge.v1';
export const BUN_BRIDGE_DOMAIN='ORIGINAL_NODE_SOURCE_INFERENCE_WITH_SEPARATE_BUN_ORCHESTRATION_V1';
export const BUN_BRIDGE_MANIFEST='scripts/bun-historical-bridge.json';
export const BUN_BRIDGE_MANIFEST_SHA256='8f85477109adfad3819d56cc12cbda5b5aa200827870bc65bf0ab5b5f6bfa5dc';
const sha=b=>createHash('sha256').update(b).digest('hex');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const safe=p=>typeof p==='string'&&/^[A-Za-z0-9._/-]+$/.test(p)&&!p.startsWith('/')&&!p.split('/').some(x=>!x||x==='.'||x==='..');
const clone=v=>structuredClone(v);
const identity=b=>({sha256:sha(b),gitBlob:blob(b)});
const overrides=['NODE_OPTIONS','BUN_OPTIONS','TZ','PLAYWRIGHT_CHROMIUM_EXECUTABLE','PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'];
const evidenceHandles=new WeakMap();

async function regular(root,path,max=2*1024*1024){
  assert.ok(safe(path),'unsafe bridge path');let name=root;
  for(const component of path.split('/')){name=join(name,component);assert.equal((await lstat(name)).isSymbolicLink(),false,'bridge symlink');}
  const stat=await lstat(name);assert.ok(stat.isFile()&&stat.size<=max,'bridge input type/size');return readFile(name);
}

/** Exact, independently reversible byte edits. This is not a general code
 * normalizer: unknown files and even one additional byte remain different. */
export function verifyBunSourceDelta(row,candidate){
  assert.ok(safe(row?.path),'unsafe projected source');
  const original=Buffer.from(row.originalBase64??'','base64');
  assert.ok(original.length>0&&original.length<=256*1024,'original source bound');
  assert.deepEqual(identity(original),row.original,'original source pin differs');
  assert.deepEqual(identity(candidate),row.candidate,'candidate source pin differs: '+row.path);
  assert.ok(Array.isArray(row.edits)&&row.edits.length>0&&row.edits.length<=256,'bounded source delta required');
  let cursor=0;const pieces=[];
  for(const edit of row.edits){
    assert.ok(Number.isSafeInteger(edit.offset)&&edit.offset>=cursor&&edit.offset<=original.length,'overlapping or unordered source edits');
    const before=Buffer.from(edit.before),after=Buffer.from(edit.after);
    assert.deepEqual(original.subarray(edit.offset,edit.offset+before.length),before,'source edit antecedent differs');
    pieces.push(original.subarray(cursor,edit.offset),after);cursor=edit.offset+before.length;
  }
  pieces.push(original.subarray(cursor));assert.deepEqual(Buffer.concat(pieces),candidate,'unregistered source delta');
  if(row.kind==='NATIVE_TEST_IMPORT'){
    assert.match(row.path,/^tests\/[a-z0-9-]+\.test\.js$/);assert.equal(row.edits.length,1);
    const edit=row.edits[0];assert.ok(["import test from 'node:test';\n","import {test} from 'node:test';\n"].includes(edit.before),'only the original test import is projectable');
    assert.equal(edit.after,"import {test} from 'bun:test';\n",'only native test import migration is projectable');
  }else if(row.kind==='RUNTIME_ENVELOPE'){
    assert.equal(row.path,'scripts/browser-voidward.js');
    const text=candidate.toString(),importLine="import {runtimeIdentity} from './js-runtime.mjs';\n";
    assert.equal(text.split(importLine).length,2,'one runtime metadata import required');
    const field='environment:{runtime:runtimeIdentity(),browser:browser.version()}';
    assert.equal(text.split(field).length,2,'one receipt runtime field required');
    assert.equal(text.replace(importLine,'').replace(field,'environment:{node:process.version,browser:browser.version()}'),original.toString(),'runtime envelope changed functional source');
  }else{
    assert.ok(['EXECUTION_CONTROL','ENVIRONMENT_DECLARATION','ADMISSION_CONTROL'].includes(row.kind),'unqualified source projection');
    assert.ok(row.kind==='ADMISSION_CONTROL'?row.path==='scripts/browser-suite-cache.mjs':row.kind==='ENVIRONMENT_DECLARATION'?row.path==='scripts/flight-browser-preflight.mjs':/^\.github\/(actions\/[^/]+\/action|workflows\/[^/]+)\.yml$/.test(row.path),'control projection escaped its boundary');
  }
  return original;
}

/** Pure gate for independently retained observations. It does not establish
 * artifact authority, package equivalence or acceptance of a historical suite. */
export function qualifyBunHistoricalBridge({manifest,workflow,originalEnvironment,report,currentFiles,environment={},forceFull=false,runtime=QUALIFIED_BUN}){
  assert.equal(forceFull,false,'manual full-run override cannot use source inference');
  assert.equal(manifest.schema,BUN_BRIDGE_SCHEMA);assert.equal(manifest.domain,BUN_BRIDGE_DOMAIN);
  assert.deepEqual(manifest.runtime,QUALIFIED_BUN);assert.deepEqual(runtime,QUALIFIED_BUN,'unqualified Bun runtime');
  assert.deepEqual(manifest.basis,{repository:'QSOLKCB/VANILLAJS',sha:'75c5ffce268632195692489bbb218eb71b8dd4dc',tree:'50dbf6682d29d23229861afb96987c312b4e0464',purpose:'PR1 admitted source before BUN-002; original producer identities remain in the immutable historical registries'});
  const scope=manifest.scopes[workflow];assert.ok(scope,'workflow outside bounded Bun bridge');
  assert.deepEqual(originalEnvironment,scope.environment,'original execution domain changed');
  assert.equal(originalEnvironment.node,'v22.23.5');assert.equal(originalEnvironment.playwright,'1.64.0');assert.equal(originalEnvironment.chromium,'156.0.8078.4');
  assert.equal(originalEnvironment.platform,'linux');assert.equal(originalEnvironment.arch??originalEnvironment.architecture,'x64');
  assert.deepEqual(Object.fromEntries(overrides.filter(key=>environment[key]).map(key=>[key,environment[key]])),{},'unqualified runtime or browser override');
  assert.deepEqual(manifest.target,{runnerOS:'ubuntu-24.04',platform:'linux',arch:'x64',playwright:'1.64.0',chromium:'156.0.8078.4',browserArgs:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],browserRevision:'1248'});
  const q=manifest.qualification;
  assert.equal(report.kind,'qsol.vanillajs.bun-browser-qualification.v1');assert.equal(report.status,'EXECUTED');assert.equal(report.passed,true);
  assert.equal(report.historicalWorkloads,0,'synthetic fixture must not masquerade as historical execution');
  assert.deepEqual(report.runtime,QUALIFIED_BUN);assert.equal(report.platform,'linux');assert.equal(report.arch,'x64');
  assert.equal(report.playwright,manifest.target.playwright);assert.equal(report.chromium,manifest.target.chromium);
  assert.equal(report.browserExecutable?.revision,manifest.target.browserRevision);assert.match(report.browserExecutable.sha256,/^[a-f0-9]{64}$/);
  assert.deepEqual(report.checks,q.checks);assert.equal(report.checks.length,7);assert.equal(new Set(report.checks).size,7);
  assert.equal(q.scope,'LOCAL_SOFTWARE_CHROMIUM_SYNTHETIC_ONLY');assert.equal(report.tooling?.status,'VERIFIED');
  assert.equal(report.tooling.nodeExecutableRequired,false);assert.equal(report.tooling.npmRequired,false);assert.equal(report.tooling.lifecycleScriptsExecuted,false);
  assert.deepEqual(report.tooling.packages,['playwright','playwright-core']);assert.deepEqual(report.webgl,{webgl:true,dpr:1,pixel:[32,64,128,255]});
  assert.ok(report.limitations.includes('Software Chromium observations are not native GPU performance or full historical harness equivalence.'));
  const all=new Map(manifest.files.map(row=>[row.path,row]));assert.equal(all.size,manifest.files.length,'duplicate delta path');
  assert.ok(all.size>0&&all.size<=64,'bounded source inventory required');
  const paths=[...new Set([...scope.sources,...scope.targets])].sort(),projected=new Map();
  assert.deepEqual(Object.keys(currentFiles).sort(),[...new Set([...paths,...q.sourceBindings.map(row=>row.path)])].sort(),'missing or extra observed bridge source');
  for(const path of paths){const row=all.get(path);assert.ok(row,'missing named delta');projected.set(path,{row:clone(row),original:verifyBunSourceDelta(row,Buffer.from(currentFiles[path]))});}
  for(const pin of q.sourceBindings){assert.equal(sha(currentFiles[pin.path]),pin.sha256,'qualification input changed: '+pin.path);if(report.inputs[pin.path])assert.equal(report.inputs[pin.path],pin.sha256,'qualification source evidence differs');}
  const result={schema:BUN_BRIDGE_SCHEMA,domain:BUN_BRIDGE_DOMAIN,status:'QUALIFIED_SOURCE_PROJECTION',workflow,
    historicalExecution:{status:'NOT RUN',executed:false,cycles:0,environment:clone(originalEnvironment),attribution:'ORIGINAL_NODE_DOMAIN_ONLY'},
    orchestrationQualification:{status:'EXECUTED',scope:q.scope,artifact:clone({path:q.path,sha256:q.sha256}),checks:7,runtime:clone(report.runtime),chromium:report.chromium,historicalWorkloads:0},
    requestedTarget:{...clone(manifest.target),runtime:clone(runtime)},
    currentHostedEnvironment:{status:'NOT RUN',reason:'The retained synthetic observation was local; no hosted-image equivalence is claimed.'},
    originalBasis:clone(manifest.basis),projectedPaths:paths,limitations:clone(manifest.limitations)};
  evidenceHandles.set(result,projected);return result;
}

/** Returns only the historical identity of an exactly checked candidate. An
 * unchanged or unknown row is passed through so the original qualifier still
 * rejects unregistered changes against its complete, independent inventory. */
export function projectBunHistoricalRows(bridge,rows){
  const projections=evidenceHandles.get(bridge);assert.ok(projections,'verified in-process source bridge required');
  assert.ok(Array.isArray(rows)&&new Set(rows.map(row=>row.path)).size===rows.length,'duplicate or missing source inventory');
  return rows.map(row=>{const admitted=projections.get(row.path);if(!admitted)return clone(row);
    assert.equal(row.sha256,admitted.row.candidate.sha256,'observed candidate changed after projection');
    if(Object.hasOwn(row,'gitBlob'))assert.equal(row.gitBlob,admitted.row.candidate.gitBlob,'observed candidate Git identity changed');
    return {...clone(row),sha256:admitted.row.original.sha256,...(Object.hasOwn(row,'gitBlob')?{gitBlob:admitted.row.original.gitBlob}:{})};});
}

export function projectBunHistoricalText(bridge,path,current){
  const projections=evidenceHandles.get(bridge);assert.ok(projections,'verified in-process source bridge required');
  const admitted=projections.get(path);assert.ok(admitted,'path outside verified workflow projection');
  assert.deepEqual(identity(Buffer.from(current)),admitted.row.candidate,'candidate text changed after projection');return admitted.original.toString();
}

/** Serialized scheduling records cannot carry the private projection handle.
 * They may retain this explicit attribution only; I/O admission revalidates all
 * bytes before performing any projection. This never qualifies a live receipt. */
export function assertHistoricalSourceDomain(domain,original){
  if(domain?.kind==='ORIGINAL_PINNED_RUNTIME'){assert.deepEqual(domain,original,'requested execution domain differs');return;}
  assert.equal(domain?.kind,BUN_BRIDGE_DOMAIN,'unknown historical source domain');
  assert.deepEqual(Object.keys(domain).sort(),['kind','environment','executionTarget','sourceBridge'].sort());
  assert.deepEqual(domain.environment,original.environment,'original environment changed');
  assert.deepEqual(domain.executionTarget,original.executionTarget,'original execution target changed');
  const bridge=domain.sourceBridge;
  assert.equal(bridge?.schema,BUN_BRIDGE_SCHEMA);assert.equal(bridge.domain,BUN_BRIDGE_DOMAIN);
  assert.equal(bridge.manifestSHA256,BUN_BRIDGE_MANIFEST_SHA256,'source projection policy differs');
  assert.equal(bridge.status,'QUALIFIED_SOURCE_PROJECTION');
  assert.equal(bridge.workflow,'.github/workflows/flight-lab.yml','Flight domain must name the Flight source projection');
  assert.deepEqual(bridge.historicalExecution,{status:'NOT RUN',executed:false,cycles:0,environment:original.environment,attribution:'ORIGINAL_NODE_DOMAIN_ONLY'});
  assert.deepEqual(bridge.orchestrationQualification,{status:'EXECUTED',scope:'LOCAL_SOFTWARE_CHROMIUM_SYNTHETIC_ONLY',
    artifact:{path:'evidence/BUN-002/browser-orchestration-local-01/qualification.json',sha256:'0dbe731c142663bc0bea7beaa1b2a02e4956dc7f0d04382d4abf4a950730f4ea'},
    checks:7,runtime:QUALIFIED_BUN,chromium:'156.0.8078.4',historicalWorkloads:0});
  assert.deepEqual(bridge.requestedTarget,{runnerOS:'ubuntu-24.04',platform:'linux',arch:'x64',playwright:'1.64.0',chromium:'156.0.8078.4',
    browserArgs:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],browserRevision:'1248',runtime:QUALIFIED_BUN});
  assert.equal(bridge.currentHostedEnvironment?.status,'NOT RUN');
}

export async function readBunHistoricalBridge({root=resolve(import.meta.dirname,'..'),workflow,originalEnvironment,environment=process.env,forceFull=false}={}){
  const raw=await regular(root,BUN_BRIDGE_MANIFEST);assert.equal(sha(raw),BUN_BRIDGE_MANIFEST_SHA256,'Bun source bridge manifest changed');
  const manifest=JSON.parse(raw),scope=manifest.scopes[workflow];assert.ok(scope,'workflow outside bounded Bun bridge');
  const reportBytes=await regular(root,manifest.qualification.path);assert.equal(sha(reportBytes),manifest.qualification.sha256,'synthetic qualification bytes changed');
  const paths=[...new Set([...scope.sources,...scope.targets,...manifest.qualification.sourceBindings.map(row=>row.path)])];
  const currentFiles=Object.fromEntries(await Promise.all(paths.map(async path=>[path,await regular(root,path)])));
  const bridge=qualifyBunHistoricalBridge({manifest,workflow,originalEnvironment,report:JSON.parse(reportBytes),currentFiles,environment,forceFull,runtime:assertQualifiedBun()});
  bridge.manifestSHA256=sha(raw);return bridge;
}
