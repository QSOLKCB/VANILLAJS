// SPDX-License-Identifier: Apache-2.0
// Local CPU observations only. Copy into the baseline checkout for comparison.
import {cpus,release} from 'node:os';
import {assertQualifiedBun} from '../../scripts/js-runtime.mjs';
import {Actions,FlightGamepad} from '../../modules/input/index.js';
import {createGamepadMapper,defaultGamepadProfile,captureGamepadBinding} from '../../modules/gamepad/index.js';

const runtime=assertQualifiedBun(),actions=new Actions(),pad=new FlightGamepad();
const sample={id:'test',index:0,mapping:'standard',connected:true,axes:[0,0,0,0],
  buttons:Array.from({length:16},()=>({value:0,pressed:false}))};
const centre=sample.axes.slice(),list=[null,sample],mapper=createGamepadMapper();
pad.sample(list);sample.axes[0]=-.75;
const raw=structuredClone(sample),profile=structuredClone(defaultGamepadProfile());
for(const [key,value] of Object.entries({up:-1,right:-3/7,down:1/7,left:5/7}))
  profile.directions[key]={kind:'axis',index:2,value,neutral:3};
const hat=createGamepadMapper(profile);
const samples=7,warmups=3,count=50000,results={};
for(const [name,run] of [
  ['pressReleaseConsume',()=>{actions.set('a',true);actions.set('a',false);return Number(actions.consume('a'));}],
  ['flight',i=>{sample.axes[0]=i%2 ? .58 : .79;return pad.sample(list).thrust[0];}],
  ['capture',()=>captureGamepadBinding(raw,centre).index+1],
  ['standard',()=>mapper.read(raw).x],
  ['hat',i=>{raw.axes[2]=i%2?-5/7:-1;return hat.read(raw).y;}]
]){
  let checksum=0;
  const batches=[];
  for(let i=-warmups;i<samples;i++){
    const start=Bun.nanoseconds();
    for(let j=0;j<count;j++)checksum+=run(j);
    if(i>=0)batches.push((Bun.nanoseconds()-start)/count);
  }
  results[name]={medianNs:batches.sort((a,b)=>a-b)[3],checksum};
}
console.log(JSON.stringify({runtime,platform:process.platform,release:release(),cpu:cpus()[0].model,
  count,warmups,samples,results},null,2));
