// SPDX-License-Identifier: Apache-2.0
// VJS-R010. Demolab v1 cartridge semantics, QSOL-IMC. See docs/AUDIO_BRIDGE.md.
import {isSound2D} from '../audio2d/index.js';
import {isChipAudio} from '../chip-audio/index.js';

const RATE=48000, MAX_FRAMES=30*RATE, BANK_FRAMES=60*RATE, BLOCK=4096;
const NATIVE='qsol.vanillajs.audio-events.v1', DEMOLAB='demolab.events.v1';
const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
async function digest(bytes){
  if(!globalThis.crypto?.subtle)throw Error('Web Crypto SHA-256 required for bank preparation');
  return hex(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)));
}
function integer(n,min,max,label){
  if(!Number.isInteger(n)||n<min||n>max)throw RangeError('invalid '+label);
  return n===0?0:n;
}
// Absolute conversion keeps fractional rates of frames per tick out of the accumulator.
export function audioFrame(tick,ticksPerSecond){
  const hz=integer(ticksPerSecond,1,RATE,'tick rate');
  return Math.floor(integer(tick,0,30*hz,'tick')*RATE/hz);
}
function id(value){
  if(typeof value!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(value))throw TypeError('invalid asset ID');
  return value;
}
function own(object,key){
  const field=Object.getOwnPropertyDescriptor(object,key);
  if(!field?.enumerable||!('value' in field))throw TypeError('expected own data field');
  return field.value;
}
function record(value,fields){
  if(!value||typeof value!=='object'||![null,Object.prototype].includes(Object.getPrototypeOf(value)))
    throw TypeError('expected plain record');
  const result=Object.create(null);
  for(const key of Reflect.ownKeys(value)){
    if(!fields.includes(key))throw TypeError('unexpected field');
    result[key]=own(value,key);
  }
  return result;
}
function list(value,max,read){
  if(!Array.isArray(value)||value.length>max||Reflect.ownKeys(value).length!==value.length+1)
    throw RangeError('expected bounded dense list');
  return Array.from({length:value.length},(_,i)=>read(own(value,i)));
}
function checkAsset(asset){
  id(asset.id);
  if(typeof asset.looped!=='boolean')throw TypeError('expected loop flag');
}
function wavHeader(frames){
  const out=new Uint8Array(44), view=new DataView(out.buffer);
  for(const [offset,text] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
    for(let i=0;i<text.length;i++)out[offset+i]=text.charCodeAt(i);
  for(const [offset,n] of [[4,36+4*frames],[16,16],[24,RATE],[28,4*RATE],[40,4*frames]])
    view.setUint32(offset,n,true);
  for(const [offset,n] of [[20,1],[22,2],[32,4],[34,16]])view.setUint16(offset,n,true);
  return out;
}
function encode(pcm){
  const out=new Uint8Array(44+2*pcm.length), view=new DataView(out.buffer);
  out.set(wavHeader(pcm.length/2));
  for(let i=0;i<pcm.length;i++)view.setInt16(44+2*i,pcm[i],true);
  return out;
}

export async function createAudioBank(assets){
  const ids=new Set();
  let remaining=BANK_FRAMES;
  const clips=list(assets,32,value=>{
    const asset=record(value,['id','looped','score']);
    checkAsset(asset);
    if(ids.has(asset.id))throw RangeError('duplicate asset ID');
    ids.add(asset.id);
    const {score}=asset;
    if(!isChipAudio(score)&&!isSound2D(score))throw TypeError('expected chip-audio or audio2d score');
    remaining-=integer(score.frames,1,remaining,'bank frames');
    return asset;
  });
  if(!clips.length)throw RangeError('empty bank');
  clips.sort((a,b)=>a.id<b.id?-1:1);
  const prepared=[];
  for(const {id,looped,score} of clips){
    const data=score.renderAll();
    let pcm=data;
    if(isSound2D(score)){
      pcm=new Int16Array(data.length*2);
      for(let i=0;i<data.length;i++)pcm[i*2]=pcm[i*2+1]=data[i];
    }
    prepared.push({id,looped,pcm,hash:await digest(encode(pcm))});
  }
  const identity=['qsol.vanillajs.audio-bank.v1',prepared.map(c=>[c.id,c.looped,c.hash])];
  return bank(NATIVE,await digest(new TextEncoder().encode(JSON.stringify(identity))),prepared);
}

function copyBytes(data,limit){
  if(!(data instanceof Uint8Array)||Object.getPrototypeOf(data)!==Uint8Array.prototype||
    Object.hasOwn(data,'byteLength')||data.byteLength>limit)throw TypeError('expected bounded Uint8Array');
  return new Uint8Array(data);
}

// Prepared-clip subset. Rust owns recipe compilation. No asset lookup or synthesis by filename.
export async function loadDemolabBank(bytes,wavs){
  const source=copyBytes(bytes,65536), view=new DataView(source.buffer);
  if(source.length<48||view.getUint32(0)!==0x444d4c42||view.getUint16(4,true)!==1||
     view.getUint32(8,true)!==RATE||view.getUint32(12,true)!==source.length-48)
    throw RangeError('invalid DMLB v1 header');
  const count=integer(view.getUint16(6,true),1,32,'asset count'), end=source.length-32*count;
  if(end<=48)throw RangeError('missing DMLB manifest');
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(source.subarray(48,end));
  const parsed=JSON.parse(text);
  if(JSON.stringify(parsed)!==text)throw TypeError('expected compact DMLB manifest');
  const manifest=record(parsed,['format','name','assets']);
  if(manifest.format!=='demolab.bank.v1'||typeof manifest.name!=='string'||
     !Array.isArray(manifest.assets)||manifest.assets.length!==count)throw TypeError('invalid DMLB manifest');
  let previous='', remaining=BANK_FRAMES;
  const clips=manifest.assets.map((raw,i)=>{
    const asset=record(raw,['id','looped','select','recipe']);
    checkAsset(asset);
    if(asset.id<=previous||typeof asset.select!=='string'||asset.recipe?.format!=='demolab.v1')
      throw TypeError('invalid DMLB asset or ordering');
    previous=asset.id;
    return {id:asset.id,looped:asset.looped,hash:hex(source.subarray(end+i*32,end+(i+1)*32))};
  });
  const files=record(wavs,clips.map(c=>c.id));
  // Snapshot all mutable caller inputs before the first asynchronous digest.
  const copies=clips.map(c=>{
    const data=copyBytes(files[c.id],44+4*Math.min(remaining,MAX_FRAMES));
    const frames=integer((data.length-44)/4,1,MAX_FRAMES,'clip length');
    remaining-=frames;
    if(!wavHeader(frames).every((v,i)=>v===data[i]))throw RangeError('expected stereo PCM16LE 48 kHz WAV');
    return data;
  });
  if(await digest(source.subarray(48))!==hex(source.subarray(16,48)))throw RangeError('DMLB payload mismatch');
  for(const [index,data] of copies.entries()){
    const clip=clips[index];
    if(await digest(data)!==clip.hash)throw RangeError('WAV hash mismatch for '+clip.id);
    const pcm=new Int16Array((data.length-44)/2), samples=new DataView(data.buffer,44);
    for(let i=0;i<pcm.length;i++)pcm[i]=samples.getInt16(i*2,true);
    clip.pcm=pcm;
  }
  return bank(DEMOLAB,await digest(source),clips);
}

function command(value,clips){
  const c=record(value,['op','slot','asset','gain','pan']);
  const {op}=c;
  if(op==='stop_all'&&Object.keys(c).length===1)return {op};
  const slot=integer(c.slot,0,15,'slot');
  if(op==='stop'&&Object.keys(c).length===2)return {op,slot};
  if(op!=='play'&&(op!=='set'||'asset' in c))throw TypeError('invalid command');
  const gain=integer(op==='play'&&!('gain' in c)?100:c.gain,0,100,'gain');
  const pan=integer(op==='play'&&!('pan' in c)?0:c.pan,-100,100,'pan');
  if(op==='set')return {op,slot,gain,pan};
  if(!clips.has(id(c.asset)))throw RangeError('unknown asset');
  return {op,slot,asset:c.asset,gain,pan};
}

function bank(format,sha256,prepared){
  const clips=new Map(prepared.map(c=>[c.id,c]));
  const assets=Object.freeze(prepared.map(c=>Object.freeze({
    id:c.id,looped:c.looped,frames:c.pcm.length/2,wav_sha256:c.hash
  })));
  function open(input){
    let frames=input, events=[];
    if(typeof input!=='number'){
      const log=record(input,['format','bank_sha256','frames','events']);
      if(log.format!==format||log.bank_sha256!==sha256)throw RangeError('wrong log format or bank');
      frames=log.frames;
      events=log.events;
    }
    integer(frames,1,MAX_FRAMES,'duration');
    const queue=[];
    let player=mixer(clips,queue,frames);
    function append(batch){
      let floor=Math.max(player.stats().frame,queue.at(-1)?.frame??0);
      const additions=list(batch,1024-queue.length,value=>{
        const event=record(value,['frame','command']);
        floor=integer(event.frame,floor,frames-1,'event frame');
        return {frame:floor,command:command(event.command,clips)};
      });
      queue.push(...additions);
    }
    append(events);
    function renderAll(){
      const fresh=mixer(clips,queue,frames), pcm=new Int16Array(frames*2);
      for(let i=0;i<frames;i+=BLOCK)pcm.set(fresh.pull(Math.min(BLOCK,frames-i)),2*i);
      return pcm;
    }
    return Object.freeze({frames,append,renderAll,wav:()=>encode(renderAll()),
      snapshot:()=>({format,bank_sha256:sha256,frames,
        events:queue.map(e=>({frame:e.frame,command:{...e.command}}))}),
      stats:()=>player.stats(),pull:count=>player.pull(count),reset(){player=mixer(clips,queue,frames);}
    });
  }
  return Object.freeze({sha256,format,assets,open});
}

function mixer(clips,queue,frames){
  const voices=Array(16).fill(null);
  let frame=0,next=0,active=0,maxActive=0,replacements=0,peak=0,clipped=0;
  function stop(slot){
    if(voices[slot])active--;
    voices[slot]=null;
  }
  function apply(c){
    const slot=c.slot;
    if(c.op==='stop_all'){
      voices.fill(null);
      active=0;
      return;
    }
    if(c.op==='stop')return stop(slot);
    if(c.op==='play'){
      if(voices[slot])replacements++;
      else active++;
      maxActive=Math.max(active,maxActive);
      voices[slot]={clip:clips.get(c.asset),offset:0};
    }
    const v=voices[slot];
    if(v){
      v.left=c.gain*(100-Math.max(0,c.pan));
      v.right=c.gain*(100+Math.min(0,c.pan));
    }
  }
  function sample(sum){
    const result=Math.max(-32768,Math.min(32767,sum));
    if(result!==sum)clipped++;
    peak=Math.max(peak,Math.abs(result));
    return result;
  }
  function pull(count){
    integer(count,1,Math.min(BLOCK,frames-frame),'block size');
    const out=new Int16Array(2*count);
    for(let i=0;i<out.length;i+=2,frame++){
      while(queue[next]?.frame===frame)apply(queue[next++].command);
      if(!active)continue;
      let left=0,right=0;
      for(let slot=0;slot<voices.length;slot++){
        const voice=voices[slot];
        if(!voice)continue;
        const {pcm,looped}=voice.clip;
        left+=Math.trunc(pcm[voice.offset++]*voice.left/10000);
        right+=Math.trunc(pcm[voice.offset++]*voice.right/10000);
        if(voice.offset===pcm.length){
          if(looped)voice.offset=0;
          else stop(slot);
        }
      }
      out[i]=sample(left);
      out[i+1]=sample(right);
    }
    return out;
  }
  return {pull,stats:()=>({frame,queued:queue.length-next,active,maxActive,replacements,peak,clipped})};
}
