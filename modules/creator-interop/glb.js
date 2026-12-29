// SPDX-License-Identifier: Apache-2.0
// ASSET-001. Decode inert local bytes directly. No resolver, scene loader or rendering dependency.
import {CREATOR_LIMITS,validateCreatorAsset} from './index.js';
import {transformMatrix,multiplySceneMatrices,inverseSceneMatrix,transformPoint} from '../scene-graph/index.js';

const MAGIC=0x46546c67,JSON_CHUNK=0x4e4f534a,BIN=0x004e4942;
const {bytes,vertices,triangles,coordinate}=CREATOR_LIMITS;
const MAX_JSON=131072,MAX_BIN=65536;
const identity=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];

function check(ok,label){
  if(!ok)throw TypeError('ASSET-001 '+label);
}
function integer(n,lo,hi){
  check(Number.isSafeInteger(n)&&n>=lo&&n<=hi,'integer out of range');
  return n;
}
function list(items,max){
  check(Array.isArray(items)&&items.length>0&&items.length<=max,'array outside budget');
  return items;
}
function vector(v,n,bound){
  check(Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=bound),'invalid numeric vector');
  return v;
}
function fields(obj,allowed){
  check(obj&&typeof obj==='object'&&!Array.isArray(obj),'expected record');
  for(const key of Object.keys(obj)){
    check(allowed.includes(key)&&obj[key]!==null,'unsupported or null field '+key.slice(0,48));
  }
  if('name' in obj)check(typeof obj.name==='string'&&obj.name.length<=128,'invalid name');
}
function freeze(value){
  if(value&&typeof value==='object'){
    for(const item of Object.values(value))freeze(item);
    Object.freeze(value);
  }
  return value;
}

// Bound structure before JSON.parse and catch equivalent escaped keys before last-key wins.
function readJSON(data){
  check(data.length<=MAX_JSON,'JSON byte limit');
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data);
  const stack=[];
  let count=0;
  for(const match of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"\s*:?|[{}\[\],]/g)){
    check(++count<=4096,'JSON complexity limit');
    const token=match[0];
    if(token==='{'||token==='['){
      check(stack.length<16,'JSON depth limit');
      stack.push(new Set());
    }else if(token==='}'||token===']'){
      check(stack.pop(),'JSON closing delimiter');
    }else if(token.endsWith(':')){
      const key=JSON.parse(token.slice(0,-1)),keys=stack.at(-1);
      check(keys&&!keys.has(key),'duplicate key');
      keys.add(key);
    }
  }
  return JSON.parse(text);
}

function unpack(data){
  const view=new DataView(data.buffer);
  let doc,bin;
  if(data.length>=4&&view.getUint32(0,true)===MAGIC){
    check(data.length>=28&&view.getUint32(4,true)===2&&view.getUint32(8,true)===data.length,'GLB header');
    let at=12;
    function chunk(type){
      check(at+8<=data.length&&view.getUint32(at+4,true)===type,'unexpected GLB chunk');
      const length=view.getUint32(at,true);
      at+=8;
      check(length>0&&length%4===0&&at+length<=data.length,'GLB chunk length');
      const part=data.subarray(at,at+length);
      at+=length;
      return part;
    }
    doc=readJSON(chunk(JSON_CHUNK));
    bin=chunk(BIN);
    check(at===data.length,'trailing GLB data');
  }else doc=readJSON(data);
  fields(doc,['asset','scene','scenes','nodes','meshes','accessors','bufferViews','buffers']);
  fields(doc.asset,['version','generator','copyright']);
  check(doc.asset.version==='2.0'&&[doc.asset.generator,doc.asset.copyright].every(
    v=>v===undefined||typeof v==='string'&&v.length<=512),'invalid asset metadata');
  const [buffer]=list(doc.buffers,1);
  fields(buffer,bin?['byteLength']:['byteLength','uri']);
  const length=integer(buffer.byteLength,1,MAX_BIN);
  if(bin){
    check(bin.length-length>=0&&bin.length-length<=3&&bin.subarray(length).every(v=>v===0),'GLB buffer padding');
    return {doc,bin:bin.subarray(0,length),format:'glb'};
  }
  const uri=buffer.uri;
  check(typeof uri==='string'&&/^data:application\/(?:octet-stream|gltf-buffer);base64,/.test(uri),
    'embedded binary required · linked resources are forbidden');
  const payload=uri.slice(uri.indexOf(',')+1);
  check(payload.length===4*Math.ceil(length/3),'base64 size mismatch');
  const raw=atob(payload);
  check(raw.length===length&&btoa(raw)===payload,'noncanonical base64');
  return {doc,bin:Uint8Array.from(raw,c=>c.charCodeAt(0)),format:'gltf'};
}

