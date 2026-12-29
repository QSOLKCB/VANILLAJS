// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {Actions,attachKeyboard,FlightGamepad,deadzone} from '../modules/input/index.js';
import {captureGamepadBinding,gamepadReleased,createGamepadMapper,defaultGamepadProfile} from '../modules/gamepad/index.js';
import {seededRandom} from '../modules/math/index.js';
import {ArenaControls} from '../demos/block-arena-lab/controls.js';
import {starterFPSPack} from '../demos/block-arena-lab/packs.js';
import {FPSSession,verifyFPSReplay} from '../demos/block-arena-lab/replay.js';

const still=Object.freeze({pitch:0,yaw:0,primary:false,pressed:false});
const weapons=new FPSSession(starterFPSPack()).pack.arsenal.weapons;

const controller=()=>({index:0,id:'pad',connected:true,mapping:'standard',axes:[0,0,0,0],
  buttons:Array.from({length:16},()=>({value:0,pressed:false}))});
function send(target,type,fields={}){
  const event=Object.assign(new Event(type,{cancelable:true}),fields);
  target.dispatchEvent(event);
  return event;
}

test('changing a keyboard map during a hold cannot strand the old action or move a repeat',()=>{
  const target=new EventTarget(),a=new Actions(),bindings={KeyW:'forward'};
  const keyboard=attachKeyboard(target,a,{bindings});
  send(target,'keydown',{code:'KeyW'});
  bindings.KeyW='fire';
  send(target,'keydown',{code:'KeyW',repeat:true});
  send(target,'keyup',{code:'KeyW'});
  assert.equal(a.value('forward'),0);
  assert.equal(a.consume('fire'),false);
  assert.equal(a.consume('forward'),true);
  send(target,'keydown',{code:'KeyW'});
  assert.equal(a.value('fire'),1);
  keyboard.dispose();
});

test('editable focus, composition, inherited keys and hidden pages cannot generate play input',()=>{
  const win=new EventTarget(),doc=win.document=new EventTarget(),a=new Actions();
  const keyboard=attachKeyboard(win,a);
  for(const fields of [{code:'constructor'},{code:'KeyW',isComposing:true}]){
    assert.equal(send(win,'keydown',fields).defaultPrevented,false);
  }
  send(win,'keydown',{code:'KeyW'});
  win.isContentEditable=true;send(win,'focusin');
  assert.equal(a.consume('forward'),false);
  assert.equal(send(win,'keydown',{code:'KeyW'}).defaultPrevented,false);
  win.isContentEditable=false;
  send(win,'keydown',{code:'KeyW',repeat:true});assert.equal(a.value('forward'),0);
  send(win,'keyup',{code:'KeyW'});send(win,'keydown',{code:'KeyW'});
  doc.hidden=true;send(doc,'visibilitychange');
  send(win,'keydown',{code:'KeyS'});
  assert.deepEqual(a.flight().thrust,[0,0,0]);
  assert.equal(a.consume('forward'),false);assert.equal(a.consume('backward'),false);
  keyboard.dispose();keyboard.dispose();
  a.set('left',true);send(doc,'visibilitychange');assert.equal(a.value('left'),1);
});

test('a cancelled pointer releases only its own hold and cannot undo a completed tap',()=>{
  const a=new Actions();
  a.set('jump',true,1);a.set('jump',true,2);a.set('jump',false,1);
  assert.equal(a.value('jump'),1);
  a.cancel('jump',2);a.cancel('jump',2);
  assert.equal(a.value('jump'),0);assert.equal(a.consume('jump'),true);
  a.set('fire',true,3);a.set('fire',true,4);
  a.cancel('fire',3);assert.equal(a.value('fire'),1);
  a.cancel('fire',4);assert.equal(a.consume('fire'),false);
  a.set('fire',true,4);assert.equal(a.consume('fire'),true);
  a.set('fire',true,5);a.set('fire',false,4);
  assert.equal(a.consume('fire'),false);
  a.clear();a.cancel('fire',5);assert.equal(a.value('fire'),0);
});

test('simultaneous button and axis excursions and corrupt calibration samples are ambiguous',()=>{
  const p=controller(),centre=p.axes.slice();
  p.buttons[0].pressed=true;p.axes[0]=.5;
  assert.equal(captureGamepadBinding(p,centre),null);
  p.axes[0]=.499;assert.deepEqual(captureGamepadBinding(p,centre),{kind:'button',index:0});
  p.axes[1]=NaN;assert.equal(captureGamepadBinding(p,centre),null);
  p.axes[1]=0;p.buttons[0].pressed=false;p.axes[0]=-.5;
  assert.deepEqual(captureGamepadBinding(p,centre),{kind:'axis',index:0,value:-.5,neutral:0});
  p.axes[0]=.15;assert.equal(gamepadReleased(p,centre),false);
  p.axes[0]=.149;assert.equal(gamepadReleased(p,centre),true);
  delete p.buttons[1];assert.equal(gamepadReleased(p,centre),false);
  p.axes[0]=1;assert.equal(captureGamepadBinding(p,centre),null);
});

