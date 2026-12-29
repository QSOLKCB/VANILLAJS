// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createAudioBank,loadDemolabBank,audioFrame} from '../modules/audio-bridge/index.js';
import {createChipAudio,makeChipWave} from '../modules/chip-audio/index.js';
import {createSound2D} from '../modules/audio2d/index.js';

const bytes=name=>new Uint8Array(readFileSync(new URL('./fixtures/audio-bridge/'+name,import.meta.url)));
const json=name=>JSON.parse(new TextDecoder().decode(bytes(name)));
const sha=data=>createHash('sha256').update(data).digest('hex');
const files=()=>({impact:bytes('impact.wav'),relay:bytes('relay.wav')});
const trace=json('events.json'), rust=json('reference.json');
const mono=createSound2D({frames:17,events:[{id:1,sample:0,duration:17,channel:0,wave:'noise',frequency:30,seed:44,gain:11999}]});
const chip=createChipAudio({frames:31,events:[{id:1,channel:0,start:0,duration:31,gate:30,period:124,
  volume:50,attack:0,decay:2,sustain:13,release:1,loop:true,sample:makeChipWave({wave:'noise',frames:8,seed:77})}]});
const native=[{id:'hit',looped:false,score:mono},{id:'motor',looped:true,score:chip}];
const play={op:'play',slot:0,asset:'hit'};
const at=(frame,command=play)=>({frame,command});
const stop={op:'stop_all'};

test('absolute tick conversion stays on the exact lower frame across 30 seconds',()=>{
  for(const hz of [1,59,60,120,144,165,1001,48000]){
    for(let tick=0;tick<=30*hz;tick+=1+Math.floor(hz/250)){
      assert.equal(audioFrame(tick,hz),Number(BigInt(tick)*48000n/BigInt(hz)));
    }
    assert.equal(audioFrame(hz*30,hz),1440000);
    assert.throws(()=>audioFrame(hz*30+1,hz));
  }
  assert.equal(audioFrame(-0,60),0);
  for(const n of [-1,NaN,0.5,Infinity,Number.MAX_SAFE_INTEGER]){
    assert.throws(()=>audioFrame(n,60));
    assert.throws(()=>audioFrame(0,n));
  }
  for(const hz of [0,48001])assert.throws(()=>audioFrame(0,hz));
});

test('Demolab 2.0.1 bank, normalized log, statistics and complete WAV match independent Rust output',async()=>{
  const data=bytes('switch.dmlb'), clips=files();
  const pending=loadDemolabBank(data,clips);
  data.fill(0);clips.impact.fill(0);clips.relay.fill(0);
  const bank=await pending;
  assert.equal(bank.sha256,rust.bank_sha256);
  assert.deepEqual(bank.assets.map(a=>[a.id,a.frames,a.looped]),[['impact',3120,false],['relay',2304,true]]);
  const cursor=bank.open(trace);
  assert.equal(sha(JSON.stringify(cursor.snapshot())),rust.log_sha256);
  assert.equal(sha(cursor.wav()),rust.wav_sha256);
  const expected=cursor.renderAll();
  assert.equal(cursor.stats().frame,0);
  for(const size of [1,127,128,317,4096]){
    cursor.reset();
    for(let i=0;i<trace.frames;i+=size){
      const count=Math.min(size,trace.frames-i);
      assert.deepEqual(cursor.pull(count),expected.subarray(2*i,2*(i+count)));
    }
    assert.deepEqual(cursor.stats(),{frame:trace.frames,queued:0,active:0,maxActive:rust.max_active,
      replacements:rust.replacements,peak:rust.peak,clipped:rust.clipped});
    assert.throws(()=>cursor.pull(1));
  }
  const changed=cursor.snapshot();
  changed.events[4].command.pan=100;
  assert.notEqual(sha(bank.open(changed).wav()),rust.wav_sha256);
  assert.equal(sha(cursor.wav()),rust.wav_sha256);
});

