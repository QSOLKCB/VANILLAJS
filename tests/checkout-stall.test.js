// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';

const workflows=['proof-speed','qgame-math'];
async function limits(name){
  const source=await Bun.file('.github/workflows/'+name+'.yml').text();
  const step=source.split(/^      - /m).find(s=>s.startsWith('uses: actions/checkout@'));
  assert.match(step,/^uses: actions\/checkout@11d5960a326750d5838078e36cf38b85af677262\b/);
  assert.doesNotMatch(step,/continue-on-error/);
  const block=step.match(/^        env:\n((?:          .+\n)+)/m)?.[1]??'';
  return Object.fromEntries([...block.matchAll(/^          (GIT_HTTP_LOW_SPEED_\w+): '(\d+)'$/gm)]
    .map(([,key,value])=>[key,value]));
}

for(const name of workflows)test(name+' bounds an idle Git transfer inside the pinned checkout retry loop',async()=>{
  assert.deepEqual(await limits(name),{GIT_HTTP_LOW_SPEED_LIMIT:'1024',GIT_HTTP_LOW_SPEED_TIME:'30'});
});

test('Git aborts a stalled HTTP reference advertisement and a subsequent healthy attempt succeeds',async()=>{
  const env=await limits('proof-speed');
  // Scale the idle interval down for this fixture. Do not contact GitHub or touch an existing checkout.
  assert.equal(env.GIT_HTTP_LOW_SPEED_TIME,'30');
  env.GIT_HTTP_LOW_SPEED_TIME='1';
  const hash='a'.repeat(40);
  let stalled=true,requests=0,release;
  const hold=new Promise(resolve=>{release=resolve;});
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){
    const path=new URL(req.url).pathname;
    if(path==='/HEAD')return new Response('ref: refs/heads/main\n');
    if(path!=='/info/refs')return new Response(null,{status:404});
    requests++;
    if(stalled)return hold;
    return new Response(hash+'\trefs/heads/main\n');
  }});
  const attempt=()=>new Promise((resolve,reject)=>{
    const child=spawn('git',['ls-remote','http://127.0.0.1:'+server.port+'/','refs/heads/main'],{
      cwd:tmpdir(),timeout:8000,env:{PATH:process.env.PATH,LC_ALL:'C',GIT_CONFIG_NOSYSTEM:'1',
        GIT_CONFIG_GLOBAL:'',GIT_TERMINAL_PROMPT:'0',...env}});
    let output='',error='';
    child.stdout.on('data',b=>{output+=b;});
    child.stderr.on('data',b=>{error+=b;});
    child.on('error',reject);
    child.on('close',(code,signal)=>resolve({code,signal,output,error}));
  });
  try{
    const failure=await attempt();
    assert.equal(failure.signal,null);
    assert.notEqual(failure.code,0);
    assert.match(failure.error,/too slow|timed out|timeout/i);
    stalled=false;
    const retry=await attempt();
    assert.equal(retry.code,0,retry.error);
    assert.equal(retry.output.trim(),hash+'\trefs/heads/main');
    assert.equal(requests,2);
  }finally{
    release(new Response(null,{status:503}));
    server.stop(true);
  }
},20000);
