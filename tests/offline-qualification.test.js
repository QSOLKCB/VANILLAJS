// SPDX-License-Identifier: Apache-2.0
import {test,beforeAll,afterAll} from 'bun:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,writeFile,symlink,rename,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {verifyOffline} from '../scripts/verify-offline.js';

const root=resolve(import.meta.dirname,'..');
let dir,dist,manifest,original;
const save=record=>writeFile(manifest,JSON.stringify(record,null,2)+'\n');

// Use the real builder, isolated from other tests and a developer's dist/.
beforeAll(async()=>{
  dir=await mkdtemp(join(tmpdir(),'offline-test-'));
  for(const name of ['index.html','scripts','modules','api','demos','offline','LICENSE','NOTICE',
    'MODULES.json','package.json','docs','BUILD_A_GAME.md','vendor/three',
    'experiments/arch-omi/index.js','experiments/e8-geometry/index.js'])
    await cp(join(root,name),join(dir,name),{recursive:true});
  execFileSync(process.execPath,['scripts/build.js'],{cwd:dir,timeout:30000});
  dist=join(dir,'dist');
  manifest=join(dist,'manifest.json');
  original=JSON.parse(await readFile(manifest));
});
afterAll(async()=>{if(dir)await rm(dir,{recursive:true,force:true});});

test('offline qualification accepts a clean build and rejects a rehashed worker with intact identity and inventory',async()=>{
  const result=await verifyOffline(dist);
  assert.equal(result.verified,original.files.length);
  assert.equal(result.bytes,original.files.reduce((n,row)=>n+row.bytes,0));
  const edited=structuredClone(original);
  const row=edited.files.find(r=>r.path==='service-worker.js');
  const path=join(dist,row.path),worker=await readFile(path);
  const altered=Buffer.concat([worker,Buffer.from('// injected qualification fault\n')]);
  row.bytes=altered.length;
  row.sha256=createHash('sha256').update(altered).digest('hex');
  try{
    await writeFile(path,altered);
    await save(edited);
    await assert.rejects(verifyOffline(dist),/complete generated template/);
  }finally{
    await writeFile(path,worker);
    await save(original);
  }
});

test('offline qualification rejects version substitution, duplicate rows, manifest extensions and unlisted files',async()=>{
  try{
    for(const edit of [{version:'wrong'},{files:original.files.toReversed()},{extra:true}]){
      await save({...original,...edit});
      await assert.rejects(verifyOffline(dist),/canonical manifest/);
    }
    await save({...original,files:[...original.files,original.files[0]]});
    await assert.rejects(verifyOffline(dist),/duplicate/);
  }finally{await save(original);}
  const extra=join(dist,'private.txt');
  try{
    await writeFile(extra,'');
    await assert.rejects(verifyOffline(dist),/membership/);
  }finally{await rm(extra);}
});

test('offline qualification rejects links even to byte-identical files and directories',async()=>{
  for(const path of [manifest,join(dist,'modules'),join(dist,'index.html'),dist]){
    const backup=join(dir,'backup');
    await rename(path,backup);
    try{
      await symlink(backup,path);
      await assert.rejects(verifyOffline(dist),/regular file|directory required/);
    }finally{
      await rm(path,{force:true});
      await rename(backup,path);
    }
  }
  await verifyOffline(dist);
});
