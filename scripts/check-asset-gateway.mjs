// SPDX-License-Identifier: Apache-2.0
// Targeted local checks inside check-drive-browser's isolated pinned Chromium context.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {importCreatorModel} from '../modules/creator-interop/glb.js';

export async function checkAssetGateway(page,base,offline){
  const response=await page.goto(base+'demos/creator-interop-lab/index.html');
  if(offline)assert.ok(response.fromServiceWorker());
  const text=selector=>page.textContent(selector);
  const state=async()=>JSON.parse(await text('#receipt'));
  const initial=await state();
  const metadata={origin:'original',license:'Apache-2.0',sourceRef:'QSOL scripts/asset-blender.py'};
  const file=async name=>({name,mimeType:name.endsWith('glb')?'model/gltf-binary':'model/gltf+json',
    buffer:await readFile('tests/fixtures/asset-gateway/'+name)});
  async function prepare(input){
    await page.setInputFiles('#model-file',input);
    await page.selectOption('#model-origin',metadata.origin);
    await page.selectOption('#model-license',metadata.license);
    await page.fill('#model-source',metadata.sourceRef);
  }
  async function submit(input,expected){
    await prepare(input);
    await page.click('#model-form button');
    await page.waitForFunction(value=>document.querySelector('#model-status').textContent.includes(value),expected);
  }
  async function download(selector){
    const [save]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
    return readFile(await save.path());
  }
  const ramp=await file('ramp.glb');
  const requests=[];
  const watch=r=>requests.push(r.url());
  page.on('request',watch);
  await submit(ramp,'Added mesh-2');
  const after=await state();
  assert.equal(after.assets,2);
  assert.equal(after.selectedAssetId,'mesh-2');
  assert.deepEqual(after.perception,initial.perception);
  assert.equal(after.cover,initial.cover);
  const receipt=JSON.parse(await text('#model-receipt'));
  assert.equal(receipt.sha256,'376c25061ce11e44ea77374068596b91e28707c0179ad35779bb30990cd93cd6');
  assert.equal(receipt.collisionProxy,null);
  assert.equal(receipt.triangles,8);
  assert.equal(receipt.vertices,18);
  assert.match(await text('#model-stats'),/Size XYZ +1 +1\.5 +6 m/);
  for(const [actual,expected] of [[receipt.bounds.min,[2,1.5,-10]],[receipt.bounds.max,[3,3,-4]],
    [receipt.poses[0].pivot,[2,1,-3]],[receipt.poses[1].pivot,[3,1.5,-4]]])
    expected.forEach((v,i)=>assert.ok(Math.abs(actual[i]-v)<2e-6));
  const preview=()=>page.evaluate(()=>document.querySelector('#model-preview').toDataURL());
  const rendered=await preview();
  assert.ok(await page.evaluate(()=>{
    const canvas=document.querySelector('#model-preview');
    const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let filled=0;
    for(let i=0;i<pixels.length;i+=4)if(pixels[i]===37&&pixels[i+1]===123&&pixels[i+2]===129)filled++;
    return filled>1000;
  }));
  await page.locator('#field').click({position:{x:150,y:130}});
  assert.equal((await state()).placements,initial.placements+1);
  const before=await download('#export');
  assert.equal(JSON.parse(before).project.placements.find(p=>p.id==='prop-2').assetId,'mesh-2');
  const placed=await state();
  await submit(await file('linked.gltf'),'linked resources');
  assert.deepEqual(await state(),placed);
  assert.equal(await preview(),rendered);
  assert.deepEqual(JSON.parse(await text('#model-receipt')),receipt);
  assert.deepEqual(await download('#export'),before);
  assert.deepEqual(JSON.parse(await download('#model-sidecar')),receipt);
  const baked=await download('#model-save');
  const model=await importCreatorModel(Uint8Array.from(baked).buffer,{id:'mesh-2',...metadata});
  assert.deepEqual(model.asset,JSON.parse(before).project.assets[1]);
  const surface=await checkSurface(page,download,preview,before,baked,rendered);
  const animation=await checkAnimation(page,download,preview,before,baked,rendered);
  await submit({name:'baked.glb',mimeType:ramp.mimeType,buffer:baked},'Added mesh-3');
  assert.deepEqual(JSON.parse(await text('#model-receipt')).bounds,receipt.bounds);
  // A reset wins even if the previous successful read resolves after it.
  await prepare(ramp);
  await page.evaluate(async()=>{
    const file=document.querySelector('#model-file').files[0],data=await file.arrayBuffer();
    let release;
    file.arrayBuffer=()=>new Promise(resolve=>{release=resolve;});
    document.querySelector('#model-form').requestSubmit();
    document.querySelector('#reset').click();
    release(data);
  });
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#receipt').textContent).assets===1);
  assert.equal(await page.isDisabled('#model-sidecar'),true);
  await page.setInputFiles('#import',{name:'sealed.json',mimeType:'application/json',buffer:before});
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#receipt').textContent).message.startsWith('Imported verified'));
  assert.equal((await state()).assets,2);
  await page.selectOption('#mesh-asset','mesh-2');
  assert.equal(await page.isDisabled('#model-sidecar'),true);
  assert.deepEqual(await download('#export'),before);
  page.off('request',watch);
  assert.deepEqual(requests,[]);
  return {offline,source:receipt.sha256,bounds:receipt.bounds,meshPivot:receipt.poses[1].pivot,
    linkedRejected:true,sceneUnchanged:true,requests,animation,surface,roundTrip:model.receipt.sha256};
}

