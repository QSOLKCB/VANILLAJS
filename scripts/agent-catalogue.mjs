// SPDX-License-Identifier: Apache-2.0
// Names come from the repository inventories. User queries never become paths or imports.
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {root,localFile,validateCatalogue} from './validate-agent-catalog.mjs';
import {hash,resolveLocal} from './browser-dependencies.mjs';
import {assertQualifiedBun} from './js-runtime.mjs';
import {describeAgent} from '../api/agent/index.js';

export async function source(path){
  await localFile(path);
  return readFile(resolve(root,path));
}
const json=async path=>JSON.parse(await source(path));
export function closure(modules,roots){
  const pending=new Set(),done=new Set();
  function visit(id){
    assert.ok(typeof id==='string'&&Object.hasOwn(modules,id),'Unknown module dependency');
    assert.ok(!pending.has(id),'Module cycle at '+id);
    if(done.has(id))return;
    pending.add(id);
    const {depends}=modules[id];
    assert.ok(Array.isArray(depends)&&new Set(depends).size===depends.length,'Invalid dependencies for '+id);
    for(const name of [...depends].sort())visit(name);
    pending.delete(id);
    done.add(id);
  }
  for(const name of [...roots].sort())visit(name);
  return [...done];
}
export async function catalogue(){
  assertQualifiedBun();
  const map=await json('MODULES.json'), agents=await json('agents/catalog.json');
  await validateCatalogue(agents,await json('agents/catalog.schema.json'));
  const {modules,recipes,experiments}=map;
  const entries=new Map();
  for(const [id,m] of Object.entries(modules)){
    assert.ok(!entries.has(m.entry),'Duplicate module entry');
    entries.set(m.entry,id);
  }
  const scanner=new Bun.Transpiler({loader:'js',target:'browser',macro:false});
  const tests=new Map();
  for(const file of (await readdir(resolve(root,'tests'))).sort()){
    if(!file.endsWith('.test.js'))continue;
    const path='tests/'+file;
    for(const spec of scanner.scan((await source(path)).toString()).imports){
      if(spec.kind!=='import-statement'||!spec.path.startsWith('.'))continue;
      const entry=resolveLocal(path,spec.path);
      if(!tests.has(entry))tests.set(entry,new Set());
      tests.get(entry).add(path);
    }
  }
  const rows=[];
  async function apiDependencies(path,seen=new Set()){
    if(seen.has(path))return [];
    seen.add(path);
    const roots=[];
    for(const spec of scanner.scan((await source(path)).toString()).imports){
      if(spec.kind!=='import-statement')continue;
      const target=resolveLocal(path,spec.path);
      if(entries.has(target))roots.push(entries.get(target));
      else{
        assert.ok(target.startsWith('api/'),'Unregistered API import');
        roots.push(...await apiDependencies(target,seen));
      }
    }
    return roots;
  }
  async function code(kind,id,info){
    const {entry}=info,data=await source(entry);
    const scan=scanner.scan(data.toString());
    const imports=scan.imports.map(x=>({kind:x.kind,path:resolveLocal(entry,x.path)}));
    const direct=[];
    for(const row of imports){
      await localFile(row.path);
      if(row.kind==='import-statement'&&entries.has(row.path))direct.push(entries.get(row.path));
      else if(kind!=='api')assert.equal(row.kind,'dynamic-import','Unregistered static import in '+entry);
    }
    const roots=kind==='api'?await apiDependencies(entry):kind==='module'?[id]:direct;
    if(kind!=='api')assert.deepEqual([...new Set(direct)].sort(),[...info.depends].sort(),entry+' dependency drift');
    rows.push({kind,id,...info,sha256:hash(data),bytes:data.length,exports:scan.exports.sort(),
      imports,closure:closure(modules,roots),directTests:[...(tests.get(entry)??[])]});
  }
  for(const [id,m] of Object.entries(modules))await code('module',id,m);
  for(const [id,m] of Object.entries(experiments))await code('experiment',id,m);
  // Discover conventional public API entry points. Examples and helper files stay separate.
  for(const dir of (await readdir(resolve(root,'api'),{withFileTypes:true})).filter(d=>d.isDirectory())){
    if((await readdir(resolve(root,'api',dir.name))).includes('index.js'))
      await code('api',dir.name,{entry:'api/'+dir.name+'/index.js',status:'experimental'});
  }
  for(const [id,recipe] of Object.entries(recipes)){
    await localFile(recipe.entry);
    for(const key of recipe.research??[])assert.ok(Object.hasOwn(experiments,key),'Unknown experiment');
    rows.push({kind:'recipe',id,...recipe,closure:closure(modules,recipe.modules)});
  }
  for(const workflow of agents.workflows)
    rows.push({kind:'workflow',...workflow,closure:closure(modules,workflow.modules)});
  const contract=describeAgent();
  for(const [id,spec] of Object.entries(contract.operations))
    rows.push({kind:'operation',id,...spec,entry:'api/agent/index.js',closure:closure(modules,spec.modules)});
  for(const row of rows.filter(r=>r.kind==='module')){
    const uses=(kind,field)=>rows.filter(x=>x.kind===kind&&x[field].includes(row.id)).map(x=>x.id).sort();
    row.requiredBy=uses('module','depends');
    row.recipes=uses('recipe','modules');
    row.workflows=uses('workflow','modules');
    row.operations=uses('operation','modules');
  }
  const key=row=>row.kind+'/'+row.id;
  rows.sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
  return rows;
}
export function search(rows,term=''){
  const q=term.toLowerCase();
  return rows.filter(r=>[r.id,r.kind,r.description,r.title,r.entry,...(r.exports??[])]
    .some(text=>text?.toLowerCase().includes(q)))
    .map(({kind,id,entry,status,environment,title,description})=>({kind,id,entry,status,environment,title,description}));
}
