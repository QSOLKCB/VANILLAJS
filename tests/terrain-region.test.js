// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {TerrainRegion,TERRAIN_REGION_FORMAT} from '../modules/terrain/region.js';
import {chunkGrid} from '../authoring/modules/chunk-grid/index.js';
import {terrainStream} from '../demos/world-vis-lab/terrain.js';
import {recordDrive,inspectDrive} from '../scripts/independent-drive.mjs';
import {sealReplayReceipt} from '../modules/replay-audit/index.js';

const patch=Array.from({length:49},(_,i)=>[i%7-3,Math.floor(i/7)-3]);
const xyz=(array,i)=>array.slice(3*i,3*i+3);
const point=(x,z)=>x+17*z;

test('PROC-001 stable signed identities and complete meshes survive reversed and sparse traversal',()=>{
  const a=new TerrainRegion(876,patch),b=new TerrainRegion(876,patch.toReversed());
  assert.deepEqual(a.snapshot(),{format:TERRAIN_REGION_FORMAT,seed:876,coordinates:patch});
  assert.deepEqual(b.snapshot(),a.snapshot());
  const rows=a.query(0,0,3);
  assert.deepEqual(b.query(0,0,3),rows);
  assert.equal(new Set(rows.map(t=>t.id)).size,49);
  for(const t of rows){
    const args=[t.x,t.z,t.detail];
    assert.deepEqual(a.mesh(...args),b.mesh(...args));
    const solo=new TerrainRegion(876,[[t.x,t.z]]);
    assert.deepEqual(solo.mesh(...args),a.mesh(...args));
  }
  const other=new TerrainRegion(877,[[0,0]]);
  assert.notEqual(a.mesh(0,0).id,other.mesh(0,0).id);
  assert.notDeepEqual(a.mesh(0,0).positions,other.mesh(0,0).positions);
});

function checkSeams(centre,east,south){
  for(let i=0;i<=16;i++)for(const field of ['positions','normals']){
    assert.deepEqual(xyz(centre[field],point(16,i)),xyz(east[field],point(0,i)));
    assert.deepEqual(xyz(centre[field],point(i,16)),xyz(south[field],point(i,0)));
  }
}

// Independent integer reference. All octave denominators divide 2^61.
// Accumulate a tensor product directly, then square the ridge at full precision.
function reference(seed,x,z){
  const mask=0xffffffffn,S=1n<<61n;
  function corners(n,p){
    const i=BigInt(Math.floor(n/Number(p))),r=BigInt(n)-i*p,w=r*r*(3n*p-2n*r);
    return [[i,p**3n-w],[i+1n,w]];
  }
  function octave(s,p){
    let sum=0n;
    for(const [i,u] of corners(x,p))for(const [j,v] of corners(z,p)){
      let k=((BigInt(seed)^s)+i*0x9e3779b1n+j*0x85ebca77n)&mask;
      k=((k^(k>>16n))*0x7feb352dn)&mask;
      k=((k^(k>>15n))*0x846ca68bn)&mask;
      sum+=u*v*((k^(k>>16n))-0x80000000n);
    }
    return sum*(S/(p**6n*0x80000000n));
  }
  const r=octave(17n,16n),ridge=S-(r<0?-r:r);
  const h=20n*octave(0n,32n)-12n*S+8n*octave(37n,8n)+3n*octave(73n,4n)+octave(131n,2n);
  const den=2n*S*S,num=(h*S+38n*ridge*ridge)*256n+den/2n;
  return Number((num<0?num-den+1n:num)/den)/256;
}

