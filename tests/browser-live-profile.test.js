// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {applyLiveProfile,LIVE_PROFILE} from '../scripts/browser-cache-profile.mjs';
import {hash,jsDependencies,resolveLocal} from '../scripts/browser-dependencies.mjs';
const root=new URL('../',import.meta.url);
const baseBytes=await readFile(new URL('scripts/browser-reuse-policy.json',root),'utf8');
const live=JSON.parse(await readFile(new URL(LIVE_PROFILE,root),'utf8'));
test('CI-INVARIANT-002 refreshed harness reviews bind browser-relative imports and all ordinary helper imports',async()=>{
  const policy=applyLiveProfile(baseBytes,live);
  for(const name of ['subhunt','demoscene','voidward','game-maker-api','horizon-drive','horizon-race']){
    const path='scripts/browser-'+name+'.js',source=await readFile(new URL(path,root),'utf8'),
      digest=hash(source),review=policy.opaqueHarness[path],parsed=jsDependencies(source);
    assert.equal(policy.auditedHarnesses[path],digest,path);
    if(review)assert.equal(review.sha256,digest,path+' opaque review');
    else assert.deepEqual(parsed.issues,[],path+' static analysis');
    // A new import must either resolve as a checked harness dependency or have
    // an explicit browser-page mapping. The source pin prevents changed code
    // from inheriting this review merely because one check once passed.
    for(const spec of parsed.imports){
      if(spec.startsWith('node:'))continue;
      const target=spec.startsWith('/VANILLAJS/')?spec.slice(11):review?.browserImports?.[spec]??resolveLocal(path,spec);
      await readFile(new URL(target,root));
      if(spec.startsWith('/VANILLAJS/')||review?.browserImports?.[spec])assert.ok(review.roots.includes(target),target);
    }
    if(review?.imports)assert.deepEqual([...review.imports].sort(),parsed.imports,path+' reviewed import inventory');
  }
});
test('Bun runtime helper is a source-bound host dependency, with no browser resources or dynamic imports',async()=>{
  const policy=applyLiveProfile(baseBytes,live),path='scripts/js-runtime.mjs';
  const source=await readFile(new URL(path,root),'utf8'),parsed=jsDependencies(source);
  assert.ok(policy.shared.includes(path));assert.equal(policy.auditedHarnesses[path],hash(source));
  assert.deepEqual(parsed.issues,[]);assert.deepEqual(parsed.imports,['node:path','node:url']);
  assert.doesNotMatch(source,/\b(?:fetch|eval|setInterval|setTimeout)\s*\(/);
  const voidward=await readFile(new URL('scripts/browser-voidward.js',root),'utf8');
  assert.ok(jsDependencies(voidward).imports.includes('./js-runtime.mjs'));
  assert.equal(policy.opaqueHarness['scripts/browser-voidward.js'].sha256,hash(voidward));
});
