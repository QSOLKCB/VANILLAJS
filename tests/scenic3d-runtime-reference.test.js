// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,writeFile,rm,symlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {buildScenicWorld} from '../modules/scenic3d/index.js';
import {createCapeAsterScenery} from '../demos/horizon-lab/scenery.js';
import {FROZEN_DIRECTORY,REFERENCE_COMMIT,REFERENCE_TREE,REFERENCE_PROVENANCE_SHA256,NORMAL_ABSOLUTE_BOUND,
  verifyFrozenContactReference,frozenContactReference,qualifyExactContactEquality,compareHistoricalContacts,independentNormalQualification,sha256} from './helpers/horizon-contact-reference.js';
const ROOT=resolve(import.meta.dirname,'..');
let reference;
const baseline=()=>reference??=frozenContactReference('low');
async function withCopy(fn){const directory=await mkdtemp(join(tmpdir(),'horizon-reference-'));try{await cp(FROZEN_DIRECTORY,directory,{recursive:true});return await fn(directory);}finally{await rm(directory,{recursive:true,force:true});}}
function nextFloat(value){const bytes=Buffer.alloc(8);bytes.writeDoubleBE(value);bytes.writeBigUInt64BE(bytes.readBigUInt64BE()+1n);return bytes.readDoubleBE();}

test('frozen HORIZON reference binds every module and recipe to original SHA-1 commit/tree plus SHA-256 bytes',async()=>{
  const manifest=await verifyFrozenContactReference();assert.equal(manifest.source.commit,REFERENCE_COMMIT);assert.equal(manifest.source.tree,REFERENCE_TREE);
  assert.equal(manifest.files.length,4);assert.equal(manifest.files.reduce((n,r)=>n+r.bytes,0),38223);assert.equal(manifest.trees.length,7);
  assert.equal(sha256(await readFile(join(FROZEN_DIRECTORY,'provenance.json'))),REFERENCE_PROVENANCE_SHA256);
  assert.deepEqual(await readFile(join(FROZEN_DIRECTORY,'modules/scenic3d/index.js')),await readFile(join(ROOT,'docs/evidence/horizon-004/shader-reuse/baseline-geometry.js.txt')));
  assert.notDeepEqual(await readFile(join(FROZEN_DIRECTORY,'modules/scenic3d/index.js')),await readFile(join(ROOT,'modules/scenic3d/index.js')),'pre-change independent source is not a copy of the current implementation');
});

test('frozen source, math closure, recipe and provenance mutations reject before module execution',async()=>{
  for(const path of ['modules/scenic3d/index.js','modules/math/index.js','modules/terrain/index.js','demos/horizon-lab/scenery.js','provenance.json'])await withCopy(async directory=>{
    const file=join(directory,path);await writeFile(file,(await readFile(file))+'\nthrow Error("mutated reference must never execute");\n');
    await assert.rejects(verifyFrozenContactReference(directory));
  });
});

test('missing source, new dependency and symlink substitution cannot widen the frozen closure',async()=>{
  await withCopy(async directory=>{await rm(join(directory,'modules/math/index.js'));await assert.rejects(verifyFrozenContactReference(directory),/inventory differs/);});
  await withCopy(async directory=>{await writeFile(join(directory,'unexpected.js'),'export default 1;');await assert.rejects(verifyFrozenContactReference(directory),/inventory differs/);});
  await withCopy(async directory=>{const path=join(directory,'modules/math/index.js');await rm(path);await symlink(join(ROOT,'modules/math/index.js'),path);await assert.rejects(verifyFrozenContactReference(directory),/symlink prohibited/);});
});

test('both Bun profiles retain exact pre-change contact arrays while historical Node identities remain archival',async()=>{
  for(const profile of ['low','high']){
    const old=await frozenContactReference(profile),world=buildScenicWorld({...createCapeAsterScenery(),profile}),terrain=[];
    for(let z=0;z<56;z++)for(let x=0;x<56;x++)terrain.push(world.terrain.triangleAt(x,z));
    const current={road:world.road.triangles(),terrain};assert.equal(qualifyExactContactEquality(current,old),true);
    assert.equal(old.runtime.engine,'JavaScriptCore');assert.equal(old.runtime.name,'Bun');
    const comparison=compareHistoricalContacts(current,old.archive);assert.ok(comparison.differingComponents>0,'original V8 normal rounding stays visible');
    assert.equal(comparison.normalAbsoluteBound,2**-48);assert.equal(old.source.commit,REFERENCE_COMMIT);
    assert.equal(sha256(JSON.stringify(old.archive.road)),'b83bd3c7a11521f579f6ac1c90638ca6fe19be4ad665a78986effbea9acc85bd');
  }
});

test('even one ULP of current-reference normal drift fails exact equality below the supplemental bound',async()=>{
  const original=await baseline(),current=structuredClone(original);current.road[0].normal[1]=nextFloat(current.road[0].normal[1]);
  assert.ok(Math.abs(current.road[0].normal[1]-original.road[0].normal[1])<NORMAL_ABSOLUTE_BOUND);
  assert.throws(()=>qualifyExactContactEquality(current,original),/current road differs/);
});

test('cross-runtime allowance applies only to bounded normals; every point, UV, identity and terrain cell stays exact',async()=>{
  const old=await baseline();
  for(const mutate of [x=>x.road[0].points[0][0]+=.001,x=>x.road[0].uv[0][0]+=.001,
    x=>x.road[0].surfaceId='wrong',x=>x.road[0].structure='wrong',x=>x.terrain[0][0][0][1]+=.001]){
    const current=structuredClone(old);mutate(current);assert.throws(()=>compareHistoricalContacts(current,old.archive));
  }
  const excessive=structuredClone(old);excessive.road[0].normal[1]+=NORMAL_ABSOLUTE_BOUND*4;
  assert.throws(()=>compareHistoricalContacts(excessive,old.archive),/normal outside/);
});

test('Decimal oracle independently qualifies both retained runtime observations and rejects changed geometry or normals',async()=>{
  const old=await baseline(),frames=[{name:'frozen Bun low',road:old.road},{name:'archival Node low',road:old.archive.road}];
  const result=independentNormalQualification(frames);assert.equal(result.status,'EXECUTED');assert.equal(result.frames.length,2);
  assert.ok(result.frames.every(r=>r.triangles===192&&r.maximumAbsoluteError<=NORMAL_ABSOLUTE_BOUND));
  for(const mutate of [f=>f[0].road[0].normal[1]+=NORMAL_ABSOLUTE_BOUND*4,
    f=>f[0].road[0].normal=f[0].road[0].normal.map(v=>-v),
    f=>f[0].road[0].points[1]=[...f[0].road[0].points[0]],
    f=>f[0].road[0].points[0][0]=0.1,f=>f[0].road[0].normal[0]=NaN]){
    const bad=structuredClone(frames);mutate(bad);assert.throws(()=>independentNormalQualification(bad));
  }
});

test('reference input profiles and independent-oracle frame counts are explicitly bounded',async()=>{
  await assert.rejects(frozenContactReference('ultra'),/unsupported reference profile/);
  assert.throws(()=>independentNormalQualification([]));assert.throws(()=>independentNormalQualification(Array(5).fill({})));
  const old=await baseline();assert.throws(()=>independentNormalQualification([{name:'duplicate',road:old.road},{name:'duplicate',road:old.road}]));
});
