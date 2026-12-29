// SPDX-License-Identifier: Apache-2.0
// VJS-R001 through R003. Local, fresh Chromium observations, no CI admission or replay
// of historical lab suites. Run against a verified build with existing tooling.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {assertQualifiedBun} from './js-runtime.mjs';
import {loadPinnedTooling,assertLiveBrowserEnvironment} from './flight-browser-preflight.mjs';
import {browserChildEnvironment} from './ci-targeted-browser.mjs';
import {checkDriveTouchCancel} from './browser-horizon-drive.js';
import {recordDrive,DRIVE_BUILD,flatDrive,difference} from './independent-drive.mjs';
import {sealReplayReceipt} from '../modules/replay-audit/index.js';
import {starterRaceProject} from '../demos/horizon-lab/race-project.js';
import {exportHorizonRaceFiles} from '../demos/horizon-lab/race-export.js';
import {starterProject} from '../demos/game-maker-lab/starter.js';
import {exportGameMakerFiles} from '../demos/game-maker-lab/export.js';

assertQualifiedBun();
assert.equal(process.env.CI,undefined,'local diagnostic only');
const temp=process.env.RUNNER_TEMP,root=join(temp,'flight-browser');
const environment=assertLiveBrowserEnvironment(await Bun.file(join(temp,'flight-browser-environment.json')).json());
execFileSync('uv',['run','--no-project','python','scripts/browser-tooling.py','--root',root,'--verify']);
const {chromium}=loadPinnedTooling({runnerTemp:temp,browsersPath:process.env.PLAYWRIGHT_BROWSERS_PATH});
execFileSync('git',['diff','--exit-code',DRIVE_BUILD,'--','modules','api','demos/horizon-lab',
  'demos/editor','demos/game-maker-lab']);
const folder=process.argv[2]??'dist';
const manifest=await readFile('dist/manifest.json'),files=new Map([['manifest.json',manifest]]);
assert.deepEqual(await readFile(join(folder,'manifest.json')),manifest);
const sha=data=>createHash('sha256').update(data).digest('hex');
for(const row of JSON.parse(manifest).files){
  assert.match(row.path,/^[a-zA-Z0-9._/-]+$/);
  assert.ok(!row.path.includes('..'));
  const data=await readFile(join(folder,row.path));
  assert.equal(sha(data),row.sha256);
  files.set(row.path,data);
}
const drive='demos/horizon-lab/drive.html';
const projects={package:files,race:await exportHorizonRaceFiles(starterRaceProject()),
  maker:await exportGameMakerFiles(starterProject())};
