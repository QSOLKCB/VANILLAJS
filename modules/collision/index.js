// SPDX-License-Identifier: Apache-2.0
import {finiteVector, add, scale, dot, length} from '../math/index.js';
const SKIN = 1e-6;
export function aabb(min, max) {
  min = finiteVector(min,3,'min'); max = finiteVector(max,3,'max');
  if (min.some((x,i) => x >= max[i])) throw new RangeError('AABB must have positive volume');
  return {min, max};
}
// Sweeps the CENTER of an axis-aligned cube against a static AABB. Not a sphere sweep.
export function sweepBox(origin, displacement, halfSize, box) {
  return sweepAABB(origin,displacement,[halfSize,halfSize,halfSize],box);
}
function sweepExtents(origin, displacement, extents, box) {
  // A body blocks only when motion enters the open interior. A slide on a
  // shared face or an instantaneous edge graze must not snag at a tile seam.
  let near = -Infinity, far = Infinity, axis = -1;
  for (let i=0;i<3;i++) {
    const lo=box.min[i]-extents[i], hi=box.max[i]+extents[i], d=displacement[i];
    if (d===0) {
      if (origin[i]<=lo || origin[i]>=hi) return null;
      continue;
    }
    const entry=((d>0?lo:hi)-origin[i])/d, exit=((d>0?hi:lo)-origin[i])/d;
    if (entry>=far || exit<=near) return null;
    if (entry>near) { near=entry; axis=i; }
    far=Math.min(far,exit);
  }
  if (near<0 || near>1 || far<=0) return null;
  const normal=[0,0,0];
  normal[axis]=displacement[axis]>0?-1:1;
  return {time:Math.max(0,near), normal};
}
function penetration(position, extents, box) {
  let distance=Infinity,axis=0,side=-1;
  for (let i=0;i<3;i++) {
    const low=position[i]-(box.min[i]-extents[i]), high=box.max[i]+extents[i]-position[i];
    if (low<=0 || high<=0) return null;
    if (low<distance) { distance=low; axis=i; side=-1; }
    if (high<distance) { distance=high; axis=i; side=1; }
  }
  const normal=[0,0,0];normal[axis]=side;
  return {normal};
}
// Snap the owned centre to the actual contact plane. The separation bias is
// optional: cap it at the next opposing face, even for gaps thinner than SKIN.
function separate(position,extents,boxes,index,normal) {
  const axis=normal.findIndex(x=>x!==0),sign=normal[axis],box=boxes[index];
  const face=sign<0?box.min[axis]-extents[axis]:box.max[axis]+extents[axis];
  let target=face+sign*SKIN;
  for (const other of boxes) {
    const limit=sign<0?other.max[axis]+extents[axis]:other.min[axis]-extents[axis];
    if (sign*(limit-face)<0 || sign*(limit-target)>=0) continue;
    if (position.every((x,i)=>i===axis || (x>other.min[i]-extents[i] && x<other.max[i]+extents[i])))
      target=limit;
  }
  position[axis]=target;
}
function slide(velocity, normal) {
  const into = dot(velocity,normal);
  return into < 0 ? add(velocity,scale(normal,-into)) : velocity;
}
export function moveAndSlide(position, velocity, dt, halfSize, boxes, maxSlides = 6) {
  return moveAndSlideAABB(position,velocity,dt,[halfSize,halfSize,halfSize],boxes,maxSlides);
}
function solveMovement(position,velocity,dt,extents,boxes,maxSlides) {
  const contacts=[];
  // Resolve spawn overlap before sweeping. Contradictory/enclosing solids have no valid solution.
  for (let pass=0;pass<maxSlides;pass++) {
    let moved=false;
    for (let index=0;index<boxes.length;index++) {
      const hit=penetration(position,extents,boxes[index]);
      if (hit) {
        separate(position,extents,boxes,index,hit.normal);
        velocity=slide(velocity,hit.normal); contacts.push({index,normal:hit.normal}); moved=true;
      }
    }
    if (!moved) break;
  }
  if (boxes.some(box=>penetration(position,extents,box))) {
    return {position, velocity:[0,0,0], contacts, truncated:true};
  }
  let remaining=dt;
  for (let pass=0;pass<maxSlides && remaining>0;pass++) {
    const delta=scale(velocity,remaining);
    let nearest=null;
    for (let index=0;index<boxes.length;index++) {
      const hit=sweepExtents(position,delta,extents,boxes[index]);
      if (hit && (!nearest || hit.time<nearest.time)) nearest={...hit,index};
    }
    if (!nearest) { position=add(position,delta); remaining=0; break; }
    position=add(position,scale(delta,nearest.time));
    separate(position,extents,boxes,nearest.index,nearest.normal);
    velocity=slide(velocity,nearest.normal);
    remaining*=1-nearest.time; contacts.push({index:nearest.index,normal:nearest.normal});
  }
  if(!position.every(Number.isFinite))throw new RangeError('movement overflow');
  return {position,velocity,contacts,truncated:remaining>0};
}

