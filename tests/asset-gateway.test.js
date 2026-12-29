// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {validateCreatorAsset,creatorCADAsset} from '../modules/creator-interop/index.js';
import {importCreatorModel,exportCreatorGLB} from '../modules/creator-interop/glb.js';

const meta={id:'ramp',origin:'original',license:'Apache-2.0',sourceRef:'QSOL scripts/asset-blender.py'};
const fixture=async name=>Uint8Array.from(await readFile(new URL('./fixtures/asset-gateway/'+name,import.meta.url))).buffer;
const source=await fixture('ramp.glb');
const linked=await fixture('linked.gltf');
const encoder=new TextEncoder(),raw=s=>encoder.encode(s).buffer;
const triangle={...meta,dimension:'3d',vertices:[[0,0,0],[1,0,0],[0,1,0]],triangles:[[0,1,2]]};
function asJSON(bytes){
  const size=new DataView(bytes).getUint32(12,true);
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,size)));
  doc.buffers[0].uri='data:application/octet-stream;base64,'+
    Buffer.from(bytes,28+size,doc.buffers[0].byteLength).toString('base64');
  return doc;
}
function edited(change,bytes=source){
  const doc=asJSON(bytes);
  change(doc);
  return raw(JSON.stringify(doc));
}
const admit=(bytes,fields=meta)=>importCreatorModel(bytes,fields);
const near=(actual,expected)=>expected.forEach((x,i)=>assert.ok(Math.abs(actual[i]-x)<=2e-6,String(actual)));
const sha=bytes=>createHash('sha256').update(new Uint8Array(bytes)).digest('hex');

test('ASSET-001 Blender parent rotation, object origin and six independently placed ramp corners',async()=>{
  const {asset,receipt:r}=await admit(source);
  assert.equal(r.sha256,'376c25061ce11e44ea77374068596b91e28707c0179ad35779bb30990cd93cd6');
  assert.equal(r.bytes,1416);
  assert.equal(r.vertices,18);
  assert.equal(r.triangles,8);
  assert.equal(r.collisionProxy,null);
  assert.deepEqual(r.anchor,[0,0,0]);
  near(r.poses[0].pivot,[2,1,-3]);
  near(r.poses[1].pivot,[3,1.5,-4]);
  near(r.bounds.min,[2,1.5,-10]);
  near(r.bounds.max,[3,3,-4]);
  near(r.bounds.dimensions,[1,1.5,6]);
  const corners=new Set(asset.vertices.map(v=>v.map(x=>Math.round(x*2)/2).join()));
  assert.equal(corners.size,6);
  for(const x of [2,3])for(const [y,z] of [[1.5,-4],[1.5,-10],[3,-4]]){
    assert.ok(asset.vertices.some(v=>[x,y,z].every((n,i)=>Math.abs(n-v[i])<=2e-6)));
  }
  assert.deepEqual((await admit(edited(()=>{}))).asset,asset);
  const baked=exportCreatorGLB(asset);
  const next=await admit(baked);
  assert.deepEqual(next.asset,asset);
  assert.deepEqual(next.receipt.poses[0].pivot,[0,0,0]);
  assert.deepEqual(exportCreatorGLB(next.asset),baked);
});

test('ASSET-001 owns bytes and declarations before awaiting integrity, never executes metadata',async()=>{
  const data=source.slice(0),fields={...meta},pending=admit(data,fields);
  new Uint8Array(data).fill(0);
  fields.id='changed';
  const result=await pending;
  assert.equal(result.receipt.sha256,sha(source));
  assert.equal(result.asset.id,'ramp');
  assert.throws(()=>{result.asset.vertices[0][0]=1;},TypeError);
  assert.throws(()=>{result.receipt.poses[0].matrix[0]=1;},TypeError);
  let called=false;
  for(const bad of [{},null,{...meta,id:'!'},{...meta,origin:'unknown'},{...meta,license:'none'},
    {...meta,sourceRef:' '},{...meta,sourceRef:'<html>'},{...meta,sourceRef:'x'.repeat(161)},
    {...meta,collisionProxy:true},{...meta,get license(){called=true;return 'MIT';}}])
    await assert.rejects(admit(source,bad));
  assert.equal(called,false);
  const owned=structuredClone(triangle);
  const copy=validateCreatorAsset(owned);
  owned.vertices[1][0]=2;
  assert.equal(copy.vertices[1][0],1);
  assert.throws(()=>validateCreatorAsset({...triangle,triangles:[[0,0,1]]}));
  assert.throws(()=>exportCreatorGLB({...triangle,vertices:[[1000,0,0],[1000+1e-6,0,0],[1000,1,0]]}),/area/);
  const cad=creatorCADAsset({id:'cad',kind:'tower',options:{width:2,depth:2,height:3,bevel:.1}});
  assert.equal((await admit(exportCreatorGLB(cad))).asset.triangles.length,cad.triangles.length);
});