test('incomplete standard readings cannot arm a controller or carry a held trigger through a dropout',()=>{
  for(const corrupt of [p=>p.axes=[],p=>delete p.axes[1],p=>p.buttons.length=1,
    p=>delete p.buttons[7],p=>p.buttons[0]={},p=>p.buttons[7].value=NaN,
    p=>p.axes[3]=Infinity,p=>p.axes.length=33,p=>p.buttons.length=129]){
    const g=new FlightGamepad(),p=controller(),invalid=controller();
    corrupt(invalid);g.sample([invalid]);
    p.buttons[7].value=1;
    assert.equal(g.sample([p]).thrust[1],0);
    p.buttons[7].value=0;g.sample([p]);p.buttons[7].value=.75;
    assert.equal(g.sample([p]).thrust[1],.75);
    assert.deepEqual(g.sample([invalid]).thrust,[0,0,0]);
    assert.equal(g.sample([p]).thrust[1],0);
  }
});

test('bounded polling stops at the active controller and does not depend on browser access',()=>{
  const g=new FlightGamepad(),p=controller();
  function *pads(){yield null;yield p;throw Error('read past the active pad');}
  assert.equal(g.sample(pads()).connected,true);
  p.buttons[7].value=.75;
  assert.equal(g.poll({getGamepads:()=>[p]}).thrust[1],.75);
  p.buttons[7].value=1;assert.equal(g.button(7),.75);
  assert.equal(g.button(-1),0);assert.equal(g.button(128),0);
  assert.equal(g.poll({getGamepads(){throw Error('denied');}}).connected,false);
  assert.equal(g.button(7),0);
  assert.equal(g.sample([p]).thrust[1],0);
  assert.equal(g.poll({}).connected,false);
  assert.equal(g.sample(null).connected,false);
  const long=Array(16).fill(null);
  Object.defineProperty(long,16,{get(){throw Error('slot budget');}});
  assert.equal(g.sample(long).connected,false);
});

test('dead zones return canonical zero and preserve signed endpoints',()=>{
  for(const z of [0,.16,.5,.999]){
    for(const v of [-0,0,z,-z,NaN,Infinity])assert.equal(deadzone(v,z),0);
    for(const sign of [1,-1]){
      assert.equal(deadzone(sign,z),sign);assert.equal(deadzone(4*sign,z),sign);
      assert.ok(Math.abs(deadzone(sign*(1+z)/2,z)-sign*.5)<1e-12);
    }
  }
});

test('ordinary axes scale about their own centre and the calibrated hat wraps through all diagonals',()=>{
  const p=controller(),profile=structuredClone(defaultGamepadProfile());
  profile.directions.left={kind:'axis',index:0,value:5,neutral:1};
  profile.directions.right={kind:'axis',index:0,value:-3,neutral:1};
  const mapper=createGamepadMapper(profile);
  for(const [raw,x] of [[1,0],[2,-.25],[3,-.5],[-2,.75],[-4,1],[6,-1],[Infinity,0]]){
    p.axes[0]=raw;assert.equal(mapper.read(p).x,x);
  }
  for(const [key,value] of Object.entries({up:-1,right:-3/7,down:1/7,left:5/7})){
    profile.directions[key]={kind:'axis',index:2,value,neutral:3};
  }
  const hat=createGamepadMapper(profile);
  const compass=[[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,0]];
  for(const [i,expected] of compass.entries()){
    p.axes[2]=i===8?3:(2*i-7)/7;
    const value=hat.read(p);
    assert.deepEqual([value.x,value.y],expected);
  }
});

test('one host snapshot supplies trigger, brake and pause without rereading getters',()=>{
  const p=controller(),g=new FlightGamepad();
  g.sample([p]);
  let reads=0;
  p.buttons[7]={get value(){reads++;return reads===1 ? .75 : 0;}};
  p.buttons[6]={value:.25};p.buttons[0]={pressed:true};p.buttons[9]={pressed:true};
  const first=g.sample([p]);
  assert.equal(first.thrust[1],.5);assert.equal(first.pause,true);assert.equal(first.brake,true);
  assert.equal(g.button(7),.75);assert.equal(reads,1);
  first.thrust[1]=1;
  assert.equal(g.sample([p]).pause,false);
  const next=controller();next.index=1;next.buttons[9].value=1;
  assert.equal(g.sample([p,next]).pause,false);
  p.connected=false;
  assert.equal(g.sample([p,next]).pause,false);
  assert.equal(g.button(9),0);
  next.buttons[9].value=0;g.sample([next]);next.buttons[9].value=1;
  assert.equal(g.sample([next]).pause,true);
  assert.equal(g.disconnect(p),false);
  assert.equal(g.button(9),1);
  assert.equal(g.disconnect(next),true);
  assert.equal(g.disconnect(next),false);
  assert.equal(g.button(9),0);
  assert.equal(g.sample([next]).pause,false,'same slot reconnected before next poll');
  assert.equal(g.armed,false);
});

