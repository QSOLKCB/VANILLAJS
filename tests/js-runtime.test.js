// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rename,rm,mkdir,symlink} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createContext,Script} from 'node:vm';
import {performance} from 'node:perf_hooks';
import {runtimeIdentity,assertQualifiedBun,QUALIFIED_BUN} from '../scripts/js-runtime.mjs';

test('BUN-002 runtime identity names actual Bun and JavaScriptCore, never compatibility Node/V8',()=>{
  const actual=runtimeIdentity();assert.deepEqual(actual,QUALIFIED_BUN);assert.deepEqual(assertQualifiedBun(),actual);
  assert.equal(Object.hasOwn(actual,'node'),false);assert.equal(Object.hasOwn(actual,'v8'),false);assert.equal(Object.hasOwn(actual,'engineVersion'),false);
  const synthetic=runtimeIdentity({versions:{bun:'1.4.5',node:'999.fake',v8:'fake-v8',webkit:QUALIFIED_BUN.engineRevision},bun:{version:'1.4.5',revision:QUALIFIED_BUN.revision},releaseName:'node'});
  assert.deepEqual(synthetic,QUALIFIED_BUN);
  assert.deepEqual(runtimeIdentity({versions:{node:'22.18.0',v8:'12.4.254.21-node.27'},bun:null,releaseName:'node'}),
    {name:'Node.js',version:'22.18.0',engine:'V8',engineVersion:'12.4.254.21-node.27'});
});

test('BUN-002 rejects absent, mismatched and unqualified runtime or engine revisions',()=>{
  for(const mutate of [r=>r.version='1.4.6',r=>r.revision='0'.repeat(40),r=>r.engine='V8',r=>r.engineRevision='0'.repeat(40),r=>r.name='Node.js']){
    const value={...QUALIFIED_BUN};mutate(value);assert.throws(()=>assertQualifiedBun(value),/requires qualified/);
  }
  for(const observed of [{versions:{bun:'1.4.5'},bun:null},{versions:{bun:'1.4.5',webkit:QUALIFIED_BUN.engineRevision},bun:{version:'different',revision:QUALIFIED_BUN.revision}},
    {versions:{},bun:null,releaseName:'unknown'}])assert.throws(()=>runtimeIdentity(observed));
});

test('BUN-002 strict assertions keep negative and asynchronous rejection semantics',async()=>{
  assert.throws(()=>assert.equal(1,'1'));assert.throws(()=>assert.deepEqual({x:1},{x:'1'}));
  assert.throws(()=>assert.throws(()=>{}));assert.throws(()=>assert.throws(()=>{throw new TypeError('wrong');},RangeError));
  await assert.rejects(async()=>{throw new RangeError('expected');},RangeError);
  await assert.rejects(()=>assert.rejects(Promise.resolve()),/Missing expected rejection/);
});

test('BUN-002 Buffer views, crypto and atomic file replacement preserve actual bytes',async()=>{
  const raw=Buffer.from([0,255,127,128]),view=new Uint8Array(raw.buffer,raw.byteOffset,raw.byteLength),copy=Buffer.from(raw);
  view[1]=17;assert.equal(raw[1],17);assert.equal(copy[1],255);
  assert.equal(createHash('sha256').update('abc').digest('hex'),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const nonce=randomBytes(16);assert.equal(nonce.length,16);assert.equal(timingSafeEqual(nonce,Buffer.from(nonce)),true);
  assert.throws(()=>timingSafeEqual(Buffer.alloc(1),Buffer.alloc(2)));
  const dir=await mkdtemp(join(tmpdir(),'bun-bytes-'));
  try{await writeFile(join(dir,'pending'),raw,{flag:'wx'});await rename(join(dir,'pending'),join(dir,'receipt'));
    assert.deepEqual(await readFile(join(dir,'receipt')),raw);await assert.rejects(readFile(join(dir,'pending')),{code:'ENOENT'});
    await assert.rejects(writeFile(join(dir,'receipt'),copy,{flag:'wx'}),{code:'EEXIST'});
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('BUN-002 VM and timing compatibility qualify CPU harness semantics without browser claims',()=>{
  const context=createContext({values:[3,5]});
  assert.equal(new Script('values.reduce((a,b)=>a+b,0)').runInContext(context),8);
  assert.equal(new Script('typeof process').runInContext(context),'undefined');
  assert.throws(()=>new Script('let = ;'),SyntaxError);
  assert.throws(()=>new Script('throw new Error("fixture")').runInContext(context),/fixture/);
  const before=performance.now(),start=process.hrtime.bigint();let sum=0;for(let i=0;i<1000;i++)sum+=i;
  assert.equal(sum,499500);assert.ok(performance.now()>=before);assert.ok(process.hrtime.bigint()>=start);
});

test('BUN-002 process pipes and nested Bun execution work with Node and npm absent from bounded PATH',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'bun-isolated-path-'));
  try{
    await mkdir(join(dir,'bin'));await symlink(process.execPath,join(dir,'bin','bun'));
    const env={...process.env,PATH:join(dir,'bin')};
    for(const name of ['node','npm']){const unavailable=spawnSync(name,['--version'],{env,encoding:'utf8'});assert.equal(unavailable.error?.code,'ENOENT');}
    const probe=spawnSync('bun',['scripts/js-runtime.mjs','--require-qualified'],{cwd:resolve(import.meta.dirname,'..'),env,encoding:'utf8',timeout:10000});
    assert.equal(probe.status,0,probe.stderr);assert.deepEqual(JSON.parse(probe.stdout),QUALIFIED_BUN);
    const child=spawnSync('bun',['--eval','process.stdout.write("out:"+process.argv[1]);process.stderr.write("err");process.exitCode=7','literal $(`text`)'],{env,encoding:'utf8',timeout:10000});
    assert.equal(child.status,7);assert.equal(child.stdout,'out:literal $(`text`)');assert.equal(child.stderr,'err');
  }finally{await rm(dir,{recursive:true,force:true});}
});
