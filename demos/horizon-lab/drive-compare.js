// SPDX-License-Identifier: Apache-2.0
// A separate entry point keeps the native startup and portable races independent.
import {driveBridge} from './drive-bridge.js';

const get=id=>document.getElementById(id);
const native=get('scene'),target=get('enhanced'),button=get('compare');
let generation=0,visual=null,submit=null;

function close(message='Optional · WebGL 2'){
  generation++;
  native.removeAttribute('data-mirror');
  native.dispatchEvent(new Event('horizon-mirror'));
  target.hidden=true;
  get('split-control').hidden=true;
  button.setAttribute('aria-pressed','false');
  button.textContent='Compare Three.js';
  get('compare-status').textContent=message;
  submit=null;
  visual?.dispose();
  visual=null;
}
function fallback(reason){close('Native view only. '+reason);}

button.addEventListener('click',async()=>{
  if(button.getAttribute('aria-pressed')==='true')return close();
  const request=++generation;
  button.setAttribute('aria-pressed','true');
  button.textContent='Cancel comparison';
  get('compare-status').textContent='Loading local renderer…';
  try{
    const {loadThreePresentation}=await import('../../modules/interop/three/index.js');
    const candidate=await loadThreePresentation();
    if(request!==generation)return candidate.dispose();
    visual=candidate;
    const capability=visual.initialize(target);
    if(capability.state!=='READY')return fallback(capability.reason);
    submit=driveBridge(visual);
    native.setAttribute('data-mirror','');
    native.dispatchEvent(new Event('horizon-mirror'));
    if(request===generation&&target.hidden)fallback('No native frame available.');
  }catch(error){if(request===generation)fallback(error.message);}
});
native.addEventListener('horizon-frame',event=>{
  if(!submit)return;
  try{
    const result=submit(event.detail);
    if(!result.rendered)return fallback(result.reason);
    if(target.hidden){
      target.hidden=false;
      get('split-control').hidden=false;
      button.textContent='Close comparison';
      get('compare-status').textContent='';
    }
  }catch(error){fallback(error.message);}
});
get('split').addEventListener('input',event=>target.style.setProperty('--split',event.target.value+'%'));
target.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  fallback('Comparison context lost. Retry after restoration.');
});
native.addEventListener('webglcontextlost',()=>close());
window.addEventListener('pagehide',()=>close());
