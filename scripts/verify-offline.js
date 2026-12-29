// SPDX-License-Identifier: Apache-2.0
// Independent package membership, byte-count and content-digest verification.
import {readFile,readdir,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {publicDocuments} from './public-documents.mjs';
import {resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {verifyThreeVendor,THREE_VENDOR} from './verify-three-vendor.mjs';

const checkout=resolve(import.meta.dirname,'..');
const sha=data=>createHash('sha256').update(data).digest('hex');
const budget=16*1024*1024;

export async function verifyOffline(root=resolve(checkout,'dist')){
  // Inspect the whole tree before opening even the manifest or vendor files.
  assert.ok((await lstat(root)).isDirectory(),'offline directory required');
  const actual=[];
  async function walk(dir){
    for(const e of await readdir(dir,{withFileTypes:true})){
      const path=resolve(dir,e.name);
      if(e.isDirectory())await walk(path);
      else{
        assert.ok(e.isFile(),'regular file required: '+relative(root,path));
        actual.push(relative(root,path));
      }
    }
  }
  await walk(root);
  const manifestPath=resolve(root,'manifest.json');
  assert.ok((await lstat(manifestPath)).size<=budget,'manifest size');
  const bytes=await readFile(manifestPath);
  const {files}=JSON.parse(bytes);
  const {version}=JSON.parse(await readFile(resolve(checkout,'package.json')));
  const listed=new Map(files.map(f=>[f.path,f]));
  assert.equal(listed.size,files.length,'duplicate package paths');
  assert.deepEqual(actual.filter(p=>p!=='manifest.json').sort(),[...listed.keys()].sort(),
    'allowlisted package membership must be complete');
  const docs=publicDocuments(JSON.parse(await readFile(resolve(import.meta.dirname,'public-documents.json'))));
  assert.deepEqual(actual.filter(p=>p.startsWith('docs/')).sort(),docs,'only explicit public documentation may ship');
  assert.deepEqual(actual.filter(p=>p.startsWith('vendor/')).sort(),
    ['PROVENANCE.json',...THREE_VENDOR.files.map(row=>row.path)].map(p=>'vendor/three/'+p).sort(),
    'only exact admitted Three closure may ship');
  for(const name of ['index.html','offline/register.js','service-worker.js','LICENSE','NOTICE'])
    assert.ok(listed.has(name),'missing '+name);

  const rows=[],assets=[];
  let size=0;
  for(const path of [...listed.keys()].sort((a,b)=>a.localeCompare(b))){
    assert.match(path,/^[a-zA-Z0-9._/-]+$/);
    assert.ok(!path.includes('..')&&!path.startsWith('/'),'safe package path');
    const file=resolve(root,path),entry=listed.get(path);
    assert.equal((await lstat(file)).size,entry.bytes,path+' size');
    if(path!=='service-worker.js')size+=entry.bytes;
    assert.ok(size<=budget&&entry.bytes<=budget,'offline precache exceeds 16 MiB budget');
    const raw=await readFile(file);
    assert.equal(raw.byteLength,entry.bytes,path+' size');
    const row={path,bytes:raw.byteLength,sha256:sha(raw)};
    assert.equal(row.sha256,entry.sha256,path+' digest');
    rows.push(row);
    if(path!=='service-worker.js')assets.push(row);
  }
  assert.ok(bytes.equals(Buffer.from(JSON.stringify({version,files:rows},null,2)+'\n')),
    'expected canonical manifest and checkout version');
  await verifyThreeVendor(root);

  // Matching FILES and VERSION alone cannot detect changes elsewhere in the worker.
  const template=await readFile(resolve(import.meta.dirname,'service-worker.template.js'),'utf8');
  const inventory=JSON.stringify(assets);
  const identity=sha(inventory+'\0'+template);
  const worker=template.replace('__PACKAGE_SHA256__',identity).replace('__ASSET_ENTRIES__',inventory);
  assert.ok(!worker.includes('__PACKAGE_SHA256__')&&!worker.includes('__ASSET_ENTRIES__'));
  const generated=listed.get('service-worker.js');
  assert.equal(generated.sha256,sha(worker),'worker must match the complete generated template');
  return {kind:'qsol.vanillajs.offline-package.v1',verified:listed.size,
    bytes:size+generated.bytes,workerSha256:generated.sha256};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await verifyOffline()));
