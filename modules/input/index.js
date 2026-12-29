// SPDX-License-Identifier: Apache-2.0
import {clamp} from '../math/index.js';
export class Actions {
  #sources=new Map();
  #taps=new Set();
  constructor() { this.held=new Set(); this.edges=new Set(); }
  set(action,down,source=action) {
    if (!down) { this.#release(action,source,false);return; }
    if (!this.held.has(action)) {
      this.edges.add(action);
      this.held.add(action);
      this.#sources.set(action,new Set());
    }
    this.#sources.get(action).add(source);
  }
  cancel(action,source=action) { this.#release(action,source,true); }
  #release(action,source,cancelled) {
    const active=this.#sources.get(action);
    if (!active?.delete(source)) return;
    // A finished tap survives cancellation of a second finger before the tick.
    if (!cancelled && this.edges.has(action)) this.#taps.add(action);
    if (active.size) return;
    this.#sources.delete(action);
    this.held.delete(action);
    if (cancelled && !this.#taps.has(action)) this.edges.delete(action);
  }
  value(action) { return this.held.has(action) ? 1 : 0; }
  axis(negative, positive) { return this.value(positive)-this.value(negative); }
  consume(action) { this.#taps.delete(action); return this.edges.delete(action); }
  clear() { this.held.clear(); this.edges.clear(); this.#sources.clear(); this.#taps.clear(); }
  flight() {
    return {thrust:[this.axis('left','right'),this.axis('down','up'),this.axis('forward','backward')],
      turn:[this.axis('pitchDown','pitchUp'),this.axis('yawRight','yawLeft'),this.axis('rollRight','rollLeft')],brake:Boolean(this.value('brake'))};
  }
}
export const flightBindings={KeyW:'forward',KeyS:'backward',KeyA:'left',KeyD:'right',Space:'up',ControlLeft:'down',ControlRight:'down',
  ArrowUp:'pitchUp',ArrowDown:'pitchDown',ArrowLeft:'yawLeft',ArrowRight:'yawRight',KeyQ:'rollLeft',KeyE:'rollRight',KeyX:'brake',KeyB:'slow'};
export const fpsBindings={KeyW:'forward',KeyS:'backward',KeyA:'left',KeyD:'right',Space:'jump',ShiftLeft:'sprint',ShiftRight:'sprint',KeyC:'crouch',
  ArrowUp:'pitchUp',ArrowDown:'pitchDown',ArrowLeft:'yawLeft',ArrowRight:'yawRight',KeyF:'fire',KeyR:'reload'};
export function attachKeyboard(target, actions, {bindings=flightBindings, enabled=()=>true}={}) {
  const keys=new Map(),doc=target.document??target.ownerDocument??target;
  const editable=e=>e.target?.isContentEditable || e.target?.closest?.('input,select,textarea,button');
  const clear=()=>{keys.clear();actions.clear();};
  const focus=e=>{if(editable(e))clear();};
  const visibility=()=>{if(doc.hidden)clear();};
  const change=(event,down)=>{
    const {code}=event;
    // A binding edit applies on the next fresh press. Release the original owner.
    const action=keys.get(code)??(Object.hasOwn(bindings,code)?bindings[code]:null);
    if (!action) return;
    const accepts=enabled() && !doc.hidden && !event.isComposing && !editable(event);
    if (accepts) event.preventDefault();
    if (down) {
      if (!accepts || event.repeat || keys.has(code)) return;
      keys.set(code,action);
    } else if (!keys.delete(code)) return;
    actions.set(action,down,code);
  };
  const listeners=[[target,'keydown',e=>change(e,true)],[target,'keyup',e=>change(e,false)],
    [target,'blur',clear],[target,'focusin',focus],[doc,'visibilitychange',visibility]];
  for (const [node,name,handler] of listeners) node.addEventListener(name,handler);
  let disposed=false;
  return {clear,dispose(){
    if (disposed) return;
    disposed=true;clear();
    for (const [node,name,handler] of listeners) node.removeEventListener(name,handler);
  }};
}
/** Relative mouse-look in radians; click to capture, drag as a touch/failure fallback.
 * Consume on a simulation tick (not every render). Call release on pause/focus loss. */
export function attachMouseLook(target, {enabled=()=>true,sensitivity=.0025,onLock=()=>{},onUnlock=()=>{},onError=()=>{}}={}) {
  if (!Number.isFinite(sensitivity) || sensitivity<=0) throw new RangeError('sensitivity must be positive');
  const doc=target.ownerDocument;
  let pitch=0,yaw=0,primary=false,pressed=false,drag=null,locked=false,wanted=false,disposed=false,suppressPrimary=false;
  let request=0,capturing=false,requestPointer=null;
  const reset=()=>{pitch=0;yaw=0;primary=false;pressed=false;drag=null;};
  const move=(x,y)=>{
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    // Bound a queued sample even if a device supplies pathological movement.
    yaw=clamp(yaw-x*sensitivity,-Math.PI,Math.PI);
    pitch=clamp(pitch-y*sensitivity,-Math.PI,Math.PI);
  };
  const fail=(id,error)=>{
    if (id!==request || !capturing) return;
    capturing=false;const report=wanted && !disposed;wanted=false;
    if (disposed) removeListeners();
    if (report) onError(error);
  };
  const down=event=>{
    if (disposed || !enabled() || locked || drag || event.button!==0) return;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    target.focus({preventScroll:true});
    drag={id:event.pointerId,x:event.clientX,y:event.clientY};
    try { target.setPointerCapture?.(event.pointerId); }
    catch { drag=null;return; } // The pointer already ended.
    if (event.pointerType==='mouse' && !capturing) {
      wanted=true;capturing=true;requestPointer=event.pointerId;suppressPrimary=true;const id=++request;
      try {
        if (!target.requestPointerLock) throw new Error('Pointer lock unavailable');
        const pending=target.requestPointerLock();
        pending?.catch(error=>fail(id,error)); // Older implementations return void.
      } catch(error) { fail(id,error); }
    }
  };
  const dragMove=event=>{
    if (locked || !enabled() || drag?.id!==event.pointerId) return;
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    move(event.clientX-drag.x,event.clientY-drag.y);drag.x=event.clientX;drag.y=event.clientY;
  };
  const dragEnd=event=>{if (drag?.id===event.pointerId) drag=null;};
  const dragCancel=event=>{
    // Browsers can release pointer capture as part of a successful lock.
    // Only explicit cancellation revokes the pending lock request.
    if (event.type==='pointercancel' && locked && event.pointerType==='mouse') reset();
    if (event.type==='pointercancel' && capturing && requestPointer===event.pointerId) wanted=false;
    if (drag?.id!==event.pointerId) return;
    reset();
  };
  const mouseMove=event=>{if (locked && enabled()) move(event.movementX,event.movementY);};
  const mouseDown=event=>{
    if (locked && enabled() && event.button===0 && !suppressPrimary) {
      if (!primary) pressed=true;primary=true;event.preventDefault();
    }
  };
  const mouseUp=event=>{if (event.button===0) {primary=false;suppressPrimary=false;}};
  const lockChange=event=>{
    if (doc.pointerLockElement===target) {
      capturing=false;
      if (disposed || !wanted || !enabled()) {doc.exitPointerLock();if(disposed)removeListeners();return;}
      if (!locked) {
        locked=true;reset();onLock(event);
      }
    } else if (locked) {
      locked=false;wanted=false;reset();onUnlock(event);
    }
  };
  const lockError=event=>fail(request,event);
  const contextMenu=event=>{if (locked) event.preventDefault();};
  const listeners=[[target,'pointerdown',down],[target,'pointermove',dragMove],
    [target,'pointerup',dragEnd],[target,'pointercancel',dragCancel],[target,'lostpointercapture',dragCancel],
    [doc,'mousemove',mouseMove],[doc,'mousedown',mouseDown],[doc,'mouseup',mouseUp],
    [doc,'pointerlockchange',lockChange],[doc,'pointerlockerror',lockError],[target,'contextmenu',contextMenu]];
  for (const [node,name,handler] of listeners) node.addEventListener(name,handler);
  function removeListeners(){
    for (const [node,name,handler] of listeners) {
      // A legacy request returning void can still acquire after disposal.
      if (capturing && (name==='pointerlockchange' || name==='pointerlockerror')) continue;
      node.removeEventListener(name,handler);
    }
  }
  const release=()=>{
    const prior=drag;
    wanted=false;locked=false;reset();suppressPrimary=true;
    if (prior && target.hasPointerCapture?.(prior.id)) target.releasePointerCapture(prior.id);
    if (doc.pointerLockElement===target) doc.exitPointerLock();
  };
  return {
    get locked(){return locked;},
    consume(){
      if (!enabled()) {release();return {pitch:0,yaw:0,primary:false,pressed:false};}
      const sample={pitch,yaw,primary,pressed};pitch=0;yaw=0;pressed=false;return sample;
    },
    release,
    dispose(){disposed=true;release();removeListeners();}
  };
}
export function deadzone(value, zone=0.16) {
  if (!Number.isFinite(value) || !Number.isFinite(zone) || zone<0 || zone>=1) return 0;
  if (Math.abs(value)<=zone) return 0;
  return Math.sign(value)*Math.min(1,(Math.abs(value)-zone)/(1-zone));
}
// Stop at the first standard pad, even when the host supplies a lazy list.
function standardPad(pads) {
  const valid=p=>p && p.connected!==false && p.mapping==='standard';
  if (typeof pads?.[Symbol.iterator]==='function') {
    let count=0;
    for (const pad of pads) {
      if (valid(pad)) return pad;
      if (++count===16) break;
    }
  } else if (Number.isSafeInteger(pads?.length)) {
    for(let i=0;i<Math.min(16,pads.length);i++){
      const pad=pads[i];
      if(valid(pad))return pad;
    }
  }
}
const padId=pad=>pad.index+':'+pad.id;
export class FlightGamepad {
  #stick=new Float64Array(4);
  #buttons=new Float64Array(128);
  #count=0;
  constructor() { this.reset(); this.identity=''; }
  reset() { this.armed=false; this.previousPause=false; this.#count=0; }
  /** Last admitted button level. No retained reference to the host sample. */
  button(i) { return Number.isInteger(i) && i>=0 && i<this.#count?this.#buttons[i]:0; }
  disconnect(pad) {
    if (!pad || this.identity!==padId(pad)) return false;
    this.identity='';this.reset();return true;
  }
  poll(host) {
    let pads;
    try { pads=host?.getGamepads?.(); }
    catch { pads=[]; } // Permissions policy can deny polling.
    return this.sample(pads);
  }
  sample(pads=[]) {
    const out={thrust:[0,0,0],turn:[0,0,0],brake:false,pause:false,connected:false};
    const pad=standardPad(pads);
    if (!pad) { this.identity='';this.reset();return out; }
    out.connected=true;
    const identity=padId(pad);
    if (identity!==this.identity) { this.identity=identity;this.reset(); }
    const {axes,buttons}=pad;
    // A hole is not a neutral control. Check every channel including
    // game-specific buttons absent from the flight command.
    if (!Array.isArray(axes) || axes.length<4 || axes.length>32 ||
        !Array.isArray(buttons) || buttons.length<10 || buttons.length>128) {
      this.reset();return out;
    }
    let neutral=true;
    const stick=this.#stick;
    for(let i=0,n=axes.length;i<n;i++){
      const raw=axes[i];
      if(!Number.isFinite(raw)){this.reset();return out;}
      const value=deadzone(raw);
      if(value) neutral=false;
      if(i<4) stick[i]=value;
    }
    const count=buttons.length;
    for(let i=0;i<count;i++){
      const b=buttons[i],pressed=b?.pressed,raw=b?.value;
      const value=raw===undefined && typeof pressed==='boolean'?Number(pressed):raw;
      if(!Number.isFinite(value) || value<0 || value>1){this.reset();return out;}
      if(value>.1 || pressed) neutral=false;
      this.#buttons[i]=value;
    }
    if (!this.armed) { this.armed=neutral;return out; }
    this.#count=count;
    out.thrust[0]=stick[0];out.thrust[2]=stick[1];
    out.turn[0]=-stick[3]||0;out.turn[1]=-stick[2]||0;
    out.thrust[1]=this.button(7)-this.button(6);
    out.turn[2]=this.button(4)-this.button(5);
    out.brake=this.button(0)>.5;
    const pause=this.button(9)>.5;
    out.pause=pause && !this.previousPause;this.previousPause=pause;
    return out;
  }
}