const plan=recordDrive(),bunReceipt=await sealReplayReceipt(plan);
const missing=[],errors=[],sessions=[],probes=[];
let crossRuntime=null;
const server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){
  const path=new URL(req.url).pathname;
  const [,project,name]=path.match(/^\/projects\/(source|package|race|maker)\/(.+)$/)??[];
  let data=projects[project]?.get(name);
  if(project==='source'){
    // Source development has no manifest. Return an empty response for its
    // optional registration probe. Never expose the rest of the working tree.
    if(name==='manifest.json')return new Response(null,{status:204});
    if(files.has(name) || name==='scripts/independent-drive.mjs')data=await readFile(name);
  }
  if(!data){missing.push(path);return new Response('missing',{status:404});}
  const mime={js:'text/javascript',mjs:'text/javascript',css:'text/css',html:'text/html',
    json:'application/json',svg:'image/svg+xml',png:'image/png'}[name.split('.').at(-1)];
  return new Response(data,{headers:{'Content-Type':mime??'application/octet-stream'}});
}});
let browser;
try{
  browser=await chromium.launch({headless:true,env:browserChildEnvironment(process.env),
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  assert.equal(browser.version(),environment.chromium);
  for(const project of ['source','package','race','maker']){
    console.error('Checking '+project);
    const context=await browser.newContext({viewport:{width:960,height:720},hasTouch:true});
    const base='http://127.0.0.1:'+server.port+'/projects/'+project+'/';
    const page=await context.newPage();
    page.setDefaultTimeout(30000);
    const lab=project==='source'||project==='package';
    context.on('request',r=>{if(!r.url().startsWith(base))errors.push(r.url());});
    page.on('pageerror',e=>errors.push(e.message));
    let offline=false;
    const failed=[],messages=[];
    page.on('requestfailed',r=>failed.push([offline,r.url(),r.failure()?.errorText]));
    page.on('console',m=>{if(m.type()==='error')messages.push([offline,m.location().url,m.text()]);});
    if(project==='source')await page.addInitScript(()=>{
      for(const key of ['localStorage','sessionStorage'])
        Object.defineProperty(window,key,{get(){throw new DOMException('denied','SecurityError');}});
    });
    const ready=project==='maker'?'html[data-game-ready="game-maker"]':
      lab?'html[data-lab-ready="horizon-drive"]':'html[data-lab-ready="horizon-race"]';
    await page.goto(base+(lab?drive:'index.html'));
    await page.waitForSelector(ready);
    if(project!=='source'){
      const registration=await page.evaluateHandle(()=>Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_,reject)=>setTimeout(()=>reject(Error('worker not ready')),60000))
      ]));
      await page.waitForFunction(reg=>reg.active?.state==='activated',registration);
      assert.equal(await registration.evaluate(reg=>reg.scope),base);
      await registration.dispose();
      // The worker deliberately never claims a page that installed it.
      const controlled=await page.goto(base+(lab?drive:'index.html'));
      assert.ok(controlled.fromServiceWorker());
      await page.waitForSelector(ready);
      assert.ok(await page.evaluate(()=>!!navigator.serviceWorker.controller));
      offline=true;
      await context.setOffline(true);
      const response=await page.reload();
      assert.ok(response.fromServiceWorker());
      await page.waitForSelector(ready);
    }
    if(lab){
      await page.click('#drive');
      await page.keyboard.down('a');
      await page.keyboard.down('ArrowLeft');
      await page.keyboard.up('a');
      await page.waitForFunction(()=>__horizonDrive.snapshot().ticks>0 && __horizonDrive.snapshot().inputs.input.steer===-1);
      assert.equal(await page.evaluate(()=>{
        document.querySelector('#scene').blur();
        return __horizonDrive.snapshot().inputs.input.steer;
      }),0);
      await page.keyboard.up('ArrowLeft');
      const math=await page.evaluate(async()=>{
        const {mix,normalize,perspective,normalMatrix3}=await import('../../modules/math/index.js');
        const {inverseSceneMatrix}=await import('../../modules/scene-graph/index.js');
        const {litNormalMatrix}=await import('../../modules/render-lit/index.js');
        const {cameraMatrix,cameraRay}=await import('../editor/viewport.js');
        const camera={yaw:33,pitch:21,target:[2,-4,8],distance:16};
        const vp=cameraMatrix(camera,1280,720);
        let pixelError=0;
        for(const x of [0,640,1280])for(const y of [0,360,720]){
          const {origin,dir}=cameraRay(camera,x,y,1280,720);
          const p=origin.map((n,i)=>n+dir[i]*20);
          const row=i=>vp[i]*p[0]+vp[i+4]*p[1]+vp[i+8]*p[2]+vp[i+12];
          pixelError=Math.max(pixelError,Math.abs(640*(1+row(0)/row(3))-x),Math.abs(360*(1-row(1)/row(3))-y));
        }
        const bad=[100,100,100.001,0,102,102,102,0,103,103,102.999,0,0,0,0,1];
        const rejects=[normalMatrix3,inverseSceneMatrix,litNormalMatrix].map(fn=>{
          try{fn(bad);return false;}catch(error){return error instanceof RangeError;}
        });
        const max=Number.MAX_VALUE;
        return {pixelError,rejects,midpoint:mix([max],[-max],.5)[0],
          unit:Math.hypot(...normalize([max,-max,0])),depth:perspective(1,1,1,max)[14]};
      });
      assert.ok(math.pixelError<.01 && Math.abs(math.unit-1)<1e-14);
      assert.deepEqual(math.rejects,[true,true,true]);
      assert.equal(math.midpoint,0);
      assert.equal(math.depth,-2);
      const physics=await page.evaluate(async()=>{
        const {moveAndSlideMovingAABB}=await import('../../modules/collision/index.js');
        const {StaticAABBIndex}=await import('../../modules/geometry/index.js');
        const {createBody,integrateBody}=await import('../../modules/flight/index.js');
        const {createTrajectoryWorld,launchTrajectory,stepTrajectory}=await import('../../modules/trajectory/index.js');
        const tile={min:[0,-1,-2],max:[5,0,2]},p=[-1,.5,0];
        const ship=createBody({position:p,halfSize:.5,velocity:[40,0,0]});
        integrateBody(ship,{},.05,[tile]);
        const prior=JSON.stringify(ship);
        let rejected=false;
        try{integrateBody(ship,{force:[1,0,0]},.01,[{min:p,max:p}]);}catch(e){rejected=e instanceof RangeError;}
        const platform={id:'tile',box:tile,displacement:[0,1,0]};
        const lift=moveAndSlideMovingAABB([1,1,0],[0,0,0],1,[.5,.5,.5],[platform]);
        const cast=new StaticAABBIndex([platform]).castSegment(p,[2,0,0],{halfSize:.5});
        const actor=(id,x,z)=>({id,position:[x,0,z],velocity:[0,0,0],halfExtents:[.5,.5,.5]});
        const world=createTrajectoryWorld({actors:[actor('a',0,0),actor('b',1e-7,-100)],walls:[]});
        const {state}=launchTrajectory(world,{ownerId:'a',targetId:'b',position:[0,0,0],
          direction:[0,0,-1],speed:120,turnRate:0,ttlTicks:100,halfSize:0});
        const result=stepTrajectory(world,state,100);
        return {seam:ship.position,atomic:rejected&&JSON.stringify(ship)===prior,
          platform:[lift.contacts[0].time,lift.velocity[1],lift.truncated],cast:cast.time,
          trajectory:[result.status,result.position[0],result.event.tick,result.event.fraction]};
      });
      assert.deepEqual(physics,{seam:[1,.5,0],atomic:true,platform:[.5,1,false],
        cast:.25,trajectory:['hit',0,100,.5]});
      const throttle=page.locator('[data-drive="throttle"]');
      await throttle.scrollIntoViewIfNeeded();
      const points=[];
      for(const control of ['throttle','left']){
        const {x,y,width,height}=await page.locator('[data-drive="'+control+'"]').boundingBox();
        points.push({x:x+width/2,y:y+height/2,id:points.length+1});
      }
      const touch=await context.newCDPSession(page);
      const startGesture=async()=>{
        await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
        await page.waitForFunction(()=>__horizonDrive.snapshot().inputs.pointers===2);
      };
      let touchCancel;
      try{
        await startGesture();
        touchCancel=await checkDriveTouchCancel(page,touch);
        if(project==='source'){
          // Inject throttle only during cancellation. A check that waits for
          // eventual neutrality would miss this invalid first sample.
          await startGesture();
          await page.evaluate(()=>window.addEventListener('touchcancel',()=>{
            const canvas=document.querySelector('#scene');
            const key=type=>canvas.dispatchEvent(new KeyboardEvent(type,{bubbles:true,code:'KeyW'}));
            key('keydown');
            setTimeout(()=>key('keyup'),0);
          },{once:true}));
          await assert.rejects(()=>checkDriveTouchCancel(page,touch),
            error=>error instanceof assert.AssertionError && error.actual?.input?.throttle===1);
          await page.waitForFunction(()=>__horizonDrive.snapshot().inputs.input.throttle===0);
        }
        // A separate gesture tests the fallback with no pointer releases.
        await startGesture();
        await page.evaluate(()=>window.dispatchEvent(new Event('touchcancel')));
        assert.equal(await page.evaluate(()=>__horizonDrive.snapshot().inputs.pointers),0);
        assert.deepEqual(await page.evaluate(()=>__horizonDrive.snapshot().inputs.input),touchCancel.input);
        await touch.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
      }finally{await touch.detach();}
      await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
      assert.equal(await page.evaluate(()=>__horizonDrive.snapshot().running),false);
      // A real capture click, then an interrupted primary press on an isolated
      // canvas. The driving lab has no pointer-lock dependency.
      const look=await page.evaluateHandle(async()=>{
        const {attachMouseLook}=await import('../../modules/input/index.js');
        const canvas=document.createElement('canvas');
        canvas.id='capture-test';
        document.body.append(canvas);
        return attachMouseLook(canvas);
      });
      await page.click('#capture-test');
      await page.waitForFunction(adapter=>adapter.locked,look);
      assert.equal(await look.evaluate(adapter=>adapter.consume().pressed),false);
      await page.mouse.down();
      assert.equal(await look.evaluate(adapter=>adapter.consume().primary),true);
      await page.dispatchEvent('#capture-test','pointercancel',{pointerType:'mouse',pointerId:1});
      assert.equal(await look.evaluate(adapter=>adapter.consume().primary),false);
      await page.mouse.up();
      await look.evaluate(adapter=>adapter.dispose());
      await look.dispose();
      await page.waitForFunction(()=>!document.pointerLockElement);
      const observation=await page.evaluate(async ({plan,project,hashes})=>{
        const before=Object.keys(window);
        const api=await import('../../modules/replay-audit/index.js');
        const {FixedClock}=await import('../../modules/time/index.js');
        const {FlightGamepad}=await import('../../modules/input/index.js');
        const c=new FixedClock({step:.1,maxFrame:1,maxSteps:1});
        const capped=c.advance(.3,()=>{});
        const extra=c.advance(0,()=>{}).steps;
        const pad={id:'test',index:1,mapping:'standard',axes:[NaN],buttons:[]};
        const controller=new FlightGamepad();
        controller.sample([pad]);pad.axes[0]=1;
        const steering=controller.sample([pad]).thrust[0];
        const r=await api.sealReplayReceipt(plan);
        const check=await api.verifyReplayReceipt(r,{expectedBuild:plan.build});
        const match=project==='source'?
          (await (await import('../../scripts/independent-drive.mjs')).inspectDrive(r,plan,'irregular')).match:
          (await api.auditReplayPresentation(plan)).finalSha256===r.finalSha256;
        const first=r.trace.findIndex((row,i)=>row.stateSha256!==hashes[i]);
        return {capped,extra,steering,match:check.match && match,ticks:r.ticks,
          firstDifferentTick:first<0?null:first+1,trace:r.traceSha256,
          hash:r.finalSha256,added:Object.keys(window).filter(k=>!before.includes(k))};
      },{plan,project,hashes:bunReceipt.trace.map(row=>row.stateSha256)});
      if(project==='source' && observation.firstDifferentTick){
        const tick=observation.firstDifferentTick;
        const actual=await page.evaluate(async ({plan,tick})=>{
          const {flatDrive}=await import('../../scripts/independent-drive.mjs');
          const car=flatDrive(plan.model);
          for(const frame of plan.frames.slice(0,tick))car.step(frame);
          return car.state;
        },{plan,tick});
        const car=flatDrive(plan.model);
        for(const frame of plan.frames.slice(0,tick))car.step(frame);
        crossRuntime=difference(car.state,actual,tick,'state');
        assert.ok(crossRuntime,'state difference must explain the differing digest');
      }
      assert.deepEqual(observation.capped,{steps:1,alpha:0,dropped:.2});
      assert.equal(observation.extra,0);
      assert.equal(observation.steering,0);
      assert.ok(observation.match);
      assert.equal(observation.ticks,120);
      assert.deepEqual(observation.added,[]);
      sessions.push({project,math,physics,touchCancel,...observation});
    }else{
      await page.click(project==='maker'?'#play':'#race-start');
      await page.waitForFunction(maker=>maker?Number(document.querySelector('#ticks').textContent.split(' ')[1])>0:
        __horizonRace.snapshot().ticks>0,project==='maker');
      await page.click(project==='maker'?'#pause':'#race-pause');
      sessions.push({project,offline:true});
    }
    // The immutable registrar probes the uncached manifest even when offline.
    // Account for the precise request and its console diagnostic per origin.
    if(offline){
      const url=base+'manifest.json';
      assert.deepEqual(failed,[[true,url,'net::ERR_INTERNET_DISCONNECTED']]);
      assert.deepEqual(messages,[[true,url,'Failed to load resource: net::ERR_INTERNET_DISCONNECTED']]);
      probes.push({project,failed,messages});
    }else{
      assert.deepEqual(failed,[]);
      assert.deepEqual(messages,[]);
    }
    await context.close();
  }
  assert.deepEqual(missing,[]);
  assert.deepEqual(errors,[]);
  assert.equal(sessions[0].hash,sessions[1].hash);
  assert.equal(sessions[0].trace,sessions[1].trace);
  console.log(JSON.stringify({status:'EXECUTED',modelBuild:DRIVE_BUILD,historicalCycles:0,environment,
    manifestSha256:sha(manifest),sessions,crossRuntime,probes},null,2));
}finally{
  if(errors.length || missing.length)console.error({errors,missing});
  await browser?.close();
  server.stop(true);
}
