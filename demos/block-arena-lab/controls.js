// SPDX-License-Identifier: Apache-2.0
// The arena owns sensitivity, button assignments and its six-integer journal.
import {Actions,FlightGamepad} from '../../modules/input/index.js';
import {FPS_INPUT as bits} from './world.js';

const quantize=(value,limit,scale)=>Math.round(Math.max(-limit,Math.min(limit,value))*scale)||0;

export class ArenaControls {
  keys=new Actions();
  touch=new Actions();
  pad=new FlightGamepad();
  #buttons=new Actions();
  #cancel=true;
  selected=0;
  scoped=false;

  clear(){
    this.keys.clear();this.touch.clear();this.pad.reset();this.#buttons.clear();
    this.#cancel=true;
  }

  // Call once per 60 Hz tick with a fresh sample from this.pad and consumed look.
  command(gamepad,look,weapons,sensitivity=1,invert=false){
    const {keys,touch,pad}=this,buttons=this.#buttons;
    buttons.set('jump',pad.button(0)>.5);
    buttons.set('reload',pad.button(2)>.5);
    buttons.set('nextWeapon',pad.button(5)>.5);
    const pressed=action=>{
      // Drain all devices even when an earlier device already supplied the edge.
      const a=keys.consume(action),b=touch.consume(action),c=buttons.consume(action);
      return a||b||c;
    };
    const held=action=>keys.value(action)||touch.value(action);
    for(let i=0;i<3;i++)if(keys.consume('weapon'+i))this.selected=i;
    if(pressed('nextWeapon'))this.selected=(this.selected+1)%3;
    if(keys.consume('scope'))this.scoped=!this.scoped;
    const scope=this.scoped||pad.button(6)>.5;
    if(scope&&weapons[this.selected].archetype==='precision')sensitivity*=.4;
    const fire=pressed('fire')||held('fire')||look.primary||look.pressed||pad.button(7)>.5;
    const flags=(fire?bits.fire:0)|(pressed('reload')?bits.reload:0)|(pressed('jump')?bits.jump:0)|
      (held('crouch')?bits.crouch:0)|(held('sprint')?bits.sprint:0)|
      (scope?bits.scope:0)|(this.#cancel?bits.cancel:0);
    this.#cancel=false;
    const mx=keys.axis('left','right')+touch.axis('left','right')+gamepad.thrust[0];
    const mz=keys.axis('forward','backward')+touch.axis('forward','backward')+gamepad.thrust[2];
    const yaw=(look.yaw+(keys.axis('yawRight','yawLeft')*1.8+gamepad.turn[1]*2.4)/60)*sensitivity;
    const pitch=(look.pitch+(keys.axis('pitchDown','pitchUp')*1.5+gamepad.turn[0]*2.4)/60)*sensitivity*(invert?-1:1);
    return [quantize(mx,1,1000),quantize(mz,1,1000),quantize(yaw,Math.PI,1e6),
      quantize(pitch,Math.PI,1e6),flags,this.selected];
  }
}
