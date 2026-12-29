// SPDX-License-Identifier: Apache-2.0
// PROC-001. Only the presentation owns streaming, colour and mesh lifetime.
import {TerrainRegion} from '../../modules/terrain/region.js';
import {cameraOrientation} from './world.js';

const coordinates=Array.from({length:121},(_,i)=>[i%11-5,Math.floor(i/11)-5]);
const palette=[[-22,.04,.14,.22],[-6,.06,.32,.35],[0,.12,.43,.31],
  [6,.55,.64,.32],[10,.64,.48,.32],[14,.48,.39,.34],[16,.86,.92,.94],[29,1,1,1]];
function pack({positions:p,normals:n,indices}){
  const data=new Float32Array(indices.length*11);
  let k=0;
  for(const index of indices){
    const i=index*3,h=p[i+1];
    let j=1;
    while(j<palette.length-1&&h>palette[j][0])j++;
    const a=palette[j-1],b=palette[j],t=(h-a[0])/(b[0]-a[0]);
    const rock=Math.min(1,Math.max(0,(.85-n[i+1])*2.5));
    for(let c=0;c<3;c++)data[k++]=p[i+c];
    for(let c=0;c<3;c++)data[k++]=n[i+c];
    for(let c=1;c<=3;c++){
      const color=a[c]+t*(b[c]-a[c]);
      data[k++]=color+(.39-.025*c-color)*rock;
    }
    data[k++]=p[i]/4;data[k++]=p[i+2]/4;
  }
  return data;
}

// Keep only handles that are still requested at the same detail. The region
// stays complete, including tiles outside the presentation window.
export function terrainStream(renderer,seed){
  const region=new TerrainRegion(seed,coordinates),resident=new Map();
  let uploads=0;
  function release(key){
    renderer.deleteMesh(resident.get(key).handle);
    resident.delete(key);
  }
  function draw(x,z,radius,mode){
    const cx=x*32+16,cz=z*32+16;
    const rows=region.query(cx,cz,radius);
    const wanted=new Map();
    for(const row of rows){
      const detail=mode==='auto'?row.detail:mode;
      wanted.set(row.id+'@'+detail,{...row,detail});
    }
    for(const key of resident.keys())if(!wanted.has(key))release(key);
    const span=32*(radius+.5),target=[cx,region.sample(cx,cz).height*.3,cz];
    const eye=[cx+span*.35,36+span*.54,cz+span*.81];
    renderer.begin(eye,cameraOrientation(eye,target),{
      fov:.91,near:1,far:600,ambient:.38,sunDirection:[-.85,.64,.32],sunColor:[1,.92,.8],
      skyTop:[.08,.24,.31],skyBottom:[.36,.53,.59],fogColor:[.49,.67,.7],fogDensity:.0017
    });
    let triangles=0,full=0;
    for(const [key,row] of wanted){
      if(!resident.has(key)){
        const data=pack(region.mesh(row.x,row.z,row.detail));
        resident.set(key,{handle:renderer.mesh(data),count:data.length/33});
        uploads++;
      }
      const {handle,count}=resident.get(key);
      renderer.draw(handle,{material:{roughness:.92,pattern:'grass'}});
      triangles+=count;
      if(row.detail==='full')full++;
    }
    return {x,z,radius,seed,full,triangles,uploads,tiles:rows.length,
      // Probe a fixed tile even when no part of it is resident.
      probe:region.sample(0,0).height};
  }
  return {draw,clear(){for(const key of resident.keys())release(key);}};
}

const $=id=>document.getElementById('terrain-'+id);
export function terrainControls(request){
  let stream,seed=876;
  function clear(){
    stream?.clear();
    stream=null;
  }
  $('apply').addEventListener('click',()=>{
    const value=$('seed').valueAsNumber;
    if(!Number.isInteger(value)||value<0||value>0xffffffff){
      $('error').textContent='Use a whole seed from 0 to 4294967295.';
      return;
    }
    $('error').textContent='';
    if(value!==seed){seed=value;clear();}
    request();
  });
  for(const id of ['x','z','radius','detail'])$(id).addEventListener('input',request);
  $('centre').addEventListener('click',()=>{
    $('x').value=$('z').value=0;
    request();
  });
  return {clear,draw(renderer){
    stream??=terrainStream(renderer,seed);
    const r=stream.draw($('x').valueAsNumber,$('z').valueAsNumber,
      $('radius').valueAsNumber,$('detail').value);
    for(const key of ['x','z','radius'])$(key+'-value').textContent=r[key];
    for(const key of ['triangles','uploads','probe'])$(key).textContent=r[key];
    $('tiles').textContent=r.tiles+' / '+coordinates.length;
    $('split').textContent=r.full+' / '+(r.tiles-r.full);
    $('bytes').textContent=(r.triangles*33*4/1024).toFixed(1)+' KiB';
    return r;
  }};
}
