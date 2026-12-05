// SPDX-License-Identifier: Apache-2.0
// Bounded functional observations, not a performance or cross-environment claim.
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {hash,gitBlob,identity,validateInventory,assetDependencies,resolveLocal} from './browser-dependencies.mjs';
import {applyLiveProfile} from './browser-cache-profile.mjs';
import {packageProvenance} from './browser-package-provenance.mjs';

export const ENDURANCE_DOMAIN='qsol.vanillajs.endurance.functional-blocked-worker.v1';
export const ENDURANCE_ENTRIES=Object.freeze({horizon:'demos/horizon-lab/',racing:'demos/racing-lab/',
  'block-arena':'demos/block-arena-lab/','weapon-feel':'demos/weapon-feel-lab/',
  'sprite-foundry':'demos/sprite-foundry/','game-maker':'demos/game-maker-lab/',
  'narrative-foundry':'demos/narrative-foundry/',demoscene:'demos/demoscene-lab/'});
export const EXECUTION_PINS=Object.freeze({
  'scripts/lab-endurance.mjs':'2d526d34de59c44a1f25d78db70007969f4d5ddd27f3eb19ad8b3add5b9194d0',
  'scripts/lab-endurance-plan.mjs':'27579628bfb188f53b7842196c7b7785f2bec27e853121dc18ff24cb625ff590'
});
export const REGISTER_SHA256='9d17c57a7c03a5b05c36556b712c8f5b2990a6cae4e358d217e378405eb24db9';
const row=(path,bytes)=>({path,sha256:hash(bytes),gitBlob:gitBlob(bytes)});
const original=path=>path.replace(/^demos\/[^/]+\/runtime-[a-f0-9]{64}\//,'');
const generated=path=>original(path)!==path;
const sorted=rows=>rows.sort((a,b)=>a.path.localeCompare(b.path));

export function catalogueProjection(catalogue,runtime){
  assert.ok(catalogue&&catalogue.modules&&typeof catalogue.modules==='object'&&!Array.isArray(catalogue.modules),'module catalogue object required');
  const entries=new Set(runtime.map(file=>original(file.path)));
  return {schemaVersion:catalogue.schemaVersion,
    modules:Object.fromEntries(Object.entries(catalogue.modules).filter(([,value])=>entries.has(value.entry)))};
}

export function manifestObservation(bytes,registerSource){
  assert.equal(hash(registerSource),REGISTER_SHA256,'unqualified offline registration behavior');
  assert.ok(bytes.length>0&&bytes.length<=2*1024*1024,'manifest observation budget');
  const manifest=JSON.parse(bytes);
  assert.ok(manifest&&Array.isArray(manifest.files),'manifest files required');
  validateInventory(manifest.files);
  assert.ok(manifest.files.some(f=>f.path==='service-worker.js'),'manifest registration predicate changed');
  // Exact pinned register.js observes only this predicate before Playwright's
  // existing serviceWorkers:block rejection. No manifest fields are exposed to
  // gameplay. Timing, memory pressure, screenshots and startup measurements are
  // retained as original observations and are not reproduced by this projection.
  return {schema:1,responseStatus:200,jsonFilesArray:true,serviceWorkerPresent:true,
    registration:'blocked-by-harness',registerSHA256:REGISTER_SHA256};
}

export function dependencyClosure({files,sources,plan,policy}){
  validateInventory(files);
  assert.ok(files.length<=4096,'endurance package member budget');
  assert.ok(plan.labs.length>0&&plan.labs.every(lab=>Object.hasOwn(ENDURANCE_ENTRIES,lab)),'unknown endurance lab');
  const inventory=new Map(files.map(file=>[file.path,file])),roots=plan.labs.map(lab=>ENDURANCE_ENTRIES[lab]);
  const queue=files.filter(file=>roots.some(root=>file.path.startsWith(root))).map(file=>file.path);
  for(const root of roots)assert.ok(queue.includes(root+'index.html'),'missing lab entry '+root);
  const seen=new Set(),edges=[],audits=[];
  while(queue.length){
    const path=queue.shift();if(seen.has(path))continue;seen.add(path);
    assert.ok(seen.size<=512&&edges.length<=16384,'endurance dependency closure budget');
    assert.ok(inventory.has(path),'missing endurance dependency: '+path);
    const source=sources[path];assert.equal(hash(source??''),inventory.get(path).sha256,'missing/mismatched dependency: '+path);
    if(!/\.(?:m?js|html|css)$/.test(path))continue;
    const sourcePath=original(path);
    if(/\.m?js$/.test(path)){
      assert.equal(policy.auditedRuntime[sourcePath],hash(source),'unqualified executable dependency: '+sourcePath);
      audits.push({path:sourcePath,sha256:hash(source)});
    }
    if(sourcePath==='offline/register.js'){
      assert.equal(hash(source),REGISTER_SHA256,'unqualified offline registration behavior');
      continue; // manifest observation is independently admitted above.
    }
    const opaque=policy.opaqueRuntime?.[sourcePath];
    if(opaque){
      assert.equal(opaque.sha256,hash(source),'stale explicit dependency registration: '+path);
      audits.push({path:sourcePath,sha256:hash(source),roots:opaque.roots,reason:opaque.reason});
      for(const target of opaque.roots){queue.push(target);edges.push([path,target]);}
      continue;
    }
    const deps=assetDependencies(path,Buffer.from(source).toString('utf8'));
    assert.deepEqual(deps.issues,[],'unknown endurance dependency closure: '+path+' '+deps.issues.join('; '));
    for(const spec of deps.imports){const target=resolveLocal(path,spec);queue.push(target);edges.push([path,target]);}
  }
  return {runtime:sorted(files.filter(file=>seen.has(file.path)).map(file=>({path:file.path,sha256:file.sha256}))),
    edges:edges.sort(),audits:sorted([...new Map(audits.map(a=>[a.path, a])).values()])};
}

async function inventory(root,prefix=''){
  const paths=[];
  for(const entry of await readdir(join(root,prefix),{withFileTypes:true})){
    assert.ok(!entry.isSymbolicLink(),'symlink in endurance package');
    const path=prefix+entry.name;
    if(entry.isDirectory())paths.push(...await inventory(root,path+'/'));
    else {assert.ok(entry.isFile(),'non-file in endurance package');paths.push(path);}
  }
  return paths.sort();
}

export async function executionInputs(root,plan,environment){
  const manifestBytes=await readFile(join(root,'dist/manifest.json')),manifest=JSON.parse(manifestBytes);
  assert.ok(manifestBytes.length<=2*1024*1024,'endurance manifest byte budget');
  validateInventory(manifest.files);
  assert.deepEqual((await inventory(join(root,'dist'))).filter(p=>p!=='manifest.json'),manifest.files.map(f=>f.path).sort(),
    'endurance package inventory changed');
  const sources={};
  for(const file of manifest.files){
    const bytes=await readFile(join(root,'dist',file.path));
    assert.equal(hash(bytes),file.sha256,'endurance package digest: '+file.path);
    assert.equal(bytes.length,file.bytes,'endurance package size: '+file.path);
    sources[file.path]=bytes;
  }
  const base=await readFile(join(root,'scripts/browser-reuse-policy.json'),'utf8');
  const policy=applyLiveProfile(base,JSON.parse(await readFile(join(root,'scripts/browser-cache-profile.json'),'utf8')));
  const closure=dependencyClosure({files:manifest.files,sources,plan,policy});
  const manifestView=manifestObservation(manifestBytes,sources['offline/register.js']);
  const harness=await Promise.all(Object.entries(EXECUTION_PINS).map(async([path,pin])=>{
    const file=row(path,await readFile(join(root,path)));assert.equal(file.sha256,pin,'unqualified endurance execution harness: '+path);return file;
  }));
  // Reconstruct all generated namespaces independently before selecting only
  // the source witnesses needed by this group's verified package bytes.
  const provenance=await packageProvenance({root,files:manifest.files});
  const htmlSources=new Map(provenance.metadata.packages.flatMap(pkg=>pkg.html).map(file=>[file.path,file]));
  const required=new Map(),add=file=>required.set(file.path,file);
  for(const runtime of closure.runtime){
    const path=original(runtime.path);
    if(htmlSources.has(path)){add(htmlSources.get(path));continue;}
    assert.notEqual(path,'service-worker.js','active worker cannot enter blocked-worker projection');
    const bytes=await readFile(join(root,path)),file=row(path,bytes);
    assert.equal(file.sha256,runtime.sha256,'packaged runtime does not match source '+runtime.path);
    if(generated(runtime.path))assert.equal(hash(sources[runtime.path]),hash(bytes),'generated copy mismatch');
    add(file);
  }
  const requirements=[];
  for(const [prefix,paths] of Object.entries(policy.contracts))if(closure.runtime.some(f=>original(f.path).startsWith(prefix)))
    for(const path of paths)if(!requirements.some(f=>f.path===path))requirements.push(row(path,await readFile(join(root,path))));
  const catalogue=JSON.parse(await readFile(join(root,'MODULES.json'),'utf8'));
  return {schema:2,domain:ENDURANCE_DOMAIN,plan,
    packageManifestSHA256:hash(manifestBytes),manifestObservation:manifestView,
    runtime:closure.runtime,dependencyEdges:closure.edges,dependencyAudits:closure.audits,
    sourceBindings:sorted([...required.values()]),buildBindings:provenance.metadata.generators,requirements:sorted(requirements),
    catalogue:catalogueProjection(catalogue,closure.runtime),harness:sorted(harness),environment};
}

export function functionalInputs(inputs){
  assert.equal(inputs.schema,2,'unknown endurance input schema');
  assert.equal(inputs.domain,ENDURANCE_DOMAIN,'unknown endurance observation domain');
  const {packageManifestSHA256,buildBindings,...functional}=inputs;
  assert.match(packageManifestSHA256,/^[a-f0-9]{64}$/,'original manifest identity required');
  assert.ok(Array.isArray(buildBindings)&&buildBindings.length>0,'original build provenance required');
  return functional;
}
export const executionFingerprint=inputs=>identity(functionalInputs(inputs));

export function reportComplete(report,inputs,sourceSHA){
  try{
    const {plan}=inputs;
    assert.equal(plan.iterations,1000,'only full endurance executions qualify');
    assert.equal(report.kind,'qsol.vanillajs.lab-endurance.v1');
    assert.equal(report.status,'PASS');assert.equal(report.sourceSHA,sourceSHA);
    assert.equal(report.group,plan.group);assert.equal(report.seed,plan.seed);
    assert.equal(report.requiredCyclesPerLab,plan.iterations);
    assert.equal(report.packageManifestSHA256,inputs.packageManifestSHA256);
    assert.equal(report.chromium,inputs.environment.chromium);
    assert.deepEqual(report.labs.map(l=>l.lab),plan.labs);
    for(const lab of report.labs){
      assert.equal(lab.status,'PASS');assert.equal(lab.required,plan.iterations);
      assert.equal(lab.completed,plan.iterations);assert.match(lab.digestSHA256,/^[a-f0-9]{64}$/);
      assert.deepEqual(lab.pixelProbes.map(p=>p.at),[1,plan.iterations]);
      assert.ok(lab.pixelProbes.every(p=>p.width>0&&p.height>0));
    }
    return true;
  }catch{return false;}
}
