// SPDX-License-Identifier: Apache-2.0
// One disposable preview per selection. The mesh and world passed by the editor stay static.
import {AnimationRig,SCENE_GRAPH_BYTES} from '../../modules/scene-graph/index.js';
import {drawMesh} from './preview.js';
import {surfacePanel} from './surface-panel.js';
import {liftRig} from './lift.js';

const $=id=>document.getElementById(id);
async function geometryHash(mesh){
  const bytes=new TextEncoder().encode(JSON.stringify([mesh.vertices,mesh.triangles]));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}

export function animationPreview(save){
  const canvas=$('model-preview'),timeline=$('rig-time'),blend=$('rig-blend');
  const first=$('rig-first'),second=$('rig-second'),status=$('rig-status'),play=$('rig-play');
  let mesh,poses,rig,data,frame=null,generation=0,framing;
  const surface=surfacePanel(save,()=>rig?render():drawMesh(canvas,mesh,poses,null,[],surface));
  function pause(){
    if(frame!==null)cancelAnimationFrame(frame);
    frame=null;
    play.textContent='Play';
  }
  function reset(){
    pause();
    generation++;
    rig=data=framing=null;
    $('rig-panel').hidden=true;
    $('rig-pose').textContent='';
    status.textContent='';
    drawMesh(canvas,mesh,poses,null,[],surface);
  }
  function fail(error){
    status.textContent='Preview unavailable. '+error.message;
  }
  function sample(tick){
    return rig.sample(first.value,tick,{blend:{clip:second.value,weight:Number(blend.value)/100}});
  }
  function render(){
    if(!rig)return;
    try{
      const tick=Number(timeline.value),pose=sample(tick);
      drawMesh(canvas,mesh,poses,pose,framing,surface);
      $('rig-tick').textContent=tick+' / '+timeline.max+' · '+(tick/data.tickRate).toFixed(3)+' s';
      $('rig-percent').textContent=blend.value+'%';
      $('rig-pose').textContent=[...pose.joints,...pose.attachments].map(j=>
        j.id+'   '+j.position.map(n=>Number(n.toFixed(6))).join('  ')+' m').join('\n');
    }catch(error){
      reset();
      fail(error);
    }
  }
  function configure(){
    pause();
    const ticks=data.clips.find(c=>c.id===first.value).ticks;
    timeline.max=ticks;
    timeline.value=0;
    try{
      // Hold the camera still for the normal arc. Always include the live pose as well.
      framing=[0,Math.floor(ticks/2),ticks].flatMap(t=>sample(t).vertices);
      render();
    }catch(error){
      reset();
      fail(error);
    }
  }
  function install(definition){
    const candidate=new AnimationRig(definition,mesh.vertices);
    const next=candidate.snapshot();
    candidate.sample(next.clips[0].id,0);
    reset();
    rig=candidate;
    data=next;
    for(const select of [first,second]){
      select.replaceChildren(...data.clips.map(c=>new Option(c.id,c.id)));
    }
    second.selectedIndex=Math.min(1,data.clips.length-1);
    blend.value=0;
    $('rig-panel').hidden=false;
    configure();
  }
  $('rig-create').addEventListener('click',()=>{
    generation++;
    try{install(liftRig(mesh.vertices));}catch(error){fail(error);}
  });
  $('rig-rest').addEventListener('click',reset);
  for(const select of [first,second])select.addEventListener('change',configure);
  for(const slider of [timeline,blend])slider.addEventListener('input',()=>{pause();render();});
  play.addEventListener('click',()=>{
    if(frame!==null){pause();return;}
    const end=Number(timeline.max);
    const start=Number(timeline.value)===end?0:Number(timeline.value);
    let origin;
    function step(now){
      origin??=now;
      const tick=Math.min(end,start+Math.floor((now-origin)*data.tickRate/1000));
      timeline.value=tick;
      render();
      if(!rig||tick===end)pause();
      else frame=requestAnimationFrame(step);
    }
    play.textContent='Pause';
    frame=requestAnimationFrame(step);
  });
  window.addEventListener('blur',pause);
  window.addEventListener('pagehide',pause);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  $('rig-save').addEventListener('click',async()=>{
    const ticket=generation;
    try{
      const sha256=await geometryHash(mesh);
      if(ticket!==generation)return;
      const text=JSON.stringify({sha256,rig:data});
      if(new TextEncoder().encode(text).length>SCENE_GRAPH_BYTES)throw new RangeError('Rig file exceeds 256 KiB.');
      save(text,mesh.id+'.rig.json','application/json');
    }catch(error){if(ticket===generation)fail(error);}
  });
  $('rig-load').addEventListener('change',async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if(!file)return;
    const ticket=++generation;
    pause();
    try{
      if(file.size>SCENE_GRAPH_BYTES)throw new RangeError('Rig file exceeds 256 KiB.');
      const [hash,bytes]=await Promise.all([geometryHash(mesh),file.arrayBuffer()]);
      if(ticket!==generation)return;
      const packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      if(!packet||Object.keys(packet).length!==2||packet.sha256!==hash||!Object.hasOwn(packet,'rig'))
        throw new TypeError('Choose a rig saved for this mesh.');
      install(packet.rig);
    }catch(error){if(ticket===generation)fail(error);}
  });
  return (item,source,replace)=>{
    const changed=replace||mesh?.id!==item?.id;
    mesh=item;poses=source;
    if(changed)surface.select(item);
    $('rig-create').disabled=$('rig-load').disabled=!mesh;
    if(changed||!rig)reset();
    else render();
  };
}
