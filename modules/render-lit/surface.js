// SPDX-License-Identifier: Apache-2.0
// MATERIAL-002. Opaque two-colour surfaces in linear sRGB. No context or texture allocation.
import {clamp,dot,normalize} from '../math/index.js';

export const SURFACE_FORMAT='qsol.vanillajs.surface.v1';
const fields=['format','colorSpace','baseColor','accentColor','roughness','metalness',
  'emission','pattern','frequency','seed'];
const unit=x=>clamp(x,0,1);

function record(input,keys,label){
  if(!input||![Object.prototype,null].includes(Object.getPrototypeOf(input))||
     Reflect.ownKeys(input).length!==keys.length)throw TypeError(label+' needs exact fields');
  for(const key of keys){
    const d=Object.getOwnPropertyDescriptor(input,key);
    if(!d?.enumerable||!Object.hasOwn(d,'value'))throw TypeError(label+' needs inert fields');
  }
}
function number(x,lo,hi,label){
  if(!Number.isFinite(x)||x<lo||x>hi)throw RangeError(label+' out of range');
  return x===0?0:x;
}
function triple(v,lo,hi,label){
  if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||v.length!==3||
     Reflect.ownKeys(v).length!==4)throw TypeError(label+' needs three components');
  return Object.freeze([0,1,2].map(i=>{
    const d=Object.getOwnPropertyDescriptor(v,i);
    if(!d?.enumerable||!Object.hasOwn(d,'value'))throw TypeError(label+' needs dense data');
    return number(d.value,lo,hi,label);
  }));
}
function direction(v,label){
  const a=triple(v,-1e6,1e6,label);
  if(Math.hypot(...a)<1e-8)throw RangeError(label+' direction too small');
  return normalize(a);
}
function material(value){
  record(value,fields,'material');
  const {format,colorSpace,pattern,seed}=value;
  if(format!==SURFACE_FORMAT||!['srgb','linear-srgb'].includes(colorSpace))
    throw TypeError('unsupported material format or colour space');
  if(!['solid','checker','bands','stone'].includes(pattern))throw TypeError('unsupported pattern');
  if(!Number.isSafeInteger(seed))throw TypeError('integer seed required');
  return Object.freeze({format,colorSpace,baseColor:triple(value.baseColor,0,1,'base colour'),
    accentColor:triple(value.accentColor,0,1,'accent colour'),pattern,
    frequency:number(value.frequency,.01,64,'frequency'),seed:number(seed,0,0xffffffff,'seed'),
    roughness:number(value.roughness,.04,1,'roughness'),metalness:number(value.metalness,0,1,'metalness'),
    emission:number(value.emission,0,4,'emission')});
}

const decode=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const encode=x=>x===1?1:x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
const interpolate=(a,b,t)=>t<=.5?a+(b-a)*t:b+(a-b)*(1-t);
const ease=t=>t*t*(3-2*t);

// Periodic 8 x 8 value noise. Integer lattice lookups have no traversal state.
function lattice(x,y,seed){
  let n=seed^Math.imul(x&7,0x9e3779b1)^Math.imul(y&7,0x85ebca77);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/0xffffffff;
}
function factor(pattern,u,v,seed){
  if(pattern==='solid')return 0;
  if(pattern==='checker')return (Math.floor(2*u)^Math.floor(2*v))&1;
  if(pattern==='bands')return Math.floor(2*(u+v))&1;
  const x=u*8,y=v*8,i=Math.floor(x),j=Math.floor(y),s=ease(x-i);
  const row=k=>interpolate(lattice(i,k,seed),lattice(i+1,k,seed),s);
  return interpolate(row(j),row(j+1),ease(y-j));
}

// Prepare angular factors once for a flat face. Use separable Smith masking,
// GGX and Schlick Fresnel. Cancel N.L before division to handle grazing angles.
function response(light,m){
  record(light,['normal','view','direction','radiance','ambient'],'lighting');
  const n=direction(light.normal,'normal'),v=direction(light.view,'view'),l=direction(light.direction,'light');
  const radiance=triple(light.radiance,0,16,'radiance');
  const ambient=number(light.ambient,0,4,'ambient');
  const nl=unit(dot(n,l)),nv=unit(dot(n,v)),sum=v.map((x,i)=>x+l[i]);
  const indirect=ambient+m.emission;
  if(!nl||!nv||Math.hypot(...sum)<1e-10)return base=>base*indirect;
  const h=normalize(sum),nh=unit(dot(n,h)),vh=unit(dot(v,h));
  const a2=m.roughness**4;
  const denominator=(1-nh*nh)+nh*nh*a2;
  const distribution=a2/(Math.PI*denominator*denominator);
  const maskDenom=x=>x+Math.sqrt(a2+(1-a2)*x*x);
  const specular=distribution*nl/(maskDenom(nl)*maskDenom(nv));
  const diffuse=(1-m.metalness)*nl/Math.PI;
  const grazing=(1-vh)**5;
  return (base,i)=>{
    const f0=interpolate(.04,base,m.metalness);
    const fresnel=interpolate(f0,1,grazing);
    return base*indirect+radiance[i]*(base*diffuse*(1-fresnel)+specular*fresnel);
  };
}

/** Compile a material for one lighting configuration. Omit lighting for albedo only. */
export class SurfaceSampler {
  #base;
  #accent;
  #shade;
  constructor(definition,lighting=null){
    const m=material(definition);
    this.material=m;
    const linear=rgb=>m.colorSpace==='srgb'?rgb.map(decode):rgb;
    this.#base=linear(m.baseColor);
    this.#accent=linear(m.accentColor);
    this.#shade=lighting===null?x=>x:response(lighting,m);
    Object.freeze(this);
  }
  sample(u,v){
    const {frequency,pattern,seed}=this.material;
    const weight=factor(pattern,number(u,-1e6,1e6,'u')*frequency,number(v,-1e6,1e6,'v')*frequency,seed);
    const baseLinear=this.#base.map((x,i)=>interpolate(x,this.#accent[i],weight));
    const linear=baseLinear.map(this.#shade);
    const srgb=linear.map(x=>encode(unit(x)));
    return {weight,baseLinear,linear,srgb,rgb8:srgb.map(x=>Math.round(255*x))};
  }
}
