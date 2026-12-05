// SPDX-License-Identifier: Apache-2.0
// New BUN-002 orchestration fixture. No historical laboratory is loaded.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {assertQualifiedBun} from './js-runtime.mjs';
import {browserChildEnvironment} from './ci-targeted-browser.mjs';

const runtime=assertQualifiedBun(),require=createRequire(import.meta.url);
const {chromium}=require('playwright');
assert.equal(require('playwright/package.json').version,'1.64.0');
const root=resolve(import.meta.dirname,'..'),out=resolve(process.argv[2]??'');
assert.equal(process.argv.length,3,'usage: bun scripts/qualify-bun-browser.mjs NEW_OUTPUT_DIRECTORY');
assert.notEqual(out,root);await mkdir(out,{recursive:false});
const digest=data=>createHash('sha256').update(data).digest('hex');
const git=(...args)=>{const r=spawnSync('git',args,{cwd:root,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const report={kind:'qsol.vanillajs.bun-browser-qualification.v1',status:'FAILED',historicalWorkloads:0,
  candidate:{sha:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}'),dirty:!!git('status','--porcelain')},
  runtime,platform:process.platform,arch:process.arch,playwright:'1.64.0',checks:[],durations:{},
  inputs:{},limitations:['New synthetic orchestration fixture; no old browser scenario was executed.',
    'Software Chromium observations are not native GPU performance or full historical harness equivalence.']};
const toolRoot=resolve(dirname(require.resolve('playwright/package.json')),'../..');
const tooling=spawnSync('python3',['scripts/browser-tooling.py','--root',toolRoot,'--verify'],{cwd:root,encoding:'utf8'});
assert.equal(tooling.status,0,tooling.stderr);report.tooling=JSON.parse(tooling.stdout);
const coreRequire=createRequire(require.resolve('playwright/package.json'));
const browserManifest=JSON.parse(await readFile(join(dirname(coreRequire.resolve('playwright-core/package.json')),'browsers.json')));
const headless=browserManifest.browsers.find(b=>b.name==='chromium-headless-shell');
assert.ok(process.env.PLAYWRIGHT_BROWSERS_PATH,'explicit browser cache path required');
const browserExecutable=join(process.env.PLAYWRIGHT_BROWSERS_PATH,'chromium_headless_shell-'+headless.revision,'chrome-headless-shell-linux64/chrome-headless-shell');
report.browserExecutable={revision:headless.revision,sha256:digest(await readFile(browserExecutable))};
for(const path of ['scripts/qualify-bun-browser.mjs','scripts/js-runtime.mjs','scripts/ci-targeted-browser.mjs','scripts/browser-tooling-pins.json'])report.inputs[path]=digest(await readFile(join(root,path)));
const html='<!doctype html><meta charset="utf-8"><title>BUN-002 fixture</title><input id="file" type="file"><button id="go">Step</button><output id="result">0</output><canvas width="32" height="32"></canvas><script type="module" src="./fixture.js"></script>';
const js=`const button=document.querySelector('#go'),output=document.querySelector('#result');
button.onclick=()=>output.value=String(Number(output.value)+1);
const c=document.querySelector('canvas'),gl=c.getContext('webgl');
window.fixture={webgl:!!gl,dpr:devicePixelRatio};
if(gl){gl.clearColor(.125,.25,.5,1);gl.clear(gl.COLOR_BUFFER_BIT);const pixels=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);window.fixture.pixel=[...pixels];}
window.ready=(async()=>{await navigator.serviceWorker.register('./worker.js');await navigator.serviceWorker.ready;})();`;
const worker=`self.addEventListener('install',e=>e.waitUntil(caches.open('bun-fixture-v1').then(c=>c.addAll(['./','./fixture.js'])).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));`;
const resources=new Map([['/VANILLAJS/',[html,'text/html']],['/VANILLAJS/fixture.js',[js,'text/javascript']],['/VANILLAJS/worker.js',[worker,'text/javascript']]]);
for(const [path,[body]] of resources)report.inputs[path]=digest(body);
const server=createServer((req,res)=>{const row=resources.get(req.url);res.writeHead(row?200:404,{'content-type':row?.[1]??'text/plain'});res.end(row?.[0]??'missing');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/VANILLAJS/';let browser,context;
const started=performance.now();
try{
  const launch=performance.now();browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],env:browserChildEnvironment(process.env)});
  report.durations.launchMs=performance.now()-launch;report.chromium=browser.version();
  context=await browser.newContext({viewport:{width:320,height:240},deviceScaleFactor:1});
  await context.tracing.start({screenshots:true,snapshots:true});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',async route=>{assert.equal(new URL(route.request().url()).origin,new URL(url).origin,'external request');await route.continue();});
  await page.goto(url);await page.evaluate(()=>window.ready);await page.reload();
  await page.getByRole('button',{name:'Step',exact:true}).click();
  assert.equal(await page.locator('#result').textContent(),'1');report.checks.push('project-relative module loading, events and selectors');
  await page.locator('#file').setInputFiles({name:'fixture.txt',mimeType:'text/plain',buffer:Buffer.from('bounded-fixture')});
  assert.equal(await page.locator('#file').evaluate(async el=>el.files[0].text()),'bounded-fixture');report.checks.push('Buffer/file upload protocol');
  const bytes=Array.from({length:257},(_,n)=>(n*73+19)&255);
  const browserHash=await page.evaluate(async data=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(data)))].map(n=>n.toString(16).padStart(2,'0')).join(''),bytes);
  assert.equal(browserHash,digest(Buffer.from(bytes)));report.checks.push('independent Chromium/Bun crypto and typed-array transport');
  const fixture=await page.evaluate(()=>window.fixture);assert.equal(fixture.webgl,true);assert.equal(fixture.dpr,1);assert.deepEqual(fixture.pixel,[32,64,128,255]);report.webgl=fixture;report.checks.push('actual separate WebGL1 context and pixel readback');
  await page.screenshot({path:join(out,'fixture.png')});
  await context.setOffline(true);await page.reload();await page.evaluate(()=>window.ready);assert.equal(await page.title(),'BUN-002 fixture');assert.ok(await page.evaluate(()=>!!navigator.serviceWorker.controller));report.checks.push('project-relative service-worker offline reload');
  await context.setOffline(false);await page.evaluate(()=>{throw Error('intentional-protocol-negative');}).then(()=>assert.fail('missing browser exception'),e=>assert.match(e.message,/intentional-protocol-negative/));
  assert.deepEqual(errors,[]);report.checks.push('rejected evaluate promise and page error reporting');
  await context.tracing.stop({path:join(out,'trace.zip')});
  await context.close();context=null;
  for(let cycle=0;cycle<3;cycle++){const c=await browser.newContext();const p=await c.newPage();await p.goto(url);assert.equal(await p.title(),'BUN-002 fixture');await c.close();}
  report.checks.push('three independent context creation/disposal cycles');
  report.status='EXECUTED';report.passed=true;
}catch(error){report.error=error.stack;throw error;}
finally{
  const teardown=performance.now();if(context)await context.close();if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));
  report.durations.teardownMs=performance.now()-teardown;report.durations.totalMs=performance.now()-started;
  await writeFile(join(out,'qualification.json'),JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({status:report.status,passed:report.passed,checks:report.checks.length,durations:report.durations}));
