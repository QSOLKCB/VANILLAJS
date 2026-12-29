// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {SurfaceSampler,SURFACE_FORMAT} from '../modules/render-lit/surface.js';
import {AnimationRig} from '../modules/scene-graph/index.js';
import {importCreatorModel,exportCreatorGLB} from '../modules/creator-interop/glb.js';
import {liftRig} from '../demos/creator-interop-lab/lift.js';
import {mappedFace,faceProbes,surfaceBuffer} from '../demos/creator-interop-lab/surface-view.js';

const {asset}=await importCreatorModel(await Bun.file('tests/fixtures/asset-gateway/ramp.glb').arrayBuffer(),
  {id:'ramp',origin:'original',license:'Apache-2.0',sourceRef:'QSOL scripts/asset-blender.py'});
const refs=await Bun.file('tests/fixtures/asset-gateway/surface.json').json();
const finish={format:SURFACE_FORMAT,colorSpace:'srgb',baseColor:[23,137,143].map(x=>x/255),
  accentColor:[255,189,99].map(x=>x/255),pattern:'checker',frequency:1,seed:41,
  roughness:.48,metalness:.18,emission:0};
const sun={normal:[0,0,1],direction:[0,0,1],view:[0,0,1],radiance:[1,1,1],ambient:0};
const compile=(patch,light)=>new SurfaceSampler({...finish,...patch},light);
function near(a,b,eps=1e-12){
  assert.equal(a.length,b.length);
  a.forEach((x,i)=>assert.ok(Math.abs(x-b[i])<=eps*Math.max(1,Math.abs(b[i])),JSON.stringify({a,b,i})));
}

test('MATERIAL-002 six Decimal references on admitted ramp face zero agree before and after display mapping',()=>{
  const bind=asset.triangles[0].map(i=>asset.vertices[i]);
  assert.equal(refs.length,6);
  for(const pattern of ['checker','stone']){
    const face=mappedFace({...finish,pattern,frequency:pattern==='checker'?1:.75},'studio',bind);
    assert.equal(face.plane,'−Z / Y');
    const rows=refs.filter(r=>r.pattern===pattern);
    faceProbes(face).forEach((p,i)=>{
      const r=rows[i];
      assert.deepEqual(p.uv,r.uv);
      near([p.weight],[r.weight]);
      near(p.baseLinear,r.baseLinear);
      near(p.linear,r.linear);
      assert.deepEqual(p.rgb8,r.rgb8);
    });
  }
});

test('MATERIAL-002 transfer breakpoints, 256 codes, linear data and unclipped highlights',()=>{
  for(let i=0;i<256;i++){
    const rgb=[i,255-i,0];
    assert.deepEqual(compile({baseColor:rgb.map(c=>c/255)}).sample(0,0).rgb8,rgb);
  }
  const baseColor=[.04045,.0404501,.5];
  near(compile({baseColor}).sample(0,0).linear,[.04045/12.92,((.0404501+.055)/1.055)**2.4,.21404114048223255]);
  const p=compile({colorSpace:'linear-srgb',baseColor:[.0031308,.0031309,.5]}).sample(0,0);
  near(p.srgb,[.0031308*12.92,1.055*.0031309**(1/2.4)-.055,.7353569830524495]);
  assert.equal(p.rgb8[2],188);
  const m=compile({roughness:.04,metalness:1,baseColor:[1,1,1]},sun).sample(0,0);
  near(m.linear,Array(3).fill(1/(4*Math.PI*.04**4)));
  assert.deepEqual(m.srgb,[1,1,1]);
  assert.deepEqual(m.rgb8,[255,255,255]);
});

test('MATERIAL-002 periodic patterns use floor for negatives, tile seamlessly for stone and ignore sample order',()=>{
  const row=[-.5001,-.5,-.01,-0,.499,.5,1];
  for(const pattern of ['checker','bands']){
    const s=compile({pattern});
    assert.deepEqual(row.map(x=>s.sample(x,0).weight),[0,1,1,0,0,1,0]);
    assert.equal(s.sample(.3,.3).weight,pattern==='bands'?1:0);
  }
  const s=compile({pattern:'stone',seed:0xffffffff});
  const point=s.sample(-.1875,.375);
  for(let i=16;i>=-16;i--)assert.deepEqual(s.sample(i-.1875,.375-i),point);
  near([s.sample(-1e-9,.3).weight],[s.sample(1e-9,.3).weight]);
  assert.notEqual(compile({pattern:'stone'}).sample(-.1875,.375).weight,point.weight);
  assert.equal(compile({pattern:'solid'}).sample(1e6,-1e6).weight,0);
  assert.deepEqual(compile({frequency:64}).sample(-1e6,1e6),compile({frequency:.01}).sample(0,0));
});