test('mixed jump, reload and weapon presses in one arena tick never echo on a later tick',()=>{
  const c=new ArenaControls(),p=controller();
  c.pad.sample([p]);
  c.keys.set('jump',true);c.touch.set('reload',true);c.touch.set('nextWeapon',true);
  for(const i of [0,2,5])p.buttons[i].value=1;
  assert.deepEqual(c.command(c.pad.sample([p]),still,weapons),[0,0,0,0,70,1]);
  assert.deepEqual(c.command(c.pad.sample([p]),still,weapons),[0,0,0,0,0,1]);
  c.keys.set('fire',true);c.touch.set('fire',true);c.clear();c.clear();
  assert.deepEqual(c.command(c.pad.sample([p]),still,weapons),[0,0,0,0,64,1]);
  assert.equal(c.pad.armed,false);
});

test('arena samples use fixed angular rates, one-shot delta, scoped sensitivity and inversion before quantization',()=>{
  const c=new ArenaControls(),p=controller();c.pad.sample([p]);
  p.axes=[-.58,.58,1,-1];p.buttons[6].value=.8;
  const look=Object.freeze({...still,yaw:.02,pitch:-.01});
  assert.deepEqual(c.command(c.pad.sample([p]),look,weapons,2,true),[-500,500,-16000,-24000,96,0]);
  c.keys.set('weapon1',true);
  assert.deepEqual(c.command(c.pad.sample([p]),still,weapons,2,true),[-500,500,-80000,-80000,32,1]);
  p.axes.fill(0);p.buttons[6].value=0;
  assert.deepEqual(c.command(c.pad.sample([p]),{...still,pitch:-4,yaw:5},weapons),[0,0,3141593,-3141593,0,1]);
});

test('1,024 seeded commands agree across keyboard, touch and gamepad and survive actual arena replay',()=>{
  // Build the expected integers directly from digital intent. No DOM or clock.
  const random=seededRandom(0x524004);
  const signed=()=>Math.floor(random()*3)-1;
  for(let tape=0;tape<16;tape++){
    const session=new FPSSession(starterFPSPack()),p=controller();
    const keyboard=new ArenaControls(),touch=new ArenaControls(),gamepad=new ArenaControls();
    gamepad.pad.sample([p]);
    const rows=[];
    let priorJump=false,priorReload=false;
    for(let tick=0;tick<64;tick++){
      const x=signed(),z=signed(),jump=random()<.25,reload=random()<.25,fire=random()<.5;
      const flags=Number(fire)+2*Number(reload&&!priorReload)+4*Number(jump&&!priorJump)+(tick===0?64:0);
      const expected=[x*1000,z*1000,0,0,flags,0];
      priorJump=jump;priorReload=reload;
      const actions={left:x<0,right:x>0,forward:z<0,backward:z>0,jump,reload,fire};
      for(const [name,down] of Object.entries(actions)){
        keyboard.keys.set(name,down);
        touch.touch.set(name,down);
      }
      p.axes[0]=x;p.axes[1]=z;
      p.buttons[7].value=Number(fire);p.buttons[0].value=Number(jump);p.buttons[2].value=Number(reload);
      const commands=[keyboard.command(keyboard.pad.sample(),still,weapons),
        touch.command(touch.pad.sample(),still,weapons),gamepad.command(gamepad.pad.sample([p]),still,weapons)];
      for(const command of commands)assert.deepEqual(command,expected,'tape '+tape+' tick '+tick);
      const row=commands[tick%3];
      assert.equal(session.advance(row).accepted,true);
      row.fill(0); // The session must own every accepted command.
      rows.push(expected);
    }
    const text=session.exportReplay(),record=JSON.parse(text);
    assert.deepEqual(record.inputs,rows);
    assert.equal(verifyFPSReplay(text).verification.match,true);
    record.inputs[63][2]=250000;
    assert.throws(()=>verifyFPSReplay(JSON.stringify(record)),/replay state mismatch/);
  }
});

test('standard sampling closes a bounded iterator, admits a full layout and ignores later slots',()=>{
  const p=controller(),g=new FlightGamepad();
  let closed=false;
  function *list(){try{while(true)yield null;}finally{closed=true;}}
  assert.equal(g.sample(list()).connected,false);assert.equal(closed,true);
  p.axes.length=32;p.axes.fill(0);
  p.buttons=Array.from({length:128},()=>({pressed:false}));
  const slots={length:16,15:p};
  g.sample(slots);p.buttons[127].pressed=true;
  assert.equal(g.sample(slots).connected,true);assert.equal(g.button(127),1);
  assert.equal(g.sample([null,{...p,mapping:''}]).connected,false);
  assert.equal(g.button(127),0);
});
