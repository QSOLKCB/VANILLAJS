// SPDX-License-Identifier: Apache-2.0
import {SurfaceSampler,SURFACE_FORMAT} from '../../modules/render-lit/surface.js';
import {mappedFace,faceProbes,surfaceBuffer} from './surface-view.js';

const $=id=>document.getElementById('surface-'+id);
const hex=rgb=>'#'+rgb.map(x=>x.toString(16).padStart(2,'0')).join('');
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
const initial={format:SURFACE_FORMAT,colorSpace:'srgb',baseColor:rgb('#17898f'),
  accentColor:rgb('#ffbd63'),pattern:'checker',frequency:1,seed:41,
  roughness:.48,metalness:.18,emission:0};
const numeric=['frequency','seed','roughness','metalness','emission'];

export function surfacePanel(save,redraw){
  let material=new SurfaceSampler(initial).material,render=null,generation=0;
  function display(){
    // Show sRGB swatches even for imported linear data. Keep the exact source until edited.
    const swatch=new SurfaceSampler({...material,pattern:'checker',frequency:1});
    $('baseColor').value=hex(swatch.sample(0,0).rgb8);
    $('accentColor').value=hex(swatch.sample(.5,0).rgb8);
    $('pattern').value=material.pattern;
    for(const key of numeric){
      $(key).value=material[key];
      if($(key+'-value'))$(key+'-value').textContent=String(material[key]);
    }
    $('seed').disabled=material.pattern!=='stone';
    $('frequency').disabled=material.pattern==='solid';
  }
  function disable(){
    render=null;
    $('enabled').checked=false;
    $('probes').replaceChildren();
    $('plane').textContent='';
  }
  function refresh(){
    generation++;
    $('status').textContent='';
    if(!$('enabled').checked)disable();
    redraw();
  }
  function change(key){
    const field=$(key);
    try{
      let value=field.value;
      if(numeric.includes(key))value=field.valueAsNumber;
      if(key==='baseColor'||key==='accentColor'){
        value=rgb(value);
        if(material.colorSpace==='linear-srgb'){
          value=new SurfaceSampler({...initial,pattern:'solid',baseColor:value}).sample(0,0).baseLinear;
        }
      }
      material=new SurfaceSampler({...material,[key]:value}).material;
      display();
      $('enabled').checked=true;
      refresh();
    }catch(error){
      display();
      $('status').textContent='Edit rejected. '+error.message;
    }
  }
  for(const key of [...numeric,'baseColor','accentColor','pattern']){
    $(key).addEventListener($(key).type==='number'?'change':'input',()=>change(key));
  }
  $('enabled').addEventListener('change',refresh);
  for(const key of ['light','face'])$(key).addEventListener('change',()=>{
    $('enabled').checked=true;
    refresh();
  });
  $('save').addEventListener('click',()=>save(JSON.stringify(material,null,2),'surface.json','application/json'));
  $('load').addEventListener('change',async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if(!file)return;
    const ticket=++generation;
    try{
      if(file.size>2048)throw RangeError('Material file exceeds 2 KiB');
      const bytes=await file.arrayBuffer();
      if(ticket!==generation)return;
      const next=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      material=new SurfaceSampler(next).material;
      display();
      $('enabled').checked=true;
      refresh();
    }catch(error){
      if(ticket===generation)$('status').textContent='Material rejected. '+error.message;
    }
  });
  display();
  return {
    select(mesh){
      generation++;
      disable();
      $('status').textContent='';
      $('controls').disabled=!mesh;
      $('face').max=Math.max(0,(mesh?.triangles.length??1)-1);
      $('face').value=0;
    },
    paint(ctx,mesh,current,points){
      if(!$('enabled').checked)return false;
      try{
        const mode=$('light').value;
        const faces=mesh.triangles.map(tri=>mappedFace(material,mode,
          tri.map(i=>mesh.vertices[i]),tri.map(i=>current[i])));
        const face=faces[$('face').valueAsNumber]??faces[0];
        if(!faces[$('face').valueAsNumber])$('face').value=0;
        render??=surfaceBuffer(ctx);
        render(faces,mesh.triangles.map(tri=>tri.map(i=>points[i])));
        $('plane').textContent='U, V along '+face.plane+' · rest metres';
        $('probes').replaceChildren(...faceProbes(face).map(({uv,linear,rgb8})=>{
          const row=document.createElement('tr');
          for(const value of [uv.map(x=>Number(x.toFixed(5))).join(', '),
            linear.map(x=>Number(x.toFixed(6))).join(' '),hex(rgb8)]){
            const cell=document.createElement('td');cell.textContent=value;row.append(cell);
          }
          row.lastChild.style.borderLeft='12px solid '+hex(rgb8);
          return row;
        }));
        return true;
      }catch(error){
        disable();
        $('status').textContent='Flat preview restored. '+error.message;
        return false;
      }
    }
  };
}