test('MATERIAL-002 dielectric and conductor at normal incidence, back faces, opposition and grazing',()=>{
  const grey={baseColor:[.5,.5,.5],colorSpace:'linear-srgb',roughness:1,metalness:0};
  near(compile(grey,sun).sample(0,0).linear,Array(3).fill((.5*.96+.04/4)/Math.PI));
  near(compile({...grey,metalness:1},sun).sample(0,0).linear,Array(3).fill(.5/(4*Math.PI)));
  for(const patch of [{normal:[0,0,-1]},{direction:[0,0,-1]},{view:[1,0,0]},
    {view:[1,0,1e-12],direction:[-1,0,1e-12]}]){
    near(compile({...grey,emission:4},{...sun,...patch,ambient:.25}).sample(0,0).linear,[2.125,2.125,2.125]);
  }
  const edge=compile({roughness:.04},{...sun,view:[1,0,1e-8],direction:[-1,0,1e-8]});
  assert.ok(edge.sample(0,0).linear.every(x=>Number.isFinite(x)&&x>0));
});

test('MATERIAL-002 1024 seeded light pairs match slope-space GGX with separate masking and foreshortening',()=>{
  let seed=8;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  // Coplanar rays with known angles about the normal. Half-angle follows by symmetry.
  for(let i=0;i<1024;i++){
    const a=3*rand()-1.5,b=3*rand()-1.5,h=(a+b)/2;
    const r=.1+.9*rand(),m=rand(),alpha2=r**4,baseColor=[rand(),rand(),rand()];
    const g=t=>2/(1+Math.sqrt(1+alpha2*Math.tan(t)**2));
    const d=alpha2/(Math.PI*Math.cos(h)**4*(alpha2+Math.tan(h)**2)**2);
    const l=Math.cos(a),v=Math.cos(b),spec=g(a)*g(b)*d/(4*l*v);
    const radiance=[rand()*16,rand(),rand()*2];
    const expected=baseColor.map((c,j)=>{
      const f0=.04*(1-m)+m*c,f=f0+(1-f0)*(1-Math.cos(a-h))**5;
      return .3*c+radiance[j]*l*(c*(1-m)*(1-f)/Math.PI+spec*f);
    });
    const ray=t=>[3*Math.sin(t),0,3*Math.cos(t)];
    const result=compile({baseColor,colorSpace:'linear-srgb',roughness:r,metalness:m,emission:.1},
      {...sun,direction:ray(a),view:ray(b),radiance,ambient:.2}).sample(0,0);
    near(result.linear,expected,1e-11);
  }
});

test('MATERIAL-002 owns material and light, returns detached samples and preserves state on error',()=>{
  const input=structuredClone(finish),light=structuredClone(sun);
  const s=new SurfaceSampler(input,light),expected=s.sample(0,0);
  input.baseColor[0]=1;light.radiance[0]=0;light.normal[0]=10;
  assert.throws(()=>{s.material.baseColor[0]=1;});
  assert.throws(()=>{s.material.seed=0;});
  const copy=s.sample(0,0);
  for(const key of ['baseLinear','linear','srgb','rgb8'])copy[key].fill(0);
  for(const v of [1e6+1,-1e6-1,Infinity,-Infinity,NaN,undefined,'0',null]){
    assert.throws(()=>s.sample(v,0));
    assert.throws(()=>s.sample(0,v));
  }
  assert.deepEqual(s.sample(-0,0),expected);
  assert.deepEqual(new SurfaceSampler(JSON.parse(JSON.stringify(s.material)),sun).sample(0,0),expected);
});

