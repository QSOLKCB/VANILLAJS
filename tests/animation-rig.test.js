// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {AnimationRig,ANIMATION_FORMAT} from '../modules/scene-graph/index.js';
import {importCreatorModel,exportCreatorGLB} from '../modules/creator-interop/glb.js';
import {liftRig} from '../demos/creator-interop-lab/lift.js';
import {Matrix4,Vector3,Quaternion} from '../vendor/three/build/three.module.js';

const {asset}=await importCreatorModel(await Bun.file('tests/fixtures/asset-gateway/ramp.glb').arrayBuffer(),
  {id:'ramp',origin:'original',license:'Apache-2.0',sourceRef:'QSOL scripts/asset-blender.py'});
const create=()=>liftRig(asset.vertices);
const compile=(data=create())=>new AnimationRig(data,asset.vertices);
const transform=(position=[0,0,0],rotation=[0,0,0,1],scale=[1,1,1])=>({position,rotation,scale});
const rest=()=>({id:'rest',ticks:120,tracks:[]});
const same=(a,b,tolerance=1e-11)=>{
  assert.equal(a.length,b.length);
  for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<=tolerance,JSON.stringify({i,a,b}));
};
const blend=weight=>({blend:{clip:'fold',weight}});

test('ANIM-001 admitted Blender asset follows two independent lever arms and a tip at three ticks',()=>{
  const bytes=exportCreatorGLB(asset);
  const rig=compile();
  for(const tick of [0,60,120]){
    const sample=rig.sample('lift',tick);
    const angle=Math.PI*tick/360;
    const elbow=[2.5,1.5+3*Math.sin(angle),-4-3*Math.cos(angle)];
    const tip=[2.5,elbow[1]+3*Math.sin(angle/2),elbow[2]-3*Math.cos(angle/2)];
    same(sample.joints[1].position,elbow,2e-6);
    same(sample.attachments[0].position,tip,2e-6);
    for(const [i,[x,y,z]] of asset.vertices.entries()){
      if(z===-10)same(sample.vertices[i],[x,tip[1],tip[2]]);
      else same(sample.vertices[i],[x,1.5+(y-1.5)*Math.cos(angle),-4+(y-1.5)*Math.sin(angle)]);
    }
  }
  assert.deepEqual(exportCreatorGLB(asset),bytes);
});

test('ANIM-001 constant angular speed, sign independence and tie-breaking at a half-turn',()=>{
  const data=create();
  const keys=data.clips[0].tracks[0].keys;
  for(const s of [-1,1])for(const e of [-1,1]){
    keys[0].transform.rotation=[0,0,0,s];
    keys[1].transform.rotation=[0,0,e,0];
    const rig=compile(data);
    for(const t of [0,1,30,60,90,119,120]){
      const angle=Math.PI*t/120;
      same(rig.sample('lift',t).joints[0].matrix.slice(0,3),[Math.cos(angle),Math.sin(angle),0]);
    }
  }
  keys[0].transform.rotation=[0,0,0,1];
  keys[1].transform.rotation=[0,0,Math.sin(.03),Math.cos(.03)];
  same(compile(data).sample('lift',30).joints[0].matrix.slice(0,3),[Math.cos(.015),Math.sin(.015),0]);
  keys[1].transform.rotation=[0,0,0,-1];
  same(compile(data).sample('lift',60).joints[0].matrix.slice(0,3),[1,0,0]);
});

test('ANIM-001 step boundaries, held endpoints, bind fallback and phase-matched secondary clip',()=>{
  const data=create();
  data.clips.push(rest());
  data.clips[1].tracks=[{joint:'hinge',interpolation:'step',keys:[10,29,50].map(tick=>
    ({tick,transform:transform([tick,0,0])}))}];
  const rig=compile(data);
  for(const [tick,expected] of [[0,10],[10,10],[28,10],[29,29],[49,29],[50,50],[60,50]]){
    assert.equal(rig.sample('fold',tick).joints[0].position[0],expected);
    assert.equal(rig.sample('lift',tick*2,blend(1)).joints[0].position[0],expected);
  }
  assert.equal(rig.sample('lift',57,blend(1)).joints[0].position[0],10);
  assert.deepEqual(rig.sample('lift',100,blend(0)),rig.sample('lift',100));
  assert.deepEqual(rig.sample('rest',60).vertices,asset.vertices);
  const half=rig.sample('lift',120,{blend:{clip:'rest',weight:.5}});
  same(half.joints[1].position,rig.sample('lift',60).joints[1].position);
});

