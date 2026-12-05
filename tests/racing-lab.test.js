// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {MODES,STEP,TRACK_LENGTH,RACE_GATES,SPRINT_LENGTH,TOUR_STAGE_LENGTH,stuntRoad,sprintCenter,sweepVehicleContact,sweepRetroContact,tourPalette,createRace,stepRace} from '../demos/racing-lab/world.js';
import {sceneGeometry,dynamicGeometry} from '../demos/racing-lab/geometry.js';
import {starterTrack,trackCenter} from '../demos/racing-lab/track.js';
const drive={throttle:1,steer:.28,boost:true,handbrake:false,jump:false,flip:false};
test('all five racing presets initialize and reject invalid state and timestep',()=>{
  assert.deepEqual(MODES,['retro','tour','circuit','sprint','derby','ball','stunt']);
  assert.throws(()=>createRace('none'),RangeError);
  for(const mode of MODES){
    const w=createRace(mode);
    assert.equal(w.mode,mode);assert.equal(w.player.health,100);
    assert.equal(w.tick,0);assert.equal(w.elapsed,0);
    assert.throws(()=>stepRace(w,{},NaN),RangeError);
    assert.throws(()=>stepRace(w,{},-.1),RangeError);
    assert.throws(()=>stepRace(w,{},1),RangeError);
  }
});
test('identical tick inputs generate identical Float64 sessions without ambient randomness',()=>{
  for(const mode of MODES){
    const a=createRace(mode),b=createRace(mode);
    for(let i=0;i<800;i++){
      const input={throttle:i%120<95?1:-.7,steer:i%180<70?.4:-.25,
        boost:i%140<25,handbrake:i%90<15,jump:i%100===0,flip:i%100<26};
      stepRace(a,input);stepRace(b,input);
    }
    assert.deepEqual(a,b,mode);
    assert.ok(Number.isFinite(a.player.x));assert.ok(Number.isFinite(a.player.y));
    assert.ok(Number.isFinite(a.player.speed));assert.ok(a.tick<=800);
  }
});
test('retro tour counts passed distance and impacts, with boost and road shoulder friction',()=>{
  const w=createRace('retro');
  stepRace(w,{throttle:1,boost:true},STEP);
  assert.ok(w.player.speed>0);assert.ok(w.player.boost<100);
  w.player.x=8;w.player.speed=50;
  stepRace(w,{throttle:0});
  assert.ok(w.player.x<=6.3);assert.ok(w.player.speed<50);
  w.player.x=0;w.player.cooldown=0;
  const bot=w.bots[0];bot.x=0;bot.s=w.distance+2;
  w.player.speed=60;stepRace(w,{throttle:1});
  assert.ok(w.contacts>=1);
  w.distance=3599.99;w.player.speed=70;
  stepRace(w,{throttle:1});assert.equal(w.finished,true);
  assert.equal(w.player.lap,3);
});
test('ordered circuit gates count three complete laps',()=>{
  const w=createRace('circuit');w.bots=[];
  for(let lap=0;lap<3;lap++){
    for(let i=1;i<=8;i++){
      const target=RACE_GATES[i%8];
      w.player.x=target.x;w.player.z=target.z;w.player.speed=0;
      stepRace(w,{});
    }
  }
  assert.equal(w.player.lap,3);assert.equal(w.finished,true);
  const tick=w.tick;stepRace(w,{throttle:1});assert.equal(w.tick,tick);
});
test('derby impacts can disable rivals without unbounded negative health',()=>{
  const w=createRace('derby'),b=w.bots[0];
  w.bots=[b];b.x=w.player.x+.5;b.z=w.player.z;b.health=1;b.cooldown=0;
  stepRace(w,{throttle:1});
  assert.equal(b.health,0);assert.equal(w.player.knockouts,1);
  assert.ok(w.player.health>=0);assert.ok(w.contacts>0);
});
test('derby ram advantage permits the four-knockout objective without symmetric self-destruction',()=>{
  const w=createRace('derby'),b=w.bots[0],p=w.player;
  w.bots=[b];
  for(let i=0;i<4;i++){
    p.cooldown=0;p.x=0;p.z=0;p.vx=0;p.vz=0;p.speed=20;
    b.x=.5;b.z=0;b.vx=0;b.vz=0;b.speed=0;b.health=20;b.cooldown=0;
    stepRace(w,{throttle:1});
  }
  assert.equal(p.knockouts,4);
  assert.ok(p.health>0,'four knocks must be achievable with health remaining');
  assert.equal(w.result,'DERBY CHAMPION');
});
test('car football awards a goal only inside the mouth',()=>{
  const w=createRace('ball');w.bots=[];
  w.ball.x=20;w.ball.z=-59;stepRace(w,{});
  assert.equal(w.score[0],0);assert.ok(w.ball.z>=-58);
  w.ball.x=0;w.ball.z=-59;stepRace(w,{});
  assert.equal(w.score[0],1);assert.equal(w.ball.z,0);
  w.ball.x=0;w.ball.z=59;stepRace(w,{});
  assert.equal(w.score[1],1);
});
test('stunt circuit has elevated ramps, two real gaps, controlled descent and respawn',()=>{
  assert.equal(stuntRoad(0),2);assert.equal(stuntRoad(160),9);
  assert.equal(stuntRoad(220),null);assert.equal(stuntRoad(600),null);
  assert.equal(stuntRoad(TRACK_LENGTH),2);
  const w=createRace('stunt');
  w.player.z=-195;w.player.y=9;w.player.speed=40;
  w.player.vx=0;w.player.vz=-40;w.player.grounded=true;
  for(let i=0;i<38;i++)stepRace(w,{throttle:1});
  assert.ok(w.player.z< -210,'car reaches first broken span');
  assert.ok(w.player.y<=9.1);
  // Force a miss and prove recovery is bounded.
  w.player.x=16;
  stepRace(w,{});
  assert.equal(w.event,'TRACK FALL · RESPAWN -18 HP');
  assert.equal(w.player.x,0);
  assert.ok(w.player.health<100);
  w.player.z=-TRACK_LENGTH+.1;w.player.y=2;w.player.speed=30;
  w.player.vz=-30;w.player.grounded=true;
  stepRace(w,{throttle:1});
  assert.equal(w.player.lap,1);assert.ok(w.player.z>-10);
});
test('RACING-002 scenic tour commits explicit left/right forks and preserves route identity',()=>{
  const w=createRace('tour');w.bots=[];
  assert.deepEqual(w.route,[]);
  const original=tourPalette(w.route);
  assert.notEqual(tourPalette(['left']).name,original.name);
  assert.notEqual(tourPalette(['right']).name,original.name);
  assert.notEqual(tourPalette(['left']).name,tourPalette(['right']).name);
  assert.equal(TOUR_STAGE_LENGTH,1200);
  for(const [stage,lane,choice] of [[1,-3,'left'],[2,3,'right'],[3,-4,'left']]){
    w.distance=stage*TOUR_STAGE_LENGTH-.5;
    w.player.x=lane;w.player.speed=70;
    stepRace(w,{throttle:1});
    assert.equal(w.route[stage-1],choice);
    assert.equal(w.route.length,stage,'one fork is selected per stage');
    assert.equal(w.player.lap,stage);
  }
  assert.deepEqual(w.route,['left','right','left'],'the full fork sequence is retained');
  w.distance=4*TOUR_STAGE_LENGTH-.5;w.player.speed=70;
  stepRace(w,{throttle:1});
  assert.equal(w.finished,true);assert.equal(w.result,'TOURING ROUTE CLEARED');
  assert.equal(w.route.length,3,'the finish is not an extra fork');
});
test('RACING-002 palette always advances for all eight three-fork histories',()=>{
  const choices=['left','right'];
  for(let bits=0;bits<8;bits++){
    const sequence=[0,1,2].map(i=>choices[(bits>>i)&1]);
    const w=createRace('tour');w.bots=[];
    let previous=tourPalette([]).name;
    for(let stage=1;stage<=3;stage++){
      w.distance=stage*TOUR_STAGE_LENGTH-.5;
      w.player.speed=70;
      w.player.x=sequence[stage-1]==='left'?-3:3;
      stepRace(w,{throttle:1});
      const palette=tourPalette(w.route).name;
      assert.notEqual(palette,previous,
        'fork '+stage+' must change biome for route '+sequence.join('/'));
      assert.deepEqual(w.route,sequence.slice(0,stage));
      assert.equal(tourPalette(w.route).name,palette,'palette must be stable');
      previous=palette;
    }
    for(const prefix of [[],sequence.slice(0,1),sequence.slice(0,2)]){
      assert.notEqual(tourPalette([...prefix,'left']).name,
        tourPalette([...prefix,'right']).name,'both fork options stay distinct');
    }
  }
});
test('RACING-002 nitro retains accumulated speed and bleeds off when released',()=>{
  const w=createRace('retro');w.bots=[];w.player.speed=75;
  for(let i=0;i<24;i++)stepRace(w,{throttle:1,boost:true});
  assert.ok(w.player.speed>80,'sustained boost exceeds the ordinary speed cap');
  const boosted=w.player.speed;
  stepRace(w,{throttle:0,boost:false});
  assert.ok(w.player.speed<boosted&&w.player.speed>75,'nitro does not vanish instantaneously');
});
test('RACING-002 coastal sprint has finite winding centreline and a reachable finish',()=>{
  assert.equal(SPRINT_LENGTH,3600);
  assert.equal(sprintCenter(0),0);
  assert.notEqual(sprintCenter(100),sprintCenter(500));
  assert.throws(()=>sprintCenter(Infinity),TypeError);
  const w=createRace('sprint');w.bots=[];
  w.player.z=-SPRINT_LENGTH+.25;
  w.player.x=sprintCenter(SPRINT_LENGTH);
  w.player.speed=35;w.player.vz=-35;
  stepRace(w,{throttle:1});
  assert.equal(w.finished,true);assert.equal(w.result,'COASTAL SPRINT FINISHED');
  assert.equal(w.player.lap,4);
});
test('RACING-002 sprint finish requires a forward on-road crossing, not later re-entry',()=>{
  const center=sprintCenter(SPRINT_LENGTH);
  const off=createRace('sprint');off.bots=[];
  Object.assign(off.player,{
    x:center+20,z:-SPRINT_LENGTH+1,yaw:-.5,speed:30,
    vx:Math.sin(-.5)*30,vz:-Math.cos(-.5)*30
  });
  let crossed=false,enteredLater=false;
  for(let tick=0;tick<90;tick++){
    const startZ=off.player.z;
    stepRace(off,{throttle:1});
    if(startZ>=-SPRINT_LENGTH&&off.player.z<-SPRINT_LENGTH){
      crossed=true;
      assert.ok(!off.finished,'crossing outside the paved width must not win');
    }
    if(crossed&&Math.abs(off.player.x-center)<=12){
      enteredLater=true;
      assert.equal(off.finished,false,'late lateral re-entry beyond finish is not victory');
      break;
    }
  }
  assert.ok(crossed,'reproduction must cross the finish plane');
  assert.ok(enteredLater,'reproduction must actually re-enter the lateral corridor');
  const on=createRace('sprint');on.bots=[];
  Object.assign(on.player,{x:center,z:-SPRINT_LENGTH+.25,speed:35,vz:-35});
  stepRace(on,{throttle:1});
  assert.equal(on.finished,true,'forward crossing inside the width still wins');
  assert.equal(on.result,'COASTAL SPRINT FINISHED');
});
test('RACING-002 swept sprint contacts detect fast passes with separated end positions',()=>{
  const hit=sweepVehicleContact({x:0,z:12},{x:0,z:-12},{x:0,z:0},{x:0,z:0});
  assert.ok(hit&&hit.time>0&&hit.time<1);
  assert.equal(sweepVehicleContact({x:10,z:12},{x:10,z:-12},{x:0,z:0},{x:0,z:0}),null);
  assert.throws(()=>sweepVehicleContact({x:0,z:0},{x:NaN,z:0},{x:0,z:0},{x:0,z:0}),RangeError);
  const w=createRace('sprint'),b=w.bots[0];w.bots=[b];
  w.player.z=-99;w.player.x=0;w.player.vz=-1800;w.player.speed=45;
  b.x=0;b.z=-112;b.vz=0;b.speed=0;b.cooldown=0;
  stepRace(w,{throttle:1});
  assert.ok(w.contacts>0,'one tick must detect an impact even if the cars cross completely');
});
test('RACING-002 rival contact cooldown expires and under-deck cars cannot land upward',()=>{
  const w=createRace('derby'),b=w.bots[0];w.bots=[b];b.cooldown=12;
  for(let i=0;i<12;i++)stepRace(w,{});
  assert.equal(b.cooldown,0,'living rival immunity must expire');
  const stunt=createRace('stunt');
  Object.assign(stunt.player,{z:-241,y:-5,vy:-10,speed:20,grounded:false});
  stepRace(stunt,{});
  assert.ok(stunt.player.y<0,'a car beneath the far platform must not snap to the deck');
  assert.equal(stunt.player.grounded,false);
});

