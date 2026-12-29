// SPDX-License-Identifier: Apache-2.0
// VJS-R001 development experiment. The production receipt remains the oracle.
import {createReplayPlan, exportReplayReceipt, REPLAY_PLAN_FORMAT} from '../modules/replay-audit/index.js';
import {createVehicle, VEHICLE_STEP} from '../modules/vehicle3d/index.js';
import {mix, quatInterpolate, rotate} from '../modules/math/index.js';
import {FixedClock} from '../modules/time/index.js';
import {DriveInput} from '../demos/horizon-lab/drive-input.js';
import {starterDriveProject} from '../demos/horizon-lab/drive-project.js';

// Source for new recordings. The two R001 fixtures retain their original pin.
export const DRIVE_BUILD='e6bcbd82480b7d0b62ec5b904f892b7f12b16806';
export const rates=[30,60,90,120,144,165,240];

// A separate consumer of the same public vehicle API. No game world is admitted.
export function flatDrive({vehicle,spawn,surface}){
  const car=createVehicle(vehicle);
  const world={barriers:[],sampleSurface:(_x,_z,ceiling)=>ceiling<surface.height?null:
    {...surface,normal:[0,1,0],surfaceId:'audit-flat'}};
  let state=car.spawn(spawn);
  return {
    get state(){return state;},
    step({gear,...command}){
      if(state.needsRecovery)throw RangeError('drive needs recovery');
      if(gear!==null)command.gear=gear;
      state=car.step(state,command,world,VEHICLE_STEP);
      return state;
    }
  };
}

// Capture the lab's actual direction and brake mapping once per accepted tick.
// No device, course assist, random choices, camera or live timing in the tape.
export function recordDrive(){
  const {vehicle,surfaces}=starterDriveProject();
  const height=vehicle.wheel.radius+vehicle.suspension.restLength-vehicle.mass*9.81/(4*vehicle.suspension.spring);
  const model={vehicle,spawn:{position:[0,height,0],yaw:0,pitch:0,roll:0,velocity:[0,0,-8]},
    surface:{height:0,friction:surfaces.asphalt}};
  const input=new DriveInput({directional:true}),car=flatDrive(model),frames=[];
  input.keyDown('KeyW',false,true);
  for(let i=0;i<120;i++){
    if(i===30)input.keyDown('KeyD',false,true);
    if(i===54){input.keyUp('KeyD');input.keyDown('KeyA',false,true);}
    if(i===78){input.keyUp('KeyA');input.keyUp('KeyW');input.keyDown('Space',false,true);}
    const command={gear:null,...input.readVehicle(car.state)};
    frames.push(command);
    car.step(command);
  }
  return createReplayPlan({format:REPLAY_PLAN_FORMAT,kind:'racing',build:DRIVE_BUILD,model,frames});
}

// Only walk owned, admitted records. Preserve numeric array order and compare
// exact finite values with signed zero canonicalised like the receipt codec.
export function difference(expected,actual,tick,field){
  if(expected===actual)return null;
  if(expected && actual && typeof expected==='object' && typeof actual==='object'){
    if(Array.isArray(expected) && expected.length!==actual.length)
      return difference(expected.length,actual.length,tick,field+'.length');
    for(const key of new Set([...Object.keys(expected),...Object.keys(actual)])){
      const delta=difference(expected[key],actual[key],tick,field+'.'+key);
      if(delta)return delta;
    }
    return null;
  }
  const delta={tick,field,expected:expected===undefined?'(missing)':expected,actual:actual===undefined?'(missing)':actual};
  if(typeof expected==='number' && typeof actual==='number'){
    delta.absolute=Math.abs(expected-actual);
    delta.relative=expected===0?null:delta.absolute/Math.abs(expected);
    delta.tolerance=0;
  }
  return delta;
}

