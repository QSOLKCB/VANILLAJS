// SPDX-License-Identifier: Apache-2.0
// Test-only historical controls. Never used to authorize live evidence reuse.
import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {hash} from '../../scripts/browser-dependencies.mjs';
import {BUN_BRIDGE_MANIFEST,BUN_BRIDGE_MANIFEST_SHA256,verifyBunSourceDelta} from '../../scripts/bun-historical-bridge.mjs';
const root=resolve(import.meta.dirname,'../..');
const raw=await readFile(join(root,BUN_BRIDGE_MANIFEST));
assert.equal(hash(raw),BUN_BRIDGE_MANIFEST_SHA256,'immutable historical bridge changed');
const manifest=JSON.parse(raw);
export async function historicalControl(path){
  const row=manifest.files.find(r=>r.path===path);
  if(!row||!['EXECUTION_CONTROL','ADMISSION_CONTROL'].includes(row.kind))return readFile(join(root,path));
  const original=Buffer.from(row.originalBase64,'base64'),pieces=[];let cursor=0;
  for(const edit of row.edits){pieces.push(original.subarray(cursor,edit.offset),Buffer.from(edit.after));cursor=edit.offset+Buffer.byteLength(edit.before);}
  pieces.push(original.subarray(cursor));const candidate=Buffer.concat(pieces);
  assert.equal(hash(candidate),row.candidate.sha256);verifyBunSourceDelta(row,candidate);
  return candidate;
}
export async function withHistoricalControls(callback){
  const folder=await mkdtemp(join(tmpdir(),'historical-ci-controls-'));
  try{
    const paths=new Set([BUN_BRIDGE_MANIFEST,manifest.qualification.path,'scripts/owner-evidence-admissions.json',
      ...manifest.qualification.sourceBindings.map(r=>r.path),
      ...Object.values(manifest.scopes).flatMap(s=>[...s.sources,...s.targets])]);
    for(const path of paths){await mkdir(dirname(join(folder,path)),{recursive:true});await writeFile(join(folder,path),await historicalControl(path));}
    return await callback(folder);
  }finally{await rm(folder,{recursive:true,force:true});}
}
