// SPDX-License-Identifier: Apache-2.0
// A small offline SDK for editors. No lab runtime, site worker, or tools.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {checkJavaScript} from './js-syntax.mjs';

const root=resolve(import.meta.dirname,'..');
export async function packageAuthoring(destination){
  const output=resolve(destination);
  const entry='modules/chunk-grid/index.js';
  const files=new Map();
  for(const path of ['MODULES.json',entry,'LICENSE','NOTICE','docs/CHUNK_GRID.md']){
    const input=[entry,'MODULES.json'].includes(path)?'authoring/'+path:path;
    files.set(path,await readFile(join(root,input)));
  }
  const catalogue=JSON.parse(files.get('MODULES.json'));
  assert.equal(catalogue.format,'qsol.vanillajs.authoring.v1');
  assert.deepEqual(Object.keys(catalogue.modules),['chunk-grid']);
  const module=catalogue.modules['chunk-grid'];
  assert.equal(module.entry,entry);
  assert.deepEqual(module.depends,[]);
  const source=files.get(entry).toString();
  checkJavaScript(source,entry);
  assert.doesNotMatch(source,/\b(import|from|window|document|navigator|fetch|Math\.random|Date\.now)\b/);
  const manifest={format:catalogue.format,files:[...files].map(([path,bytes])=>({
    path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')
  }))};
  await mkdir(output);
  for(const [path,bytes] of files){
    await mkdir(dirname(join(output,path)),{recursive:true});
    await writeFile(join(output,path),bytes,{flag:'wx'});
  }
  await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  return manifest;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  assert.equal(process.argv.length,3,'usage: bun scripts/package-authoring.mjs NEW_DIRECTORY');
  console.log(JSON.stringify(await packageAuthoring(process.argv[2])));
}