// Compare the displayed samples with a Python Decimal fixture, independently of rasterisation.
async function checkSurface(page,download,preview,before,baked,rendered){
  const refs=JSON.parse(await readFile('tests/fixtures/asset-gateway/surface.json','utf8'));
  const load=buffer=>page.setInputFiles('#surface-load',{name:'surface.json',mimeType:'application/json',buffer});
  const rows=()=>page.locator('#surface-probes tr').evaluateAll(list=>
    list.map(row=>Array.from(row.cells,cell=>cell.textContent)));
  async function compare(pattern){
    const probes=await rows();
    assert.equal(probes.length,3);
    refs.filter(r=>r.pattern===pattern).forEach((ref,i)=>{
      const [uv,linear,hex]=probes[i];
      assert.deepEqual(uv.split(', ').map(Number),ref.uv);
      const v=linear.split(' ').map(Number);
      ref.linear.forEach((x,j)=>assert.ok(Math.abs(x-v[j])<=5.1e-7));
      assert.deepEqual(hex.slice(1).match(/../g).map(x=>parseInt(x,16)),ref.rgb8);
    });
    return probes.map(p=>p[2]);
  }
  await page.click('#finish summary');
  await page.check('#surface-enabled');
  const checker=await compare('checker'),first=await preview();
  assert.notEqual(first,rendered);
  await page.selectOption('#surface-light','unlit');
  assert.deepEqual((await rows()).map(r=>r[2]),['#17898f','#ffbd63','#ffbd63']);
  await page.selectOption('#surface-light','studio');
  await page.selectOption('#surface-pattern','stone');
  await page.fill('#surface-frequency','0.75');
  await page.press('#surface-frequency','Enter');
  const stone=await compare('stone'),grain=await preview();
  assert.notEqual(grain,first);
  const saved=await download('#surface-save'),material=JSON.parse(saved);
  assert.equal(material.format,'qsol.vanillajs.surface.v1');
  assert.equal(material.frequency,.75);
  await page.locator('#surface-emission').press('End');
  assert.notEqual(await preview(),grain);
  await load(saved);
  await page.waitForFunction(()=>document.querySelector('#surface-emission').value==='0');
  assert.equal(await preview(),grain);
  assert.deepEqual(await download('#surface-save'),saved);
  for(const [bytes,reason] of [[Buffer.alloc(2049),'2 KiB'],
    [Buffer.from(JSON.stringify({...material,uri:'linked.png'})),'exact fields']]){
    await load(bytes);
    await page.waitForFunction(s=>document.querySelector('#surface-status').textContent.includes(s),reason);
    assert.equal(await preview(),grain);
    assert.deepEqual(await download('#surface-save'),saved);
  }
  await page.click('#rig-create');
  const start=await preview();
  await page.locator('#rig-time').evaluate(el=>{el.value=60;el.dispatchEvent(new Event('input'));});
  assert.notEqual(await preview(),start);
  await compare('stone');
  assert.deepEqual(await download('#model-save'),baked);
  assert.deepEqual(await download('#export'),before);
  await page.click('#rig-rest');
  assert.equal(await preview(),grain);
  await page.uncheck('#surface-enabled');
  assert.deepEqual(await rows(),[]);
  await page.click('#finish summary');
  assert.equal(await preview(),rendered);
  return {checker,stone,posedTick:60,invalidRejected:true,staticRestored:true};
}