/** Rectangular axis-aligned body queries. Extents are positive xyz half-widths;
 * these are boxes, not capsules. Legacy cube APIs retain their old signatures. */
function rectangularInput(origin,delta,halfExtents,boxes) {
  origin=finiteVector(origin,3,'origin');delta=finiteVector(delta,3,'displacement');
  const extents=finiteVector(halfExtents,3,'halfExtents');
  const end=add(origin,delta);
  if(extents.some(x=>x<=0) || !end.every(Number.isFinite))throw new RangeError('invalid body extent');
  if(!Array.isArray(boxes))throw new TypeError('boxes must be an array');
  if(boxes.length)boxes=Array.from({length:boxes.length},(_,index)=>{
    const box=boxes[index];
    const checked=aabb(box?.min,box?.max);
    if(!checked.min.every((x,i)=>Number.isFinite(x-extents[i]-origin[i])) ||
       !checked.max.every((x,i)=>Number.isFinite(x+extents[i]-origin[i])))throw new RangeError('body extent overflow');
    return checked;
  });
  return {origin,delta,extents,boxes,end};
}
export function sweepAABB(origin,displacement,halfExtents,box) {
  const v=rectangularInput(origin,displacement,halfExtents,[box]);
  return sweepExtents(v.origin,v.delta,v.extents,v.boxes[0]);
}
export function moveAndSlideAABB(position,velocity,dt,halfExtents,boxes,maxSlides=6) {
  velocity=finiteVector(velocity,3,'velocity');
  if(!Number.isFinite(dt) || dt<0 || !Number.isInteger(maxSlides) || maxSlides<1 || maxSlides>32)throw new RangeError('invalid sweep parameters');
  const v=rectangularInput(position,scale(velocity,dt),halfExtents,boxes);
  if(!v.boxes.length)return {position:dt===0?v.origin:v.end,velocity,contacts:[],truncated:false};
  return solveMovement(v.origin,velocity,dt,v.extents,v.boxes,maxSlides);
}

/** Continuous movement against translating AABBs over one shared interval.
 * Surface-normal velocity is inherited on contact. No friction/rotation or
 * initial-overlap recovery. A truncated result is partial: callers must not
 * commit collider end poses; roll back or stop their world transaction. */
export function moveAndSlideMovingAABB(position,velocity,dt,halfExtents,colliders,maxSlides=8) {
  position=finiteVector(position,3,'position');velocity=finiteVector(velocity,3,'velocity');
  const extents=finiteVector(halfExtents,3,'halfExtents');
  if(!Number.isFinite(dt) || dt<0 || extents.some(v=>v<=0) || !Number.isInteger(maxSlides) || maxSlides<1 || maxSlides>32)throw new RangeError('invalid moving sweep parameters');
  if(dt===0)return {position,velocity,contacts:[],fraction:1,truncated:false};
  if(!Array.isArray(colliders))throw new TypeError('colliders must be an array');
  const ids=new Set(),world=colliders.map((c,index)=>{
    const id=c?.id;
    if(typeof id!=='string' || !id || ids.has(id))throw new TypeError('collider ids must be unique nonempty strings');
    ids.add(id);const displacement=finiteVector(c.displacement??[0,0,0],3,'collider displacement');
    const bounds=c.box,box=aabb(bounds?.min,bounds?.max),surfaceVelocity=displacement.map(v=>v/dt);
    rectangularInput(position,scale(velocity,dt),extents,[box,{min:add(box.min,displacement),max:add(box.max,displacement)}]);
    if(!surfaceVelocity.every(Number.isFinite) || !velocity.map((v,i)=>v-surfaceVelocity[i]).every(Number.isFinite))throw new RangeError('relative velocity overflow');
    return {id,index,box,displacement,velocity:surfaceVelocity};
  });
  if(!add(position,scale(velocity,dt)).every(Number.isFinite))throw new RangeError('movement overflow');
  const at=f=>world.map(c=>{
    const shift=scale(c.displacement,f);
    return {min:add(c.box.min,shift),max:add(c.box.max,shift)};
  });
  let current=world.map(c=>c.box);
  const contacts=[];let fraction=0;
  const blocked=()=>({position,velocity:[0,0,0],contacts,fraction,truncated:true});
  for(let pass=0;pass<maxSlides && fraction<1;pass++) {
    if(current.some(box=>penetration(position,extents,box)))return blocked();
    const remaining=dt*(1-fraction);let nearest=null;
    for(const c of world) {
      const relative=velocity.map((v,i)=>(v-c.velocity[i])*remaining);
      if(!relative.every(Number.isFinite))throw new RangeError('relative travel overflow');
      const hit=sweepExtents(position,relative,extents,current[c.index]);
      if(hit && (!nearest || hit.time<nearest.time || (hit.time===nearest.time && c.id<nearest.id)))nearest={...c,...hit};
    }
    if(!nearest){position=add(position,scale(velocity,remaining));fraction=1;current=at(1);break;}
    position=add(position,scale(velocity,remaining*nearest.time));
    fraction+= (1-fraction)*nearest.time;
    current=at(fraction);
    separate(position,extents,current,nearest.index,nearest.normal);
    // Axis-aligned projection equals assignment, without cancelling two
    // large velocities to recover a small platform speed.
    const axis=nearest.normal.findIndex(x=>x!==0);
    velocity[axis]=nearest.velocity[axis];
    contacts.push({id:nearest.id,index:nearest.index,normal:nearest.normal,time:fraction*dt});
  }
  if(![...position,...velocity].every(Number.isFinite))throw new RangeError('movement overflow');
  if(fraction<1 || current.some(box=>penetration(position,extents,box)))return blocked();
  return {position,velocity,contacts,fraction,truncated:false};
}

