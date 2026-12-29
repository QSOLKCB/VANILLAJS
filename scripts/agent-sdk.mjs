// SPDX-License-Identifier: Apache-2.0
// A separate, reproducible SDK. Only native imports of this adapter enter the module set.
import assert from 'node:assert/strict';
import {mkdir,writeFile,lstat,readdir,readFile} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {describeAgent} from '../api/agent/index.js';
import {hash} from './browser-dependencies.mjs';
import {catalogue,source} from './agent-catalogue.mjs';

const encode=data=>Buffer.from(JSON.stringify(data,null,2)+'\n');
const entry='api/agent/index.js';

export async function sdkFiles(){
  const rows=await catalogue(),contract=describeAgent();
  const api=rows.find(r=>r.kind==='api'&&r.entry===entry);
  const selected=api.closure.slice().sort();
  const files=new Map(),modules={},identity=[];
  const records=[api,...selected.map(id=>rows.find(r=>r.kind==='module'&&r.id===id))];
  const entries=new Set(records.slice(1).map(r=>r.entry));
  for(const row of records){
    assert.ok(row===api||row.environment==='pure-js','SDK needs pure modules');
    assert.ok(row.imports.every(s=>s.kind==='import-statement'&&entries.has(s.path)),'Unexpected SDK import');
    const data=await source(row.entry);
    assert.equal(hash(data),row.sha256,'Source changed during assembly');
    files.set(row.entry,data);
    if(row===api)continue;
    const {id,entry,environment,status,description,depends}=row;
    modules[id]={entry,environment,status,description,depends};
    identity.push([entry,row.sha256]);
  }
  assert.equal(hash(JSON.stringify(identity)),contract.engine.modulesSha256,
    'Agent module sources changed. Review the engine build and module digests.');
  for(const path of ['LICENSE','NOTICE','docs/AGENT_ENGINE.md','scripts/agent-run.mjs','scripts/js-runtime.mjs'])
    files.set(path,await source(path));
  files.set('MODULES.json',encode({format:'qsol.vanillajs.agent.modules.v1',modules}));
  files.set('contract.json',encode(contract));
  for(const [name,request] of Object.entries(contract.examples))files.set('examples/'+name+'.json',encode(request));
  const manifest={format:'qsol.vanillajs.agent.sdk.v1',entry,engine:contract.engine,
    files:[...files.keys()].sort().map(path=>({path,bytes:files.get(path).length,sha256:hash(files.get(path))}))};
  files.set('manifest.json',encode(manifest));
  return files;
}

export async function packageSdk(destination){
  const files=await sdkFiles(),base=resolve(destination);
  await mkdir(base); // Deliberately exclusive, including an existing empty directory.
  for(const [path,data] of files){
    const target=join(base,path);
    await mkdir(dirname(target),{recursive:true});
    await writeFile(target,data,{flag:'wx'});
  }
  return verifySdk(base);
}

// Build the expected inventory independently of candidate paths and digests.
// Never import the candidate or follow its links while checking it.
export async function verifySdk(destination){
  const files=await sdkFiles(),base=resolve(destination);
  assert.ok((await lstat(base)).isDirectory(),'SDK directory required');
  const expected=new Map([['',new Set()]]);
  let bytes=0;
  for(const [path,data] of files){
    bytes+=data.length;
    let dir='';
    const parts=path.split('/');
    for(const name of parts.slice(0,-1)){
      expected.get(dir).add(name);
      dir=dir?dir+'/'+name:name;
      if(!expected.has(dir))expected.set(dir,new Set());
    }
    expected.get(dir).add(parts.at(-1));
  }
  for(const [dir,names] of expected){
    const members=await readdir(join(base,dir),{withFileTypes:true});
    assert.equal(members.length,names.size,'SDK membership mismatch');
    for(const item of members){
      const path=dir?dir+'/'+item.name:item.name;
      assert.ok(names.has(item.name),'Unexpected SDK member');
      if(expected.has(path))assert.ok(item.isDirectory(),'SDK directory required');
      else{
        const file=join(base,path),data=files.get(path);
        assert.ok(item.isFile()&&(await lstat(file)).size===data.length,'SDK file or size mismatch');
        assert.ok(data.equals(await readFile(file)),'SDK content mismatch');
      }
    }
  }
  return {entry,files:files.size,bytes,manifestSha256:hash(files.get('manifest.json'))};
}
