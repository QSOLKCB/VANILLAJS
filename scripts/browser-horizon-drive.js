// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {parseDriveProject} from '../demos/horizon-lab/drive-project.js';
import {parseVehicle} from '../modules/vehicle3d/index.js';
const ready=page=>page.waitForFunction(()=>document.documentElement.dataset.labReady==='horizon-drive');
const snapshot=page=>page.evaluate(()=>__horizonDrive.snapshot());
const speed=s=>Math.hypot(...s.state.velocity);
async function ticks(page,count){const before=(await snapshot(page)).ticks;await page.waitForFunction(n=>__horizonDrive.snapshot().ticks>=n,before+count);}
async function pixels(page){return page.evaluate(()=>{dispatchEvent(new Event('resize'));const c=document.querySelector('#scene'),gl=c.getContext('webgl'),bytes=new Uint8Array(c.width*c.height*4);gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);let hash=2166136261,lit=0;const colors=new Set();for(let i=0;i<bytes.length;i+=4){hash=Math.imul(hash^bytes[i],16777619);hash=Math.imul(hash^bytes[i+1],16777619);if(bytes[i]+bytes[i+1]+bytes[i+2]>100)lit++;if(i%64===0)colors.add((bytes[i]>>4)*256+(bytes[i+1]>>4)*16+(bytes[i+2]>>4));}return {hash:hash>>>0,lit,colors:colors.size,error:gl.getError()};});}
// CDP command completion is not a DOM event barrier. Sample inside the
// first cancellation, after the app listener, before any later release.
export async function checkDriveTouchCancel(page,client){
  const held=(await snapshot(page)).inputs;
  assert.equal(held.pointers,2);
  assert.deepEqual(held.input,{throttle:1,brake:0,steer:-1,reverse:0});
  const observation=await page.evaluateHandle(()=>{
    const result={};
    window.addEventListener('touchcancel',event=>{
      const {running,inputs}=__horizonDrive.snapshot();
      result.sample={trusted:event.isTrusted,running,pointers:inputs.pointers,input:inputs.input};
    },{once:true});
    return result;
  });
  try{
    await client.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    const delivered=await page.waitForFunction(result=>!!result.sample,observation,{timeout:5000});
    await delivered.dispose();
    const {sample}=await observation.jsonValue();
    const neutral={throttle:0,brake:0,steer:0,reverse:0};
    assert.deepEqual(sample,{trusted:true,running:true,pointers:0,input:neutral});
    assert.deepEqual((await snapshot(page)).inputs.input,neutral);
    return sample;
  }finally{await observation.dispose();}
}
export async function checkHorizonDrive(browser,base){
  const context=await browser.newContext({viewport:{width:1440,height:1100},hasTouch:true}),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(20000);await mkdir('browser-artifacts',{recursive:true});
  const evidence={scope:'Packaged native headless Chromium; simulation assertions independent of pixels. No physical GPU/controller/mobile claim.'};
  try{
    await page.goto(base+'demos/horizon-lab/index.html');await page.getByRole('link',{name:'Vehicle Dynamics',exact:true}).click();await ready(page);
    let s=await snapshot(page);assert.equal(s.running,false);assert.equal(s.state.wheels.filter(w=>w.grounded).length,4);assert.ok(s.view.graphics.vertices>15000);assert.equal(s.view.graphics.profile,'high');
    const initial=await pixels(page),uploads=s.view.graphics.uploads;assert.ok(initial.lit>10000&&initial.colors>15);assert.equal(initial.error,0);evidence.initialGraphics=s.view.graphics;evidence.support=s.view.world;
    await page.screenshot({path:'browser-artifacts/horizon-drive-desktop.png',fullPage:true});await page.locator('#scene').screenshot({path:'browser-artifacts/horizon-drive-pad.png'});
    await page.locator('#drive').click();await page.keyboard.down('KeyS');await ticks(page,290);
    const reversed=await snapshot(page);await page.keyboard.up('KeyS');
    assert.equal(reversed.state.gear,-1,'workshop uses native reverse ratio');
    assert.ok(reversed.state.position[2]>s.state.position[2]+1,'true reverse displacement');
    await page.keyboard.press('Escape');await page.locator('#restart').click();
    assert.equal((await snapshot(page)).state.gear,1);
    evidence.reverse={gear:reversed.state.gear,position:reversed.state.position};
    await page.locator('#drive').click();await page.keyboard.down('KeyW');await ticks(page,240);const accelerating=await snapshot(page);assert.ok(speed(accelerating)>5,'forward velocity after 240 physical ticks');assert.ok(accelerating.state.position[2]<s.state.position[2]-4,'forward world displacement after 240 physical ticks');assert.ok(accelerating.state.rpm>1000);
    await page.keyboard.down('KeyD');await ticks(page,55);await page.keyboard.up('KeyD');await page.keyboard.up('KeyW');const turning=await snapshot(page);assert.ok(turning.state.position[0]>.05,'actual world-space displacement to the right');assert.ok(turning.state.orientation[1]<-.02,'car heading changes');assert.ok(turning.state.wheels.some(w=>w.slip>0));assert.equal(turning.view.graphics.uploads,uploads,'motion transforms retained meshes');
    const motionPixels=await pixels(page);assert.notEqual(motionPixels.hash,initial.hash);assert.equal(motionPixels.error,0);evidence.driven={position:turning.state.position,velocity:turning.state.velocity,orientation:turning.state.orientation,graphics:turning.view.graphics};
    await page.keyboard.down('Space');await page.waitForFunction(()=>Math.hypot(...__horizonDrive.snapshot().state.velocity)<.6);await page.keyboard.up('Space');assert.ok(speed(await snapshot(page))<speed(turning)*.2,'braking reduces actual velocity');await page.keyboard.press('Escape');
    const paused=await snapshot(page);await page.waitForTimeout(180);assert.equal((await snapshot(page)).ticks,paused.ticks);assert.equal((await snapshot(page)).view.frames,paused.view.frames,'paused scene does not continuously render');
    // Focus cancellation and repeat interlock require a fresh release/press.
    await page.locator('#restart').click();await page.locator('#drive').click();await page.keyboard.down('KeyW');await ticks(page,25);await page.evaluate(()=>dispatchEvent(new Event('blur')));assert.equal((await snapshot(page)).running,false);assert.equal((await snapshot(page)).inputs.input.throttle,0);await page.locator('#drive').click();await page.keyboard.down('KeyW');assert.equal((await snapshot(page)).inputs.input.throttle,0);await page.keyboard.up('KeyW');await page.keyboard.down('KeyW');await ticks(page,20);assert.equal((await snapshot(page)).inputs.input.throttle,1);await page.keyboard.up('KeyW');await page.keyboard.press('Escape');
    // A real torque edit changes both accepted data and observed acceleration.
    await page.locator('#torque-scale').fill('0.5');await page.locator('#apply').click();assert.match(await page.locator('#status').textContent(),/Tuning accepted/);assert.equal(JSON.parse((await snapshot(page)).project).vehicle.engine.torqueCurve[2][1],150);assert.equal((await snapshot(page)).view.graphics.uploads,uploads,'physics tuning does not rebuild static geometry');
    await page.locator('#drive').click();await page.keyboard.down('KeyW');await ticks(page,240);const reduced=await snapshot(page);await page.keyboard.up('KeyW');await page.keyboard.press('Escape');assert.ok(speed(reduced)<speed(accelerating)*.8,'halved torque has a measured gameplay effect');evidence.accelerationComparison={original:speed(accelerating),halfTorque:speed(reduced),units:'m/s after at least 240 actual 120Hz ticks'};
    const accepted=(await snapshot(page)).project,beforeReject=(await snapshot(page)).state;await page.getByText('Inspect or edit study JSON',{exact:true}).click();const invalid=JSON.parse(accepted);invalid.run='globalThis.horizonCompromised=true';await page.locator('#recipe-json').fill(JSON.stringify(invalid));await page.locator('#apply-json').click();assert.match(await page.locator('#status').textContent(),/Not applied/);assert.equal((await snapshot(page)).project,accepted);assert.deepEqual((await snapshot(page)).state,beforeReject);assert.equal(await page.evaluate(()=>globalThis.horizonCompromised),undefined);
    const download=page.waitForEvent('download');await page.locator('#export').click();const raw=await readFile(await (await download).path());assert.deepEqual(parseDriveProject(raw.toString()),JSON.parse(accepted));
    const vehicleDownload=page.waitForEvent('download');await page.locator('#export-vehicle').click();const vehicleRaw=await readFile(await (await vehicleDownload).path());assert.deepEqual(parseVehicle(vehicleRaw.toString()),JSON.parse(accepted).vehicle);
    await page.locator('#import').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"format":"unsupported"}')});await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Not applied'));assert.equal((await snapshot(page)).project,accepted);
    await page.locator('#defaults').click();await page.locator('#import').setInputFiles({name:'accepted.json',mimeType:'application/json',buffer:raw});await page.waitForFunction(()=>document.querySelector('#status').textContent==='Validated driving study imported.');assert.equal((await snapshot(page)).project,accepted);
    await page.locator('#undo').click();assert.notEqual((await snapshot(page)).project,accepted);await page.locator('#redo').click();assert.equal((await snapshot(page)).project,accepted);
    await page.evaluate(()=>{const original=File.prototype.text;File.prototype.text=function(){File.prototype.text=original;return new Promise(resolve=>{globalThis.finishDriveImport=()=>original.call(this).then(resolve);});};});await page.locator('#import').setInputFiles({name:'late.json',mimeType:'application/json',buffer:raw});await page.locator('#defaults').click();const newer=(await snapshot(page)).project;await page.evaluate(()=>finishDriveImport());await page.waitForTimeout(50);assert.equal((await snapshot(page)).project,newer,'late import cannot replace a newer accepted study');
    // Real ramp traversal: leave all four contacts, then reacquire the landing pad.
    await page.locator('#course').selectOption('ramp');await page.locator('#apply').click();await page.locator('#drive').click();await page.keyboard.down('KeyW');await page.waitForFunction(()=>{const s=__horizonDrive.snapshot().state;return s.position[2]<-56&&s.wheels.every(w=>!w.grounded);});const airborne=await snapshot(page);assert.ok(airborne.state.position[1]>10);await page.locator('#scene').screenshot({path:'browser-artifacts/horizon-drive-ramp.png'});await page.waitForFunction(()=>{const s=__horizonDrive.snapshot().state;return s.position[2]<-65&&s.wheels.every(w=>w.grounded);});const landed=await snapshot(page);await page.keyboard.up('KeyW');await page.keyboard.press('Escape');assert.equal(landed.state.needsRecovery,false);evidence.jump={airborne:airborne.state.position,landed:landed.state.position};
    await page.locator('#recover').click();assert.ok((await snapshot(page)).state.position[2]>-10);assert.equal((await snapshot(page)).running,false);
    await page.locator('#course').selectOption('coast');await page.locator('#apply').click();assert.equal(JSON.parse((await snapshot(page)).project).course,'coast');await page.locator('#drive').click();await page.keyboard.down('KeyW');await ticks(page,100);await page.keyboard.up('KeyW');await page.keyboard.press('Escape');assert.ok((await snapshot(page)).state.wheels.some(w=>w.surfaceId?.startsWith('asphalt:')));await page.locator('#scene').screenshot({path:'browser-artifacts/horizon-drive-coast.png'});
    await page.locator('#quality').selectOption('low');assert.equal((await snapshot(page)).view.graphics.profile,'low');assert.ok((await snapshot(page)).view.graphics.vertices<=180000);evidence.lowGraphics=(await snapshot(page)).view.graphics;
    const retained=(await snapshot(page)).project,stateBeforeLoss=(await snapshot(page)).state;await page.locator('#scene').evaluate(canvas=>{globalThis.driveLoss=canvas.getContext('webgl').getExtension('WEBGL_lose_context');if(!driveLoss)throw Error('Native context loss required');driveLoss.loseContext();});await page.waitForFunction(()=>__horizonDrive.snapshot().lost);assert.equal(await page.locator('#graphics-error').isVisible(),true);await page.waitForTimeout(100);await page.evaluate(()=>driveLoss.restoreContext());await page.waitForFunction(()=>!__horizonDrive.snapshot().lost&&__horizonDrive.snapshot().view?.graphics.frames>0);assert.equal((await snapshot(page)).project,retained);assert.deepEqual((await snapshot(page)).state,stateBeforeLoss);assert.equal((await snapshot(page)).running,false);assert.equal((await pixels(page)).error,0);
    await page.locator('#defaults').click();await page.setViewportSize({width:320,height:900});await page.emulateMedia({reducedMotion:'reduce'});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.locator('#drive').tap();await page.locator('[data-drive="throttle"]').scrollIntoViewIfNeeded();
    const throttle=await page.locator('[data-drive="throttle"]').boundingBox();
    const left=await page.locator('[data-drive="left"]').boundingBox();
    const client=await context.newCDPSession(page);
    try{
      await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
        {x:throttle.x+throttle.width/2,y:throttle.y+throttle.height/2,id:1},
        {x:left.x+left.width/2,y:left.y+left.height/2,id:2}
      ]});
      await ticks(page,30);
      evidence.touchCancel=await checkDriveTouchCancel(page,client);
    }finally{await client.detach();}
    await page.locator('[data-drive="throttle"]').focus();await page.keyboard.down('Space');await ticks(page,20);assert.equal((await snapshot(page)).inputs.input.throttle,1);await page.keyboard.up('Space');assert.equal((await snapshot(page)).inputs.input.throttle,0);await page.keyboard.press('Escape');await page.screenshot({path:'browser-artifacts/horizon-drive-mobile.png',fullPage:true});
    await page.waitForFunction(async scope=>(await navigator.serviceWorker.getRegistrations()).some(r=>r.scope===scope&&r.active?.state==='activated'),base,{timeout:45000});await context.setOffline(true);const offline=await context.newPage(),response=await offline.goto(base+'demos/horizon-lab/drive.html');assert.equal(response.fromServiceWorker(),true);await ready(offline);await offline.locator('#drive').click();await offline.keyboard.down('KeyW');await ticks(offline,70);await offline.keyboard.up('KeyW');await offline.keyboard.press('Escape');assert.ok(speed(await snapshot(offline))>1);const offlineExport=offline.waitForEvent('download');await offline.locator('#export-vehicle').click();assert.ok((await readFile(await (await offlineExport).path())).length>500);evidence.offline={fromServiceWorker:response.fromServiceWorker(),position:(await snapshot(offline)).state.position};assert.deepEqual(errors,[]);
    await writeFile('browser-artifacts/horizon-drive-diagnostics.json',JSON.stringify(evidence,null,2)+'\n');
  }finally{await context.close();}
  const fallback=await browser.newContext(),p=await fallback.newPage();
  try{await p.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl'?null:original.call(this,type,...args);};});await p.goto(base+'demos/horizon-lab/drive.html');await ready(p);assert.equal(await p.locator('#graphics-error').isVisible(),true);assert.equal(await p.locator('#drive').isDisabled(),true);await p.locator('#name').fill('Data remains editable');await p.locator('#apply').click();assert.equal(JSON.parse((await snapshot(p)).project).name,'Data remains editable');const download=p.waitForEvent('download');await p.locator('#export-vehicle').click();await download;}
  finally{await fallback.close();}
  console.log('HORIZON driving: actual throttle/steer/brake, torque comparison, four-wheel ramp jump/landing, coast contact, strict sidecar/vehicle exports and rollback, retained meshes, pause/fresh-input, 320px native touch cancellation, context restoration, graphics fallback and prefixed offline driving PASS');
}