// Hash the complete state in replay v1 key order. The independently sealed
// reference trace keeps only events and digests. Reconstruct one state on demand.
const encoder=new TextEncoder();
function ordered(_key,value){
  if(!value || typeof value!=='object' || Array.isArray(value))return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]]));
}
async function stateHash(state){
  const bytes=encoder.encode(JSON.stringify(state,ordered));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
function stateAt(reference,tick){
  const drive=flatDrive(reference.model);
  for(let i=0;i<tick;i++)drive.step(reference.frames[i]);
  return drive.state;
}

// Only detached pose values cross the display boundary. Each callback can retain
// its frame. Neither authoritative state nor a writable shared buffer escapes.
export function displayPose(previous,current,alpha,tick){
  return Object.freeze({tick,position:Object.freeze(mix(previous.position,current.position,alpha)),
    orientation:Object.freeze(quatInterpolate(previous.orientation,current.orientation,alpha))});
}
export function headingMarker(pose){
  const [x,,z]=rotate(pose.orientation,[0,0,-1]);
  return [pose.position[0]+x,pose.position[2]+z];
}

// Exact ticks at 120 Hz. A 450 ms host stall loses 350 ms to HORIZON's cap.
// Disable just drawing in one interval. Freeze simulation separately at 0.5 s.
function frameAt(schedule,index){
  if(rates.includes(schedule))return {seconds:1/schedule,draw:true};
  if(schedule!=='irregular')throw RangeError('unknown presentation schedule');
  const intervals=[0,1,2,1,8,6,6,12,12,12];
  if(index<intervals.length)return {seconds:intervals[index]/120,draw:index<5 || index>=8};
  if(index===10)return {seconds:2,draw:false,paused:true};
  if(index===11)return {seconds:.45,draw:true};
  const burst=[1/480,1/480,1/480,1/480,1/60,1/40];
  return {seconds:burst[(index-12)%burst.length],draw:true};
}

/** Compare a trusted, locally sealed receipt with a freshly admitted driving
 * plan. This diagnostic cannot grant export rights or admit external evidence. */
export async function inspectDrive(reference,source,schedule='headless',present=headingMarker){
  exportReplayReceipt(reference); // rejects unowned objects
  const plan=createReplayPlan(source);
  if(plan.kind!=='racing' || reference.kind!=='racing')throw TypeError('racing only');
  const incompatible=difference(reference.build,plan.build,0,'build') ||
    difference(reference.model,plan.model,0,'model');
  if(incompatible)return {match:false,incompatible};
  const car=flatDrive(plan.model),clock=new FixedClock({step:VEHICLE_STEP,maxFrame:.1,maxSteps:12});
  const length=plan.frames.length,headless=schedule==='headless';
  let previous=car.state,tick=0,frames=0,draws=0,idle=0,disabled=0,peakSteps=0;
  let wall=0,paused=0,dropped=0,finalSha256;
  const changes={input:null,state:null,events:null,terminal:null,length:null};
  if(length!==reference.ticks)
    changes.length=difference(reference.ticks,length,Math.min(length,reference.ticks)+1,'ticks');
  while(tick<length){
    // At most one catch-up batch of snapshots is live while hashing.
    const batch=[];
    function advance(){
      const command=plan.frames[tick];
      previous=car.state;
      const state=car.step(command);
      tick++;
      if(state.tick!==2*tick)throw Error('wrong integration count at tick '+tick);
      batch.push({tick,state,command});
      if(tick===length)clock.setPaused(true);
    }
    if(headless)advance();
    else {
      if(frames>=512)throw RangeError('frame budget');
      const frame=frameAt(schedule,frames++);
      wall+=frame.seconds;
      if(frame.paused){clock.setPaused(true);paused+=frame.seconds;}
      const result=clock.advance(frame.seconds,advance);
      if(frame.paused)clock.setPaused(false);
      peakSteps=Math.max(peakSteps,result.steps);
      dropped+=result.dropped;
      if(clock.ticks!==tick)throw Error('clock diverged at tick '+tick);
      if(frame.draw){
        if(!result.steps)idle++;
        draws++;
        await present(displayPose(previous,car.state,result.alpha,tick));
      }else if(!frame.paused)disabled++;
    }
    for(const row of batch){
      const n=row.tick,expected=reference.trace[n-1];
      finalSha256=await stateHash(row.state);
      if(!expected)continue;
      changes.input??=difference(reference.frames[n-1],row.command,n,'input');
      changes.events??=difference(expected.events,row.state.contacts.map(id=>({type:'barrier',id})),n,'events');
      if(expected.stateSha256!==finalSha256 && !changes.state){
        changes.state=difference(stateAt(reference,n),row.state,n,'state') ||
          difference(expected.stateSha256,finalSha256,n,'stateSha256');
      }
    }
  }
  if(length===reference.ticks)changes.terminal=difference(reference.finalSha256,finalSha256,tick,'finalSha256');
  return {schedule,tick,frames,draws,idle,disabled,peakSteps,wall,paused,dropped,
    tail:headless?0:Math.max(0,wall-paused-dropped-tick*VEHICLE_STEP),
    finalSha256,match:Object.values(changes).every(x=>x===null),changes};
}
