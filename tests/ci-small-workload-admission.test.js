// SPDX-License-Identifier: Apache-2.0
// Static tests only: original ZIPs are data; no archived source is executed.
import {test} from 'bun:test';
import {historicalControl} from './fixtures/historical-ci-controls.mjs';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,rm,symlink} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {hash,identity} from '../scripts/browser-dependencies.mjs';
import {qualifySmallReport,qualifySmallInputs} from '../scripts/ci-small-workload-admission.mjs';
import {qualifyHistoricalWorkload} from '../scripts/ci-historical-workload.mjs';
import {OWNER_CONTROLLED_MODEL} from '../scripts/browser-receipt-authority.mjs';
import {verifyBunSourceDelta} from '../scripts/bun-historical-bridge.mjs';
const ROOT=resolve(import.meta.dirname,'..');
const bridgeManifest=JSON.parse(await readFile(join(ROOT,'scripts/bun-historical-bridge.json')));
async function originalHostSource(path){
  // Static FX-PIPE fixture only. This retained copy matches the original
  // closed source pin and is never substituted into live admission.
  if(path==='modules/math/index.js')return readFile(join(ROOT,'tests/fixtures/horizon-004-reference',path));
  const candidate=await historicalControl(path),delta=bridgeManifest.files.find(row=>row.path===path);
  return delta?verifyBunSourceDelta(delta,candidate):candidate;
}
const entriesPromise=readFile(join(ROOT,'scripts/ci-small-workload-admissions.json'),'utf8').then(JSON.parse).then(r=>r.entries);
const reportsPromise=entriesPromise.then(entries=>entries.map(entry=>{
  const result=spawnSync('python3',['scripts/read-flight-owner-archive.py','--archive',entry.artifact.path,'--member',entry.report.member],
    {cwd:ROOT,encoding:'utf8',timeout:10000,maxBuffer:2*1024*1024});
  assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);
}));
async function put(root,path,data){await mkdir(dirname(join(root,path)),{recursive:true});await writeFile(join(root,path),data);}
function git(root,...args){
  const result=spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10000,maxBuffer:2*1024*1024,
    env:{...process.env,GIT_AUTHOR_DATE:'2026-01-01T00:00:00Z',GIT_COMMITTER_DATE:'2026-01-01T00:00:00Z'}});
  assert.equal(result.status,0,result.stderr);return result.stdout.trim();
}
// The isolated synthetic repository makes source-bound mutation tests portable
// to a shallow CI checkout. Actual historical artifact identities are tested
// separately below; these synthetic commits are never execution evidence.
async function sourceFixture(index=0,{beforeCommit}={}){
  const entry=structuredClone((await entriesPromise)[index]),archive=(await reportsPromise)[index];
  const report=structuredClone(archive.members[entry.report.member].json);
  const root=await mkdtemp(join(tmpdir(),'small-workload-contract-'));
  try{
    const paths=new Set(['MODULES.json',...entry.subset.files.map(r=>r.path),...entry.sourceBindings.map(r=>r.path),...entry.subset.originalBuild.map(r=>r.path)]);
    // Original synthetic Node-domain source fixtures remain immutable in
    // meaning; native test imports are independently reversed byte for byte.
    for(const path of paths)await put(root,path,await originalHostSource(path));
    if(entry.subset.catalogue.modules.math){
      const catalogue=JSON.parse(await readFile(join(root,'MODULES.json')));
      catalogue.modules.math.description=entry.subset.catalogue.modules.math.description;
      await put(root,'MODULES.json',JSON.stringify(catalogue));
    }
    // Build sources are inert fixture bytes, not an assertion that today's
    // changed build scripts were the historical producer's build scripts.
    for(const row of entry.subset.originalBuild)row.sha256=hash(await readFile(join(root,row.path)));
    if(beforeCommit)await beforeCommit({root,entry,report});
    git(root,'init','-q','--object-format=sha1');git(root,'add','--','.');
    git(root,'-c','user.name=Static Test Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null','commit','-qm','Synthetic static admission fixture');
    entry.producer.sha=git(root,'rev-parse','HEAD');report.sourceHead=entry.producer.sha;
    for(const row of entry.subset.files)await put(root,'dist/'+row.path,await readFile(join(root,row.path)));
    return {entry,root,producerSHA:entry.producer.sha,report,requestedEnvironment:structuredClone(entry.environment)};
  }catch(error){await rm(root,{recursive:true,force:true});throw error;}
}
async function withFixture(index,fn,options){const f=await sourceFixture(index,options);try{return await fn(f);}finally{await rm(f.root,{recursive:true,force:true});}}

