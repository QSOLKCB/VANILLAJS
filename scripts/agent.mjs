// SPDX-License-Identifier: Apache-2.0
// Explicit commands only. Neither catalogue validation strings nor requests are executed as code.
import {assertQualifiedBun} from './js-runtime.mjs';
import {describeAgent} from '../api/agent/index.js';
import {catalogue,search} from './agent-catalogue.mjs';
import {packageSdk,verifySdk} from './agent-sdk.mjs';
import {runStdin} from './agent-run.mjs';

const usage=['list','search TEXT','inspect KIND ID','contract','example terrain|drive|compare',
  'run < REQUEST.json','pack NEW_DIRECTORY','verify DIRECTORY'];
const args=process.argv.slice(2),[command,key,id]=args;
const format='qsol.vanillajs.agent.tool.v1';
const runtime=assertQualifiedBun();
const failure=(code,message)=>({format,ok:false,runtime,error:{code,message}});
async function main(){
  const success=result=>({format,ok:true,runtime,command,result});
  if(args.length===0||command==='help'&&args.length===1)return success({usage});
  if(command==='run'&&args.length===1)return runStdin();
  if(command==='contract'&&args.length===1)return success(describeAgent());
  if(command==='list'&&args.length===1)return success(search(await catalogue()));
  if(command==='search'&&args.length===2&&key.trim()&&key.length<=128)
    return success(search(await catalogue(),key.trim()));
  if(command==='inspect'&&args.length===3){
    const row=(await catalogue()).find(r=>r.kind===key&&r.id===id);
    return row?success(row):failure('UNKNOWN','Unknown kind or ID. Use list.');
  }
  if(command==='example'&&args.length===2){
    const {examples}=describeAgent();
    return Object.hasOwn(examples,key)?examples[key]:failure('UNKNOWN','Unknown example.');
  }
  if(['pack','verify'].includes(command)&&args.length===2&&key&&!key.startsWith('-'))
    return success(await (command==='pack'?packageSdk(key):verifySdk(key)));
  return failure('USAGE',usage);
}
try{
  const response=await main();
  console.log(JSON.stringify(response));
  if(response.ok===false)process.exitCode=1;
}catch(error){
  console.log(JSON.stringify(failure('TOOL',String(error.message).slice(0,256))));
  process.exitCode=1;
}
