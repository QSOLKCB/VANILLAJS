// SPDX-License-Identifier: Apache-2.0
// Active tooling identity. Bun's Node/V8 compatibility fields are not engines.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const QUALIFIED_BUN=Object.freeze({name:'Bun',version:'1.4.5',revision:'a7733435cf40429e3b35c36072769df2052b80f1',
  engine:'JavaScriptCore',engineRevision:'d6375c72affe0f70222cdcb45012b10f0bf3a9d5'});
const commit=/^[a-f0-9]{40}$/;

/** Optional observations support deterministic tests; defaults observe this process. */
export function runtimeIdentity({versions=process.versions,bun=globalThis.Bun,releaseName=process.release?.name}={}){
  if(typeof versions?.bun==='string'){
    if(!bun||bun.version!==versions.bun||!commit.test(bun.revision??'')||!commit.test(versions.webkit??''))
      throw Error('incomplete or inconsistent Bun/JavaScriptCore runtime identity');
    return {name:'Bun',version:bun.version,revision:bun.revision,engine:'JavaScriptCore',engineRevision:versions.webkit};
  }
  if(bun)throw Error('Bun global without matching runtime version');
  if(releaseName==='node'&&typeof versions?.node==='string'&&typeof versions.v8==='string')
    return {name:'Node.js',version:versions.node,engine:'V8',engineVersion:versions.v8};
  throw Error('unsupported JavaScript runtime identity');
}

export function assertQualifiedBun(observed=runtimeIdentity()){
  for(const [key,value] of Object.entries(QUALIFIED_BUN))if(observed?.[key]!==value)
    throw Error('BUN-002 requires qualified Bun 1.4.5 and its exact JavaScriptCore revision: '+key);
  return observed;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);
  if(args.length!==1||!['--json','--require-qualified'].includes(args[0]))throw Error('usage: js-runtime.mjs --json|--require-qualified');
  console.log(JSON.stringify(args[0]==='--require-qualified'?assertQualifiedBun():runtimeIdentity()));
}
