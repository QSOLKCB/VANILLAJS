// SPDX-License-Identifier: Apache-2.0
// Run only a current, source-bound task workload; preserve the old main/PR159 path.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {authorizePR,hasPRScope,verifyPRBrowser} from './ci-pr-scope.mjs';
const jobs={
  'alien-math-freeze.yml':['browser-race','scripts/alien-math-browser-regression.mjs'],
  'racing-lab.yml':['racing-browser','scripts/racing-smoke.mjs']
};
const [workflow,...extra]=process.argv.slice(2);
assert.ok(Object.hasOwn(jobs,workflow)&&extra.length===0,'unknown current PR browser target');
let args=['scripts/ci-targeted-browser.mjs',workflow];
if(hasPRScope()){
  const [job,harness]=jobs[workflow];
  authorizePR({kind:'standalone',workflow:'.github/workflows/'+workflow,job});
  verifyPRBrowser();args=[harness];
}
const result=spawnSync(process.execPath,args,{stdio:'inherit'});
assert.ifError(result.error);assert.equal(result.signal,null,'browser harness terminated');
assert.equal(result.status,0,'browser harness failed');
