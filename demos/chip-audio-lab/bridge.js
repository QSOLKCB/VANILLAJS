// SPDX-License-Identifier: Apache-2.0
import {audioFrame,createAudioBank,loadDemolabBank} from '../../modules/audio-bridge/index.js';
import {createSound2D} from '../../modules/audio2d/index.js';
import {createChipAudio,makeChipWave} from '../../modules/chip-audio/index.js';

function effects(){
  const hit=createSound2D({frames:7200,events:[
    {id:1,sample:0,duration:7200,channel:0,wave:'noise',seed:10,frequency:30,gain:9000}
  ]});
  const rotor=createChipAudio({frames:4800,events:[0,1].map(channel=>({
    id:channel+1,channel,start:0,duration:4800,gate:3900,period:410+channel*12,
    volume:22,attack:1,decay:2,sustain:10,release:2,loop:true,
    sample:makeChipWave({wave:'noise',frames:128,seed:73+channel})
  }))});
  return createAudioBank([{id:'impact',score:hit,looped:false},{id:'rotor',score:rotor,looped:true}]);
}
async function readBank(files){
  const banks=files.filter(file=>file.name.endsWith('.dmlb'));
  const clips=files.filter(file=>file.name.endsWith('.wav'));
  if(banks.length!==1||banks[0].size>65536||clips.length<1||clips.length>32||
    clips.length+1!==files.length||clips.some(file=>file.size>5760044)||
    clips.reduce((n,file)=>n+file.size,0)>11520000+clips.length*44)
    throw Error('Select one compact bank and its 1–32 WAV files.');
  const wavs=Object.create(null);
  for(const file of clips){
    const id=file.name.slice(0,-4);
    if(Object.hasOwn(wavs,id))throw Error('Duplicate clip ID.');
    wavs[id]=new Uint8Array(await file.arrayBuffer());
  }
  return loadDemolabBank(new Uint8Array(await banks[0].arrayBuffer()),wavs);
}

export async function setupBridge({play,stop,save}){
  const el=id=>document.getElementById(id),status=el('bridge-status');
  const tick=el('tick'),asset=el('asset'),op=el('op');
  let bank,take,native;
  function display(message){
    stop();
    const {events,frames}=take.snapshot();
    const endTick=Math.floor((frames-1)/800), firstTick=Math.ceil((events.at(-1)?.frame??0)/800);
    tick.max=endTick;
    tick.value=Math.min(firstTick+(events.length?12:0),endTick);
    el('add').disabled=firstTick>endTick||events.length>=1024;
    el('undo').disabled=!events.length;
    el('readout').textContent=events.length+' commands · '+frames+' frames';
    const lines=events.map(({frame,command:c})=>{
      const slot=c.slot===undefined?'':' #'+c.slot;
      const mix=c.gain===undefined?'':' '+c.gain+'% pan '+c.pan;
      return String(frame).padStart(7)+'f  '+c.op+slot+(c.asset?' '+c.asset:'')+mix;
    });
    const recording=el('recording');
    recording.textContent=lines.join('\n')||'Empty run · queue a play command to begin.';
    recording.scrollTop=recording.scrollHeight;
    status.textContent=message+'  Tick range 0–'+endTick+'.';
  }
  function select(next){
    bank=next;
    asset.replaceChildren(...bank.assets.map(c=>new Option(c.id,c.id)));
    el('source').textContent=bank===native?'Native effects · audio2d + CHIP-AUDIO':'Demolab v1 · prepared effects';
    el('bank').textContent=bank.sha256;
    take=bank.open(96000);
    if(bank===native)take.append([
      {frame:0,command:{op:'play',slot:0,asset:'rotor',gain:60,pan:-60}},
      {frame:audioFrame(24,60),command:{op:'set',slot:0,gain:82,pan:70}},
      {frame:audioFrame(48,60),command:{op:'stop',slot:0}},
      {frame:audioFrame(48,60),command:{op:'play',slot:1,asset:'impact'}}
    ]);
    display('Bank ready.');
  }
  try{
    native=await effects();
    select(native);
    el('bridge').disabled=false;
  }catch(error){status.textContent=error.message;return;}

  op.onchange=()=>{
    asset.disabled=op.value!=='play';
    el('slot').disabled=op.value==='stop_all';
    el('gain').disabled=el('pan').disabled=op.value.startsWith('stop');
  };
  op.onchange();
  el('add').onclick=()=>{
    const command={op:op.value};
    if(!asset.disabled)command.asset=asset.value;
    for(const field of ['slot','gain','pan'])if(!el(field).disabled)command[field]=el(field).valueAsNumber;
    try{
      const frame=audioFrame(tick.valueAsNumber,60);
      take.append([{frame,command}]);
      display('Queued at frame '+frame+'.');
    }catch(error){status.textContent='Check the tick order and values. '+error.message;}
  };
  el('undo').onclick=()=>{
    const log=take.snapshot();
    log.events.pop();
    take=bank.open(log);
    display('Removed last command.');
  };
  el('clear').onclick=()=>{take=bank.open(take.frames);display('Cleared.');};
  el('listen').onclick=()=>play(take.renderAll(),'run of '+take.frames+' frames',status);
  el('stop').onclick=stop;
  el('log').onclick=()=>save(JSON.stringify(take.snapshot()),'events.json','application/json');
  el('wav').onclick=()=>save(take.wav(),'run.wav');
  el('native').onclick=()=>select(native);
  for(const key of ['load-bank','load-log']){
    const picker=el(key);
    picker.onchange=async()=>{
      if(!picker.files.length||el('bridge').disabled)return;
      if(picker.files.length>33){picker.value='';status.textContent='Select at most 33 files.';return;}
      const files=Array.from(picker.files);
      picker.value='';
      stop();
      el('bridge').disabled=true;
      try{
        if(key==='load-bank')select(await readBank(files));
        else{
          if(files[0].size>196608)throw Error('Log exceeds 192 KiB.');
          take=bank.open(JSON.parse(await files[0].text()));
          display('Log loaded.');
        }
      }catch(error){status.textContent='Import failed. '+error.message;}
      finally{el('bridge').disabled=false;}
    };
  }
}