function bounds(points){
  const axes=points[0].map((_,i)=>points.map(v=>v[i]));
  const min=axes.map(a=>Math.min(...a)),max=axes.map(a=>Math.max(...a));
  return {min,max,dimensions:max.map((x,i)=>x-min[i])};
}

// One tightly packed accessor per view. Check all spans before reading any component.
function readers(doc,bin){
  const views=list(doc.bufferViews,64),accessors=list(doc.accessors,64);
  const used=new Map(),roles=new Map();
  const spans=views.map(v=>{
    fields(v,['buffer','byteOffset','byteLength','target','name']);
    const start=integer(v.byteOffset??0,0,bin.length);
    check(v.buffer===0&&start%4===0,'buffer or alignment');
    return [start,start+integer(v.byteLength,1,bin.length-start)];
  });
  let end=0;
  for(const [start,stop] of [...spans].sort((a,b)=>a[0]-b[0])){
    check(start>=end&&start-end<=3&&bin.subarray(end,start).every(x=>x===0),'overlap or unused binary data');
    end=stop;
  }
  check(bin.length-end<=3&&bin.subarray(end).every(x=>x===0),'unused binary tail');
  function read(index,role){
    const a=accessors[integer(index,0,accessors.length-1)];
    fields(a,['bufferView','byteOffset','componentType','count','type','min','max','name']);
    const id=integer(a.bufferView,0,views.length-1),v=views[id];
    check((!used.has(id)||used.get(id)===index)&&(!roles.has(index)||roles.get(index)===role),'aliased accessor');
    used.set(id,index);
    roles.set(index,role);
    const scalar=role==='indices',width=scalar?1:role==='TEXCOORD_0'?2:3;
    const count=integer(a.count,1,scalar?triangles*3:vertices);
    check((a.byteOffset??0)===0&&a.type===(scalar?'SCALAR':'VEC'+width)&&
      (v.target===undefined||v.target===(scalar?34963:34962)),'accessor layout');
    check(scalar?[5121,5123,5125].includes(a.componentType):a.componentType===5126,'invalid component type');
    const size=a.componentType===5121?1:a.componentType===5123?2:4;
    check(count*width*size===v.byteLength,'accessor span');
    const data=new DataView(bin.buffer,bin.byteOffset+spans[id][0],v.byteLength);
    const rows=Array.from({length:count},(_,i)=>{
      if(scalar){
        const n=size===1?data.getUint8(i):size===2?data.getUint16(i*2,true):data.getUint32(i*4,true);
        check(n<2**(size*8)-1,'reserved restart index');
        return [n];
      }
      const row=Array.from({length:width},(_,j)=>data.getFloat32(4*(i*width+j),true));
      vector(row,width,role==='POSITION'?coordinate:1e7);
      if(role==='NORMAL')check(Math.abs(Math.hypot(...row)-1)<=1e-5,'non-unit normal');
      return row;
    });
    const actual=bounds(rows);
    for(const key of ['min','max']){
      if(role==='POSITION'||key in a){
        const declared=vector(a[key],width,Number.MAX_VALUE);
        check(declared.every((x,i)=>(scalar?x:Math.fround(x))===actual[key][i]),'incorrect '+role+' '+key);
      }
    }
    return rows;
  }
  return {read,complete(){
    check(used.size===views.length&&roles.size===accessors.length,'unused view or accessor');
  }};
}