test('DMLB admission rejects header, payload, manifest, PCM and sidecar faults',async()=>{
  const source=bytes('switch.dmlb');
  for(const offset of [0,4,6,8,12,16,48,source.length-1]){
    const data=source.slice();data[offset]^=1;
    await assert.rejects(loadDemolabBank(data,files()));
  }
  for(const data of [null,new Uint16Array(5),source.slice(0,48),new Uint8Array(65537)])
    await assert.rejects(loadDemolabBank(data,files()));
  for(const offset of [0,4,8,16,20,22,24,28,32,34,36,40,44]){
    const clips=files();clips.relay[offset]^=1;
    await assert.rejects(loadDemolabBank(source,clips),offset===44?/hash/:/WAV/);
  }
  for(const clips of [{relay:files().relay},{...files(),extra:files().relay},
     {...files(),impact:files().relay},{...files(),relay:new Uint8Array(5760045)}])
    await assert.rejects(loadDemolabBank(source,clips));
  // Recompute integrity so semantic checks must stand on their own.
  for(const [before,after] of [['relay','aaaaa'],['relay','rel/y'],['v1','v2'],['looped','repeat']]){
    const changed=source.slice();
    const start=Buffer.from(changed).indexOf(before);
    assert.ok(start>48);
    changed.set(new TextEncoder().encode(after),start);
    changed.set(createHash('sha256').update(changed.subarray(48)).digest(),16);
    await assert.rejects(loadDemolabBank(changed,files()));
  }
});

test('native bank preparation binds rendered stereo, identity and looping with private ownership',async()=>{
  const input=native.map(a=>({...a})), pending=createAudioBank(input);
  input[1].id='other';input.length=0;
  const bank=await pending;
  assert.equal(bank.sha256,(await createAudioBank(native.toReversed())).sha256);
  assert.notEqual(bank.sha256,(await createAudioBank([native[0],{...native[1],looped:false}])).sha256);
  assert.notEqual(bank.sha256,(await createAudioBank([{...native[0],score:createSound2D({frames:17})},native[1]])).sha256);
  assert.throws(()=>{bank.assets[0].id='renamed';});
  const a=bank.open(64),b=bank.open(64);
  a.append([at(0,{...play,asset:'motor'})]);
  const original=chip.renderAll();
  assert.ok(original.some(x=>x!==0));
  assert.deepEqual(a.pull(31),original);
  assert.deepEqual(a.pull(31),original);
  assert.equal(b.stats().frame,0);
  b.append([at(0)]);
  assert.deepEqual(b.pull(17),Int16Array.from([...mono.renderAll()].flatMap(n=>[n,n])));
  assert.equal(b.stats().active,0);
  assert.deepEqual(b.pull(2),new Int16Array(4));
  assert.throws(()=>bank.open(trace));
});

test('bank and capture budgets, invalid commands, accessors and batch atomicity',async()=>{
  let invoked=false;
  const getter={get id(){invoked=true;return 'x';}};
  const max=createSound2D({frames:384000});
  for(const input of [[],[getter],[...native,native[0]],[{...native[0],id:'bad.'}],[{...native[0],looped:1}],
    [{...native[0],score:{...mono}}],new Array(2),Array(33).fill(native[0]),
    Array.from({length:8},(_,i)=>({id:String(i),score:max,looped:false}))])
    await assert.rejects(createAudioBank(input));
  const bank=await createAudioBank(native);
  for(const frames of [0,-1,1440001,NaN,Infinity,1.1,null,{},'12'])assert.throws(()=>bank.open(frames));
  const cursor=bank.open(1440000);
  cursor.append([at(0),at(7)]);
  cursor.pull(2);
  const before=cursor.snapshot();
  for(const cmd of [null,{},getter,{...play,gain:null},{...play,pan:undefined},{...play,pan:-101},
    {...play,gain:101},{...play,slot:16},{...play,slot:-1},{...play,extra:0},{...play,asset:'unknown'},
    {op:'stop',slot:0,gain:4},{op:'stop_all',slot:0},{op:'set',slot:0,pan:0}, {op:'set',slot:1,gain:20,pan:NaN},
    {...play,op:'set',pan:0,gain:0},{get op(){invoked=true;return 'stop_all';}}]){
    assert.throws(()=>cursor.append([at(7),at(8,cmd)]));
  }
  for(const batch of [[at(6)],[at(8),at(7)],[at(1440000)],[at(7.1)],new Array(2),Array(1023).fill(at(9))])
    assert.throws(()=>cursor.append(batch));
  for(const n of [0,4097,NaN,2.5])assert.throws(()=>cursor.pull(n));
  assert.equal(invoked,false);
  assert.deepEqual(cursor.snapshot(),before);
  assert.equal(cursor.stats().frame,2);
  for(const patch of [{frames:0},{format:'demolab.events.v1'},{bank_sha256:'f'.repeat(64)},{events:null},{extra:1}])
    assert.throws(()=>bank.open({...before,...patch}));
  cursor.append(Array(1022).fill(at(7)));
  cursor.pull(6);
  assert.equal(cursor.stats().replacements,1023);
  assert.throws(()=>cursor.append([at(8)]));
  assert.equal(bank.open(cursor.snapshot()).snapshot().events.length,1024);
});

