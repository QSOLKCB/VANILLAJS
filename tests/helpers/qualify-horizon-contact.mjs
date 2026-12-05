// SPDX-License-Identifier: Apache-2.0
// Reproducible CPU qualification; does not launch Node or a browser.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {buildScenicWorld} from '../../modules/scenic3d/index.js';
import {createCapeAsterScenery} from '../../demos/horizon-lab/scenery.js';
import {frozenContactReference,qualifyExactContactEquality,compareHistoricalContacts,independentNormalQualification,
  verifyFrozenContactReference,REFERENCE_PROVENANCE_SHA256,sha256,NORMAL_ABSOLUTE_BOUND} from './horizon-contact-reference.js';
const ROOT=resolve(import.meta.dirname,'../..'),args=process.argv.slice(2);
assert.ok(args.length===0||(args.length===2&&args[0]==='--out'),'usage: bun tests/helpers/qualify-horizon-contact.mjs [--out evidence/BUN-002/name]');
const output=args[1]??'evidence/BUN-002/horizon-contact';assert.match(output,/^evidence\/BUN-002\/[A-Za-z0-9_-]+$/);
const directory=join(ROOT,output);await mkdir(join(directory,'contacts'),{recursive:true});
const git=(...args)=>{const r=spawnSync('git',args,{cwd:ROOT,encoding:'utf8',timeout:10000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const started=new Date().toISOString(),manifest=await verifyFrozenContactReference(),profiles=[],normalFrames=[];
async function preserveContacts(contacts){
  const bytes=Buffer.from(JSON.stringify(contacts)+'\n'),digest=sha256(bytes),path=output+'/contacts/'+digest+'.json';
  try{await writeFile(join(ROOT,path),bytes,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;assert.deepEqual(await readFile(join(ROOT,path)),bytes,'content-addressed evidence collision');}
  return {path,sha256:digest,bytes:bytes.length};
}
try{
  for(const profile of ['low','high']){
    const reference=await frozenContactReference(profile),world=buildScenicWorld({...createCapeAsterScenery(),profile}),terrain=[];
    for(let z=0;z<56;z++)for(let x=0;x<56;x++)terrain.push(world.terrain.triangleAt(x,z));
    const current={road:world.road.triangles(),terrain},frozen={road:reference.road,terrain:reference.terrain};
    qualifyExactContactEquality(current,frozen);
    assert.equal(sha256(JSON.stringify(reference.archive.road)),'b83bd3c7a11521f579f6ac1c90638ca6fe19be4ad665a78986effbea9acc85bd');
    assert.equal(sha256(JSON.stringify(current.terrain)),'379a32a11d531ca218b369c017d37f784a4b63e4631610452e37cf5fba3163ab');
    profiles.push({profile,exactEquality:true,current:await preserveContacts(current),frozenReference:await preserveContacts(frozen),
      historicalComparison:compareHistoricalContacts(current,reference.archive),runtime:reference.runtime});
    normalFrames.push({name:'Bun current '+profile,road:current.road});
    if(profile==='low')normalFrames.push({name:'Archival Node22.18.0 low',road:reference.archive.road});
  }
  const sourcePaths=[...manifest.files.map(p=>p.path),'tests/scenic3d-polish.test.js','tests/scenic3d-runtime-reference.test.js',
    'tests/helpers/horizon-contact-reference.js','tests/helpers/horizon-normal-oracle.py','tests/helpers/qualify-horizon-contact.mjs'];
  const sources=await Promise.all(sourcePaths.map(async path=>{const bytes=await readFile(join(ROOT,path));return {path,sha256:sha256(bytes),bytes:bytes.length};}));
  const python=spawnSync('python3',['--version'],{encoding:'utf8',timeout:10000});assert.equal(python.status,0);
  const result={schema:'qsol.vanillajs.horizon004.bun-qualification.v1',status:'EXECUTED',qualified:true,started,finished:new Date().toISOString(),
    candidate:{head:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}'),worktree:'Source-bound BUN-002 worktree qualification; not yet a committed candidate'},
    runtime:{...profiles[0].runtime,executableSHA256:sha256(await readFile(process.execPath))},python:python.stdout.trim(),
    frozenReference:{commit:manifest.source.commit,tree:manifest.source.tree,objectFormat:'sha1',provenanceSHA256:REFERENCE_PROVENANCE_SHA256,files:manifest.files},
    historicalNodeObservation:{...manifest.historicalNodeObservation,status:'ARCHIVAL',freshExecution:false},sources,profiles,
    normalQualification:independentNormalQualification(normalFrames),normalAbsoluteBound:NORMAL_ABSOLUTE_BOUND,
    browser:{status:'NOT RUN',cycles:0},nodeExecutable:{status:'NOT RUN',required:false},
    limitations:['This finite fixture qualifies source invariance in the recorded Bun/JSC domain; it does not establish universal cross-runtime bit identity.',
      'Cross-runtime normal tolerance is supplemental; any same-runtime current/reference mismatch fails exactly.',
      'The full repository Bun regression inventory and browser harness migration require separate acceptance.']};
  const path=join(directory,'qualification.json');await writeFile(path,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({path:output+'/qualification.json',status:result.status,qualified:result.qualified,profiles:profiles.map(p=>({profile:p.profile,exactEquality:p.exactEquality,...p.historicalComparison})),independentNormalQualification:result.normalQualification},null,2));
}catch(error){
  try{await writeFile(join(directory,'failure.json'),JSON.stringify({status:'FAILED',started,finished:new Date().toISOString(),error:String(error.stack),browserCycles:0},null,2)+'\n',{flag:'wx'});}catch{}
  throw error;
}