test('three actual original archives retain exact bytes, complete report identity and original terminal assertions',async()=>{
  const entries=await entriesPromise,reports=await reportsPromise;assert.equal(entries.length,3);
  for(let i=0;i<entries.length;i++){
    const entry=entries[i],archive=reports[i],reported=archive.members[entry.report.member],before=structuredClone(reported.json);
    assert.equal(archive.archiveSHA256,entry.artifact.sha256);assert.equal(reported.sha256,entry.report.sha256);
    assert.equal(identity(reported.json),entry.report.identity);assert.equal(qualifySmallReport(entry,reported.json),true);
    assert.deepEqual(reported.json,before);assert.equal(reported.json.sourceHead,'e1bbcab0e67ebd1739d7a306f0b3fc01850dda10');
    assert.notEqual(reported.json.sourceHead,entry.producer.integratedSHA,'tested synthetic merge is not relabeled as integration');
  }
});

test('each unchanged closed fixture qualifies with stable fingerprints and no browser execution fields',async()=>{
  for(let i=0;i<3;i++)await withFixture(i,async f=>{
    const first=await qualifySmallInputs(f),second=await qualifySmallInputs(f);
    assert.equal(first.ok,true);assert.equal(first.fingerprint,identity(first.inputs));assert.deepEqual(first,second);
    assert.equal(first.inputs.files.length,f.entry.subset.files.length);assert.equal(Object.hasOwn(first,'executed'),false);
  });
});

test('original small evidence reaches only REUSED with zero cycles through the final owner gate',async()=>{
  const entries=await entriesPromise,reports=await reportsPromise;
  for(let i=0;i<3;i++)await withFixture(i,async f=>{
    const entry=entries[i],archive=reports[i],member=archive.members[entry.report.member];
    const metadata=JSON.parse(await readFile(join(ROOT,entry.metadata.path),'utf8'));
    const mergedPR=JSON.parse(await readFile(join(ROOT,entry.mergedPRMetadata.path),'utf8'));
    const artifact=metadata.artifacts.artifacts.find(a=>a.id===entry.artifact.id);
    // These are unit-test observations, not a live authority or GitHub API probe.
    // The actual original records and report remain byte-pinned independently.
    const input={entry,run:metadata.run,job:metadata.jobs.jobs.find(j=>j.id===entry.execution.jobId),artifact,originalArtifact:artifact,
      report:member.json,reportSHA256:member.sha256,archiveSHA256:archive.archiveSHA256,
      originalSources:structuredClone(entry.sourceBindings),currentSources:structuredClone(entry.sourceBindings),
      originalTree:entry.producer.tree,integratedTree:entry.producer.integratedTree,mergedPR,
      requestedEnvironment:structuredClone(entry.environment),authority:{ok:true,governanceModel:OWNER_CONTROLLED_MODEL},
      smallInputs:await qualifySmallInputs(f),smallReportValidator:qualifySmallReport,
      currentTargetBindings:await Promise.all(entry.targetBindings.map(async row=>({path:row.path,sha256:hash(await originalHostSource(row.path))}))),now:Date.now()};
    const result=qualifyHistoricalWorkload(input);
    assert.equal(result.status,'REUSED');assert.equal(result.executed,false);assert.equal(result.execute,false);assert.equal(result.cycles,0);
    assert.equal(result.humanReview,false);assert.equal(result.originalProducer.sha,entry.producer.sha);
    assert.equal(result.inputContract,'PINNED_CLOSED_PACKAGE_SUBSET_V1');assert.match(result.performance,/ARCHIVAL/);
    const targetChange=structuredClone({...input,smallReportValidator:undefined});targetChange.smallReportValidator=qualifySmallReport;
    targetChange.currentTargetBindings[0].sha256='1'.repeat(64);assert.throws(()=>qualifyHistoricalWorkload(targetChange),/target changed/);
    const override={...input,targetEnvironmentOverrides:{TZ:'Pacific/Auckland'}};assert.throws(()=>qualifyHistoricalWorkload(override),/environment override/);
    input.archiveSHA256='0'.repeat(64);assert.throws(()=>qualifyHistoricalWorkload(input),/artifact digest differs/);
  });
});

test('relevant source and actual packaged bytes reject independently',async()=>{
  for(const prefix of ['','dist/'])await withFixture(0,async f=>{
    const path=prefix+'modules/blit/index.js';await put(f.root,path,(await readFile(join(f.root,path),'utf8'))+'\n// mutation\n');
    await assert.rejects(qualifySmallInputs(f),/source\/packaged bytes changed/);
  });
});

