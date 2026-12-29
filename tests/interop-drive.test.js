// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three/build/three.module.js';
import {ThreePresentation} from '../modules/interop/three/index.js';
import {seededRandom} from '../modules/math/index.js';
import {buildVehicleVisual} from '../modules/scenic3d/index.js';
import {sealReplayReceipt} from '../modules/replay-audit/index.js';
import {flatDrive,recordDrive} from '../scripts/independent-drive.mjs';
import {starterDriveProject} from '../demos/horizon-lab/drive-project.js';
import {createDriveWorld} from '../demos/horizon-lab/drive-world.js';
import {DriveView} from '../demos/horizon-lab/drive-view.js';
import {driveBridge} from '../demos/horizon-lab/drive-bridge.js';

function comparison(){
  const project=starterDriveProject();
  const visual=buildVehicleVisual('sport',{profile:project.scenery.profile,paint:[.88,.33,.13]});
  const draws=new Map();
  // Observe actual native submissions without requesting a GL context.
  const renderer={
    begin(){draws.clear();},
    draw(handle,{matrix}){draws.set(handle,[...matrix]);},
    stats(){return {};}
  };
  const rows=parts=>parts.map(row=>({...row,handle:row.id,center:[0,0,0]}));
  const carRows=rows(visual.parts);
  const view=Object.assign(Object.create(DriveView.prototype),{
    project,visual,carRows,carMap:new Map(carRows.map(r=>[r.id,r])),renderer,
    canvas:{width:640,height:360},frames:0
  });
  function select(course){
    view.world=createDriveWorld(project.scenery,project.surfaces,course);
    view.rows=rows(view.world.batches);
  }
  select('pad');
  const adapter=new ThreePresentation({three:THREE});
  return {adapter,view,select,draws,submit:driveBridge(adapter)};
}

test('INTEROP-001 all recorded HORIZON submissions agree through 120 ticks and detach from replay',async()=>{
  const plan=recordDrive(),receipt=await sealReplayReceipt(plan);
  const car=flatDrive(plan.model),control=flatDrive(plan.model);
  const {adapter,view,draws,submit}=comparison();
  for(const [i,command] of plan.frames.entries()){
    const state=car.step(command);
    view.mode=['chase','overlook','bonnet'][i%3];
    const frame=view.draw(state,i===0?'scene':'pose');
    assert.equal(submit(frame).rendered,false,'CPU comparison only');
    assert.equal(draws.size,17);
    for(const [id,expected] of draws)
      assert.deepEqual(adapter.inspectObject(id).matrix,expected,'tick '+(i+1)+' '+id);
    assert.equal(adapter.inspectObject('tail-lights').material,command.brake?'braking':'tail-lights');
    const camera=adapter.inspectCamera();
    assert.deepEqual(camera.position,view.lastCamera.position);
    if(i===0){
      const original=view.rows[0].vertices[0];
      frame.resources[0].vertices.fill(NaN);
      assert.equal(view.rows[0].vertices[0],original);
    }else assert.equal(frame.resources,null);
    frame.poses[0].matrix.fill(NaN);
    frame.camera.position.fill(NaN);
    view.snapshot().camera.target.fill(NaN); // overlook target used to alias state.position
    assert.deepEqual(adapter.inspectCamera(),camera);
    assert.deepEqual(state,control.step(command));
  }
  assert.equal(adapter.stats().geometryDisposals,0);
  assert.equal(adapter.stats().vertices,47058);
  adapter.dispose();
  assert.deepEqual(await sealReplayReceipt(plan),receipt);
  assert.equal(view.draw(car.state),null);
});

test('INTEROP-001 course replacement drops the old geometry and native view survives admission failure',()=>{
  const plan=recordDrive(),state=flatDrive(plan.model).state;
  const {adapter,view,select,submit}=comparison();
  for(const [course,count] of [['pad',17],['ramp',19],['coast',22]]){
    select(course);
    submit(view.draw(state,'scene'));
    assert.equal(adapter.stats().objects,count);
    assert.equal(adapter.stats().geometries,count);
  }
  assert.equal(adapter.stats().geometryDisposals,36);
  const frame=view.draw(state,'pose'),before=adapter.inspectObject('body');
  frame.poses.find(p=>p.id==='body').matrix[12]+=1;
  frame.poses.at(-1).matrix.fill(0);
  assert.throws(()=>submit(frame));
  assert.deepEqual(adapter.inspectObject('body'),before);
  assert.throws(()=>submit({...frame,width:8192,height:8192}),/viewport budget/);
  adapter.dispose();
  assert.equal(adapter.stats().geometryDisposals,58);
  assert.equal(view.draw(state),null);
});

test('INTEROP-001 1024 seeded xyzw cameras agree with independent Three TRS and perspective construction',()=>{
  const adapter=new ThreePresentation({three:THREE}),random=seededRandom(0x501);
  const worst={view:0,world:0,projection:0};
  for(let i=0;i<1024;i++){
    const position=Array.from({length:3},()=>200*random()-100);
    const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(random()*6,random()*6,random()*6,'YXZ'));
    const orientation=q.toArray(),fov=.3+2*random(),width=320+Math.floor(960*random());
    const independent=new THREE.PerspectiveCamera(fov*180/Math.PI,width/720,.1,2000);
    independent.position.fromArray(position);
    independent.quaternion.copy(q);
    independent.updateMatrixWorld();
    adapter.resize(width,720);
    adapter.setCamera({position,orientation,fov,near:.1,far:2000});
    const actual=adapter.inspectCamera();
    for(const [field,matrix] of [['view',independent.matrixWorldInverse],
        ['world',independent.matrixWorld],['projection',independent.projectionMatrix]]){
      const error=Math.max(...matrix.elements.map((v,j)=>Math.abs(actual[field][j]-v)));
      worst[field]=Math.max(worst[field],error);
      assert.ok(error<=(field==='projection'?1e-6:3e-5),field+' '+i+' error '+error);
    }
    adapter.setCamera({position,orientation:orientation.map(v=>-v),fov,near:.1,far:2000});
    assert.deepEqual(adapter.inspectCamera().view,actual.view);
  }
  console.log('INTEROP max absolute camera errors '+JSON.stringify(worst));
  adapter.dispose();
});
