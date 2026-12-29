// SPDX-License-Identifier: Apache-2.0
// Original World Foundry study. Fit a two-link test rig along the longest horizontal edge.
import {ANIMATION_FORMAT} from '../../modules/scene-graph/index.js';

export function liftRig(vertices){
  const axes=[0,1,2].map(i=>vertices.map(p=>p[i]));
  const min=axes.map(a=>Math.min(...a)),max=axes.map(a=>Math.max(...a));
  const alongX=max[0]-min[0]>=max[2]-min[2];
  const reach=alongX?max[0]-min[0]:max[2]-min[2];
  if(reach<1e-6)throw new RangeError('Mesh too narrow for the lift rig.');
  const anchor=alongX?[min[0],min[1],(min[2]+max[2])/2]:[(min[0]+max[0])/2,min[1],max[2]];
  const link=alongX?[reach/2,0,0]:[0,0,-reach/2];
  function pose(position,degrees=0){
    const half=degrees*Math.PI/360,s=Math.sin(half),c=Math.cos(half);
    return {position,rotation:alongX?[0,0,s,c]:[s,0,0,c],scale:[1,1,1]};
  }
  function clip(id,ticks,hinge,elbow){
    return {id,ticks,tracks:[['hinge',anchor,hinge],['elbow',link,elbow]].map(([joint,p,angle])=>({
      joint,interpolation:'linear',keys:[{tick:0,transform:pose(p)},{tick:ticks,transform:pose(p,angle)}]
    }))};
  }
  return {format:ANIMATION_FORMAT,tickRate:120,
    joints:[{id:'hinge',parent:null,transform:pose(anchor)},{id:'elbow',parent:'hinge',transform:pose(link)}],
    attachments:[{id:'tip',joint:'elbow',transform:pose(link)}],
    clips:[clip('lift',120,60,-30),clip('fold',60,0,90)],
    weights:vertices.map(v=>{
      const w=(alongX?v[0]-min[0]:max[2]-v[2])/reach;
      return [{joint:'hinge',weight:1-w},{joint:'elbow',weight:w}].filter(entry=>entry.weight>0);
    })};
}
