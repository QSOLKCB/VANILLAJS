// SPDX-License-Identifier: Apache-2.0
// One bounded JSON request, one detached report. No executable data or host I/O.
import {TerrainRegion} from '../../modules/terrain/region.js';
import {vehiclePreset} from '../../modules/vehicle3d/index.js';
import {REPLAY_LIMITS,REPLAY_PLAN_FORMAT,REPLAY_RECEIPT_FORMAT,
  sealReplayReceipt,verifyReplayReceipt} from '../../modules/replay-audit/index.js';

export const AGENT_REQUEST='qsol.vanillajs.agent.request.v1';
export const AGENT_REPORT='qsol.vanillajs.agent.report.v1';
export const AGENT_MAX_BYTES=384*1024;
const engine=Object.freeze({
  // Reviewed module sources. The Agent SDK builder checks the entire dependency set.
  build:'e6b640fe6e4363bde09502806a67eb29150f3835',
  modulesSha256:'c31d3958e178454c9d861969f3cc54e2d74017cb30ab077f6d50cddea39e777f'
});
const MAX=REPLAY_LIMITS.frames;
const number=(minimum,maximum)=>({type:'number',minimum,maximum});
const integer=(min,max)=>({...number(min,max),type:'integer'});
const array=(items,minItems,maxItems)=>({type:'array',items,minItems,maxItems});
const record=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const segment=record({ticks:integer(1,MAX),throttle:number(0,1),brake:number(0,1),steer:number(-1,1)});
const drive=record({profile:{enum:['arcade','simulation']},friction:number(0,2),segments:array(segment,1,MAX)});
const terrain=record({seed:integer(0,4294967295),coordinates:array(array(integer(-256,255),2,2),1,128),
  x:{type:'number',minimum:-8192,exclusiveMaximum:8192},
  z:{type:'number',minimum:-8192,exclusiveMaximum:8192},radius:integer(0,8)});
const operations={
  terrain:{title:'Sample full terrain and query visible tiles',modules:['terrain-region'],input:terrain,
    example:{seed:876,coordinates:[[-1,0],[0,0],[1,0]],x:0,z:0,radius:1}},
  drive:{title:'Record a flat 120 Hz drive',modules:['vehicle3d','replay-audit'],input:drive,
    example:{profile:'arcade',friction:1,segments:[
      {ticks:30,throttle:1,brake:0,steer:0},{ticks:30,throttle:1,brake:0,steer:0.05}]}},
  compare:{title:'Find first differences between two drives',modules:['vehicle3d','replay-audit'],
    input:record({left:drive,right:drive})},
  verify:{title:'Re-execute a racing receipt',modules:['replay-audit'],
    input:record({receipt:{type:'object',properties:{format:{const:REPLAY_RECEIPT_FORMAT},
      kind:{const:'racing'},build:{const:engine.build}},required:['format','kind','build']}})}
};
function example(operation,input){
  return {format:AGENT_REQUEST,operation,input};
}
export function describeAgent(){
  const examples={};
  for(const [op,spec] of Object.entries(operations))if(spec.example)examples[op]=example(op,spec.example);
  const left=structuredClone(operations.drive.example),right=structuredClone(left);
  right.segments[1].steer=-0.05;
  examples.compare=example('compare',{left,right});
  return structuredClone({format:'qsol.vanillajs.agent.contract.v1',status:'experimental',engine,
    request:AGENT_REQUEST,report:AGENT_REPORT,maxBytes:AGENT_MAX_BYTES,maxDriveTicks:MAX,
    tickRate:120,operations,examples});
}

function requireInput(ok,path){
  if(!ok)throw RangeError(path);
}
// Small fixed subset for the operation inputs above. Replay validates the full receipt.
function validate(value,rule,path){
  if(rule.enum)return requireInput(rule.enum.includes(value),path);
  if('const' in rule)return requireInput(value===rule.const,path);
  if(rule.type==='object'){
    requireInput(value!==null&&typeof value==='object'&&!Array.isArray(value),path);
    if(rule.additionalProperties===false)requireInput(Object.keys(value).length===rule.required.length,path);
    for(const key of rule.required){
      requireInput(Object.hasOwn(value,key),path+'.'+key);
      validate(value[key],rule.properties[key],path+'.'+key);
    }
  }else if(rule.type==='array'){
    requireInput(Array.isArray(value)&&value.length>=rule.minItems&&value.length<=rule.maxItems,path);
    for(let i=0;i<value.length;i++)validate(value[i],rule.items,path+'['+i+']');
  }else{
    requireInput(Number.isFinite(value)&&value>=rule.minimum&&
      (rule.type==='number'||Number.isSafeInteger(value))&&
      ('exclusiveMaximum' in rule?value<rule.exclusiveMaximum:value<=rule.maximum),path);
  }
}