test('ASSET-001 no linked resources, unknown content, compression, animation or decode paths',async()=>{
  await assert.rejects(admit(linked),/linked/);
  for(const uri of ['blob:x','ramp.bin','file:///mesh','//host.invalid/x','data:image/png;base64,AA==',
    'data:application/octet-stream;base64,AA==',null,7])
    await assert.rejects(admit(edited(d=>d.buffers[0].uri=uri)));
  for(const key of ['extensionsUsed','extensionsRequired','extensions','images','textures','skins','animations',
    'materials','extras','cameras','samplers','unexpected','constructor','__proto__'])
    await assert.rejects(admit(edited(d=>Object.defineProperty(d,key,{value:[{}],enumerable:true}))));
  const json=JSON.stringify(asJSON(source));
  await assert.rejects(admit(raw('{"sc\\u0065ne":0,'+json.slice(1))),/duplicate/);
  await assert.rejects(admit(raw('['.repeat(17)+']'.repeat(17))),/depth/);
  await assert.rejects(admit(raw(JSON.stringify(Array(4097).fill(0)))),/complexity/);
  await assert.rejects(admit(raw(' '.repeat(131073))),/JSON byte/);
  await assert.rejects(admit(raw(json.replace('"scene":0','"scene":1e999'))));
  for(const input of [new Uint8Array(source),null,new SharedArrayBuffer(10),new ArrayBuffer(0),
    new ArrayBuffer(262145),Uint8Array.of(0xff).buffer])await assert.rejects(admit(input));
});

test('ASSET-001 validates GLB chunk order, lengths, padding, attributes, finite values and local indices',async()=>{
  const n=new DataView(source).getUint32(12,true);
  for(const [offset,value] of [[0,0],[4,1],[8,100],[12,0],[12,n+1],[12,0xfffffffc],[16,0],
    [20+n,4],[24+n,0],[28+n,0x7f800000],[28+n+216,0x7fc00000],[28+n+432,18],[28+n+432,65535]]){
    const data=source.slice(0);
    new DataView(data).setUint32(offset,value,true);
    await assert.rejects(admit(data));
  }
  const extra=new Uint8Array(source.byteLength+8);
  extra.set(new Uint8Array(source));new DataView(extra.buffer).setUint32(8,extra.length,true);
  await assert.rejects(admit(extra.buffer),/trailing/);
  const padded=exportCreatorGLB(triangle);
  assert.deepEqual((await admit(padded)).asset,triangle);
  new Uint8Array(padded)[padded.byteLength-1]=1;
  await assert.rejects(admit(padded),/padding/);
  for(let length=0;length<source.byteLength;length+=13)await assert.rejects(admit(source.slice(0,length)));
});

test('ASSET-001 rejects hidden or malformed ranges and unsupported primitive variants',async()=>{
  for(const change of [
    d=>d.asset.version='2.1',d=>d.buffers.push({byteLength:1}),d=>d.buffers[0].byteLength=65537,
    d=>d.bufferViews[0].byteStride=12,d=>d.bufferViews[1].byteOffset=0,d=>d.bufferViews[1].byteOffset=217,
    d=>d.bufferViews[0].buffer=1,d=>d.bufferViews[2].target=34962,d=>d.bufferViews[2].byteLength=49,
    d=>d.bufferViews[0].byteLength=212,d=>d.accessors[0].byteOffset=4,d=>d.accessors[0].count=257,
    d=>d.accessors[0].count=17,d=>d.accessors[0].min=[1,0,0],d=>delete d.accessors[0].max,
    d=>d.accessors[1].bufferView=0,d=>d.accessors[2].type='VEC2',d=>d.accessors[2].componentType=5126,
    d=>d.accessors[2].min=[-1],d=>d.accessors[0].sparse={},d=>d.accessors.push(d.accessors[1]),
    d=>d.meshes[0].primitives[0].mode=1,d=>d.meshes[0].primitives[0].indices=-1,
    d=>d.meshes[0].primitives[0].targets=[],d=>d.meshes[0].primitives[0].attributes.NORMAL=0,
    d=>delete d.meshes[0].primitives[0].attributes.NORMAL,d=>d.nodes[0].extensions={},
    d=>d.meshes[0].primitives[0].material=0,d=>d.asset.copyright=0
  ])await assert.rejects(admit(edited(change)),String(change));
});

