// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import {historicalControl} from './fixtures/historical-ci-controls.mjs';
import assert from 'node:assert/strict';
import {readFile,mkdir,mkdtemp,writeFile,rm,symlink} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {readBunHistoricalBridge,qualifyBunHistoricalBridge,verifyBunSourceDelta,projectBunHistoricalRows,projectBunHistoricalText,BUN_BRIDGE_MANIFEST,BUN_BRIDGE_DOMAIN} from '../scripts/bun-historical-bridge.mjs';
const root=resolve(import.meta.dirname,'..'),hash=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(await readFile(join(root,BUN_BRIDGE_MANIFEST)));
const report=JSON.parse(await readFile(join(root,manifest.qualification.path)));
async function fixture(workflow='.github/workflows/flight-lab.yml'){
  const scope=manifest.scopes[workflow],paths=[...new Set([...scope.sources,...scope.targets,...manifest.qualification.sourceBindings.map(row=>row.path)])];
  return {manifest:structuredClone(manifest),report:structuredClone(report),workflow,originalEnvironment:structuredClone(scope.environment),
    currentFiles:Object.fromEntries(await Promise.all(paths.map(async path=>[path,await historicalControl(path)]))),environment:{}};
}
test('all 18 bounded workflow projections retain Node observations and separate actual seven-check Bun evidence',async()=>{
  for(const workflow of Object.keys(manifest.scopes)){
    const f=await fixture(workflow),before=structuredClone(f),bridge=qualifyBunHistoricalBridge(f);
    assert.equal(bridge.domain,BUN_BRIDGE_DOMAIN);assert.equal(bridge.status,'QUALIFIED_SOURCE_PROJECTION');
    assert.equal(bridge.historicalExecution.environment.node,'v22.23.5');assert.equal(bridge.historicalExecution.executed,false);
    assert.equal(bridge.historicalExecution.cycles,0);assert.equal(bridge.orchestrationQualification.status,'EXECUTED');
    assert.equal(bridge.orchestrationQualification.checks,7);assert.equal(bridge.orchestrationQualification.historicalWorkloads,0);
    assert.equal(bridge.currentHostedEnvironment.status,'NOT RUN');assert.equal(Object.hasOwn(bridge,'receipt'),false);
    assert.deepEqual(structuredClone(f),before);
  }
});
test('every admitted test runner migration recovers exact original bytes without changing a named test or negative assertion',async()=>{
  const tests=manifest.files.filter(row=>row.kind==='NATIVE_TEST_IMPORT');assert.equal(tests.length,29);
  for(const row of tests){const now=await readFile(join(root,row.path)),old=verifyBunSourceDelta(row,now).toString();
    const normalized=now.toString().replace("import {test} from 'bun:test';",row.edits[0].before.trim());
    assert.equal(normalized,old);assert.match(old,/from 'node:test'/);assert.equal(hash(old),row.original.sha256);
  }
});
test('runtime-envelope projection restores the complete original shared function and never rewrites a retained receipt',async()=>{
  const f=await fixture(),bridge=qualifyBunHistoricalBridge(f),path='scripts/browser-voidward.js';
  const text=projectBunHistoricalText(bridge,path,f.currentFiles[path]);
  assert.match(text,/environment:\{node:process.version,browser:browser.version\(\)\}/);assert.doesNotMatch(text,/runtimeIdentity/);
  const pin=manifest.files.find(row=>row.path===path),rows=[{path,...pin.candidate}],before=structuredClone(rows);
  assert.deepEqual(projectBunHistoricalRows(bridge,rows),[{path,...pin.original}]);assert.deepEqual(rows,before);
  assert.throws(()=>projectBunHistoricalRows(structuredClone(bridge),rows),/verified in-process/);
});
test('changed workflow browser flags, seed, iterations, OS, action and runtime cannot pass an exact control projection',async()=>{
  const f=await fixture('.github/workflows/lab-endurance.yml'),path=f.workflow,original=Buffer.from(f.currentFiles[path]).toString();
  for(const [before,after] of [["bun-version: '1.4.5'","bun-version: '1.4.6'"],['ubuntu-24.04','ubuntu-26.04'],
    ["inputs.seed || '7337'","inputs.seed || '7338'"],['--iterations=1000','--iterations=999'],['--only-shell chromium','--only-shell firefox'],
    ['oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6','untrusted/setup@main']]){
    const x=structuredClone(f),changed=original.replace(before,after);assert.notEqual(changed,original);x.currentFiles[path]=Buffer.from(changed);
    assert.throws(()=>qualifyBunHistoricalBridge(x),/candidate source pin/);
  }
});
test('unknown source edits, executable imports and changed negative tests are never normalized away',async()=>{
  for(const workflow of ['.github/workflows/flight-lab.yml','.github/workflows/cad-lab.yml']){
    const f=await fixture(workflow),path=f.manifest.scopes[workflow].sources.find(path=>path.startsWith('tests/')||path==='scripts/browser-voidward.js');
    for(const addition of ['\nimport(globalThis.extraModule);\n','\n// changed source\n']){
      const x=structuredClone(f);x.currentFiles[path]=Buffer.concat([Buffer.from(x.currentFiles[path]),Buffer.from(addition)]);
      assert.throws(()=>qualifyBunHistoricalBridge(x),/candidate source pin/);
    }
  }
  const row=structuredClone(manifest.files.find(row=>row.kind==='NATIVE_TEST_IMPORT'));
  const candidate=await readFile(join(root,row.path));row.kind='UNKNOWN';assert.throws(()=>verifyBunSourceDelta(row,candidate));
});
test('unregistered source and asset identities remain unchanged for rejection by the independent complete-closure qualifier',async()=>{
  const bridge=qualifyBunHistoricalBridge(await fixture());
  const rows=[{path:'modules/math/index.js',sha256:'a'.repeat(64)},{path:'demos/new-asset.png',sha256:'b'.repeat(64)}];
  assert.deepEqual(projectBunHistoricalRows(bridge,rows),rows);
  assert.throws(()=>projectBunHistoricalRows(bridge,[rows[0],rows[0]]),/duplicate/);
  assert.throws(()=>projectBunHistoricalText(bridge,rows[1].path,Buffer.from('unclassified')),/outside/);
});
test('projection ownership isolates accepted identities from later caller mutations and rejects post-check source changes',async()=>{
  const f=await fixture(),bridge=qualifyBunHistoricalBridge(f),path='scripts/browser-voidward.js';
  const row=f.manifest.files.find(row=>row.path===path),before=structuredClone(row);
  row.original.sha256='0'.repeat(64);row.candidate.sha256='0'.repeat(64);
  assert.deepEqual(projectBunHistoricalRows(bridge,[{path,...before.candidate}]),[{path,...before.original}]);
  assert.throws(()=>projectBunHistoricalRows(bridge,[{path,sha256:'0'.repeat(64)}]),/changed after/);
  assert.throws(()=>projectBunHistoricalText(bridge,path,Buffer.from('different')),/changed after/);
});
test('missing or forged orchestration observations, changed runtime and changed original domain reject',async()=>{
  for(const mutate of [f=>f.report.status='FAILED',f=>f.report.passed=false,f=>f.report.checks.pop(),f=>f.report.historicalWorkloads=52,
    f=>f.report.runtime.engine='V8',f=>f.report.chromium='new',f=>f.report.browserExecutable.revision='new',f=>f.report.tooling.npmRequired=true,
    f=>f.originalEnvironment.node='Bun',f=>f.originalEnvironment.imageVersion='different',f=>f.manifest.target.browserArgs.push('--unsafe'),
    f=>f.currentFiles['scripts/js-runtime.mjs']=Buffer.from('forged runtime helper'),f=>delete f.currentFiles['scripts/qualify-bun-browser.mjs']]){
    const f=await fixture();mutate(f);assert.throws(()=>qualifyBunHistoricalBridge(f));
  }
});
test('manual full-run and all supported runtime or browser overrides reject without running a historical scenario',async()=>{
  for(const key of ['NODE_OPTIONS','BUN_OPTIONS','TZ','PLAYWRIGHT_CHROMIUM_EXECUTABLE','PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH']){
    const f=await fixture();f.environment[key]='different';assert.throws(()=>qualifyBunHistoricalBridge(f),/override/);
  }
  const f=await fixture();assert.throws(()=>qualifyBunHistoricalBridge({...f,forceFull:true}),/manual full-run/);
});
test('I/O admission verifies actual report and source pins, rejects manifest edits, missing evidence and symlinks',async()=>{
  const f=await fixture(),dir=await mkdtemp(join(tmpdir(),'bun-history-bridge-'));
  try{
    const paths=[BUN_BRIDGE_MANIFEST,manifest.qualification.path,...Object.keys(f.currentFiles)];
    for(const path of paths){await mkdir(dirname(join(dir,path)),{recursive:true});await writeFile(join(dir,path),await historicalControl(path));}
    const options={root:dir,workflow:f.workflow,originalEnvironment:f.originalEnvironment,environment:{}};
    assert.equal((await readBunHistoricalBridge(options)).status,'QUALIFIED_SOURCE_PROJECTION');
    const evidence=join(dir,manifest.qualification.path);await writeFile(evidence,'{}');await assert.rejects(readBunHistoricalBridge(options),/qualification bytes/);
    await rm(evidence);await assert.rejects(readBunHistoricalBridge(options),/ENOENT/);
    await symlink(join(root,manifest.qualification.path),evidence);await assert.rejects(readBunHistoricalBridge(options),/symlink/);
    await rm(evidence);await writeFile(evidence,await readFile(join(root,manifest.qualification.path)));
    await writeFile(join(dir,BUN_BRIDGE_MANIFEST),JSON.stringify({...manifest,domain:'general bypass'}));
    await assert.rejects(readBunHistoricalBridge(options),/manifest changed/);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('current task execution controls cannot reuse the historical source projection',async()=>{
  for(const workflow of ['.github/workflows/flight-lab.yml','.github/workflows/lab-endurance.yml','.github/workflows/cad-lab.yml']){
    const f=await fixture(workflow);f.currentFiles[workflow]=await readFile(join(root,workflow));
    assert.throws(()=>qualifyBunHistoricalBridge(f),/candidate source pin/);
  }
});
