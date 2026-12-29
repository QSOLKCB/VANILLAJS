// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {chunkGrid} from '../authoring/modules/chunk-grid/index.js';
test('chunk grid uses signed half-open coordinates and nearest occupied ring',()=>{
  const b={min:[-8,-1,0],max:[8,8,8]},grid=chunkGrid([b]);
  b.min[0]=999;
  assert.equal(grid.chunks,4);
  assert.deepEqual(grid.query([-8,0,0],0),[{index:0,ring:0}]);
  assert.deepEqual(grid.query([8,0,0],0),[]);
  assert.deepEqual(grid.query([0,0,0],2),[{index:0,ring:0}]);
  assert.deepEqual(grid.query([0,-9,0]),[{index:0,ring:1}]);
});
test('sparse query matches direct overlap in all three axes for 1000 probes',()=>{
  const boxes=Array.from({length:100},(_,i)=>{
    const min=[7,23,13].map(n=>i*n%61-31);
    return {min,max:min.map((x,j)=>x+j+1.5)};
  });
  const grid=chunkGrid(boxes,4);
  for(let i=0;i<1000;i++){
    const p=[13,17,19].map(n=>(n*i%79)-39+.5),r=i%4;
    const expected=boxes.flatMap(({min,max},index)=>{
      for(let ring=0;ring<=r;ring++)if(p.every((v,k)=>{
        const x=4*Math.floor(v/4);
        return min[k]<x+4*(ring+1)&&max[k]>x-4*ring;
      }))return [{index,ring}];
      return [];
    });
    assert.deepEqual(grid.query(p,r),expected);
  }
});
test('reject amplification, malformed vectors and invalid cell sizes',()=>{
  for(const b of [{min:[0,0,0],max:[10000,10000,10000]},{min:[0,1,0],max:[1,1,1]},
    {min:[1,2,NaN],max:[2,3,4]},null])assert.throws(()=>chunkGrid([b]));
  assert.throws(()=>chunkGrid([],3));
  assert.throws(()=>chunkGrid([]).query([0,0,0],9));
});

import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {packageAuthoring} from '../scripts/package-authoring.mjs';

test('offline editor SDK preserves the consumer path and has its own closed inventory',async()=>{
  const temp=await mkdtemp(join(tmpdir(),'authoring-'));
  try{
    const dir=join(temp,'sdk'),manifest=await packageAuthoring(dir);
    await assert.rejects(packageAuthoring(dir),{code:'EEXIST'});
    const names=await readdir(dir,{recursive:true,withFileTypes:true});
    const actual=names.filter(f=>f.isFile()).map(f=>join(f.parentPath,f.name).slice(dir.length+1)).sort();
    assert.deepEqual(actual,['LICENSE','MODULES.json','NOTICE','docs/CHUNK_GRID.md','manifest.json','modules/chunk-grid/index.js']);
    for(const row of manifest.files){
      const bytes=await readFile(join(dir,row.path));
      assert.equal(row.bytes,bytes.length);
      assert.equal(row.sha256,createHash('sha256').update(bytes).digest('hex'));
    }
    const {modules}=JSON.parse(await readFile(join(dir,'MODULES.json')));
    const sdk=await import(pathToFileURL(join(dir,modules['chunk-grid'].entry)).href);
    assert.equal(sdk.chunkGrid([{min:[-1,0,-1],max:[1,1,1]}]).chunks,4);
  }finally{await rm(temp,{recursive:true,force:true});}
});

test('the editor SDK scope is hosted, read-only and limited to fresh authoring checks',async()=>{
  const read=path=>readFile(new URL('../.github/'+path,import.meta.url),'utf8');
  const workflow=await read('workflows/editor-sdk.yml');
  const inventory=JSON.parse(await read('actions/historical-execution-scope/inventory.json'));
  assert.ok(inventory.separatelyGated.includes('editor-sdk.yml'));
  assert.match(workflow,/permissions:\n  contents: read\njobs:\n  editor-sdk:\n    runs-on: ubuntu-24\.04/);
  assert.doesNotMatch(workflow,/self-hosted|continue-on-error|pull_request_target|contents: write/);
  assert.deepEqual([...workflow.matchAll(/- uses: (.+)/g)].map(m=>m[1]),[
    'actions/checkout@11d5960a326750d5838078e36cf38b85af677262',
    'oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6',
    './.github/actions/flight-tooling','actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02'
  ]);
  assert.deepEqual([...workflow.matchAll(/^\s*(?:run: )?bun (.+)$/gm)].map(m=>m[1]),[
    'scripts/js-runtime.mjs --require-qualified','test ./tests/chunk-grid.test.js',
    'scripts/package-authoring.mjs "$RUNNER_TEMP/editor-sdk"','scripts/check-editor-sdk.mjs "$RUNNER_TEMP/editor-sdk"'
  ]);
});

test('preview rings, detached edits and rebuilding never cull the collision world',()=>{
  const world=[{min:[-1024,0,0],max:[0,1,1]},{min:[0,0,0],max:[1,1,1]},
    {min:[999999,0,0],max:[1000000,1,1]}];
  const original=structuredClone(world);
  for(const size of [1,1024]){
    const grid=chunkGrid(world,size);
    assert.deepEqual(grid.query([-size,0,0],0),[{index:0,ring:0}]);
    assert.deepEqual(grid.query([0,0,0],0),[{index:1,ring:0}]);
    const hits=grid.query([0,0,0],8);
    assert.deepEqual(hits,[{index:0,ring:1},{index:1,ring:0}]);
    hits[0].index=999;
    assert.equal(grid.query([0,0,0],8)[0].index,0);
    assert.deepEqual(world,original);
    assert.equal(grid.query([999999,0,0],0)[0].index,2);
  }
  const old=chunkGrid(world);
  world[1]={min:[16,0,0],max:[17,1,1]};
  assert.equal(old.query([0,0,0],0).length,1);
  assert.deepEqual(chunkGrid(world).query([0,0,0],0),[]);
});

test('chunk reference ceiling is inclusive, negative and out-of-domain probes reject',()=>{
  const box={min:[-32,-32,-8],max:[32,32,8]};
  const grid=chunkGrid([box],1);
  assert.equal(grid.references,65536);
  assert.throws(()=>chunkGrid([box,{min:[0,0,0],max:[1,1,1]}],1),/budget/);
  assert.throws(()=>grid.query([0,0,0],-1));
  assert.throws(()=>grid.query([1000001,0,0]));
  assert.throws(()=>chunkGrid([],2048));
});

test('chunk membership preserves both sides of zero when division would underflow',()=>{
  const u=Number.MIN_VALUE;
  for(const size of [2,32,1024]){
    const grid=chunkGrid([{min:[-u,-u,-u],max:[0,0,0]},
      {min:[0,0,0],max:[u,u,u]},{min:[-u,-u,-u],max:[u,u,u]}],size);
    assert.equal(grid.references,10);
    assert.equal(grid.chunks,8);
    assert.deepEqual(grid.query([-u,-u,-u],0).map(h=>h.index),[0,2]);
    for(const x of [-0,0,u])assert.deepEqual(grid.query([x,x,x],0).map(h=>h.index),[1,2]);
  }
});