test('VJS-R002 source, distribution and catalogue each invalidate the historical FX-PIPE fixture',async()=>{
  const index=(await entriesPromise).findIndex(e=>e.workflow==='.github/workflows/fx-pipe-001.yml');
  for(const path of ['modules/math/index.js','dist/modules/math/index.js','MODULES.json']){
    await withFixture(index,async f=>{
      await put(f.root,path,await readFile(join(ROOT,path.replace(/^dist\//,''))));
      await assert.rejects(qualifySmallInputs(f),path==='MODULES.json'?/module contract changed/:/source\/packaged bytes changed/);
    });
  }
});

test('changed harness, source-bound contract and removed host pins reject',async()=>{
  for(const pick of [e=>e.harness,e=>e.sourceBindings.find(r=>r.path.startsWith('docs/')).path])await withFixture(0,async f=>{
    const path=pick(f.entry);await put(f.root,path,(await readFile(join(f.root,path),'utf8'))+'\nchanged\n');
    await assert.rejects(qualifySmallInputs(f),/host input changed/);
  });
  await withFixture(0,async f=>{f.entry.sourceBindings=[];await assert.rejects(qualifySmallInputs(f),/host source inventory missing/);});
});

test('browser, runtime, declared flags and catalogue contract changes reject',async()=>{
  for(const field of ['node','chromium','playwright','runnerImage','browserContext'])await withFixture(0,async f=>{
    f.requestedEnvironment[field]='changed';await assert.rejects(qualifySmallInputs(f),/environment changed/);
  });
  for(const mutate of [c=>c.modules.blit.depends.push('external'),c=>c.modules.blit.entry='modules/elsewhere/index.js',c=>c.release='future'])await withFixture(0,async f=>{
    const path='MODULES.json',catalogue=JSON.parse(await readFile(join(f.root,path),'utf8'));mutate(catalogue);
    await put(f.root,path,JSON.stringify(catalogue));await assert.rejects(qualifySmallInputs(f),/module contract changed/);
  });
});

test('new source assets, new packaged assets and symlink substitution cannot silently qualify',async()=>{
  for(const prefix of ['','dist/'])await withFixture(0,async f=>{
    await put(f.root,prefix+'demos/blit-lab/new-texture.png','unclassified asset');await assert.rejects(qualifySmallInputs(f),/new or missing/);
  });
  await withFixture(0,async f=>{
    const path=join(f.root,'dist/modules/blit/index.js');await rm(path);await symlink(join(f.root,'modules/blit/index.js'),path);
    await assert.rejects(qualifySmallInputs(f),/symlink/);
  });
});

test('computed imports and static imports escaping admitted roots reject even in a repinned synthetic producer',async()=>{
  for(const addition of ['\nimport(globalThis.unreviewedModule);\n','\nimport "../outside/index.js";\n']){
    await withFixture(0,async f=>{await assert.rejects(qualifySmallInputs(f),/unknown closed dependency|escapes closed roots/);},{beforeCommit:async({root,entry,report})=>{
      const path='modules/blit/index.js',bytes=(await readFile(join(root,path),'utf8'))+addition;await put(root,path,bytes);
      entry.subset.files.find(row=>row.path===path).sha256=hash(bytes);report.sourceSHA256[path]=hash(bytes);
    }});
  }
});

test('unrelated documentation and out-of-closure assets do not invalidate an independently closed fixture',async()=>{
  await withFixture(0,async f=>{
    const before=await qualifySmallInputs(f);
    await put(f.root,'docs/unrelated-recovery.md','different explanatory journal');
    await put(f.root,'dist/docs/unrelated-recovery.md','unconsumed output outside the audited roots');
    await put(f.root,'modules/unrelated/texture.png','not imported or requested by this closed fixture');
    assert.deepEqual(await qualifySmallInputs(f),before);
  });
});

test('missing terminal state, changed requests and failed original assertions reject',async()=>{
  const entries=await entriesPromise,reports=await reportsPromise;
  const cases=[
    [0,r=>r.frames.recovered.canvasHash++],[0,r=>r.frames.original.nonBlack=0],[0,r=>r.frames.moved.report.spriteX++],
    [1,r=>r.frames.scrolled.report.sourceIntact=false],[1,r=>r.frames.bypass.report.active=true],[1,r=>delete r.frames.reset],
    [2,r=>r.full.float32ByteParity=false],[2,r=>r.full.vertices=3],[2,r=>r.shrink.vertices=384],
    [0,r=>r.requests.push('https://example.invalid/unadmitted')],[2,r=>r.localRequests.pop()],[0,r=>r.errors.push('failed assertion')]
  ];
  for(const [index,mutate] of cases){const entry=entries[index],report=structuredClone(reports[index].members[entry.report.member].json);mutate(report);assert.throws(()=>qualifySmallReport(entry,report));}
});
