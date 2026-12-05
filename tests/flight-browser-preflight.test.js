// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadPinnedTooling,browserEnvironmentRecord,assertLiveBrowserEnvironment,ENVIRONMENT_SCHEMA} from '../scripts/flight-browser-preflight.mjs';
import {QUALIFIED_BUN} from '../scripts/js-runtime.mjs';

function fixture(run,{pwVersion='1.64.0',coreVersion='1.64.0'}={}){
  const base=mkdtempSync(join(tmpdir(),'qsol-flight-cache-'));
  try{
  const root=join(base,'flight-browser'),modules=join(root,'node_modules');
  for(const [name,version] of [['playwright',pwVersion],['playwright-core',coreVersion]]){
    const dir=join(modules,name);
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'package.json'),JSON.stringify({name,version,main:'index.js'}));
    if(name==='playwright')writeFileSync(join(dir,'index.js'),
      'module.exports={chromium:{launch:async()=>({version:async()=>\"156\",close:async()=>{}})}};\n');
  }
  return run({base,root,modules,browsersPath:join(root,'browsers')});
  }finally{rmSync(base,{recursive:true,force:true});}
}
test('exact pinned package and core in an isolated cache are reusable',()=>fixture(({base,browsersPath})=>{
  const p=loadPinnedTooling({runnerTemp:base,browsersPath});
  assert.equal(p.version,'1.64.0');
  assert.equal(typeof p.chromium.launch,'function');
}));
test('outdated Playwright package invalidates cache',()=>fixture(({base,browsersPath})=>{
  assert.throws(()=>loadPinnedTooling({runnerTemp:base,browsersPath}),/Playwright version mismatch/);
},{pwVersion:'1.62.1'}));
test('mismatched playwright-core invalidates cache',()=>fixture(({base,browsersPath})=>{
  assert.throws(()=>loadPinnedTooling({runnerTemp:base,browsersPath}),/Playwright core must match/);
},{coreVersion:'1.62.1'}));
test('browser binaries must use the dedicated path and environment',()=>fixture(({base,browsersPath})=>{
  assert.throws(()=>loadPinnedTooling({runnerTemp:base,browsersPath:join(base,'unrelated')}),
    /Expected dedicated isolated browser path/);
  assert.throws(()=>loadPinnedTooling({runnerTemp:'relative',browsersPath}),
    /must both be absolute/);
}));
test('symlinked modules escaping the cache are rejected',()=>fixture(({base,browsersPath,modules})=>{
  const outside=mkdtempSync(join(tmpdir(),'qsol-external-module-'));
  try{
  const original=join(modules,'playwright');
  renameSync(original,join(outside,'playwright'));
  symlinkSync(join(outside,'playwright'),original,'dir');
  assert.throws(()=>loadPinnedTooling({runnerTemp:base,browsersPath}),/escapes the isolated tooling directory/);
  }finally{rmSync(outside,{recursive:true,force:true});}
}));
test('Bun preflight records JavaScriptCore honestly and rejects legacy or changed runtime environments',()=>{
  const environment=browserEnvironmentRecord({version:'1.64.0',binaryVersion:'156',browserManifest:Buffer.from('fixture, no browser launched')});
  assert.equal(environment.schema,ENVIRONMENT_SCHEMA);assert.deepEqual(environment.runtime,QUALIFIED_BUN);
  assert.equal(Object.hasOwn(environment,'node'),false);assert.equal(assertLiveBrowserEnvironment(environment),environment);
  for(const mutate of [
    e=>delete e.schema,e=>e.node=process.version,e=>e.runtime.name='Node.js',e=>e.runtime.version='1.4.6',
    e=>e.runtime.revision='0'.repeat(40),e=>e.runtime.engine='V8',e=>e.runtime.engineRevision='0'.repeat(40),
    e=>e.playwright='1.64.1',e=>e.timezone='different',e=>e.chromium='',e=>e.browserManifestSHA256='invalid',
  ]){const changed=structuredClone(environment);mutate(changed);assert.throws(()=>assertLiveBrowserEnvironment(changed));}
  assert.throws(()=>assertLiveBrowserEnvironment({node:'v22',platform:process.platform,arch:process.arch}),/legacy Node/);
});