/** Closed finite segment versus static AABBs. halfSize expands each box by an
 * axis-aligned cube, NOT a sphere. Starts inside/on a box hit at t=0, normal=0.
 * Equal-time hits use ascending string id, independent of collider array order.
 */
export function castSegment(origin, displacement, colliders, {halfSize=0, ignoreIds=[]}={}) {
  return cast(origin,displacement,colliders,halfSize,ignoreIds,false);
}

/** Each collider's optional displacement translates its start box over the
 * SAME interval as the segment. No rotation/resizing. Returned point/distance
 * follow the projectile in world space; time is a fraction of that interval. */
export function castMovingSegment(origin,displacement,colliders,{halfSize=0,ignoreIds=[]}={}) {
  return cast(origin,displacement,colliders,halfSize,ignoreIds,true);
}
function cast(origin,displacement,colliders,halfSize,ignoreIds,moving) {
  origin=finiteVector(origin,3,'origin');
  displacement=finiteVector(displacement,3,'displacement');
  const distance=length(displacement);
  if (!Number.isFinite(distance) || !add(origin,displacement).every(Number.isFinite)
      || !Number.isFinite(halfSize) || halfSize<0) throw new RangeError('invalid segment extent');
  if (!Array.isArray(colliders) || !Array.isArray(ignoreIds) || !ignoreIds.every(id=>typeof id==='string')) {
    throw new TypeError('colliders and ignoreIds must be arrays');
  }
  const ignored=new Set(ignoreIds), ids=new Set();
  let nearest=null;
  for (let index=0;index<colliders.length;index++) {
    const collider=colliders[index],id=collider?.id;
    if (typeof id!=='string' || !id || ids.has(id)) {
      throw new TypeError('collider ids must be unique nonempty strings');
    }
    ids.add(id);
    const bounds=collider.box,box=aabb(bounds?.min,bounds?.max);
    const motion=moving?finiteVector(collider.displacement??[0,0,0],3,'collider displacement'):[0,0,0];
    const relative=displacement.map((v,i)=>v-motion[i]);
    const min=box.min.map(x=>x-halfSize), max=box.max.map(x=>x+halfSize);
    if (![...min,...max,...relative,...add(origin,relative),...add(min,motion),...add(max,motion),
      ...min.map((x,i)=>x-origin[i]),...max.map((x,i)=>x-origin[i])].every(Number.isFinite)) {
      throw new RangeError('collider extent overflow');
    }
    if (ignored.has(id)) continue;
    const startedInside=origin.every((x,i)=>x>=min[i] && x<=max[i]);
    let near=0, far=1, normal=[0,0,0], missed=false;
    if (!startedInside) for (let i=0;i<3;i++) {
      if (relative[i]===0) {
        if (origin[i]<min[i] || origin[i]>max[i]) {missed=true;break;}
        continue;
      }
      let entry=(min[i]-origin[i])/relative[i], exit=(max[i]-origin[i])/relative[i];
      if (entry>exit) [entry,exit]=[exit,entry];
      if (entry>near) {near=entry;normal=[0,0,0];normal[i]=relative[i]>0?-1:1;}
      far=Math.min(far,exit);
      if (near>far) {missed=true;break;}
    }
    if (missed || near>1 || far<0) continue;
    if (!nearest || near<nearest.time || (near===nearest.time && id<nearest.id)) {
      nearest={id,index,time:near,distance:distance*near,
        point:add(origin,scale(displacement,near)),normal,startedInside};
    }
  }
  return nearest;
}

/** Direction may be unnormalized; maxDistance is a finite distance in metres. */
export function raycast(origin,direction,maxDistance,colliders,options) {
  direction=finiteVector(direction,3,'direction');
  const magnitude=length(direction);
  if (!Number.isFinite(magnitude) || magnitude===0 || !Number.isFinite(maxDistance) || maxDistance<0) {
    throw new RangeError('invalid ray direction or range');
  }
  return castSegment(origin,direction.map(x=>x/magnitude*maxDistance),colliders,options);
}