test('MATERIAL-002 rejects hidden, executable, linked, sparse and out-of-domain inputs before evaluation',()=>{
  let touched=false;
  const get=()=>{touched=true;return 1;};
  const bad=Object.defineProperty({...finish},'seed',{get});
  const rgb=Object.defineProperty([0,0,0],1,{get});
  for(const v of [undefined,null,{},Object.create(finish),bad,Object.defineProperty({...finish},'secret',{value:1})])
    assert.throws(()=>new SurfaceSampler(v));
  for(const patch of [{uri:'linked.jpg'},{format:'v2'},{colorSpace:'p3'},{pattern:'noise'},
    {seed:'1'},{seed:-1},{seed:2**32},{seed:.5},{frequency:.009},{frequency:64.01},
    {roughness:.039},{roughness:1.1},{emission:4.1},{emission:-1},{metalness:NaN},{metalness:1.1},
    {baseColor:rgb},{baseColor:[,1,1]},{accentColor:[1,0]},{baseColor:[Infinity,0,0]},
    {accentColor:[0,-.1,0]},{accentColor:[1,1,1,1]},{baseColor:new Float32Array(3)}])
    assert.throws(()=>compile(patch));
  assert.equal(touched,false);
  for(const patch of [{ambient:4.01},{normal:[0,0,0]},{direction:[0,1e-9,0]},{view:[1e7,0,0]},
    {radiance:[1,1,16.01]},{radiance:[0,0,-1]},{exposure:0}])assert.throws(()=>compile({},{...sun,...patch}));
});

test('MATERIAL-002 dominant projection is fixed at rest while normal follows the animated ramp',()=>{
  const original=exportCreatorGLB(asset);
  const pose=new AnimationRig(liftRig(asset.vertices),asset.vertices).sample('lift',60);
  const planes=new Set();
  let changed=false;
  for(const tri of asset.triangles){
    const rest=tri.map(i=>asset.vertices[i]),current=tri.map(i=>pose.vertices[i]);
    const a=mappedFace(finish,'studio',rest),b=mappedFace(finish,'studio',rest,current);
    planes.add(a.plane);
    assert.deepEqual(a.uv,b.uv);
    assert.deepEqual(faceProbes(a).map(p=>p.baseLinear),faceProbes(b).map(p=>p.baseLinear));
    if(faceProbes(a)[0].linear[0]!==faceProbes(b)[0].linear[0])changed=true;
  }
  assert.ok(changed);
  assert.equal(planes.size,3);
  assert.deepEqual(exportCreatorGLB(asset),original);
  const tie=[[1,0,0],[0,1,0],[0,0,1]];
  assert.equal(mappedFace(finish,'unlit',tie).plane,'−Z / Y');
  assert.throws(()=>mappedFace(finish,'studio',tie,[tie[0],tie[0],tie[1]]),/Degenerate/);
});

test('MATERIAL-002 software preview tests depth before shading and commits only a complete bounded frame',()=>{
  let frame,draws=0;
  const canvas={width:720,height:352};
  const draw=surfaceBuffer({canvas,createImageData:(w,h)=>({data:new Uint8ClampedArray(4*w*h)}),
    putImageData:image=>{frame=image;draws++;}});
  const solid=baseColor=>({sampler:compile({baseColor,pattern:'solid'}),uv:[[0,0],[1,0],[0,1]]});
  const red=solid([1,0,0]),blue=solid([0,0,1]);
  const back=[[0,0,0],[12,0,0],[0,12,0]],front=[[0,0,1],[4,0,1],[0,4,1]];
  draw([red,blue],[front,back]);
  const original=frame;
  assert.deepEqual([...frame.data.slice(0,4)],[255,0,0,255]);
  assert.deepEqual([...frame.data.slice(20,24)],[0,0,255,255]);
  const bytes=frame.data.slice();
  draw([blue,red],[back,front]);
  assert.equal(frame,original);
  assert.deepEqual(frame.data,bytes);
  assert.throws(()=>surfaceBuffer({canvas:{width:721,height:352}}),/dimensions/);
  assert.throws(()=>draw([blue],[[front[0],front[0],front[1]]]),/visible/);
  const huge=[[0,0,0],[720,0,0],[0,352,0]];
  assert.throws(()=>draw(Array(17).fill(red),Array(17).fill(huge)),/overlap/);
  assert.equal(draws,2);
  draw([blue],[back]);
  assert.deepEqual([...frame.data.slice(0,4)],[0,0,255,255]);
});