// Inspect the displayed transforms independently of the canvas and native sampler.
async function checkAnimation(page,download,preview,before,baked,rendered){
  const input=async(selector,value)=>page.locator(selector).evaluate((el,v)=>{
    el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  const pose=async()=>Object.fromEntries((await page.textContent('#rig-pose')).trim().split('\n').map(line=>{
    const [id,x,y,z]=line.trim().split(/\s+/);
    return [id,[x,y,z].map(Number)];
  }));
  const load=async bytes=>page.setInputFiles('#rig-load',{name:'ramp.rig.json',mimeType:'application/json',buffer:bytes});
  const near=(v,ref)=>ref.forEach((x,i)=>assert.ok(Math.abs(x-v[i])<2e-6));
  await page.click('#rig-create');
  const observations=[];
  for(const tick of [0,60,120]){
    await input('#rig-time',tick);
    const view=await pose(),a=Math.PI*tick/360;
    near(view.elbow,[2.5,1.5+3*Math.sin(a),-4-3*Math.cos(a)]);
    near(view.tip,[2.5,1.5+3*Math.sin(a)+3*Math.sin(a/2),-4-3*Math.cos(a)-3*Math.cos(a/2)]);
    observations.push({tick,...view});
  }
  const final=await preview();
  assert.notEqual(final,rendered);
  await input('#rig-blend',50);
  const mixed=await pose();
  near(mixed.elbow,[2.5,3,-4-3*Math.cos(Math.PI/6)]);
  near(mixed.tip,[2.5,3+3*Math.sin(Math.PI/3),-4-3*Math.cos(Math.PI/6)-1.5]);
  assert.notEqual(await preview(),final);
  await input('#rig-blend',100);
  near((await pose()).tip,[2.5,4.5,-7]);
  await page.selectOption('#rig-first','fold');
  assert.equal(await page.getAttribute('#rig-time','max'),'60');
  const saved=await download('#rig-save');
  const packet=JSON.parse(saved);
  assert.equal(packet.rig.format,'qsol.vanillajs.animation.v1');
  assert.equal(packet.rig.weights.length,18);
  await page.click('#rig-rest');
  assert.equal(await preview(),rendered);
  await load(saved);
  await page.waitForSelector('#rig-panel');
  await input('#rig-time',120);
  assert.equal(await preview(),final);
  const bad=structuredClone(packet);
  bad.rig.joints[0].parent='elbow';
  await load(Buffer.from(JSON.stringify(bad)));
  await page.waitForFunction(()=>document.querySelector('#rig-status').textContent.includes('cycle'));
  assert.equal(await preview(),final);
  assert.deepEqual(await download('#model-save'),baked);
  assert.deepEqual(await download('#export'),before);
  await input('#rig-time',0);
  await page.click('#rig-play');
  await page.waitForFunction(()=>Number(document.querySelector('#rig-time').value)>0);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  assert.equal(await page.textContent('#rig-play'),'Play');
  const stopped=await pose();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  assert.deepEqual(await pose(),stopped);
  await page.click('#rig-play');
  await page.waitForFunction(()=>document.querySelector('#rig-time').value==='120'&&
    document.querySelector('#rig-play').textContent==='Play');
  assert.equal(await preview(),final);
  await page.selectOption('#mesh-asset','mesh-1');
  assert.ok(await page.isHidden('#rig-panel'));
  await load(saved);
  await page.waitForFunction(()=>document.querySelector('#rig-status').textContent.includes('this mesh'));
  assert.ok(await page.isHidden('#rig-panel'));
  await page.selectOption('#mesh-asset','mesh-2');
  assert.equal(await preview(),rendered);
  return {observations,mixed,geometrySHA256:packet.sha256,staticExportsUnchanged:true};
}
