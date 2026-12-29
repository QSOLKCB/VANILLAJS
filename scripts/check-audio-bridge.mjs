// SPDX-License-Identifier: Apache-2.0
// Local only. Use check-drive-browser's preflight, project server and contexts.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const sha=data=>createHash('sha256').update(data).digest('hex');
const folder='tests/fixtures/audio-bridge/';
export async function checkAudioBridge(page,base,offline){
  const response=await page.goto(base+'demos/chip-audio-lab/index.html');
  if(offline)assert.ok(response.fromServiceWorker());
  await page.waitForSelector('#bridge:enabled');
  const requests=[],watch=req=>requests.push(req.url());
  page.on('request',watch);
  const status=prefix=>page.waitForFunction(s=>document.querySelector('#bridge-status').textContent.startsWith(s),prefix);
  async function download(id){
    const pending=page.waitForEvent('download');
    await page.click('#'+id);
    const result=await pending;
    const bytes=await readFile(await result.path());
    await result.delete();
    return bytes;
  }
  const native=await page.textContent('#bank');
  assert.match(native,/^[0-9a-f]{64}$/);
  await page.selectOption('#clock','ntsc');
  await page.check('#filter');
  assert.equal((await download('save')).length,44+3*48000*4);
  await page.click('#play');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('ntsc, led-approx'));
  await page.click('#listen');
  await status('Playing');
  assert.equal(await page.textContent('#status'),'Stopped.');
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await status('Stopped.');
  // Hold the promise after the real resume. Cancellation must prevent a late source.start.
  const lateStarts=await page.evaluate(async()=>{
    const resume=AudioContext.prototype.resume, start=AudioBufferSourceNode.prototype.start;
    let release,ready,started=0;
    const resumed=new Promise(resolve=>{ready=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    AudioContext.prototype.resume=function(){resume.call(this).then(ready);return gate;};
    AudioBufferSourceNode.prototype.start=function(...args){started++;return start.apply(this,args);};
    try{
      document.querySelector('#listen').click();
      await resumed;
      window.dispatchEvent(new Event('blur'));
      release();
      await gate;
      return started;
    }finally{
      AudioContext.prototype.resume=resume;
      AudioBufferSourceNode.prototype.start=start;
    }
  });
  assert.equal(lateStarts,0);
  await status('Stopped.');
  await page.fill('#tick','1');
  await page.click('#add');
  await status('Check');
  await page.fill('#tick','60');
  await page.click('#add');
  await status('Queued at frame 48000.');
  const saved=await download('log'), pcm=sha(await download('wav'));
  assert.equal(JSON.parse(saved).events.length,5);
  await page.click('#undo');
  await page.click('#clear');
  assert.match(await page.textContent('#recording'),/Empty run/);
  await page.click('#exchange summary');
  const reload=()=>page.setInputFiles('#load-log',{name:'run.json',mimeType:'application/json',buffer:saved});
  await reload();
  await status('Log loaded.');
  assert.equal(sha(await download('wav')),pcm);
  await page.setInputFiles('#load-bank',[folder+'switch.dmlb',folder+'relay.wav']);
  await status('Import failed.');
  assert.equal(await page.textContent('#bank'),native);
  await page.setInputFiles('#load-bank',['impact.wav','switch.dmlb','relay.wav'].map(n=>folder+n));
  await page.waitForFunction(hash=>document.querySelector('#bank').textContent!==hash,native);
  await page.setInputFiles('#load-log',folder+'events.json');
  await status('Log loaded.');
  const expected=JSON.parse(await readFile(folder+'reference.json','utf8'));
  assert.equal(await page.textContent('#bank'),expected.bank_sha256);
  assert.equal(sha(await download('log')),expected.log_sha256);
  await reload();
  await status('Import failed.');
  const wav=sha(await download('wav'));
  assert.equal(wav,expected.wav_sha256);
  await page.click('#native');
  assert.equal(await page.textContent('#bank'),native);
  page.off('request',watch);
  assert.deepEqual(requests,[]);
  return {offline,native,nativeWav:pcm,demolabWav:wav,lateStarts,requests};
}
