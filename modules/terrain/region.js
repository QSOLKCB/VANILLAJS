// SPDX-License-Identifier: Apache-2.0
// PROC-001. Global signed lattice, metres, +Y up, +Z toward the viewer.
// The region owns full-resolution terrain. Queries and meshes are disposable.
import {Heightfield} from './index.js';

export const TERRAIN_REGION_FORMAT='qsol.vanillajs.terrain-region.v1';
const cells=16,spacing=2,width=cells*spacing,stride=cells+1,halo=stride+2;
const domain=256;
function integer(x,min,max,label){
  if(!Number.isSafeInteger(x)||x<min||x>max)throw RangeError(label+' outside terrain domain');
  return x===0?0:x;
}
const tileIndex=i=>integer(i,-domain,domain-1,'tile');
function locate(x){
  if(!Number.isFinite(x)||x< -domain*width||x>=domain*width)throw RangeError('point outside terrain domain');
  // Floor before division also assigns the smallest negative subnormal to tile -1.
  return Math.floor(Math.floor(x)/width)||0;
}
const key=(x,z)=>x+domain+(z+domain)*2*domain;
const smooth=t=>t*t*(3-2*t);
const mix=(a,b,t)=>a+(b-a)*t;

// Four independent corners per octave. No dependence on tile order or previous samples.
function noise(seed,x,z,period){
  const i=Math.floor(x/period),j=Math.floor(z/period);
  function lattice(a,b){
    let h=(seed+Math.imul(a,0x9e3779b1)+Math.imul(b,0x85ebca77))|0;
    h=Math.imul(h^(h>>>16),0x7feb352d);
    h=Math.imul(h^(h>>>15),0x846ca68b);
    return ((h^(h>>>16))>>>0)/2147483648-1;
  }
  const u=smooth(x/period-i),v=smooth(z/period-j);
  return mix(mix(lattice(i,j),lattice(i+1,j),u),mix(lattice(i,j+1),lattice(i+1,j+1),u),v);
}
function elevation(seed,x,z){
  const ridge=1-Math.abs(noise(seed^17,x,z,16));
  const h=10*noise(seed,x,z,32)+19*ridge*ridge-6+4*noise(seed^37,x,z,8)
    +1.5*noise(seed^73,x,z,4)+.5*noise(seed^131,x,z,2);
  // |h| <= 29 metres. Preserve exact metre heights in both Float64 and Float32.
  return Math.round(h*256)||0;
}
function tile(seed,x,z){
  const grid=new Int16Array(halo*halo),heights=new Float64Array(stride*stride);
  for(let j=-1;j<=stride;j++)for(let i=-1;i<=stride;i++){
    const h=elevation(seed,x*cells+i,z*cells+j);
    grid[(j+1)*halo+i+1]=h;
    if(i>=0&&i<=cells&&j>=0&&j<=cells)heights[j*stride+i]=h/256;
  }
  const field=new Heightfield({cellsX:cells,cellsZ:cells,cellSize:spacing,
    originX:x*width,originZ:z*width,heights});
  return {id:'terrain-v1-'+seed+'-'+x+'-'+z,x,z,grid,field};
}

// Coarse interiors use 2x2 quads. Fan each boundary quad around its centre
// and split only its external edges, preserving the full perimeter on all sides.
function topology(step){
  const out=[];
  for(let j=0;j<cells;j+=step)for(let i=0;i<cells;i+=step){
    const a=j*stride+i,b=a+step,c=a+step*stride,d=c+step;
    if(step===1||(i&&j&&i+step<cells&&j+step<cells)){
      out.push(a,c,b,b,c,d);
      continue;
    }
    const centre=a+stride+1;
    function edge(start,end,split){
      if(split)out.push(centre,start,(start+end)/2,centre,(start+end)/2,end);
      else out.push(centre,start,end);
    }
    edge(a,c,i===0);edge(c,d,j+step===cells);
    edge(d,b,i+step===cells);edge(b,a,j===0);
  }
  return new Uint16Array(out);
}
const fine=topology(1),coarse=topology(2);

function item(array,i){
  const d=Object.getOwnPropertyDescriptor(array,i);
  if(!d?.enumerable||!Object.hasOwn(d,'value'))throw TypeError('expected dense terrain data');
  return d.value;
}
function list(array,min,max){
  if(!Array.isArray(array)||Object.getPrototypeOf(array)!==Array.prototype||
     array.length<min||array.length>max||Reflect.ownKeys(array).length!==array.length+1)
    throw TypeError('expected bounded terrain array');
}

/** A finite sparse set of 32 m tiles. Input order is immaterial. */
export class TerrainRegion{
  #tiles=new Map();
  constructor(seed,coordinates){
    this.seed=integer(seed,0,0xffffffff,'seed');
    list(coordinates,1,128);
    const entries=[];
    for(let i=0;i<coordinates.length;i++){
      const pair=item(coordinates,i);
      list(pair,2,2);
      entries.push([tileIndex(item(pair,0)),tileIndex(item(pair,1))]);
    }
    entries.sort(([x,z],[u,v])=>z-v||x-u);
    for(const [x,z] of entries){
      const k=key(x,z);
      if(this.#tiles.has(k))throw RangeError('duplicate terrain tile');
      this.#tiles.set(k,tile(this.seed,x,z));
    }
    Object.freeze(this);
  }
  snapshot(){
    return {format:TERRAIN_REGION_FORMAT,seed:this.seed,
      coordinates:Array.from(this.#tiles.values(),t=>[t.x,t.z])};
  }
  /** Half-open XZ ownership. Holes have no implicit ground. */
  sample(x,z){
    const t=this.#tiles.get(key(locate(x),locate(z)));
    return t?{id:t.id,...t.field.sample(x,z)}:null;
  }
  /** Canonical row order, at most 289 probes regardless of world span. */
  query(x,z,radius=1){
    const u=locate(x),v=locate(z),rows=[];
    integer(radius,0,8,'radius');
    for(let j=Math.max(-domain,v-radius);j<=Math.min(domain-1,v+radius);j++)
      for(let i=Math.max(-domain,u-radius);i<=Math.min(domain-1,u+radius);i++){
        const t=this.#tiles.get(key(i,j));
        if(!t)continue;
        const ring=Math.max(Math.abs(i-u),Math.abs(j-v));
        rows.push({id:t.id,x:i,z:j,ring,detail:ring<=1?'full':'coarse'});
      }
    return rows;
  }
  /** Detached indexed XYZ data. Central differences are presentation normals only. */
  mesh(x,z,detail='full'){
    const t=this.#tiles.get(key(tileIndex(x),tileIndex(z)));
    if(!t)throw RangeError('missing terrain tile');
    if(detail!=='full'&&detail!=='coarse')throw RangeError('unsupported terrain detail');
    const positions=new Float32Array(stride*stride*3),normals=new Float32Array(positions.length);
    const {grid}=t;
    for(let j=0;j<=cells;j++)for(let i=0;i<=cells;i++){
      const p=(j*stride+i)*3,k=(j+1)*halo+i+1;
      positions[p]=t.x*width+i*spacing;
      positions[p+1]=grid[k]/256;
      positions[p+2]=t.z*width+j*spacing;
      const dx=grid[k-1]-grid[k+1],dz=grid[k-halo]-grid[k+halo],dy=2*spacing*256;
      const length=Math.hypot(dx,dy,dz);
      normals[p]=dx/length;normals[p+1]=dy/length;normals[p+2]=dz/length;
    }
    return {id:t.id,detail,positions,normals,indices:(detail==='full'?fine:coarse).slice()};
  }
}
