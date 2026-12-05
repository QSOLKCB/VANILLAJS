// SPDX-License-Identifier: Apache-2.0
// Test-only immutable pre-change reference; never imports the current engine.
import assert from 'node:assert/strict';
import {readFile,lstat,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join,posix} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const ROOT=resolve(import.meta.dirname,'../..');
export const FROZEN_DIRECTORY=join(ROOT,'tests/fixtures/horizon-004-reference');
export const REFERENCE_COMMIT='f263d43627970d8c3cfb2d54eed8fdeed2e7c457';
export const REFERENCE_TREE='36101a461469f39c4ba3af86c5f79579bc6c2aeb';
export const REFERENCE_PROVENANCE_SHA256='d52387e5083bf30cd1d0e9ca358376afdbcad7aef58c873ae9352189183f8fa7';
export const PINNED_BUN=Object.freeze({version:'1.4.5',revision:'a7733435cf40429e3b35c36072769df2052b80f1',webkit:'d6375c72affe0f70222cdcb45012b10f0bf3a9d5'});
// A supplemental bound for this finite fixture's unit-normal components only.
// Exact current/reference equality remains mandatory; this cannot mask even a
// one-ULP production/reference change. Python independently qualifies both
// runtimes against exact geometric cross products at 100 and 160 decimal digits.
export const NORMAL_ABSOLUTE_BOUND=2**-48;
const SOURCES=['modules/scenic3d/index.js','modules/terrain/index.js','modules/math/index.js','demos/horizon-lab/scenery.js'];
const DIRECTORIES=new Set(['modules/','modules/scenic3d/','modules/terrain/','modules/math/','demos/','demos/horizon-lab/']);
const IMPORTS={
  'modules/scenic3d/index.js':['modules/math/index.js','modules/terrain/index.js'],
  'modules/terrain/index.js':['modules/math/index.js'],'modules/math/index.js':[],
  'demos/horizon-lab/scenery.js':['modules/scenic3d/index.js']
};
export const sha256=data=>createHash('sha256').update(data).digest('hex');
const objectHash=(type,data)=>createHash('sha1').update(type+' '+data.length+'\0').update(data).digest('hex');
const safe=path=>typeof path==='string'&&/^[a-zA-Z0-9._/-]+$/.test(path)&&!path.startsWith('/')&&!path.split('/').some(p=>!p||p==='.'||p==='..');
async function inventory(directory,prefix=''){
  const result=[];for(const entry of await readdir(join(directory,prefix),{withFileTypes:true})){
    assert.ok(!entry.isSymbolicLink(),'reference symlink prohibited');const path=prefix+entry.name;
    if(entry.isDirectory()){assert.ok(DIRECTORIES.has(path+'/'),'unexpected reference directory');result.push(...await inventory(directory,path+'/'));}
    else{assert.ok(entry.isFile(),'reference requires regular files');result.push(path);}
    assert.ok(result.length<=8,'reference inventory exceeds bound');
  }return result;
}
function treeEntries(raw){
  const entries=new Map();let offset=0;
  while(offset<raw.length){
    const space=raw.indexOf(32,offset),nul=raw.indexOf(0,space+1);assert.ok(space>offset&&nul>space+1&&nul+21<=raw.length,'invalid Git tree encoding');
    const mode=raw.subarray(offset,space).toString(),name=raw.subarray(space+1,nul).toString();
    assert.ok(/^(40000|100644|100755|120000)$/.test(mode)&&safe(name)&&!name.includes('/')&&!entries.has(name),'invalid Git tree member');
    entries.set(name,{mode,sha:raw.subarray(nul+1,nul+21).toString('hex')});offset=nul+21;
  }return entries;
}
export async function verifyFrozenContactReference(directory=FROZEN_DIRECTORY){
  const directoryStat=await lstat(directory);assert.ok(directoryStat.isDirectory()&&!directoryStat.isSymbolicLink(),'reference root must be a regular directory');
  assert.deepEqual((await inventory(directory)).sort(),['provenance.json',...SOURCES].sort(),'reference closure inventory differs');
  const raw=await readFile(join(directory,'provenance.json'));assert.ok(raw.length<=32768);assert.equal(sha256(raw),REFERENCE_PROVENANCE_SHA256,'frozen provenance changed');
  const manifest=JSON.parse(raw);assert.equal(manifest.schema,'qsol.vanillajs.horizon004.frozen-reference.v1');
  assert.equal(manifest.source.commit,REFERENCE_COMMIT);assert.equal(manifest.source.tree,REFERENCE_TREE);assert.equal(manifest.source.objectFormat,'sha1');
  const commit=Buffer.from(manifest.source.commitRawBase64,'base64');assert.equal(objectHash('commit',commit),REFERENCE_COMMIT,'original commit proof');
  assert.equal(commit.toString().split('\n')[0],'tree '+REFERENCE_TREE);
  const trees=new Map();assert.equal(manifest.trees.length,7);
  for(const row of manifest.trees){const bytes=Buffer.from(row.rawBase64,'base64');assert.ok(!trees.has(row.path)&&bytes.length<=16384);assert.equal(objectHash('tree',bytes),row.sha,'original tree proof');trees.set(row.path,{sha:row.sha,entries:treeEntries(bytes)});}
  assert.equal(trees.get('').sha,REFERENCE_TREE);
  for(const [path,tree]of trees){if(!path)continue;const parent=posix.dirname(path)==='.'?'':posix.dirname(path),entry=trees.get(parent)?.entries.get(posix.basename(path));assert.equal(entry?.mode,'40000');assert.equal(entry.sha,tree.sha,'tree ancestry proof');}
  assert.deepEqual(manifest.files.map(r=>r.path),SOURCES);let total=0;
  for(const pin of manifest.files){
    const name=join(directory,pin.path),stat=await lstat(name);assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=32768,'reference source bound');
    const bytes=await readFile(name);total+=bytes.length;assert.equal(bytes.length,pin.bytes);assert.equal(sha256(bytes),pin.sha256,'frozen source changed: '+pin.path);
    const blob=objectHash('blob',bytes),entry=trees.get(posix.dirname(pin.path))?.entries.get(posix.basename(pin.path));
    assert.equal(entry?.mode,'100644');assert.equal(blob,pin.gitBlob);assert.equal(blob,entry.sha,'source is outside original tree');
    const source=bytes.toString(),imports=[...source.matchAll(/^import[^\n]*from\s+['"]([^'"]+)['"]/gm)].map(m=>posix.normalize(posix.join(posix.dirname(pin.path),m[1])));
    assert.deepEqual(imports,IMPORTS[pin.path],'reference import closure changed');assert.doesNotMatch(source,/\bimport\s*\(|\b(?:window|document|globalThis|eval)\b|Math\.random|Date\.now/);
  }
  assert.equal(total,38223);return manifest;
}
function runtime(){
  assert.equal(globalThis.Bun?.version,PINNED_BUN.version,'unqualified Bun version');assert.equal(Bun.revision,PINNED_BUN.revision,'unqualified Bun revision');assert.equal(process.versions.webkit,PINNED_BUN.webkit,'unqualified JavaScriptCore revision');
  return {name:'Bun',version:Bun.version,revision:Bun.revision,engine:'JavaScriptCore',webkit:process.versions.webkit,platform:process.platform,arch:process.arch};
}
let prepared;
async function prepare(){
  runtime();const manifest=await verifyFrozenContactReference();
  // Import only after validating every original blob, tree, byte and edge.
  const [engine,scene]=await Promise.all([import(pathToFileURL(join(FROZEN_DIRECTORY,SOURCES[0])).href),import(pathToFileURL(join(FROZEN_DIRECTORY,SOURCES[3])).href)]);
  const archiveBytes=await readFile(join(ROOT,manifest.historicalNodeObservation.path));assert.equal(sha256(archiveBytes),manifest.historicalNodeObservation.sha256,'original Node observation changed');
  return {engine,scene,manifest,archive:JSON.parse(archiveBytes)};
}
export async function frozenContactReference(profile){
  assert.ok(['low','high'].includes(profile),'unsupported reference profile');prepared??=prepare();const {engine,scene,manifest,archive}=await prepared;
  const world=engine.buildScenicWorld({...scene.createCapeAsterScenery(),profile}),terrain=[];
  assert.equal(world.stats.roadTriangles,192);assert.equal(world.terrain.cellsX,56);assert.equal(world.terrain.cellsZ,56);
  for(let z=0;z<56;z++)for(let x=0;x<56;x++)terrain.push(world.terrain.triangleAt(x,z));
  return {profile,recipe:world.recipe,road:world.road.triangles(),terrain,archive,source:manifest.source,runtime:runtime()};
}
export function compareHistoricalContacts(current,archived){
  assert.equal(current.road.length,192);assert.equal(archived.road.length,192);assert.equal(current.terrain.length,3136);
  assert.deepEqual(current.terrain,archived.terrain,'historical terrain positions changed');
  let differingComponents=0,maximumAbsoluteDelta=0;
  for(let i=0;i<192;i++){
    const {normal:a,...left}=current.road[i],{normal:b,...right}=archived.road[i];assert.deepEqual(left,right,'historical nonnormal road field changed');
    assert.equal(a.length,3);assert.equal(b.length,3);
    for(let k=0;k<3;k++){assert.ok(Number.isFinite(a[k])&&Number.isFinite(b[k]));const delta=Math.abs(a[k]-b[k]);assert.ok(delta<=NORMAL_ABSOLUTE_BOUND,'cross-runtime normal outside qualified finite-fixture bound');if(!Object.is(a[k],b[k]))differingComponents++;maximumAbsoluteDelta=Math.max(maximumAbsoluteDelta,delta);}
  }
  return {differingComponents,maximumAbsoluteDelta,normalAbsoluteBound:NORMAL_ABSOLUTE_BOUND,domain:'Cape Aster seed7331 low/high contact records only'};
}
export function qualifyExactContactEquality(current,reference){
  assert.deepEqual(current.road,reference.road,'current road differs from independently frozen pre-change reference');
  assert.deepEqual(current.terrain,reference.terrain,'current terrain differs from independently frozen pre-change reference');return true;
}
export function independentNormalQualification(frames){
  assert.ok(Array.isArray(frames)&&frames.length>0&&frames.length<=4);
  const result=spawnSync('python3',[join(ROOT,'tests/helpers/horizon-normal-oracle.py')],{input:JSON.stringify({schema:'qsol.horizon004.normal-input.v1',frames}),encoding:'utf8',timeout:10000,maxBuffer:1024*1024});
  assert.equal(result.status,0,'independent high-precision normal oracle rejected: '+result.stderr);return JSON.parse(result.stdout);
}
