// SPDX-License-Identifier: Apache-2.0
import {describeAgent,runAgent,AGENT_REQUEST} from '../../api/agent/index.js';

const el=name=>document.getElementById('agent-'+name);
const input=el('input'),preset=el('preset'),status=el('status'),strip=el('strip');
let latest=null,ticket=0;
function reset(){
  ticket++;
  latest=null;
  strip.hidden=true;
  el('run').disabled=false;
  el('verify').disabled=el('save').disabled=true;
  el('output').textContent='Waiting for a request.';
  status.removeAttribute('data-failed');
  status.textContent='Ready. Edit a value or run the example.';
}
function example(){
  reset();
  input.value=JSON.stringify(describeAgent().examples[preset.value],null,2);
}
function summary(report){
  if(!report.ok)return report.status+' · '+report.error.code+' · '+report.error.message;
  const r=report.result;
  if(report.operation==='terrain')return (r.ground?'Height '+r.ground.height+' m':'No ground here')+
    ' · '+r.visible.length+' visible tiles';
  if(report.operation==='drive')return 'Recorded '+r.ticks+' ticks at '+r.tickRate+' Hz. Verify this receipt below.';
  if(report.operation==='verify')return 'Verified all '+r.consumed+' ticks.';
  const first=r.firstState?.tick;
  strip.hidden=false;
  const ctx=strip.getContext('2d'),w=strip.width/r.commonTicks;
  ctx.clearRect(0,0,strip.width,strip.height);
  for(let i=1;i<=r.commonTicks;i++){
    ctx.fillStyle=i===first?'#ffd48a':i<first||!first?'#8de9c2':'#557888';
    ctx.fillRect((i-1)*w,8,w-2,44);
  }
  ctx.fillStyle='#c9e0ec';ctx.font='24px monospace';
  ctx.fillText('1',0,92);
  if(r.commonTicks>1){
    ctx.textAlign='right';ctx.fillText(String(r.commonTicks),strip.width,92);ctx.textAlign='left';
  }
  const difference=first?'First state difference at tick '+first+'.':'All '+r.commonTicks+' shared states match.';
  const command=r.firstCommand;
  const change=command?' '+command.field+' changed from '+command.left+' to '+command.right+' at tick '+command.tick+'.':'';
  return difference+change+(r.firstMissingTick?' First missing tick '+r.firstMissingTick+'.':'');
}
async function execute(){
  reset();
  const id=ticket;
  status.textContent='Running locally…';
  el('run').disabled=true;
  const report=await runAgent(input.value);
  if(id!==ticket)return;
  latest=report;
  el('output').textContent=JSON.stringify(report.ok?{result:report.result,...report}:report,null,2);
  el('output').scrollTop=0;
  status.toggleAttribute('data-failed',!report.ok);
  status.textContent=summary(report);
  el('save').disabled=el('run').disabled=false;
  el('verify').disabled=!(report.ok&&report.operation==='drive');
}
function save(name,text){
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;a.download=name+'.json';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
el('save').onclick=()=>save('agent-report',JSON.stringify(latest));
el('request').onclick=()=>save('agent-request',input.value);
el('contract').onclick=()=>save('agent-contract',JSON.stringify(describeAgent(),null,2));
el('verify').onclick=()=>{
  input.value=JSON.stringify({format:AGENT_REQUEST,operation:'verify',input:{receipt:latest.result}},null,2);
  execute();
};
el('run').onclick=execute;
input.oninput=reset;
el('reset').onclick=preset.onchange=example;
example();