test('live commands, block edges, interruption, reset and detached results',async()=>{
  const bank=await createAudioBank(native), take=bank.open(8);
  take.pull(3);
  assert.throws(()=>take.append([at(2)]));
  const event=at(3,{...play});
  take.append([at(3,stop),event,at(4,stop)]);
  event.command.pan=23;event.frame=0;
  const copy=take.snapshot();copy.events[1].command.slot=13;
  const reference=take.renderAll();
  assert.equal(reference[6],mono.renderAll()[0]);
  assert.equal(reference[7],reference[6]);
  assert.deepEqual(take.pull(5),reference.slice(6));
  take.reset();
  take.pull(3).fill(30000);
  take.renderAll().fill(0);
  take.wav().fill(255);
  assert.deepEqual(bank.open(take.snapshot()).renderAll(),reference);
  assert.deepEqual(take.pull(5),reference.slice(6));
});

// Independent oracle. Look backwards through command history at every output
// frame and derive age from absolute positions, with no cursor or voice state.
function reference(events,frames,samples){
  const output=new Int16Array(frames*2);
  for(let frame=0;frame<frames;frame++){
    const seen=new Set(),settings=new Map(),sum=[0,0];
    for(let j=events.length-1;j>=0;j--){
      const {frame:start,command:c}=events[j];
      if(start>frame)continue;
      if(c.op==='stop_all')break;
      if(seen.has(c.slot))continue;
      if(c.op==='set'){
        if(!settings.has(c.slot))settings.set(c.slot,c);
        continue;
      }
      seen.add(c.slot);
      if(c.op==='stop')continue;
      const {gain,pan}=settings.get(c.slot)??c;
      const data=samples[c.asset],age=frame-start;
      if(c.asset==='hit'&&age>=data.length)continue;
      for(let side=0;side<2;side++){
        const index=c.asset==='hit'?age:(2*age+side)%data.length;
        const scale=Math.min(100,100+(side===0?-pan:pan))*gain;
        sum[side]+=Number(BigInt(data[index])*BigInt(scale)/10000n);
      }
    }
    for(let i=0;i<2;i++)output[frame*2+i]=Math.max(-32768,Math.min(32767,sum[i]));
  }
  return output;
}

test('1024 seeded captures match reverse history and exact BigInt scaling across arbitrary partitions',async()=>{
  const samples={hit:mono.renderAll(),motor:chip.renderAll()}, bank=await createAudioBank(native);
  for(let seed=1;seed<=1024;seed++){
    let state=seed;
    const draw=limit=>((state=(Math.imul(1664525,state)+1013904223)>>>0)>>>8)%limit;
    const frames=1+draw(127), take=bank.open(frames),events=[];
    for(let i=draw(29);i>0;i--){
      const op=['play','play','play','set','stop','stop_all'][draw(6)],cmd={op};
      if(op!=='stop_all')cmd.slot=draw(4);
      if(op==='play')cmd.asset=draw(2)?'hit':'motor';
      if(op==='play'||op==='set'){cmd.gain=draw(101);cmd.pan=draw(201)-100;}
      events.push(at(draw(frames),cmd));
    }
    events.sort((a,b)=>a.frame-b.frame);
    const expected=reference(events,frames,samples);
    const actual=new Int16Array(frames*2);
    let next=0;
    for(let i=0;i<frames;){
      const size=Math.min(1+draw(23),frames-i),start=next;
      while(next<events.length&&events[next].frame<i+size)next++;
      take.append(events.slice(start,next));
      actual.set(take.pull(size),i*2);
      i+=size;
    }
    assert.deepEqual(actual,expected,'live seed '+seed);
    const replay=bank.open(JSON.parse(JSON.stringify(take.snapshot())));
    assert.deepEqual(replay.renderAll(),expected,'replay seed '+seed);
  }
});