test('PROC-001 1024 signed seeded neighbourhoods match integer elevations and full/coarse seams',()=>{
  let state=9;
  const next=()=>state=(Math.imul(state,1664525)+1013904223)>>>0;
  for(let i=0;i<1024;i++){
    const seed=next(),x=next()%511-256,z=next()%511-256,u=next()>>>28,v=next()>>>28;
    const world=new TerrainRegion(seed,[[x+1,z],[x,z+1],[x,z]]);
    const a=world.mesh(x,z),b=world.mesh(x+1,z,'coarse'),c=world.mesh(x,z+1,'coarse');
    checkSeams(a,b,c);
    const gx=16*x+u,gz=16*z+v,y=reference(seed,gx,gz);
    assert.equal(a.positions[3*point(u,v)+1],y);
    assert.equal(world.sample(gx*2,gz*2).height,y);
    const dx=reference(seed,gx-1,gz)-reference(seed,gx+1,gz);
    const dz=reference(seed,gx,gz-1)-reference(seed,gx,gz+1);
    const len=Math.hypot(dx,4,dz);
    assert.deepEqual(xyz(a.normals,point(u,v)),new Float32Array([dx/len,4/len,dz/len]));
  }
  const world=new TerrainRegion(1,[[0,0],[1,0],[0,1]]);
  const a=world.mesh(0,0),b=world.mesh(1,0),c=world.mesh(0,1);
  b.positions[1]+=1;
  assert.throws(()=>checkSeams(a,b,c));
  b.positions[1]=a.positions[3*point(16,0)+1];
  c.normals[2]+=.125;
  assert.throws(()=>checkSeams(a,b,c));
});

function checkTopology({indices,positions}){
  const edges=new Map();
  let area=0;
  for(let k=0;k<indices.length;k+=3){
    const [a,b,c]=indices.slice(k,k+3);
    const [[x,,z],[u,,v],[s,,t]]=[a,b,c].map(i=>xyz(positions,i));
    const ny=(v-z)*(s-x)-(u-x)*(t-z);
    assert.ok(ny>0);
    area+=ny/2;
    for(const [i,j] of [[a,b],[b,c],[c,a]]){
      assert.ok(!edges.has(i+','+j));
      edges.set(i+','+j,[i,j]);
    }
  }
  assert.equal(area,1024);
  const boundary=[...edges.values()].filter(([i,j])=>!edges.has(j+','+i));
  assert.equal(boundary.length,64);
  for(const [i,j] of boundary){
    const [x,,z]=xyz(positions,i),[u,,v]=xyz(positions,j);
    assert.ok(x===u&&x%32===0||z===v&&z%32===0);
    assert.equal(Math.abs(x-u)+Math.abs(z-v),2);
  }
}

test('PROC-001 both topologies are +Y, cover exactly 1024 square metres and share 64 unit edges',()=>{
  const w=new TerrainRegion(0,[[-1,1]]);
  for(const detail of ['full','coarse']){
    const mesh=w.mesh(-1,1,detail);
    assert.equal(mesh.indices.length/3,detail==='full'?512:216);
    checkTopology(mesh);
    mesh.indices[0]=mesh.indices[1];
    assert.throws(()=>checkTopology(mesh));
    checkTopology(w.mesh(-1,1,detail));
  }
});

test('PROC-001 collision heights follow every full triangle, independent of presentation LOD',()=>{
  const w=new TerrainRegion(876,[[-1,0]]);
  const {indices,positions}=w.mesh(-1,0);
  for(let i=0;i<indices.length;i+=3){
    const corners=indices.slice(i,i+3);
    const [x,y,z]=[0,1,2].map(k=>(positions[3*corners[0]+k]*2+
      positions[3*corners[1]+k]+positions[3*corners[2]+k])/4);
    const hit=w.sample(x,z);
    assert.equal(hit.height,y);
    assert.ok(hit.normal[1]>0);
    assert.equal(hit.triangle,i/3%2);
  }
});

test('PROC-001 sparse rings agree with the separate editor SDK at signed half-open boundaries',()=>{
  const tiles=patch.filter(([x,z])=>x!==z);
  const w=new TerrainRegion(1,tiles);
  const editor=chunkGrid(tiles.map(([x,z])=>({min:[32*x,0,32*z],max:[32*x+32,1,32*z+32]})),32);
  for(const x of [-96,-32.01,-32,-.01,-Number.MIN_VALUE,0,.01,32,96])for(const z of [-32,0,32])
    for(const r of [0,1,2,8]){
      const expected=editor.query([x,0,z],r).map(({index,ring})=>[...tiles[index],ring]);
      assert.deepEqual(w.query(x,z,r).map(t=>[t.x,t.z,t.ring]),expected);
    }
  assert.equal(w.sample(0,0),null);
  assert.equal(w.sample(-Number.MIN_VALUE,0).id,'terrain-v1-1--1-0');
  assert.throws(()=>w.mesh(0,0),/missing/);
  const ends=new TerrainRegion(0xffffffff,[[-256,-256],[255,255],[-256,1],[255,0]]);
  assert.equal(ends.query(8191,0,8).length,1);
  assert.equal(ends.sample(-8192,-8192).height,reference(0xffffffff,-4096,-4096));
  assert.ok(ends.sample(8191.99,8191.99));
});

