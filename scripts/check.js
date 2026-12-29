import {readdir,readFile} from 'node:fs/promises';
import {resolve,dirname,relative} from 'node:path';
import assert from 'node:assert/strict';
import {verifyThreeVendor} from './verify-three-vendor.mjs';
import {checkJavaScript} from './js-syntax.mjs';
import {verifyGameMakerRuntime} from './game-maker-runtime.mjs';
import {verifyHorizonRaceRuntime} from './horizon-race-runtime.mjs';
import {verifyFPSSource} from './fps-source-identity.mjs';
await verifyFPSSource();
await verifyGameMakerRuntime();
await verifyHorizonRaceRuntime();
const root=resolve(import.meta.dirname,'..');
await verifyThreeVendor(root);
async function walk(dir){
  const files=[];for(const entry of await readdir(dir,{withFileTypes:true})){
    const path=resolve(dir,entry.name);if(entry.isDirectory())files.push(...await walk(path));else files.push(path);
  }return files;
}
const files=(await Promise.all(['modules','experiments','demos','api','scripts','tests'].map(d=>walk(resolve(root,d))))).flat().filter(f=>/\.(?:mjs|js)$/.test(f));
for(const path of files){
  checkJavaScript(await readFile(path,'utf8'),relative(root,path));
}
const catalogue=JSON.parse(await readFile(resolve(root,'MODULES.json'),'utf8'));
const pkg=JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));
assert.equal(catalogue.release,pkg.version,'catalogue and package versions differ');
await import('./verify-voidward.js');
await import('./verify-subhunt.js');
await import('./verify-football.js');
await import('./verify-pursuit.js');
await import('./verify-skyguard.js');
await import('./verify-demoscene.mjs');
for(const [name,recipe] of Object.entries(catalogue.recipes)){
  await readFile(resolve(root,recipe.entry));
  for(const module of recipe.modules)assert.ok(catalogue.modules[module],`${name}: unknown module ${module}`);
  for(const experiment of recipe.research??[])assert.ok(catalogue.experiments?.[experiment],`${name}: unknown research entry ${experiment}`);
}
for(const [name,info]of [...Object.entries(catalogue.modules),...Object.entries(catalogue.experiments??{})]){
  const source=await readFile(resolve(root,info.entry),'utf8');
  const imports=[...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(m=>m[1]);
  const actual=new Set();
  for(const specifier of imports){
    assert.ok(specifier.startsWith('.'),`${name}: external import ${specifier}`);
    const target=relative(root,resolve(root,dirname(info.entry),specifier));
    const dependency=Object.entries(catalogue.modules).find(([,m])=>m.entry===target)?.[0];
    assert.ok(dependency,`${name}: unregistered import ${target}`);actual.add(dependency);
  }
  assert.deepEqual([...actual].sort(),[...info.depends].sort(),`${name}: catalogue dependencies differ`);
  if(info.environment==='pure-js')assert.ok(!/\b(window|document|navigator|requestAnimationFrame|Math\.random|Date\.now)\b/.test(source),`${name}: browser or ambient clock dependency`);
  await import(new URL('../'+info.entry,import.meta.url));
  if(info.demo)await readFile(resolve(root,info.demo));
  for(const demo of Object.values(info.demonstrations??{}))await readFile(resolve(root,demo));
}
console.log(`Checked ${files.length} JavaScript files, ${Object.keys(catalogue.modules).length} module contracts and ${Object.keys(catalogue.experiments??{}).length} research experiments.`);
await import('./audit-docs.mjs');