test('ANIM-001 absolute seeks, independent playback, huge ticks and loop endpoint are cadence-free',()=>{
  const rig=compile(),first=rig.sample('lift',47,blend(.37));
  const other=compile(JSON.parse(JSON.stringify(rig.snapshot())));
  for(const hz of [30,60,90,120,144,165,240]){
    for(let frame=0;frame<=hz;frame++)rig.sample('lift',Math.floor(120*frame/hz));
    assert.deepEqual(rig.sample('lift',47,blend(.37)),first);
  }
  for(const tick of [47,5,1,50,50,119,0,120,129,Number.MAX_SAFE_INTEGER]){
    assert.deepEqual(rig.sample('lift',tick),other.sample('lift',Math.min(120,tick)));
    assert.deepEqual(rig.sample('lift',tick,{loop:true}),other.sample('lift',tick%120));
  }
  assert.notDeepEqual(rig.sample('lift',120),rig.sample('lift',120,{loop:true}));
});

test('ANIM-001 weighted vertices, nonuniform bind scale, parent order and socket matrices',()=>{
  const data=create();
  data.joints[0].transform=transform([2,0,0],[0,0,0,1],[2,1,1]);
  data.joints[1].transform=transform([1,0,0]);
  data.joints.reverse();
  data.attachments[0].transform=transform([2,1,0]);
  data.clips=[rest(),{id:'move',ticks:2,tracks:[
    {joint:'hinge',interpolation:'linear',keys:[{tick:0,transform:transform([3,0,0],[0,0,0,1],[2,1,1])}]},
    {joint:'elbow',interpolation:'step',keys:[{tick:1,transform:transform([1,2,0])}]}
  ]}];
  data.weights=[[{joint:'hinge',weight:.75},{joint:'elbow',weight:.25}]];
  const rig=new AnimationRig(data,[[6,0,0]]);
  assert.deepEqual(rig.sample('rest',0).vertices,[[6,0,0]]);
  const pose=rig.sample('move',1);
  assert.deepEqual(pose.joints.map(j=>j.id),['hinge','elbow']);
  same(pose.vertices[0],[7,.5,0]);
  same(pose.attachments[0].position,[9,3,0]);
  data.weights[0][1].weight+=1e-7;
  same(new AnimationRig(data,[[6,0,0]]).sample('rest',0).vertices[0],[6,0,0]);
});

test('ANIM-001 rig and all returned frames own their transforms and cannot contaminate other samples',()=>{
  const data=create(),vertices=structuredClone(asset.vertices);
  const rig=new AnimationRig(data,vertices),expected=compile().sample('lift',0);
  data.clips[0].tracks[0].keys[0].transform.position[0]=900;
  vertices[0][0]=700;
  rig.snapshot().joints[0].transform.position[0]=600;
  const pose=rig.sample('lift',0);
  pose.joints[0].matrix.fill(0);
  pose.joints[0].skinMatrix.fill(0);
  pose.joints[0].transform.rotation[3]=0;
  pose.attachments[0].matrix.fill(0);
  pose.vertices[0].fill(0);
  assert.deepEqual(rig.sample('lift',0),expected);
});