function localMatrix(node){
  if('matrix' in node){
    check(!('translation' in node||'rotation' in node||'scale' in node),'mixed matrix and TRS');
    const m=vector(node.matrix,16,1000);
    const axes=[0,4,8].map(i=>{
      const axis=m.slice(i,i+3),s=Math.hypot(...axis);
      check(s>=.01&&s<=100,'matrix scale');
      return axis.map(x=>x/s);
    });
    for(let i=1;i<3;i++)for(let j=0;j<i;j++){
      check(Math.abs(axes[i].reduce((n,x,k)=>n+x*axes[j][k],0))<=1e-6,'matrix shear');
    }
    return m; // multiplySceneMatrices validates the affine row.
  }
  const scale=vector(node.scale??[1,1,1],3,100);
  const m=transformMatrix({position:node.translation??[0,0,0],rotation:node.rotation??[0,0,0,1],scale:scale.map(Math.abs)});
  for(let c=0;c<3;c++)if(scale[c]<0)for(let r=0;r<3;r++)m[c*4+r]*=-1;
  return m;
}

function bake(doc,bin,declared){
  const [scene]=list(doc.scenes,1);
  fields(scene,['name','nodes']);
  check((doc.scene??0)===0,'scene index');
  const nodes=list(doc.nodes,32),meshes=list(doc.meshes,16);
  const seen=new Set(),instances=new Set(),poses=[],points=[],faces=[];
  const {read,complete}=readers(doc,bin);
  let primitives=0;
  function append(p,m){
    check(++primitives<=16,'primitive instance budget');
    fields(p,['mode','attributes','indices']);
    check((p.mode??4)===4,'triangle lists only');
    fields(p.attributes,['POSITION','NORMAL','TEXCOORD_0']);
    const positions=read(p.attributes.POSITION,'POSITION'),offset=points.length;
    check(offset+positions.length<=vertices,'expanded vertex budget');
    for(const role of ['NORMAL','TEXCOORD_0']){
      if(role in p.attributes)check(read(p.attributes[role],role).length===positions.length,'attribute count');
    }
    const indices='indices' in p?read(p.indices,'indices').flat():positions.map((_,i)=>i);
    check(indices.length%3===0&&faces.length+indices.length/3<=triangles,'triangle count');
    const localFaces=[];
    for(let i=0;i<indices.length;i+=3)localFaces.push(indices.slice(i,i+3));
    // Reject even a collinear face that the world-space rounding might turn into a sliver.
    validateCreatorAsset({...declared,dimension:'3d',vertices:positions,triangles:localFaces});
    for(const v of positions){
      const world=vector(transformPoint(m,v),3,coordinate);
      points.push(world.map(Math.fround));
    }
    // Reversing winding keeps reflected instances front-facing after baking.
    const det=m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])+m[8]*(m[1]*m[6]-m[2]*m[5]);
    for(const face of localFaces){
      const [a,b,c]=face.map(n=>offset+n);
      faces.push(det<0?[a,c,b]:[a,b,c]);
    }
  }
  function visit(index,parent,depth){
    const n=nodes[integer(index,0,nodes.length-1)];
    check(!seen.has(index)&&depth<=16,'repeated or deep node');
    seen.add(index);
    fields(n,['name','children','mesh','translation','rotation','scale','matrix']);
    const matrix=multiplySceneMatrices(parent,localMatrix(n));
    inverseSceneMatrix(matrix);
    const pivot=vector(matrix.slice(12,15),3,coordinate);
    const mesh='mesh' in n?integer(n.mesh,0,meshes.length-1):null;
    poses.push({index,mesh,matrix,pivot});
    if(mesh!==null){
      const model=meshes[mesh];
      instances.add(mesh);
      fields(model,['name','primitives']);
      for(const p of list(model.primitives,16))append(p,matrix);
    }
    if('children' in n)for(const child of list(n.children,32))visit(child,matrix,depth+1);
  }
  for(const root of list(scene.nodes,32))visit(root,identity,1);
  check(seen.size===nodes.length&&instances.size===meshes.length,'unreachable nodes or meshes');
  complete();
  return {vertices:points,triangles:faces,poses};
}

