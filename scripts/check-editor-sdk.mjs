// SPDX-License-Identifier: Apache-2.0
// Fresh, bounded authoring-only check. No lab page, service worker, historical
// receipt or saved browser profile is an input to this workflow.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {loadPinnedTooling} from './flight-browser-preflight.mjs';
import {assertQualifiedBun} from './js-runtime.mjs';
import {browserChildEnvironment} from './ci-targeted-browser.mjs';

assertQualifiedBun();
const temp=process.env.RUNNER_TEMP,dir=join(temp,'editor-sdk');
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
assert.equal(process.env.GITHUB_JOB,'editor-sdk');
assert.equal(resolve(process.argv[2]),dir);
const {chromium,version}=loadPinnedTooling({runnerTemp:temp,browsersPath:process.env.PLAYWRIGHT_BROWSERS_PATH});
const entry='modules/chunk-grid/index.js';
const source=await readFile(join(dir,entry));
assert.deepEqual(source,await readFile(join('authoring',entry)));
const manifest=JSON.parse(await readFile(join(dir,'manifest.json')));
const sha256=createHash('sha256').update(source).digest('hex');
assert.equal(manifest.files.find(f=>f.path===entry)?.sha256,sha256);
const base='/projects/editor-sdk/';
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){
  const path=new URL(req.url).pathname;
  if(path===base)return new Response('<!doctype html><title>Editor SDK</title>',{headers:{'Content-Type':'text/html'}});
  if(path===base+entry)return new Response(source,{headers:{'Content-Type':'text/javascript'}});
  return new Response('missing',{status:404});
}});
let browser;
try{
  browser=await chromium.launch({headless:true,env:browserChildEnvironment(process.env)});
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage(),requests=[],errors=[];
  page.on('request',r=>requests.push(r.url()));
  page.on('pageerror',error=>errors.push(error.message));
  const url='http://127.0.0.1:'+server.port+base;
  await page.goto(url);
  await page.evaluate(async path=>{
    const {chunkGrid}=await import('./'+path);
    globalThis.grid=chunkGrid([{min:[-8,-1,0],max:[8,8,8]}]);
  },entry);
  await context.setOffline(true);
  const observed=await page.evaluate(()=>[grid.chunks,grid.query([-8,0,0],0),grid.query([8,0,0],0),grid.query([0,-9,0])]);
  assert.deepEqual(observed,[4,[{index:0,ring:0}],[],[{index:0,ring:1}]]);
  assert.deepEqual(requests,[url,url+entry]);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'EXECUTED',workload:'editor-sdk',historicalCycles:0,
    sha256,playwright:version,chromium:browser.version(),observed}));
}finally{
  server.stop(true);
  await browser?.close();
}
