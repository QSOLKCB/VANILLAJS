// SPDX-License-Identifier: Apache-2.0
// Hosted-CI invariant: reuse only pinned Playwright tooling. Source-bound
// PASS witness reuse is controlled *separately* by browser-suite-cache.mjs,
// and only for identical closures from reviewed main. This preflight always
// launches real Chromium; all stale or unknown suites always execute.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {resolve,join,relative,sep,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertQualifiedBun} from './js-runtime.mjs';

const require=createRequire(import.meta.url);
const PIN='1.64.0';
export const ENVIRONMENT_SCHEMA='qsol.browser.environment.v2';

/** Describes a real completed preflight only when called by main after launch.
 * Exported construction/validation permits CPU tests; it never attests a launch. */
export function browserEnvironmentRecord({version,binaryVersion,browserManifest}){
  return {schema:ENVIRONMENT_SCHEMA,runtime:assertQualifiedBun(),platform:process.platform,arch:process.arch,
    imageVersion:process.env.ImageVersion??'local-untrusted',playwright:version,chromium:binaryVersion,
    browserManifestSHA256:createHash('sha256').update(browserManifest).digest('hex'),
    renderer:'headless-swiftshader',locale:'default',timezone:process.env.TZ??'system'};
}

export function assertLiveBrowserEnvironment(environment){
  assert.equal(environment?.schema,ENVIRONMENT_SCHEMA,'live Bun preflight schema required; legacy Node evidence remains archival');
  assert.deepEqual(environment.runtime,assertQualifiedBun(),'preflight Bun/JavaScriptCore identity mismatch');
  assert.equal(Object.hasOwn(environment,'node'),false,'Bun must not claim Node execution');
  assert.equal(environment.platform,process.platform);assert.equal(environment.arch,process.arch);
  assert.equal(environment.imageVersion,process.env.ImageVersion??'local-untrusted');
  assert.equal(environment.playwright,PIN);assert.match(environment.browserManifestSHA256,/^[a-f0-9]{64}$/);
  assert.ok(typeof environment.chromium==='string'&&environment.chromium.length>0,'browser identity required');
  assert.equal(environment.renderer,'headless-swiftshader');assert.equal(environment.locale,'default');
  assert.equal(environment.timezone,process.env.TZ??'system');
  return environment;
}
const within=(parent,child)=>{
  const rel=relative(parent,child);
  return rel===''||(!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel));
};

export function loadPinnedTooling({runnerTemp,browsersPath}={}){
  if(!runnerTemp||!browsersPath||!isAbsolute(runnerTemp)||!isAbsolute(browsersPath))
    throw Error('RUNNER_TEMP and PLAYWRIGHT_BROWSERS_PATH must both be absolute paths');
  const root=resolve(runnerTemp,'flight-browser');
  if(resolve(browsersPath)!==join(root,'browsers'))
    throw Error('Expected dedicated isolated browser path inside RUNNER_TEMP/flight-browser');
  const pkgDir=realpathSync(join(root,'node_modules','playwright'));
  if(!within(root,pkgDir))throw Error('Playwright module escapes the isolated tooling directory');
  const metadata=JSON.parse(readFileSync(join(pkgDir,'package.json'),'utf8'));
  assert.equal(metadata.name,'playwright','Package must be genuine playwright');
  assert.equal(metadata.version,PIN,'Playwright version mismatch: do not reuse stale cache');
  const coreDir=realpathSync(join(root,'node_modules','playwright-core'));
  if(!within(root,coreDir))throw Error('Playwright core module escapes the isolated tooling directory');
  const core=JSON.parse(readFileSync(join(coreDir,'package.json'),'utf8'));
  assert.equal(core.name,'playwright-core');
  assert.equal(core.version,PIN,'Playwright core must match pinned Playwright');
  const {chromium}=require(pkgDir);
  if(typeof chromium?.launch!=='function')throw Error('Pinned Playwright missing Chromium launcher');
  return {chromium,version:metadata.version};
}

async function main(){
  assertQualifiedBun();
  const {chromium,version}=loadPinnedTooling({
    runnerTemp:process.env.RUNNER_TEMP,
    browsersPath:process.env.PLAYWRIGHT_BROWSERS_PATH
  });
  // BrowserType.executablePath() points at the headed binary, which --only-shell
  // intentionally does not download. Launching headless proves the actual shell.
  const browser=await chromium.launch({headless:true,
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const binaryVersion=await browser.version();
    const browserManifest=readFileSync(join(process.env.RUNNER_TEMP,'flight-browser/node_modules/playwright-core/browsers.json'));
    const environment=assertLiveBrowserEnvironment(browserEnvironmentRecord({version,binaryVersion,browserManifest}));
    writeFileSync(join(process.env.RUNNER_TEMP,'flight-browser-environment.json'),JSON.stringify(environment)+'\n');
    console.log('PASS: pinned Playwright '+version+' headless Chromium '+binaryVersion+
      ' launches from cached/isolated tooling; full browser suite still required.');
  }finally{await browser.close();}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main().catch(err=>{console.error('FLIGHT LAB TOOLING PREFLIGHT FAILED: '+err.stack);process.exitCode=1;});
}