test('ANIM-001 invalid hierarchies, channels, scales, weights, hidden fields and executable input reject',()=>{
  let called=false;
  for(const change of [
    d=>d.format='v2',d=>d.tickRate=0,d=>d.tickRate=1001,d=>d.tickRate=.5,d=>d.joints=[],
    d=>d.joints[0].parent='elbow',d=>d.joints[1].parent='absent',d=>d.joints.push(d.joints[0]),
    d=>d.joints[0].transform.scale[0]=0,d=>d.joints[0].transform.rotation=[0,0,0,0],
    d=>d.attachments[0].id='elbow',d=>d.attachments[0].joint='absent',d=>d.joints[0].script='unsafe',
    d=>d.clips=[],d=>d.clips.push(d.clips[0]),d=>d.clips[0].ticks=36001,d=>d.clips[0].ticks=0,
    d=>d.clips[0].tracks.push(d.clips[0].tracks[0]),d=>d.clips[1].tracks[0].joint='absent',
    d=>d.clips[0].tracks[0].interpolation='cubic',d=>d.clips[0].tracks[0].keys=[],
    d=>d.clips[0].tracks[0].keys[0].tick=120,d=>d.clips[0].tracks[0].keys[1].tick=121,
    d=>d.clips[0].tracks[0].keys[1].transform.rotation[3]=Infinity,
    d=>d.weights.pop(),d=>d.weights[0]=[],d=>d.weights[0][0].weight=.99,d=>d.weights[0][0].weight=-1,
    d=>d.weights[0][0].joint='tip',d=>d.weights[0]=Array(2).fill({joint:'hinge',weight:.5}),
    d=>d.weights[0]=Array(5).fill({joint:'hinge',weight:.2}),d=>delete d.joints[0],
    d=>Object.defineProperty(d.clips[0],'id',{get(){called=true;}}),
    d=>Object.defineProperty(d.weights[0],0,{get(){called=true;}}),
    d=>d.joints[0].id='bad/id',d=>d.weights[0][0].weight=NaN
  ]){
    const bad=create();change(bad);
    assert.throws(()=>compile(bad),String(change));
  }
  assert.equal(called,false);
  const rig=compile(),accepted=rig.sample('lift',1);
  for(const t of [-1,.01,Number.MAX_SAFE_INTEGER+1,Infinity,NaN,null,'1'])assert.throws(()=>rig.sample('lift',t));
  for(const opt of [null,{loop:null},{speed:1},{blend:null},blend(NaN),blend(-.01),blend(1.01),
    {blend:{clip:'absent',weight:0}},{get loop(){called=true;}}])assert.throws(()=>rig.sample('lift',0,opt));
  assert.equal(called,false);
  assert.throws(()=>rig.sample('absent',0));
  assert.deepEqual(rig.sample('lift',1),accepted);
});

test('ANIM-001 exact key, joint, attachment, clip, vertex and depth limits include idle data',()=>{
  const data={format:ANIMATION_FORMAT,tickRate:1000,
    joints:Array.from({length:32},(_,i)=>({id:'j'+i,parent:i&&i<16?'j'+(i-1):null,transform:transform()})),
    attachments:Array.from({length:32},(_,i)=>({id:'a'+i,joint:'j15',transform:transform()})),
    clips:Array.from({length:8},(_,i)=>({...rest(),id:'c'+i,ticks:300000})),
    weights:Array.from({length:256},()=>Array.from({length:4},(_,i)=>({joint:'j'+i,weight:.25})))};
  const points=Array(256).fill([1,0,0]);
  data.clips[0].tracks=data.joints.map(j=>({joint:j.id,interpolation:'linear',
    keys:Array.from({length:32},(_,i)=>({tick:i,transform:transform()}))}));
  const pose=new AnimationRig(data,points).sample('c0',300000);
  assert.deepEqual(pose.vertices,points);
  assert.equal(pose.attachments.length,32);
  for(const change of [d=>d.joints[16].parent='j15',d=>d.joints.push({...d.joints[0],id:'extra'}),
    d=>d.clips[7].tracks.push(d.clips[0].tracks[0]),d=>d.clips.push({...rest(),id:'extra'}),
    d=>d.attachments.push({...d.attachments[0],id:'extra'}),d=>d.clips[0].tracks[0].keys.push({tick:32,transform:transform()})]){
    const bad=structuredClone(data);change(bad);
    assert.throws(()=>new AnimationRig(bad,points));
  }
  assert.throws(()=>new AnimationRig(data,[...points,[0,0,0]]));
});

