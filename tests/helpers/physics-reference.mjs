// SPDX-License-Identifier: Apache-2.0
// VJS-R003. Construct encounters from a prescribed time and face, then
// check public results without another slab test or a reference integrator.
import assert from 'node:assert/strict';
import {moveAndSlideMovingAABB,moveAndSlideAABB} from '../../modules/collision/index.js';
import {createBody,integrateBody} from '../../modules/flight/index.js';
import {StaticAABBIndex} from '../../modules/geometry/index.js';
import {ProjectileSystem} from '../../modules/projectiles/index.js';

export function physicsReference(){
  const seed=0x524003,cases=1024,dt=1/32;
  let state=seed;
  function draw(n){
    state^=state<<13;state^=state>>>17;state^=state<<5;
    return (state>>>0)%n;
  }
  const limits={time:1e-14,position:1e-12,velocity:1e-12,energy:1e-10,
    projectile:1e-12,flight:1e-12,orientation:1e-13};
  const peak={},counts={};
  const v3=fn=>[0,1,2].map(fn);
  for(let k=0;k<cases;k++){
    const check=(name,actual,expected)=>{
      const err=Math.abs(actual-expected);
      assert.ok(err<=limits[name],name+' case '+k+' expected '+expected+' got '+actual);
      peak[name]=Math.max(peak[name]??0,err);
    };
    const axis=k%3,sign=k%2?1:-1,face='xyz'[axis]+(sign>0?'+':'-');
    counts[face]=(counts[face]??0)+1;
    const p=v3(()=>draw(257)-128),half=v3(()=>.125*(1+draw(8)));
    const fraction=(1+draw(8))/8,travel=1+draw(4),speed=travel/dt;
    const surface=v3(()=>draw(17)-8),shift=surface.map(x=>x*dt);
    const relative=v3(i=>i===axis?sign*speed:draw(17)-8);
    const velocity=relative.map((x,i)=>x+surface[i]);
    const plane=p[axis]+sign*(half[axis]+fraction*travel);
    const box={min:v3(i=>i===axis?plane-(sign<0?1/32:0):p[i]-4),
      max:v3(i=>i===axis?plane+(sign>0?1/32:0):p[i]+4)};
    const target={id:'target',box,displacement:shift};
    const fixed=moveAndSlideAABB(p,relative,dt,half,[box]);
    const moving=moveAndSlideMovingAABB(p,velocity,dt,half,[target]);
    assert.ok(!fixed.truncated&&!moving.truncated);
    assert.equal(fixed.contacts.length,1);assert.equal(moving.contacts.length,1);
    const normal=v3(i=>i===axis?-sign:0);
    assert.deepEqual(fixed.contacts[0].normal,normal);
    assert.deepEqual(moving.contacts[0].normal,normal);
    check('time',moving.contacts[0].time,dt*fraction);
    // In the platform frame a frictionless contact loses only normal energy.
    const energy=v=>v.reduce((sum,x)=>sum+x*x/2,0);
    check('energy',energy(relative)-energy(moving.velocity.map((x,i)=>x-surface[i])),speed*speed/2);
    for(let i=0;i<3;i++){
      const want=p[i]+(i===axis?sign*(travel*fraction-1e-6):relative[i]*dt);
      check('position',fixed.position[i],want);
      check('position',moving.position[i],want+shift[i]);
      check('velocity',fixed.velocity[i],i===axis?0:relative[i]);
      check('velocity',moving.velocity[i],i===axis?surface[i]:velocity[i]);
    }
    // Lifetime ends at impact. The closed cast must take precedence over expiry.
    const shots=new ProjectileSystem({capacity:1});
    shots.spawn({position:p,velocity,lifetime:dt*fraction,halfSize:half[axis]});
    const [event]=shots.stepMoving(dt,[target]);
    assert.equal(event.type,'hit');assert.equal(shots.size,0);
    check('time',event.time,dt*fraction);
    for(let i=0;i<3;i++)check('projectile',event.hit.point[i],p[i]+velocity[i]*dt*fraction);

    // Two coincident faces amidst sixteen off-path boxes exercise the
    // hierarchy, source-order indices and order-independent ID selection.
    const other=(axis+1)%3;
    const rows=Array.from({length:16},(_,j)=>{
      const translate=x=>x.map((n,i)=>i===other?n+8+j:n);
      return {id:'off'+j,box:{min:translate(box.min),max:translate(box.max)}};
    });
    rows.splice(draw(17),0,{id:'b',box});
    rows.splice(draw(18),0,{id:'a',box});
    const delta=relative.map(x=>x*dt),options={halfSize:half[axis]};
    for(const list of [rows,rows.toReversed()]){
      const index=new StaticAABBIndex(list),out=[-1];
      const want=list.flatMap((row,i)=>row.box===box?[i]:[]);
      const candidates=index.collectCandidates(p,delta,out,options);
      assert.deepEqual(candidates,index.candidates(p,delta,options));
      for(const i of want)assert.ok(candidates.includes(i),'missing candidate case '+k);
      const hit=index.castSegment(p,delta,options);
      assert.equal(hit.id,'a');assert.equal(hit.index,list.findIndex(r=>r.id==='a'));
      check('time',hit.time, fraction);
    }
    // Closed sum of end-of-step velocities and an independent principal
    // axis rotation. Binary fractions isolate orientation roundoff.
    const steps=1+draw(16),omega=(draw(33)-16)/8,accel=v3(()=>draw(33)-16);
    const body=createBody({position:p,velocity,mass:2,angularVelocity:[0,omega,0],inertia:[2,3,4]});
    const load={force:accel.map(x=>2*x)};
    for(let j=0;j<steps;j++)integrateBody(body,load,dt);
    for(let i=0;i<3;i++){
      check('flight',body.position[i],p[i]+steps*dt*velocity[i]+accel[i]*dt*dt*steps*(steps+1)/2);
      check('velocity',body.velocity[i],velocity[i]+steps*dt*accel[i]);
    }
    const theta=omega*steps*dt/2;
    [0,Math.sin(theta),0,Math.cos(theta)].forEach((x,i)=>check('orientation',body.orientation[i],x));
  }
  return {seed,cases,dt,counts,limits,peak};
}

if(import.meta.main)console.log(JSON.stringify(physicsReference(),null,2));