function declaration(input){
  check(input&&[Object.prototype,null].includes(Object.getPrototypeOf(input))&&
    Reflect.ownKeys(input).length===4,'expected four provenance fields');
  const result={};
  for(const key of ['id','origin','license','sourceRef']){
    const field=Object.getOwnPropertyDescriptor(input,key);
    check(field?.enumerable&&typeof field.value==='string'&&field.value.length<=160&&field.value.trim(),'invalid '+key);
    result[key]=field.value;
  }
  return result;
}

/** Take a synchronous byte snapshot before hashing. Receipts are detached from creator v1. */
export async function importCreatorModel(input,metadata){
  const declared=declaration(metadata);
  check(input instanceof ArrayBuffer&&Object.getPrototypeOf(input)===ArrayBuffer.prototype&&
    !Object.hasOwn(input,'byteLength')&&input.byteLength>0&&input.byteLength<=bytes,'expected bounded ArrayBuffer');
  const data=new Uint8Array(input).slice();
  const {doc,bin,format}=unpack(data);
  const {vertices,triangles,poses}=bake(doc,bin,declared);
  const asset=validateCreatorAsset({...declared,dimension:'3d',vertices,triangles});
  const digest=await globalThis.crypto.subtle.digest('SHA-256',data);
  const sha256=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  const receipt=freeze({schema:'qsol.vanillajs.asset.v1',format,sha256,bytes:data.length,
    ...declared,copyright:doc.asset.copyright??null,vertices:vertices.length,triangles:triangles.length,
    bounds:bounds(asset.vertices),anchor:[0,0,0],poses,collisionProxy:null});
  return Object.freeze({asset,receipt});
}

/** Emit one static mesh. Validate again after Float32 rounding, before writing a byte. */
export function exportCreatorGLB(input){
  const source=validateCreatorAsset(input);
  const asset=validateCreatorAsset({...source,vertices:source.vertices.map(p=>p.map(Math.fround))});
  const count=asset.vertices.length,indices=asset.triangles.length*3;
  const positions=count*12,length=positions+indices*2;
  const {min,max}=bounds(asset.vertices);
  const json=new TextEncoder().encode(JSON.stringify({
    asset:{version:'2.0',generator:'VANILLAJS ASSET-001'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{name:asset.id,mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
    accessors:[
      {bufferView:0,componentType:5126,count,type:'VEC3',min,max},
      {bufferView:1,componentType:5123,count:indices,type:'SCALAR'}],
    bufferViews:[
      {buffer:0,byteLength:positions,target:34962},
      {buffer:0,byteOffset:positions,byteLength:indices*2,target:34963}],
    buffers:[{byteLength:length}]
  }));
  const padded=n=>Math.ceil(n/4)*4;
  const start=20+padded(json.length),out=new ArrayBuffer(start+8+padded(length));
  const data=new DataView(out);
  [MAGIC,2,out.byteLength,padded(json.length),JSON_CHUNK].forEach((n,i)=>data.setUint32(4*i,n,true));
  new Uint8Array(out,20,padded(json.length)).fill(32).set(json);
  data.setUint32(start,padded(length),true);
  data.setUint32(start+4,BIN,true);
  let at=start+8;
  for(const point of asset.vertices)for(const v of point){data.setFloat32(at,v,true);at+=4;}
  for(const face of asset.triangles)for(const n of face){data.setUint16(at,n,true);at+=2;}
  return out;
}
