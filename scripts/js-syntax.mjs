// SPDX-License-Identifier: Apache-2.0
// Parse only: never resolve imports, expand macros or execute the checked source.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertQualifiedBun} from './js-runtime.mjs';

export function checkJavaScript(source,label='<source>'){
  assertQualifiedBun();
  if(typeof source!=='string')throw TypeError('JavaScript source must be a string');
  try {
    // Pinned Bun 1.4.5 accepts macro:false and rejects macro imports before loading.
    new Bun.Transpiler({loader:'js',target:'browser',macro:false}).transformSync(source);
  } catch(error) {throw new SyntaxError(label+': '+error.message,{cause:error});}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const paths=process.argv.slice(2);
  if(!paths.length||paths.some(p=>p.startsWith('-')))throw Error('usage: bun scripts/js-syntax.mjs FILE...');
  for(const path of paths)checkJavaScript(await readFile(path,'utf8'),path);
  console.log('Parsed '+paths.length+' JavaScript files; no source executed.');
}
