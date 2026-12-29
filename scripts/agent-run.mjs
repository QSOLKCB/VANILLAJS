// SPDX-License-Identifier: Apache-2.0
// Portable stdin entry for the separate SDK. Do not buffer unbounded input.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertQualifiedBun} from './js-runtime.mjs';
import {runAgent,AGENT_MAX_BYTES,AGENT_REPORT} from '../api/agent/index.js';

export async function runStdin(){
  const runtime=assertQualifiedBun();
  const buffer=new Uint8Array(AGENT_MAX_BYTES);
  let length=0;
  for await(const chunk of Bun.stdin.stream()){
    if(chunk.length>buffer.length-length)return {...await runAgent(''),runtime};
    buffer.set(chunk,length);
    length+=chunk.length;
  }
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(buffer.subarray(0,length));}
  catch{return {format:AGENT_REPORT,ok:false,status:'NOT RUN',runtime,
    error:{code:'UTF8',message:'Expected valid UTF-8.'}};}
  return {...await runAgent(text),runtime};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const response=process.argv.length===2?await runStdin():{
    format:AGENT_REPORT,ok:false,status:'NOT RUN',error:{code:'USAGE',message:'Pass one request on stdin.'}};
  console.log(JSON.stringify(response));
  if(!response.ok)process.exitCode=1;
}