test('low-poly geometry remains finite, non-empty and bounded for each mode',()=>{
  for(const mode of MODES.filter(v=>v!=='retro')){
    const w=createRace(mode),scene=sceneGeometry(mode),cars=dynamicGeometry(w);
    assert.ok(scene.length>0&&scene.length<250000,mode);
    assert.ok(cars.length>0&&cars.length<50000,mode);
    for(const list of [scene,cars]){
      assert.equal(list.length%6,0);
      assert.ok(list.every(Number.isFinite),mode);
    }
    stepRace(w,drive);assert.ok(dynamicGeometry(w).every(Number.isFinite));
  }
});
test('browser entrypoint and CSS expose each mode and core safety controls',async()=>{
  const html=await readFile(new URL('../demos/racing-lab/index.html',import.meta.url),'utf8');
  const app=await readFile(new URL('../demos/racing-lab/app.js',import.meta.url),'utf8');
  for(const mode of MODES)assert.match(html,new RegExp('data-mode="'+mode+'"'));
  for(const control of ['pause','reset','launch','export'])assert.match(html,new RegExp('id="'+control+'"'));
  for(const event of ['visibilitychange','pagehide','blur','webglcontextlost'])assert.ok(app.includes(event));
});

test('homepage gives Racing and FPS distinct links and keeps both visible in narrow navigation',async()=>{
  const home=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const css=await readFile(new URL('../demos/flight-lab/style.css',import.meta.url),'utf8');
  assert.match(home,/<a class="racing-link" href="demos\/racing-lab\/index\.html">/);
  assert.match(home,/<a class="fps-link" href="demos\/fps-lab\/index\.html">/);
  assert.equal((home.match(/class="fps-link"/g)||[]).length,1,'FPS browser selector must match one link');
  assert.match(css,/@media\(max-width:780px\)[^\n]*\.masthead nav a\.racing-link\{display:inline;/,
    'the Racing Lab entry must stay visible in compact navigation');
});

test('retro traffic sweep detects tunnelling, lane clearance, and side approaches',()=>{
  const at={x:0,s:0},past={x:0,s:20},car={x:0,s:10};
  const hit=sweepRetroContact(at,past,car,car);
  assert.ok(hit&&hit.time>.2&&hit.time<.4&&hit.playerBehind);
  assert.equal(sweepRetroContact({x:2.1,s:0},{x:2.1,s:20},car,car),null);
  const sideways=sweepRetroContact({x:5,s:0},{x:0,s:20},car,car);
  assert.ok(sideways&&sideways.time>hit.time,'entering another lane partway through a pass still collides');
  assert.throws(()=>sweepRetroContact(at,{x:NaN,s:20},car,car),RangeError);
  assert.throws(()=>sweepRetroContact(at,past,car,car,0),RangeError);
});
test('retro rear-end collision blocks progress throughout immunity cooldown',()=>{
  const w=createRace('retro'),b=w.bots[0];
  w.bots=[b];b.x=0;b.s=8;b.speed=0;w.player.x=0;w.player.speed=72;
  for(let i=0;i<25;i++){
    stepRace(w,{throttle:1});
    assert.ok(w.distance<=b.s-4+1e-9,'player may not drive through the stationary rival');
    assert.ok(w.distance>=0,'distance is monotonic and never rewinds before start');
  }
  assert.equal(w.contacts,1,'cooldown suppresses duplicate damage, never physical separation');
  assert.equal(w.player.health,91);
  w.player.x=4;w.player.speed=75;
  for(let i=0;i<15;i++)stepRace(w,{throttle:1});
  assert.ok(w.distance>b.s+4,'moving to a clear lane allows a real overtake');
});
test('retro high-speed sweep prevents complete crossing in a single large accepted tick',()=>{
  const w=createRace('retro'),b=w.bots[0];w.bots=[b];
  b.x=0;b.s=10;b.speed=0;w.player.x=0;w.player.speed=1000;
  stepRace(w,{throttle:1},1/30);
  assert.equal(w.contacts,1,'swept traffic encounter must register');
  assert.ok(w.distance<=b.s-4+1e-9,'fast pass must not tunnel through rival or recycle it');
});
test('retro clean lane passes without damage or unnecessary braking',()=>{
  const w=createRace('retro'),b=w.bots[0];w.bots=[b];
  b.x=0;b.s=8;b.speed=0;w.player.x=4;w.player.speed=70;
  for(let i=0;i<20;i++)stepRace(w,{throttle:1});
  assert.ok(w.distance>b.s+4);
  assert.equal(w.contacts,0);
  assert.equal(w.player.health,100);
});
test('retro approaching faster rival remains behind player after contact',()=>{
  const w=createRace('retro'),b=w.bots[0];w.bots=[b];
  w.distance=100;w.player.x=0;w.player.speed=0;
  b.x=0;b.s=95.9;b.speed=90;
  stepRace(w,{},1/30);
  assert.equal(w.contacts,1);
  assert.ok(b.s<=w.distance-4+1e-9,'rear traffic cannot pass through the player');
  assert.ok(w.distance>=100);
});

test('authored Scenic Tour rivals collide in world-space rather than local lane offsets',()=>{
  const track=starterTrack(),w=createRace('tour',track),b=w.bots[0];
  w.bots=[b];w.distance=0;w.player.x=trackCenter(track,0);w.player.speed=70;
  b.x=0;b.s=8;b.speed=0;
  for(let i=0;i<25;i++){
    stepRace(w,{throttle:1});
    assert.ok(w.distance<=b.s-4+1e-9,'curved authored track must preserve physical bumper separation');
  }
  assert.equal(w.contacts,1);
  w.player.x=trackCenter(track,w.distance)+5;w.player.speed=75;
  for(let i=0;i<15;i++)stepRace(w,{throttle:1});
  assert.ok(w.distance>b.s+4,'the same authored track must allow passing in a clear lane');
});

import {TOUR_PROFILES} from '../demos/racing-lab/world.js';
import {runReceipt,replayTourRun} from '../demos/racing-lab/run.js';
// Run-length encoding of all 863 inputs in the owner's v2.9 crash test.
// Receipt SHA-256 ee27b537b2e7b9ea5625b106a71bf39124c70b4d328ab910c08db9b41bb225fe.
const crashInputs=[[3,0,0,false],[35,1,0,false],[223,1,0,true],[11,1,1,true],
  [5,1,0,true],[1,1,1,true],[99,1,0,true],[193,1,0,false],[126,1,0,true],[167,1,0,false]]
  .flatMap(([count,throttle,steer,boost])=>Array.from({length:count},()=>({throttle,steer,boost,handbrake:false,jump:false,flip:false})));
test('owner crash tape preserves Classic; selected profiles replay the actual input history',()=>{
  for(const [difficulty,tick,contacts,health] of [['arcade',863,8,60],['classic',863,12,0],['challenge',713,10,0]]){
    const world=createRace('retro',null,difficulty);
    for(const input of crashInputs)stepRace(world,input);
    assert.deepEqual([world.tick,world.contacts,world.player.health],[tick,contacts,health]);
    assert.equal(world.finished,health===0);
    const receipt=JSON.parse(JSON.stringify(runReceipt(world,crashInputs.slice(0,tick))));
    assert.equal(receipt.schemaVersion,difficulty==='classic'?1:2);
    assert.deepEqual(replayTourRun(receipt),world);
    if(difficulty==='classic')assert.equal(Math.floor(world.distance),648);
    assert.throws(()=>replayTourRun({...receipt,inputs:receipt.inputs.slice(1)}));
  }
});
test('difficulty changes damage only; bumper, cooldown expiry and clear-lane nitro remain physical',()=>{
  for(const [difficulty,profile] of Object.entries(TOUR_PROFILES)){
    for(const mode of ['retro','tour']){
      const track=mode==='tour'?starterTrack():null;
      const w=createRace(mode,track,difficulty),b=w.bots[0];w.bots=[b];b.s=4;b.x=0;b.speed=0;
      w.player.speed=72;
      stepRace(w,{throttle:1,boost:true},1/30);
      assert.equal(w.contacts,1);assert.equal(w.player.health,100-profile.damage);
      for(let i=0;i<profile.cooldown-1;i++){
        stepRace(w,{throttle:1,boost:true});assert.ok(w.distance<=b.s-4+1e-9);
      }
      assert.equal(w.contacts,1);stepRace(w,{throttle:1,boost:true});assert.equal(w.contacts,2);
      assert.ok(w.player.boost<100);const before=w.player.x;
      stepRace(w,{throttle:1,steer:1,boost:true});assert.ok(w.player.x>before);
      const fast=createRace(mode,track,difficulty),bot=fast.bots[0];fast.bots=[bot];
      bot.x=0;bot.s=4.5;bot.speed=0;fast.player.speed=1000;
      stepRace(fast,{throttle:1,boost:true},1/30);assert.ok(fast.distance<=bot.s-4);
      const clean=createRace('retro',null,difficulty);
      while(!clean.finished&&clean.tick<3000)stepRace(clean,{throttle:1,boost:true,steer:Math.max(-1,Math.min(1,(5.25-clean.player.x)*2))});
      assert.deepEqual([clean.tick,clean.contacts,clean.result],[2454,0,'RETRO TOUR COMPLETED']);
    }
  }
});
test('authored touring receipts bind the track and preserve its fork decisions',()=>{
  for(const difficulty of Object.keys(TOUR_PROFILES)){
    const w=createRace('tour',starterTrack(),difficulty),inputs=[];
    for(let i=0;i<1400&&!w.finished;i++){
      const lane=trackCenter(w.track,w.distance,w.route)+4.9;
      const input={throttle:1,steer:Math.max(-1,Math.min(1,(lane-w.player.x)*2)),boost:true};
      inputs.push(input);stepRace(w,input);
    }
    const receipt=JSON.parse(JSON.stringify(runReceipt(w,inputs)));
    assert.equal(receipt.schemaVersion,2);assert.deepEqual(replayTourRun(receipt),w);
    assert.ok(w.route.length>=1);assert.throws(()=>replayTourRun({...receipt,difficulty:'invalid'}));
    assert.throws(()=>replayTourRun({...receipt,firstTick:1}));
  }
  for(const mode of ['circuit','sprint','ball','derby','stunt']){
    assert.deepEqual(createRace(mode),createRace(mode,null,'classic'));
    assert.throws(()=>createRace(mode,null,'arcade'));
  }
  assert.throws(()=>createRace('retro',null,'__proto__'));
});
