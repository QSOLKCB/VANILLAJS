// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,symlink,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {root,validateCatalogue} from '../scripts/validate-agent-catalog.mjs';
import {spawnSync} from 'node:child_process';
import {catalogue,search,closure} from '../scripts/agent-catalogue.mjs';
import {packageSdk,verifySdk} from '../scripts/agent-sdk.mjs';
import {AGENT_MAX_BYTES,describeAgent,runAgent} from '../api/agent/index.js';
import {QUALIFIED_BUN} from '../scripts/js-runtime.mjs';

test('agent module catalogue containment is checked before parsing outside bytes',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'agent-link-')),base=join(dir,'source');
  try{
    await mkdir(base);
    await writeFile(join(dir,'outside'),'not even JSON');
    await symlink(join(dir,'outside'),join(base,'MODULES.json'));
    const json=async name=>JSON.parse(await readFile(join(root,'agents',name)));
    await assert.rejects(validateCatalogue(await json('catalog.json'),await json('catalog.schema.json'),base),
      /escaping symlink MODULES.json/);
  }finally{await rm(dir,{recursive:true,force:true});}
});

function cli(args,input='',cwd=root,entry='scripts/agent.mjs',code=0){
  const p=spawnSync(process.execPath,[entry,...args],{cwd,input,timeout:20000});
  assert.equal(p.status,code,p.error?.message??p.stderr.toString());
  assert.equal(p.stderr.length,0,p.stderr.toString());
  const lines=p.stdout.toString().trim().split('\n');
  assert.equal(lines.length,1);
  return JSON.parse(lines[0]);
}
test('agent discovery joins validated workflows, modules, APIs, research and recipe roots',async()=>{
  const rows=await catalogue();
  const by=(kind,id)=>rows.find(r=>r.kind===kind&&r.id===id);
  const c=JSON.parse(await readFile(join(root,'MODULES.json')));
  for(const [kind,items] of [['recipe',c.recipes],['module',c.modules],['experiment',c.experiments]]){
    assert.deepEqual(rows.filter(r=>r.kind===kind).map(r=>r.id),Object.keys(items).sort());
  }
  for(const row of rows){
    for(const name of row.closure){
      for(const dep of c.modules[name].depends){
        assert.ok(row.closure.includes(dep)&&row.closure.indexOf(dep)<row.closure.indexOf(name));
      }
    }
  }
  assert.deepEqual(search(rows,'AuDioFrame').map(r=>r.id),['audio-bridge']);
  assert.deepEqual(search(rows,'no such exported name'),[]);
  assert.ok(by('module','terrain-region').directTests.includes('tests/agent-engine.test.js'));
  assert.ok(by('module','terrain').requiredBy.includes('terrain-region'));
  assert.ok(by('api','agent').exports.includes('runAgent'));
  assert.ok(by('api','audio').closure.includes('audio2d'));
  assert.ok(by('workflow','horizon').closure.includes('replay-audit'));
  assert.equal(by('experiment','arch-omi').status,'research-experiment');
  assert.deepEqual(by('module','interop-three').imports.filter(s=>s.kind==='dynamic-import')
    .map(s=>s.path),['vendor/three/build/three.module.js']);
  assert.throws(()=>closure({a:{depends:['a']}},['a']),/cycle/);
  assert.throws(()=>closure({a:{depends:['constructor']}},['a']),/Unknown/);
  assert.throws(()=>closure({a:{depends:['x','x']}},['a']),/Invalid/);
});

test('agent CLI is caller-directory independent with one JSON response and nonzero failures',async()=>{
  const path=join(root,'scripts/agent.mjs');
  const inspected=cli(['inspect','module','terrain-region'],'',tmpdir(),path);
  assert.deepEqual(inspected.runtime,QUALIFIED_BUN);
  assert.deepEqual(inspected.result.closure,['math','terrain','terrain-region']);
  assert.ok(cli(['list']).result.some(r=>r.kind==='workflow'&&r.id==='horizon'));
  assert.deepEqual(cli(['contract']).result,describeAgent());
  assert.equal(cli(['search','audioFrame']).result[0].id,'audio-bridge');
  const example=cli(['example','compare']);
  const text=JSON.stringify(example);
  assert.deepEqual(cli(['run'],text),{...await runAgent(text),runtime:QUALIFIED_BUN});
  for(const [args,input,code] of [
    [['run'],'','SIZE'],[['run'],Buffer.from([0xff]),'UTF8'],[['run'],'not JSON','JSON'],
    [['run'],' '.repeat(AGENT_MAX_BYTES+1),'SIZE'],[['run','extra'],'','USAGE'],
    [['example','constructor'],'','UNKNOWN'],[['inspect','module','../../LICENSE'],'','UNKNOWN'],
    [['search','a'.repeat(129)],'','USAGE'],[['exec','echo'],'','USAGE']]){
    const result=cli(args,input,root,path,1);
    assert.equal(result.ok,false);
    assert.equal(result.error.code,code);
  }
});

test('standalone Agent SDK is reproducible, complete, native and verifiable without executing candidates',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'agent-sdk-'));
  const a=join(dir,'first'),b=join(dir,'second');
  try{
    const report=await packageSdk(a);
    assert.deepEqual(report,cli(['pack',b]).result);
    assert.deepEqual(report,cli(['verify',b]).result);
    await assert.rejects(packageSdk(a),/EEXIST/);
    const manifest=JSON.parse(await readFile(join(a,'manifest.json')));
    assert.equal(manifest.files.length+1,report.files);
    assert.ok(manifest.files.every(x=>!/^demos|^vendor|^tests|^evidence|^agents/.test(x.path)));
    const modules=JSON.parse(await readFile(join(a,'MODULES.json'))).modules;
    assert.equal(Object.keys(modules).length,17);
    for(const spec of Object.values(modules)){
      assert.equal(spec.environment,'pure-js');
      assert.ok(spec.depends.every(name=>Object.hasOwn(modules,name)));
      assert.deepEqual(await readFile(join(a,spec.entry)),await readFile(join(root,spec.entry)));
    }
    const sdk=await import(join(a,report.entry));
    for(const name of Object.keys(describeAgent().examples)){
      const text=await readFile(join(a,'examples',name+'.json'),'utf8');
      const reference=await runAgent(text);
      assert.deepEqual(await sdk.runAgent(text),reference);
      assert.deepEqual(cli([],text,a,'scripts/agent-run.mjs'),{...reference,runtime:QUALIFIED_BUN});
    }
    await writeFile(join(a,'extra'),'unexpected');
    await assert.rejects(verifySdk(a),/membership/);
    await rm(join(a,'extra'));
    await mkdir(join(a,'empty'));
    await assert.rejects(verifySdk(a),/membership/);
    await rm(join(a,'empty'),{recursive:true});
    const module=join(a,report.entry);
    const changed=await readFile(module);
    changed[0]^=1;
    await writeFile(module,changed);
    await assert.rejects(verifySdk(a),/content mismatch/);
    await rm(module);
    await assert.rejects(verifySdk(a),/membership/);
    await symlink(join(b,report.entry),module);
    await assert.rejects(verifySdk(a),/file or size/);
    await writeFile(join(b,'manifest.json'),'{}');
    assert.equal(cli(['verify',b],'',root,'scripts/agent.mjs',1).error.code,'TOOL');
  }finally{await rm(dir,{recursive:true,force:true});}
});