test('PROC-001 rejects invalid seeds, duplicate coordinates, accessors, amplification and invalid detail',()=>{
  let touched=false;
  const bad=Object.defineProperty([0,0],0,{get(){touched=true;return 0;}});
  const max=Array.from({length:128},(_,i)=>[i,0]);
  assert.equal(new TerrainRegion(0,max).snapshot().coordinates.length,128);
  for(const tiles of [[],null,[,],[bad],[[0]],[[0,0,0]],[[0,-0],[-0,0]],[[.5,0]],
    [[256,0]],[[0,-257]],[[NaN,0]],[[0,Infinity]],[[0,'0']],max.concat([[128,0]])])
    assert.throws(()=>new TerrainRegion(0,tiles));
  assert.equal(touched,false);
  for(const seed of [-1,1.1,2**32,'1',NaN,null])assert.throws(()=>new TerrainRegion(seed,patch));
  const w=new TerrainRegion(-0,[[0,-0]]);
  assert.deepEqual(w.snapshot().coordinates,[[0,0]]);
  for(const v of [-8193,8192,NaN,Infinity,null,'1']){
    assert.throws(()=>w.sample(v,0));assert.throws(()=>w.query(0,v));
  }
  for(const r of [-1,9,NaN,.5])assert.throws(()=>w.query(0,0,r));
  assert.throws(()=>w.mesh(0,0,'low'));
  assert.throws(()=>w.mesh(.5,0));
});

test('PROC-001 detached outputs and visibility changes preserve collision samples and 120-tick flat authority',async()=>{
  const input=structuredClone(patch),world=new TerrainRegion(876,input);
  const original=world.snapshot(),mesh=world.mesh(0,0);
  input[0].fill(900);
  world.snapshot().coordinates.pop();
  assert.deepEqual(world.snapshot(),original);
  const trace=Array.from({length:120},(_,i)=>world.sample(i-60,30-i/2));
  const source=recordDrive(),receipt=await sealReplayReceipt(source);
  for(const mode of ['headless',30,144,'irregular']){
    const run=await inspectDrive(receipt,source,mode,pose=>{
      const i=Math.min(119,pose.tick);
      const rows=world.query(0,0,i%4);
      rows[0].x=1000;
      const m=world.mesh(0,0,i%2?'full':'coarse');
      m.normals.fill(0);m.positions.fill(0);m.indices.fill(0);
      world.sample(0,0).normal.fill(0);
      assert.deepEqual(world.sample(i-60,30-i/2),trace[i]);
    });
    assert.equal(run.match,true);
    assert.equal(run.finalSha256,receipt.finalSha256);
    assert.deepEqual(world.mesh(0,0),mesh);
    assert.deepEqual(trace.map((_,i)=>world.sample(i-60,30-i/2)),trace);
  }
});

test('PROC-001 streaming evicts stale detail, reuses overlap and recovers from interrupted upload',()=>{
  const handles=new Set();
  let fail=false;
  const renderer={begin(){},mesh(data){
    if(fail)throw Error('interrupted');
    assert.ok(data.every(Number.isFinite));
    const h={};handles.add(h);return h;
  },draw(h){assert.ok(handles.has(h));},deleteMesh(h){assert.ok(handles.delete(h));}};
  const stream=terrainStream(renderer,876);
  const view=()=>stream.draw(0,0,3,'auto');
  const first=view();
  assert.equal(first.triangles,13248);
  assert.equal(first.uploads,49);
  assert.deepEqual(view(),first);
  const next=stream.draw(1,0,3,'auto');
  assert.equal(next.uploads,49+7+6);
  assert.equal(handles.size,49);
  const tiny=stream.draw(2,-2,0,'coarse');
  assert.equal(tiny.probe,first.probe);
  assert.equal(tiny.triangles,216);
  assert.equal(handles.size,1);
  fail=true;assert.throws(view,/interrupted/);fail=false;
  assert.equal(view().triangles,first.triangles);
  stream.clear();stream.clear();
  assert.equal(handles.size,0);
});
