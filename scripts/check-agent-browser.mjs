// SPDX-License-Identifier: Apache-2.0
// Called only by the pinned local check-drive-browser harness.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {describeAgent} from '../api/agent/index.js';
import {sdkFiles} from './agent-sdk.mjs';

export async function checkAgentHub(page,base,offline){
  const url=base+'demos/creator-hub/index.html';
  const response=await page.goto(url);
  if(offline)assert.ok(response.fromServiceWorker());
  await page.waitForFunction(()=>document.querySelector('#agent-input').value.length>0);
  const requests=[],watch=req=>requests.push(req.url());
  page.on('request',watch);
  async function run(id='run'){
    await page.click('#agent-'+id);
    await page.waitForSelector('#agent-save:enabled');
    return JSON.parse(await page.textContent('#agent-output'));
  }
  async function download(id){
    const wait=page.waitForEvent('download');
    await page.click('#agent-'+id);
    const file=await wait,data=await readFile(await file.path(),'utf8');
    await file.delete();
    return data;
  }
  const compared=await run();
  assert.equal(compared.result.firstState.tick,31);
  assert.equal(compared.result.firstCommand.tick,31);
  assert.equal(await page.isVisible('#agent-strip'),true);
  assert.deepEqual(JSON.parse(await download('save')),compared);
  const source=await download('request');
  assert.equal(createHash('sha256').update(source).digest('hex'),compared.requestSha256);
  assert.deepEqual(JSON.parse(await download('contract')),describeAgent());
  const same=JSON.parse(source);
  same.input.right=structuredClone(same.input.left);
  await page.fill('#agent-input',JSON.stringify(same));
  assert.equal(await page.isDisabled('#agent-save'),true);
  assert.equal((await run()).result.sameTrace,true);
  await page.selectOption('#agent-preset','drive');
  const receipt=(await run()).result;
  assert.equal(receipt.ticks,60);
  const verified=await run('verify');
  assert.equal(verified.result.match,true);
  assert.equal(verified.result.finalSha256,receipt.finalSha256);
  const tampered=JSON.parse(await page.inputValue('#agent-input'));
  tampered.input.receipt.trace[0].stateSha256='0'.repeat(64);
  await page.fill('#agent-input',JSON.stringify(tampered));
  assert.equal((await run()).error.code,'MISMATCH');
  await page.fill('#agent-input','{"operation":"<img src=x>"}');
  assert.equal((await run()).status,'NOT RUN');
  // Force an edit in the same turn, before the drive digest can resolve.
  await page.selectOption('#agent-preset','drive');
  await page.evaluate(()=>{
    document.querySelector('#agent-run').click();
    document.querySelector('#agent-reset').click();
  });
  await page.selectOption('#agent-preset','terrain');
  const terrain=await run();
  assert.equal(terrain.result.ground.height,0.14453125);
  assert.deepEqual(JSON.parse(await download('save')),terrain);
  assert.equal(await page.isDisabled('#agent-verify'),true);
  page.off('request',watch);
  assert.deepEqual(requests,[]);
  return {offline,first:compared.result.firstState.tick,verified:verified.result.consumed,
    height:terrain.result.ground.height,requests};
}

export async function checkAgentSdk(browser){
  const files=await sdkFiles(),prefix='/portable/sdk/';
  const requests=[],errors=[];
  const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){
    const path=new URL(req.url).pathname;
    if(path===prefix)return new Response('<!doctype html><title>Agent SDK</title><link rel="icon" href="data:,">',
      {headers:{'Content-Type':'text/html'}});
    const name=path.slice(prefix.length);
    if(path.startsWith(prefix)&&files.has(name)&&name.endsWith('.js'))
      return new Response(files.get(name),{headers:{'Content-Type':'text/javascript'}});
    errors.push(path);
    return new Response(null,{status:404});
  }});
  const context=await browser.newContext({serviceWorkers:'block'});
  try{
    const page=await context.newPage();
    page.on('request',req=>requests.push(req.url()));
    page.on('pageerror',error=>errors.push(error.message));
    const base='http://127.0.0.1:'+server.port+prefix;
    await page.goto(base);
    const api=await page.evaluateHandle(async()=>{
      const before=new Set(Object.getOwnPropertyNames(globalThis));
      const sdk=await import('./api/agent/index.js');
      if(Object.getOwnPropertyNames(globalThis).some(key=>!before.has(key)))throw Error('unexpected SDK global');
      return sdk;
    });
    const expected=[base,...[...files.keys()].filter(x=>x.endsWith('.js')).map(x=>base+x)];
    assert.deepEqual([...requests].sort(),expected.sort());
    requests.length=0;
    await context.setOffline(true);
    const result=await api.evaluate(async sdk=>{
      const run=request=>sdk.runAgent(JSON.stringify(request));
      const examples=sdk.describeAgent().examples;
      const receipt=(await run(examples.drive)).result;
      const check=await run({format:sdk.AGENT_REQUEST,operation:'verify',input:{receipt}});
      return {first:(await run(examples.compare)).result.firstState.tick,
        height:(await run(examples.terrain)).result.ground.height,verified:check.result.consumed};
    });
    await api.dispose();
    assert.deepEqual(result,{first:31,height:0.14453125,verified:60});
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    return {...result,sources:expected.length-1,offline:true,requests};
  }finally{await context.close();server.stop(true);}
}
