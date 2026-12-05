// SPDX-License-Identifier: Apache-2.0
// Three independently inspected, closed presentation fixtures. This module
// validates input equivalence; authenticated execution/artifacts are checked by
// ci-historical-workload. It never imports a harness or starts a browser.
import {readFile,readdir,lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {hash,identity,assetDependencies,resolveLocal} from './browser-dependencies.mjs';
import {projectBunHistoricalRows} from './bun-historical-bridge.mjs';

const CONTRACT='PINNED_CLOSED_PACKAGE_SUBSET_V1';
const definitions={
  'blit-001.yml':{harness:'scripts/blit-browser.mjs',roots:['demos/blit-lab/','modules/blit/'],entries:['demos/blit-lab/index.html']},
  'copper-001.yml':{harness:'scripts/copper-browser.mjs',roots:['demos/copper-lab/','modules/copper/','modules/blit/'],entries:['demos/copper-lab/index.html']},
  'fx-pipe-001.yml':{harness:'scripts/fx-pipe-browser.mjs',roots:['modules/fx-pipe/','modules/integer-math/','modules/render-webgl/','modules/math/'],entries:['modules/fx-pipe/index.js','modules/integer-math/index.js','modules/render-webgl/index.js']}
};
const need=(v,m)=>{if(!v)throw Error(m);};
const same=(a,b,m)=>need(identity(a)===identity(b),m);
const safe=p=>typeof p==='string'&&/^[A-Za-z0-9._/-]+$/.test(p)&&!p.startsWith('/')&&!p.split('/').some(s=>!s||s==='.'||s==='..');
function definition(entry){
  const d=definitions[entry.workflow?.split('/').at(-1)];
  need(d&&entry.inputContract===CONTRACT&&entry.harness===d.harness,'unsupported closed fixture');
  same(entry.subset.roots,d.roots,'closed fixture root substitution');
  same(entry.subset.entries,d.entries,'closed fixture entry substitution');
  return d;
}
function git(root,...args){
  const r=spawnSync('git',args,{cwd:root,timeout:30000,maxBuffer:16*1024*1024});
  need(!r.error&&r.status===0,'original Git input unavailable');return r.stdout;
}
async function bytes(root,path){
  need(safe(path),'unsafe closed input path');let next=root;
  for(const component of path.split('/')){next=join(next,component);need(!(await lstat(next)).isSymbolicLink(),'symlink in closed inputs');}
  const stat=await lstat(next);need(stat.isFile()&&stat.size<=1024*1024,'closed input exceeds bound');return readFile(next);
}
async function names(root,prefix){
  const output=[];
  async function visit(path){
    for(const row of await readdir(join(root,path),{withFileTypes:true})){
      need(!row.isSymbolicLink(),'symlink in closed inventory');const p=path+'/'+row.name;
      if(row.isDirectory())await visit(p);else{need(row.isFile(),'nonregular closed input');output.push(p);need(output.length<=128,'closed inventory exceeds bound');}
    }
  }
  await visit(prefix.replace(/\/$/,''));return output;
}

export function qualifySmallReport(entry,report){
  definition(entry);need(report.sourceHead===entry.producer.sha&&report.chromium===entry.environment.chromium,'small report producer/environment differs');
  const requests=report.requests??report.localRequests;
  need(Array.isArray(requests)&&requests.length>0&&requests.every(p=>p.startsWith('/VANILLAJS/')),'small report request scope differs');
  same([...new Set(requests)].sort(),entry.subset.observedRequests,'original request inventory differs');
  if(entry.workflow.endsWith('/fx-pipe-001.yml')){
    need(report.kind==='qsol.vanillajs.fx-pipe-001.webgl.v1'&&report.full?.float32ByteParity===true&&report.full.quads===64&&report.full.vertices===384&&report.full.nonBackground>100&&report.shrink?.vertices===3,'incomplete FX terminal report');
  }else{
    need(Array.isArray(report.errors)&&report.errors.length===0,'original canvas errors');
    const f=report.frames;need(f?.original?.nonBlack>30000,'empty original canvas');
    if(entry.workflow.endsWith('/blit-001.yml')){
      need(report.kind==='qsol.vanillajs.blit.browser.v1'&&f.original.colors>=4&&f.original.report.planes===4&&
        f.moved.report.spriteX===f.original.report.spriteX+19&&f.moved.canvasHash!==f.original.canvasHash&&
        f.copied.report.mode==='overlap'&&f.copied.canvasHash!==f.moved.canvasHash&&
        f.recovered.canvasHash===f.original.canvasHash&&f.recovered.report.retainedBytes===f.original.report.retainedBytes,'incomplete BLIT terminal report');
    }else{
      need(report.kind==='qsol.vanillajs.copper.browser.v1'&&f.original.report.commands===36&&f.original.report.sourceIntact===true&&
        f.bypass.report.commands===0&&f.bypass.report.active===false&&f.bypass.canvasHash!==f.original.canvasHash&&
        f.restored.canvasHash===f.original.canvasHash&&f.scrolled.report.offset===1&&f.scrolled.report.sourceIntact===true&&
        f.scrolled.canvasHash!==f.original.canvasHash&&f.reset.canvasHash===f.original.canvasHash&&
        f.reset.report.retainedBytes===f.original.report.retainedBytes,'incomplete COPPER terminal report');
    }
  }
  return true;
}

export async function qualifySmallInputs({entry,root,producerSHA,report,requestedEnvironment,sourceBridge}){
  const d=definition(entry);need(producerSHA===entry.producer.sha,'closed input producer differs');
  same(requestedEnvironment,entry.environment,'closed fixture environment changed');
  qualifySmallReport(entry,report);
  need(Array.isArray(entry.sourceBindings)&&entry.sourceBindings.some(r=>r.path===d.harness),'closed host source inventory missing');
  for(const r of entry.sourceBindings){
    const actual={path:r.path,sha256:hash(await bytes(root,r.path))};
    const candidate=sourceBridge?projectBunHistoricalRows(sourceBridge,[actual])[0]:actual;
    need(safe(r.path)&&hash(git(root,'show',producerSHA+':'+r.path))===r.sha256&&
      candidate.sha256===r.sha256,'closed host input changed: '+r.path);
  }
  const rows=entry.subset.files;
  need(Array.isArray(rows)&&rows.length>0&&rows.length<=128&&new Set(rows.map(r=>r.path)).size===rows.length,'invalid closed source inventory');
  for(const r of rows)need(safe(r.path)&&d.roots.some(p=>r.path.startsWith(p))&&/^[a-f0-9]{64}$/.test(r.sha256),'invalid closed source binding');
  const expected=rows.map(r=>r.path).sort();
  const oldNames=git(root,'ls-tree','-r','--name-only',producerSHA,'--',...d.roots).toString().trim().split('\n').filter(Boolean).sort();
  same(oldNames,expected,'original closed inventory differs');
  same((await Promise.all(d.roots.map(p=>names(root,p)))).flat().sort(),expected,'new or missing closed source asset');
  same((await Promise.all(d.roots.map(p=>names(join(root,'dist'),p)))).flat().sort(),expected,'new or missing closed packaged asset');
  const sources={};
  for(const r of rows){
    const old=git(root,'show',producerSHA+':'+r.path),current=await bytes(root,r.path),packaged=await bytes(root,'dist/'+r.path);
    need(hash(old)===r.sha256&&hash(current)===r.sha256&&hash(packaged)===r.sha256,'closed source/packaged bytes changed: '+r.path);
    sources[r.path]=old.toString('utf8');
  }
  // All old build inputs are pinned. Source inspection established that these
  // roots are copied without transformation; current output is checked byte for
  // byte above, so changes to unrelated help/worker generation are not ignored
  // by changed-file heuristics. These contexts block workers and never import
  // the offline registrar or fetch the global manifest.
  need(Array.isArray(entry.subset.originalBuild)&&entry.subset.originalBuild.length>=6,'missing original build provenance');
  for(const r of entry.subset.originalBuild)need(safe(r.path)&&hash(git(root,'show',producerSHA+':'+r.path))===r.sha256,'original build transformation changed');
  const harness=await bytes(root,d.harness);
  need(harness.includes("serviceWorkers:'block'")&&!harness.includes('service-worker.js'),'closed worker domain not established');
  const queue=[...d.entries],seen=new Set(),edges=[];
  while(queue.length){
    const p=queue.shift();if(seen.has(p))continue;seen.add(p);need(sources[p]!==undefined,'dependency escapes closed roots');
    const deps=assetDependencies(p,sources[p]);need(deps.issues.length===0,'unknown closed dependency: '+p+': '+deps.issues.join(', '));
    for(const spec of deps.imports){const target=resolveLocal(p,spec);edges.push([p,target]);queue.push(target);}
  }
  same([...seen].sort(),expected,'unreachable or unclassified closed source asset');
  const oldCatalogue=JSON.parse(git(root,'show',producerSHA+':MODULES.json'));
  const currentCatalogue=JSON.parse(await bytes(root,'MODULES.json'));
  const subset=c=>({schemaVersion:c.schemaVersion,release:c.release,modules:Object.fromEntries(Object.entries(c.modules).filter(([,m])=>expected.includes(m.entry)))});
  same(subset(oldCatalogue),subset(currentCatalogue),'closed module contract changed');
  same(subset(oldCatalogue),entry.subset.catalogue,'original closed module contract differs');
  for(const [p,h] of Object.entries(report.sourceSHA256))need(hash(git(root,'show',producerSHA+':'+p))===h,'original report source hash differs');
  const inputs={contract:CONTRACT,files:rows,edges:edges.sort(),catalogue:entry.subset.catalogue,environment:requestedEnvironment,hostSources:entry.sourceBindings};
  return {ok:true,contract:CONTRACT,fingerprint:identity(inputs),inputs};
}