test('ANIM-001 unskinned attachments, bounded composition and overflow failure do not poison later poses',()=>{
  const data=create();
  data.weights=[];
  const rig=new AnimationRig(data);
  assert.deepEqual(rig.sample('lift',60).vertices,[]);
  same(rig.sample('lift',60).attachments[0].position,compile().sample('lift',60).attachments[0].position);
  data.joints[0].transform.scale=[100,100,100];
  data.joints[1].transform.scale=[100,100,100];
  data.clips.push(rest());
  data.attachments[0].transform.position=[1000,1000,1000];
  const huge=new AnimationRig(data);
  const safe=huge.sample('lift',60);
  assert.throws(()=>huge.sample('rest',0),/affine/);
  assert.deepEqual(huge.sample('lift',60),safe);
});

test('ANIM-001 1024 seeded poses and paired faults against independent relative rotations and Three.js matrix skinning',()=>{
  let seed=0x7001;
  const draw=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  const vec=()=>new Vector3(draw()-.5,draw()-.5,draw()-.5);
  const random=()=>transform(vec().multiplyScalar(8).toArray(),
    new Quaternion().setFromAxisAngle(vec().normalize(),draw()*Math.PI*2).toArray(),vec().addScalar(1).toArray());
  const vector=p=>new Vector3().fromArray(p);
  const q=r=>new Quaternion().fromArray(r);
  // Independent relative axis-angle power. r182's slerp switches to
  // normalized linear interpolation at |dot| >= .9995. Check its separate
  // approximation error here, keeping the tight matrix oracle throughout.
  function rotation(a,b,t){
    const start=q(a),end=q(b);
    const delta=start.clone().invert().multiply(end);
    const axis=new Vector3(delta.x,delta.y,delta.z);
    if(delta.w<0)axis.negate();
    const angle=2*Math.atan2(axis.length(),Math.abs(delta.w));
    const exact=start.clone().multiply(new Quaternion().setFromAxisAngle(axis.normalize(),angle*t)).normalize();
    const approx=start.clone().slerp(end,t);
    if(approx.dot(exact)<0)approx.set(-approx.x,-approx.y,-approx.z,-approx.w);
    same(approx.toArray(),exact.toArray(),Math.abs(start.dot(end))<.9995?1e-11:6e-7);
    return exact;
  }
  const matrix=(a,b=a,t=0)=>new Matrix4().compose(
    vector(a.position).lerp(vector(b.position),t),rotation(a.rotation,b.rotation,t),
    vector(a.scale).lerp(vector(b.scale),t));
  for(let i=0;i<1024;i++){
    const tick=Math.floor(draw()*121),t=tick/120,amount=draw(),w=draw(),point=vec();
    const data=create();
    data.weights=[[{joint:'hinge',weight:w},{joint:'elbow',weight:1-w}]];
    const actual=new Matrix4(),bind=new Matrix4(),reference=new Vector3();
    for(const [j,joint] of data.joints.entries()){
      joint.transform=random();
      bind.multiply(matrix(joint.transform));
      const [a,b]=data.clips.map(c=>{
        const [lo,hi]=c.tracks[j].keys;
        lo.transform=random();hi.transform=random();
        const p=new Vector3(),r=new Quaternion(),s=new Vector3();
        matrix(lo.transform,hi.transform,t).decompose(p,r,s);
        return transform(p.toArray(),r.toArray(),s.toArray());
      });
      actual.multiply(matrix(a,b,amount));
      reference.addScaledVector(point.clone().applyMatrix4(bind.clone().invert()).applyMatrix4(actual),j?1-w:w);
    }
    const vertices=[point.toArray()];
    const sample=new AnimationRig(data,vertices).sample('lift',tick,blend(amount));
    same(sample.joints[1].matrix,actual.elements,1e-9);
    same(sample.vertices[0],reference.toArray(),1e-9);
    same(sample.attachments[0].matrix,actual.multiply(matrix(data.attachments[0].transform)).elements,1e-9);
    switch(i%4){
      case 0:data.clips[1].tracks[0].keys[1].tick=0;break;
      case 1:data.joints[0].parent='elbow';break;
      case 2:data.weights[0][1].weight=NaN;break;
      case 3:data.attachments[0].transform.scale[0]=0;break;
    }
    assert.throws(()=>new AnimationRig(data,vertices));
  }
});
