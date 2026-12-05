// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {checkJavaScript} from '../scripts/js-syntax.mjs';

test('syntax boundary accepts native modules without resolving imports or running code',()=>{
  checkJavaScript('import missing from "./does-not-exist.js"; globalThis.__bunSyntaxExecuted=true; throw Error("executed"); await missing();');
  assert.equal(globalThis.__bunSyntaxExecuted,undefined);
});
test('syntax boundary rejects invalid bodies, duplicate declarations and non-JavaScript',()=>{
  for(const source of ['function invalid( {','const x=1; const x=2;','const x: number=1;','const x=<div/>;'])
    assert.throws(()=>checkJavaScript(source,'fixture.js'),/fixture.js/);
  assert.throws(()=>checkJavaScript(null),TypeError);
});
test('syntax boundary forbids macro loading and expansion',()=>{
  assert.throws(()=>checkJavaScript('import x from "./absent-macro.js" with {type:"macro"}; const a=x();'),/Macros are disabled/);
  assert.throws(()=>checkJavaScript('import x from "macro:./absent-macro.js"; const a=x();'),/Macros are disabled/);
});
