// SPDX-License-Identifier: Apache-2.0
// Local diagnostic inside check-drive-browser's pinned, isolated contexts.
import assert from 'node:assert/strict';

export async function compareDriveViews(page,plan,expected){
  const snapshot=()=>page.evaluate(()=>{
    const {ticks,state,inputs,running}=__horizonDrive.snapshot();
    return {ticks,state,inputs,running};
  });
  const before=await snapshot();
  assert.equal(before.running,false);
  assert.equal(await page.evaluate(()=>('__THREE__' in window)),false);
  await page.click('#compare');
  await page.waitForSelector('#enhanced:visible');
  for(const camera of ['overlook','bonnet','chase'])await page.click('[data-camera="'+camera+'"]');
  await page.focus('#split');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.inputValue('#split'),'49');
  assert.deepEqual(await snapshot(),before);
  await page.click('#compare');
  assert.equal(await page.isHidden('#enhanced'),true);

  // A refused target must leave the current native frame and tick available.
  await page.evaluate(()=>{document.querySelector('#enhanced').getContext=()=>null;});
  await page.click('#compare');
  await page.waitForFunction(()=>document.querySelector('#compare-status').textContent.includes('WebGL2'));
  await page.evaluate(()=>{delete document.querySelector('#enhanced').getContext;});
  assert.equal(await page.getAttribute('#compare','aria-pressed'),'false');
  assert.deepEqual(await snapshot(),before);
  await page.click('#compare');
  await page.waitForSelector('#enhanced:visible');
  await page.click('#compare');

  const result=await page.evaluate(async plan=>{
    const {loadThreePresentation}=await import('../../modules/interop/three/index.js');
    const {DriveView}=await import('./drive-view.js');
    const {driveBridge}=await import('./drive-bridge.js');
    const {starterDriveProject}=await import('./drive-project.js');
    const {createDriveWorld}=await import('./drive-world.js');
    const {multiplyMatrices}=await import('../../modules/math/index.js');
    const {createVehicle,VEHICLE_STEP}=await import('../../modules/vehicle3d/index.js');
    const {sealReplayReceipt}=await import('../../modules/replay-audit/index.js');
    const {vehicle,spawn,surface}=plan.model;
    const car=createVehicle(vehicle);
    const flat={barriers:[],sampleSurface:(_x,_z,maxY)=>maxY<surface.height?null:
      {...surface,normal:[0,1,0],surfaceId:'audit-flat'}};
    let state=car.spawn(spawn);
    for(const {gear,...command} of plan.frames){
      if(gear!==null)command.gear=gear;
      state=car.step(state,command,flat,VEHICLE_STEP);
    }
    // Check the independently reconstructed pose against the production v1 digest.
    const bytes=new TextEncoder().encode(JSON.stringify(state,(_,v)=>
      v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v));
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const pose=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    const project=starterDriveProject(),world=createDriveWorld(project.scenery,project.surfaces,'pad');
    const source=document.createElement('canvas'),target=document.createElement('canvas');
    source.style.cssText='position:fixed;left:-1000px;width:480px;height:270px';
    document.body.append(source);
    const view=new DriveView(source,project,world),visual=await loadThreePresentation();
    function pixels(gl){
      const data=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
      gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,data);
      if(gl.getError()!==gl.NO_ERROR)throw Error('GL error during comparison');
      return new Set(new Uint32Array(data.buffer)).size;
    }
    const maxError=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
    try{
      const ready=visual.initialize(target);
      if(ready.state!=='READY')throw Error(ready.reason);
      const submit=driveBridge(visual);
      const gl=source.getContext('webgl'),enhanced=target.getContext('webgl2');
      const frames=[];
      for(const mode of ['chase','bonnet','overlook']){
        view.mode=mode;
        const frame=view.draw(state,frames.length?'pose':'scene');
        if(!submit(frame).rendered)throw Error('WebGL2 submission failed');
        const program=gl.getParameter(gl.CURRENT_PROGRAM);
        const vp=gl.getUniform(program,gl.getUniformLocation(program,'vp'));
        const {projection,view:camera}=visual.inspectCamera();
        frames.push({mode,matrices:frame.poses.length,
          modelError:Math.max(...frame.poses.map(p=>maxError(visual.inspectObject(p.id).matrix,p.matrix))),
          vpError:maxError([...vp],multiplyMatrices(projection,camera)),
          nativeColors:pixels(gl),enhancedColors:pixels(enhanced),calls:visual.stats().gpu.drawCalls});
      }
      const extension=enhanced.getExtension('WEBGL_lose_context');
      if(!extension)throw Error('required context restoration check unavailable');
      const event=name=>new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('missing '+name)),10000);
        target.addEventListener(name,()=>{clearTimeout(timer);resolve();},{once:true});
      });
      const lost=event('webglcontextlost');
      extension.loseContext();
      await lost;
      // Restore in the next task, after Chromium processes preventDefault.
      await new Promise(resolve=>setTimeout(resolve,0));
      if(visual.render().rendered)throw Error('submitted while lost');
      const restored=event('webglcontextrestored');
      extension.restoreContext();
      await restored;
      if(visual.recover().state!=='READY'||!submit(view.draw(state,'pose')).rendered)
        throw Error('failed to recover comparison');
      const colorsAfterRecovery=pixels(enhanced);
      const {traceSha256}=await sealReplayReceipt(plan);
      return {pose,traceSha256,frames,colorsAfterRecovery,stats:visual.stats()};
    }finally{
      visual.dispose();
      view.dispose();
      source.remove();
    }
  },plan);
  assert.equal(result.pose,expected.hash);
  assert.equal(result.traceSha256,expected.trace);
  for(const frame of result.frames){
    assert.equal(frame.matrices,17);
    assert.equal(frame.modelError,0);
    assert.equal(frame.vpError,0);
    assert.ok(frame.nativeColors>8&&frame.enhancedColors>8&&frame.calls>0,JSON.stringify(frame));
  }
  assert.equal(result.stats.recoveries,1);
  assert.equal(result.stats.frames,4);
  assert.ok(result.colorsAfterRecovery>8);
  assert.deepEqual(await snapshot(),before);
  return result;
}

// Remove only the three optional executables from this disposable offline
// profile. Reload into a fresh JS realm and verify every accepted replay tick.
export async function replayWithoutAdapter(page,base,plan,expected){
  const paths=['modules/interop/three/index.js','vendor/three/build/three.module.js','vendor/three/build/three.core.js'];
  await page.evaluate(async ({base,paths})=>{
    const names=await caches.keys();
    if(names.length!==1||!names[0].startsWith('qsol-vanillajs:'+base+':'))throw Error('unexpected cache scope');
    const cache=await caches.open(names[0]);
    for(const path of paths){
      if(!await cache.delete(base+path)||await caches.match(base+path))throw Error('failed to remove '+path);
    }
  },{base,paths});
  const response=await page.goto(base+'demos/horizon-lab/drive.html');
  assert.ok(response.fromServiceWorker());
  await page.waitForSelector('html[data-lab-ready="horizon-drive"]');
  const after=await page.evaluate(async plan=>{
    const {sealReplayReceipt}=await import('../../modules/replay-audit/index.js');
    const r=await sealReplayReceipt(plan);
    return {ticks:r.ticks,trace:r.traceSha256,hash:r.finalSha256,loaded:'__THREE__' in window,
      native:__horizonDrive.snapshot().view.frames>0};
  },plan);
  assert.deepEqual(after,{ticks:120,trace:expected.trace,hash:expected.hash,loaded:false,native:true});
  return {removed:paths,...after};
}
