// SPDX-License-Identifier: Apache-2.0
// Manual donor comparison only. Supply the isolated, reviewed 3DLab archive in VJS_R006.md.
import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {assertQualifiedBun} from './js-runtime.mjs';
import {importCreatorModel,exportCreatorGLB} from '../modules/creator-interop/glb.js';

assertQualifiedBun();
const root=resolve(process.argv[2]);
const local=path=>pathToFileURL(join(root,'site',path)).href;
const {openModels,models}=await import(local('src/model.js'));
const {Vector3,Box3}=await import(local('vendor/three/three.module.min.js'));
const source=await Bun.file('tests/fixtures/asset-gateway/ramp.glb').arrayBuffer();
const declaration={id:'ramp',origin:'original',license:'Apache-2.0',sourceRef:'QSOL scripts/asset-blender.py'};
const original=await importCreatorModel(source,declaration);
const baked=exportCreatorGLB(original.asset);
for(const [name,bytes] of [['ramp',source],['baked',baked]]){
  const {receipt}=await importCreatorModel(bytes,declaration);
  assert.equal(await openModels([{name,bytes}],0,false,()=>true),true);
  const [{info,scene,dimensions}]=models();
  const world=new Box3().setFromObject(scene,true);
  assert.equal(info.vertices,receipt.vertices);
  assert.equal(info.triangles,receipt.triangles);
  const pivots=[];
  scene.traverse(n=>{if(n.isMesh)pivots.push(n.getWorldPosition(new Vector3()).toArray());});
  assert.equal(pivots.length,1);
  const errors={};
  function compare(label,a,b){
    assert.equal(a.length,b.length);
    const error=Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
    assert.ok(error<=2e-6,label+' error '+error);
    errors[label]=error;
  }
  compare('pivot',receipt.poses.find(p=>p.mesh!==null).pivot,pivots[0]);
  compare('min',receipt.bounds.min,world.min.toArray());
  compare('max',receipt.bounds.max,world.max.toArray());
  compare('size',receipt.bounds.dimensions,dimensions);
  console.log(JSON.stringify({name,sha256:receipt.sha256,dimensions,pivots,errors}));
}
await writeFile(join(root,'baked.glb'),new Uint8Array(baked),{flag:'wx'});
