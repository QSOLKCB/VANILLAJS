// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {describeAgent,runAgent,AGENT_REQUEST,AGENT_REPORT,AGENT_MAX_BYTES} from '../api/agent/index.js';
import {vehiclePreset} from '../modules/vehicle3d/index.js';
import {REPLAY_PLAN_FORMAT,sealReplayReceipt,verifyReplayReceipt} from '../modules/replay-audit/index.js';
import {TerrainRegion} from '../modules/terrain/region.js';

const request=(operation,input)=>({format:AGENT_REQUEST,operation,input});
const run=value=>runAgent(JSON.stringify(value));
const sha=text=>createHash('sha256').update(text).digest('hex');
const build='e6b640fe6e4363bde09502806a67eb29150f3835';
const verify=receipt=>run(request('verify',{receipt}));

test('agent contracts and reports have detached ownership and hash exact text separately from results',async()=>{
  const a=describeAgent();
  a.operations.terrain.input.required.length=0;
  a.examples.drive.input.segments[0].ticks=500;
  assert.equal(a.examples.compare.input.left.segments[0].ticks,30);
  const b=describeAgent();
  assert.equal(b.operations.terrain.input.required.length,5);
  assert.equal(b.examples.drive.input.segments[0].ticks,30);
  const text=JSON.stringify(b.examples.terrain);
  const [x,y]=await Promise.all([runAgent(text),runAgent(text+'\n')]);
  assert.equal(x.format,AGENT_REPORT);
  assert.equal(x.status,'EXECUTED');
  assert.equal(x.requestSha256,sha(text));
  assert.notEqual(x.requestSha256,y.requestSha256);
  assert.equal(x.resultSha256,sha(JSON.stringify(x.result)));
  assert.equal(x.resultSha256,y.resultSha256);
  x.result.visible.length=0;
  x.engine.build='changed';
  assert.equal(y.engine.build,build);
  assert.equal(y.result.visible.length,3);
  assert.equal(y.result.ground.height,0.14453125);
});

test('agent compact commands reproduce the independent 60-frame flat racing plan and verified receipt',async()=>{
  const frames=Array.from({length:60},(_,i)=>({gear:null,throttle:1,brake:0,steer:i<30?0:0.05}));
  const expected=await sealReplayReceipt({format:REPLAY_PLAN_FORMAT,build,kind:'racing',frames,
    model:{vehicle:vehiclePreset(),surface:{height:0,friction:1},spawn:{}}});
  const report=await run(describeAgent().examples.drive);
  assert.deepEqual(report.result,expected);
  assert.equal(report.result.tickRate,120);
  const ok=await verify(JSON.parse(JSON.stringify(expected)));
  assert.equal(ok.ok,true);
  assert.deepEqual(ok.result,await verifyReplayReceipt(expected,{expectedBuild:build}));
  assert.equal(ok.result.consumed,60);
  for(const alter of [r=>r.trace[2].stateSha256='0'.repeat(64),r=>r.trace.pop(),
    r=>r.frames[0].throttle=0,r=>r.finalSha256='a'.repeat(64),r=>r.trace[1].events.push({type:'extra'})]){
    const changed=structuredClone(expected);
    alter(changed);
    const result=await verify(changed);
    assert.equal(result.status,'FAILED');
    assert.equal(result.error.code,'MISMATCH');
    assert.equal(result.ok,false);
    assert.equal(Object.hasOwn(result,'result'),false);
  }
  for(const patch of [{build:'a'.repeat(40)},{format:'v2'},{kind:'fps'}])
    assert.equal((await verify({...expected,...patch})).status,'NOT RUN');
  assert.equal((await verify({...expected,truncated:true})).ok,false);
});

test('drive comparison separates command, configuration, state and length differences at common ticks',async()=>{
  const example=describeAgent().examples.compare;
  let result=(await run(example)).result;
  assert.deepEqual(result.firstCommand,{tick:31,field:'steer',left:0.05,right:-0.05});
  assert.equal(result.firstState.tick,31);
  assert.equal(result.firstMissingTick,null);
  const {left}=example.input;
  const compare=async right=>(await run(request('compare',{left,right}))).result;
  result=await compare(left);
  assert.equal(result.sameTrace,true);
  assert.equal(result.sameSource,true);
  assert.equal(result.firstCommand,null);
  assert.equal(result.firstState,null);
  result=await compare({...left,segments:[left.segments[0]]});
  assert.equal(result.commonTicks,30);
  assert.equal(result.firstMissingTick,31);
  assert.equal(result.firstState,null);
  assert.equal(result.sameTrace,false);
  result=await compare({...left,profile:'simulation'});
  assert.equal(result.firstCommand,null);
  assert.equal(result.sameSource,false);
  assert.ok(result.firstState.tick>=1);
});

