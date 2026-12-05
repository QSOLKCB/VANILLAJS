// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {executionDisposition,browserEnvironment} from '../scripts/ci-execution-scope.mjs';
test('missing evidence records NOT RUN; only explicit main manual full-run authorizes history',()=>{
  for(const event of ['push','pull_request','schedule',undefined])
    for(const fullRun of [true,false])assert.equal(executionDisposition({event,fullRun,ref:'refs/heads/main'}),'NOT RUN');
  assert.equal(executionDisposition({event:'workflow_dispatch',ref:'refs/heads/topic',fullRun:true}),'NOT RUN');
  assert.equal(executionDisposition({event:'workflow_dispatch',ref:'refs/heads/main',fullRun:true}),'EXECUTE');
  assert.equal(executionDisposition({reuse:true}),'REUSED');
  assert.equal(executionDisposition({reuse:true,event:'workflow_dispatch',ref:'refs/heads/main',fullRun:true}),'EXECUTE');
});
test('browser subprocess environment excludes authority credentials without mutating parent',()=>{
  const env={PATH:'/bin',GITHUB_TOKEN:'secret',GH_TOKEN:'secret',ACTIONS_RUNTIME_TOKEN:'secret',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'secret'};
  assert.deepEqual(browserEnvironment(env),{PATH:'/bin'});assert.equal(env.GITHUB_TOKEN,'secret');
});