// JSON.parse accepts repeated member names. Inspect tokens after syntax validation
// to reject even escaped aliases and limit nesting before walking any data.
function parse(text){
  const data=JSON.parse(text),stack=[];
  for(const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g)){
    if(token==='{'||token==='['){
      if(stack.length>=32)throw RangeError();
      stack.push(new Set());
    }else if(token==='}'||token===']')stack.pop();
    else if(token.endsWith(':')){
      const name=JSON.parse(token.slice(0,-1)),keys=stack.at(-1);
      if(keys.has(name))throw RangeError();
      keys.add(name);
    }
  }
  return data;
}

function plan({profile,segments,friction}){
  const frames=[];
  for(const {ticks,throttle,brake,steer} of segments){
    requireInput(frames.length+ticks<=MAX,'segments.totalTicks');
    for(let n=0;n<ticks;n++)frames.push({throttle,brake,steer,gear:null});
  }
  return {format:REPLAY_PLAN_FORMAT,build:engine.build,kind:'racing',
    model:{vehicle:vehiclePreset(profile),spawn:{},surface:{height:0,friction}},frames};
}

function compare(a,b){
  const common=Math.min(a.ticks,b.ticks);
  let firstCommand=null,firstState=null;
  for(let i=0;i<common;i++){
    if(!firstCommand){
      for(const field of ['throttle','brake','steer','gear']){
        const left=a.frames[i][field],right=b.frames[i][field];
        if(left!==right){firstCommand={tick:i+1,field,left,right};break;}
      }
    }
    const left=a.trace[i].stateSha256,right=b.trace[i].stateSha256;
    if(!firstState&&left!==right)firstState={tick:i+1,left,right};
  }
  return {sameSource:a.sourceSha256===b.sourceSha256,sameTrace:a.traceSha256===b.traceSha256,
    commonTicks:common,firstCommand,firstState,firstMissingTick:a.ticks===b.ticks?null:common+1,
    leftFinal:a.finalSha256,rightFinal:b.finalSha256};
}

const utf8=new TextEncoder();
async function digest(text){
  const bytes=await globalThis.crypto.subtle.digest('SHA-256',utf8.encode(text));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}

export async function runAgent(text){
  const header={format:AGENT_REPORT,engine:{...engine},operation:null};
  const error=(code,message,status='NOT RUN')=>({...header,ok:false,status,error:{code,message}});
  if(typeof text!=='string'||!text.length||text.length>AGENT_MAX_BYTES||utf8.encode(text).length>AGENT_MAX_BYTES)
    return error('SIZE','Expected 1–393216 UTF-8 bytes of JSON text.');
  let request;
  try{ request=parse(text); }
  catch{ return error('JSON','Invalid JSON, duplicate member or nesting beyond 32 levels.'); }
  const op=request?.operation;
  if(typeof op!=='string'||!Object.hasOwn(operations,op))return error('OPERATION','Unknown operation.');
  header.operation=op;
  const {input}=request;
  let a,b,world;
  try{
    validate(request,record({format:{const:AGENT_REQUEST},operation:{const:op},input:operations[op].input}),'request');
    if(op==='terrain')world=new TerrainRegion(input.seed,input.coordinates);
    if(op==='drive')a=plan(input);
    if(op==='compare'){a=plan(input.left);b=plan(input.right);}
  }catch(e){return error('INPUT','Invalid '+e.message);}
  if(!globalThis.crypto?.subtle)return error('CRYPTO','Web Crypto SHA-256 required.');
  try{
    header.requestSha256=await digest(text);
    let result;
    if(op==='drive')result=await sealReplayReceipt(a);
    if(op==='compare')result=compare(await sealReplayReceipt(a),await sealReplayReceipt(b));
    if(op==='terrain')result={region:world.snapshot(),ground:world.sample(input.x,input.z),
      visible:world.query(input.x,input.z,input.radius)};
    if(op==='verify'){
      result=await verifyReplayReceipt(input.receipt,{expectedBuild:engine.build});
      if(!result.match)return error('MISMATCH','Receipt differs from re-execution.','FAILED');
    }
    return {...header,ok:true,status:'EXECUTED',resultSha256:await digest(JSON.stringify(result)),result};
  }catch{
    return error('EXECUTION','Engine rejected the operation or could not complete it.','FAILED');
  }
}
