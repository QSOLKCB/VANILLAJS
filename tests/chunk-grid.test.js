// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {chunkGrid} from '../modules/chunk-grid/index.js';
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