test('ASSET-001 rejects unreachable, shared, cyclic and over-budget graphs and non-affine poses',async()=>{
  const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  for(const change of [
    d=>d.scene=1,d=>d.nodes.push({}),d=>d.nodes[1].children=[0,0],d=>d.nodes[0].children=[1],
    d=>d.scenes[0].nodes=[1,0],d=>d.scenes[0].nodes=[2],d=>d.nodes[0].mesh=.5,
    d=>d.nodes[1].rotation=[0,0,0,0],d=>d.nodes[1].rotation=[0,0,0,1.001],
    d=>d.nodes[0].scale=[0,1,1],d=>d.nodes[0].translation=[1001,0,0],
    d=>d.nodes[0].matrix=matrix,d=>d.nodes[0]={mesh:0,matrix:matrix.with(4,.02)},
    d=>d.nodes[0]={mesh:0,matrix:matrix.with(3,.01)},d=>d.nodes[0]={mesh:0,matrix:matrix.with(0,0)},
    d=>d.nodes=Array.from({length:33},()=>({})),
    d=>{d.scenes[0].nodes=[0];d.nodes=Array.from({length:17},(_,i)=>i===16?{mesh:0}:{children:[i+1]});},
    d=>d.meshes.push(d.meshes[0]),d=>d.meshes[0].primitives=Array(15).fill(d.meshes[0].primitives[0]),
    d=>d.meshes[0].primitives=Array(17).fill(d.meshes[0].primitives[0]),
    d=>{d.nodes[1].scale=[100,100,100];d.nodes[0].scale=[100,100,100];}
  ])await assert.rejects(admit(edited(change)),String(change));
  const multi=await admit(edited(d=>{
    d.nodes=[{mesh:0},{mesh:0,matrix:matrix.with(0,-1).with(12,2)}];
    d.scenes[0].nodes=[0,1];
  },exportCreatorGLB(triangle)));
  assert.deepEqual(multi.asset.triangles,[[0,1,2],[3,5,4]]);
  assert.deepEqual(multi.asset.vertices[4],[1,0,0]);
});

test('ASSET-001 non-indexed, UV, integer widths, canonical base64 and exact mesh limits',async()=>{
  const bytes=exportCreatorGLB(triangle);
  const doc=asJSON(bytes);
  function setBinary(data){
    doc.buffers=[{byteLength:data.length,uri:'data:application/gltf-buffer;base64,'+data.toString('base64')}];
    return raw(JSON.stringify(doc));
  }
  const positions=Buffer.from(doc.buffers[0].uri.split(',')[1],'base64').subarray(0,36);
  for(const [type,size] of [[5121,1],[5123,2],[5125,4]]){
    doc.accessors[1].componentType=type;
    doc.bufferViews[1].byteLength=size*3;
    const binary=Buffer.concat([positions,Buffer.alloc(size*3)]);
    binary[36+size]=1;binary[36+size*2]=2;
    assert.deepEqual((await admit(setBinary(binary))).asset,triangle);
    binary.fill(255,36,36+size);
    await assert.rejects(admit(setBinary(binary)),/reserved/);
  }
  const primitive=doc.meshes[0].primitives[0];
  delete primitive.indices;
  doc.accessors[1]={bufferView:1,count:3,type:'VEC2',componentType:5126};
  doc.bufferViews[1]={buffer:0,byteOffset:36,byteLength:24};
  primitive.attributes.TEXCOORD_0=1;
  assert.deepEqual((await admit(setBinary(Buffer.concat([positions,Buffer.alloc(24)])))).asset,triangle);
  const large={...triangle,vertices:Array.from({length:256},(_,i)=>[i,i%2,0]),
    triangles:Array.from({length:512},()=>[0,1,255])};
  assert.deepEqual((await admit(exportCreatorGLB(large))).asset,large);
  assert.throws(()=>exportCreatorGLB({...large,triangles:[...large.triangles,[0,1,2]]}));
  assert.throws(()=>exportCreatorGLB({...large,vertices:[...large.vertices,[0,0,0]]}));
});

test('ASSET-001 1024 seeded placements and 1024 paired faults against independent signed-axis transforms',async()=>{
  let seed=0x6001;
  const next=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>8)%n;
  const bytes=exportCreatorGLB(triangle);
  for(let i=0;i<1024;i++){
    const x=next(2001)-1000,y=next(2001)-1000,z=next(2001)-1000;
    const sx=(next(99)+1)*(next(2)?1:-1),sy=next(100)+1;
    const doc=asJSON(bytes);
    doc.nodes[0]={mesh:0,scale:[sx,sy,1],translation:[x,y,z],rotation:[0,0,1,0]};
    const {asset}=await admit(raw(JSON.stringify(doc)));
    assert.deepEqual(asset.vertices,[[x,y,z],[x-sx,y,z],[x,y-sy,z]]);
    assert.deepEqual(asset.triangles,[sx<0?[0,2,1]:[0,1,2]]);
    switch(i%4){
      case 0:doc.nodes[0].rotation[2]=.98;break;
      case 1:doc.accessors[1].count=next(15)+4;break;
      case 2:doc.nodes[0].children=[0];break;
      case 3:doc.buffers[0].uri='../'+i+'.bin';break;
    }
    await assert.rejects(admit(raw(JSON.stringify(doc))));
  }
});