test('fixed tick and structural budgets reject invalid input before returning results',async()=>{
  const {input}=describeAgent().examples.drive;
  const segment=input.segments[0];
  const drive=segments=>run(request('drive',{...input,segments}));
  assert.equal((await drive([{...segment,ticks:128}])).result.ticks,128);
  assert.equal((await drive(Array(128).fill({...segment,ticks:1}))).result.ticks,128);
  for(const segments of [[],null,[null],Array(129).fill({...segment,ticks:1}),
    [{...segment,ticks:128},segment],...[{ticks:0},{ticks:1.1},{ticks:'1'},{throttle:1.01},{brake:-1},
      {steer:-1.1},{steer:2},{gear:0},{run:'not code'}].map(p=>[{...segment,...p}])]){
    const report=await drive(segments);
    assert.equal(report.status,'NOT RUN');
    assert.equal(report.error.code,'INPUT');
  }
  const text=JSON.stringify(describeAgent().examples.terrain);
  assert.equal((await runAgent(text.padEnd(AGENT_MAX_BYTES))).ok,true);
  assert.equal((await runAgent('é'.repeat(AGENT_MAX_BYTES))).error.code,'SIZE');
  let touched=false;
  for(const invalid of [{get input(){touched=true;}},undefined,null,'', '[]',text+'{}',text.padEnd(AGENT_MAX_BYTES+1),
    '['.repeat(33)+']'.repeat(33),text.replace('"seed":876','"seed":1,"se\\u0065d":876'),
    text.replace('"x":0','"x":1e400'),text.replace('"radius":1','"radius":1,"__proto__":{}'),
    text.replace('"terrain"','"constructor"'),text.replace('.v1"','.v2"'),text.replace('"terrain"','"../run"')]){
    const result=await runAgent(invalid);
    assert.equal(result.ok,false);
    assert.equal(result.status,'NOT RUN');
    assert.equal(Object.hasOwn(result,'result'),false);
  }
  assert.equal(touched,false);
});

test('terrain boundaries, duplicate coordinates and invisible holes respect the existing query contract',async()=>{
  const {input}=describeAgent().examples.terrain;
  const sample=patch=>run(request('terrain',{...input,...patch}));
  for(const patch of [{x:8192},{x:-8193},{z:8192},{coordinates:[[0,0],[0,0]]},{coordinates:[]},
    {seed:-1},{coordinates:[[256,0]]},{radius:9},{radius:0.1},{seed:4294967296},{x:null}])
    assert.equal((await sample(patch)).status,'NOT RUN');
  assert.equal((await sample({coordinates:[[1,0]]})).result.ground,null);
  assert.equal((await sample({x:-Number.MIN_VALUE})).result.ground.id,'terrain-v1-876--1-0');
  const max=await sample({coordinates:Array.from({length:128},(_,i)=>[i-256,-256]),x:-8192,z:-8192,
    radius:8,seed:4294967295});
  assert.equal(max.result.region.coordinates.length,128);
  assert.equal(max.result.visible.length,9);
});

test('1024 seeded agent terrain samples match direct heightfields and a brute force visibility reference',async()=>{
  const tiles=[[-2,0],[-1,0],[0,0],[1,0],[1,-1]];
  for(let seed=0;seed<1024;seed++){
    const x=((seed*37)%193)-96,z=(seed*47)%96-48,radius=seed%9;
    const u=Math.floor(x/32),v=Math.floor(z/32);
    const visible=tiles.flatMap(([i,j])=>{
      const ring=Math.max(Math.abs(i-u),Math.abs(j-v));
      return ring>radius?[]:[{id:'terrain-v1-'+seed+'-'+i+'-'+j,x:i,z:j,ring,detail:ring<2?'full':'coarse'}];
    }).sort((a,b)=>a.z-b.z||a.x-b.x);
    const {result}=await run(request('terrain',{seed,x,z,radius,coordinates:tiles.toReversed()}));
    assert.deepEqual(result.visible,visible,'seed '+seed);
    const ground=tiles.some(([i,j])=>i===u&&j===v)?new TerrainRegion(seed,[[u,v]]).sample(x,z):null;
    assert.deepEqual(result.ground,ground,'seed '+seed);
  }
});
