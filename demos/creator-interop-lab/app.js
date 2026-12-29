// SPDX-License-Identifier: Apache-2.0
// Original offline world editor: authority comes from the imported modules, not canvas.
import {createSceneGraph} from '../../modules/scene-graph/index.js';
import {querySight} from '../../modules/sensing/index.js';
import {importCreatorModel,exportCreatorGLB} from '../../modules/creator-interop/glb.js';
import {animationPreview} from './animation.js';
import {CREATOR_LIMITS,CREATOR_FORMAT,createCreatorProject,creatorCADAsset,createCreatorSightWorld,createCreatorTacticsWorld,
 sealCreatorPackage,creatorPackageJSON,openCreatorPackage} from '../../modules/creator-interop/index.js';
const $=id=>document.getElementById(id),ctx=$('field').getContext('2d');
const asset={id:'mesh-1',dimension:'2d',vertices:[[0,0,0],[1,0,0],[0,1,0]],
 triangles:[[0,1,2]],origin:'original',license:'Apache-2.0',sourceRef:'original:qsol'};
function initial(){return createCreatorProject({format:CREATOR_FORMAT,version:1,name:'World Foundry',
 scene:createSceneGraph('World Foundry'),assets:[asset],
 placements:[{id:'prop-1',kind:'prop',assetId:'mesh-1',position:[9,1,-9]},
 {id:'target-1',kind:'target',assetId:null,position:[19,1,-9]}],
 zones:[{id:'wall-1',kind:'occluder',min:[10,0,-12],max:[12,3,-10]}],
 tactical:{width:12,height:10,cellMetres:2,cover:[{id:'cover-1',x:5,z:5,w:1,h:1,height:3}],
 units:[{id:'alpha-1',team:'alpha',cell:[1,1],heading:[1,0]},
 {id:'bravo-1',team:'bravo',cell:[9,8],heading:[-1,0]}],
 objective:[10,5],seed:7}});}
let project=initial(),tool='prop',message='Select a tool and edit the grid. All state changes validate first.';
let selectedAssetId=project.assets[0]?.id??null;
const receipts=new Map();
let revision=0;
function interrupt(){
 revision++;
 $('model-status').textContent='';
 return revision;
}
function selected(){return project.assets.find(a=>a.id===selectedAssetId);}
const showAnimation=animationPreview(save);
function preview(replace){
 const item=selected(),source=receipts.get(selectedAssetId);
 $('model-name').textContent=item?.id??'No mesh selected';
 $('model-save').disabled=!item;
 $('model-sidecar').disabled=!source;
 $('model-details').hidden=!source;
 $('model-receipt').textContent=source?JSON.stringify(source,null,2):'';
 showAnimation(item,source?.poses??[],replace);
 if(!item){$('model-stats').textContent='';return;}
 const xyz=[0,1,2].map(i=>item.vertices.map(p=>p[i]));
 const min=xyz.map(a=>Math.min(...a)),max=xyz.map(a=>Math.max(...a));
 const metres=v=>v.map(n=>Number(n.toPrecision(6))).join('  ')+' m';
 const stats=[item.vertices.length+' vertices · '+item.triangles.length+' triangles',
  'Size XYZ   '+metres(max.map((n,i)=>n-min[i])),
  'Min        '+metres(min),'Max        '+metres(max),'Anchor     0  0  0 m'];
 for(const pose of source?.poses??[])if(pose.mesh!==null)stats.push('● Pivot '+pose.index+'  '+metres(pose.pivot));
 $('model-stats').textContent=stats.join('\n');
}
const left=120,top=60,cell=40;
const metresOf=p=>p.tactical?.cellMetres??2;
const coord=(x,z,metres)=>[(x+.5)*metres,1,-(z+.5)*metres];
function render(replace=false){
 const metres=metresOf(project),meshSelector=$('mesh-asset');
 if(!project.assets.some(a=>a.id===selectedAssetId))selectedAssetId=project.assets[0]?.id??null;
 meshSelector.replaceChildren(...project.assets.map(a=>{
  const option=document.createElement('option');option.value=a.id;option.textContent=a.id+' ('+a.dimension+')';
  return option;
 }));
 meshSelector.disabled=selectedAssetId===null;
 if(selectedAssetId!==null)meshSelector.value=selectedAssetId;
 preview(replace);
 if(project.tactical===null&&(tool==='alpha'||tool==='bravo'))tool='prop';
 if(tool==='prop'&&selectedAssetId===null)tool='target';
 for(const button of document.querySelectorAll('[data-tool]')){
  button.disabled=(project.tactical===null&&(button.dataset.tool==='alpha'||button.dataset.tool==='bravo'))||
   (button.dataset.tool==='prop'&&selectedAssetId===null);
  button.setAttribute('aria-pressed',String(button.dataset.tool===tool));
 }
 ctx.clearRect(0,0,720,540);ctx.fillStyle='#102b3b';ctx.fillRect(left,top,480,400);
 for(let z=0;z<10;z++)for(let x=0;x<12;x++){
  ctx.strokeStyle='#294b59';ctx.strokeRect(left+x*cell,top+z*cell,cell,cell);
 }
 const place=(p,color,label)=>{const x=left+p[0]/metres*cell,z=top+(-p[2])/metres*cell;
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,z,12,0,Math.PI*2);ctx.fill();ctx.fillStyle='#05212b';
  ctx.font='bold 12px system-ui';ctx.fillText(label,x-9,z+4);};
 for(const z of project.zones){ctx.fillStyle=z.kind==='occluder'?'#997b55':'#357b78';
  const x=left+z.min[0]/metres*cell,y=top+(-z.max[2])/metres*cell;
  ctx.fillRect(x,y,(z.max[0]-z.min[0])/metres*cell,(z.max[2]-z.min[2])/metres*cell);}
 for(const p of project.placements)place(p.position,
  p.kind==='target'?'#f9bd73':p.kind==='vehicle'?'#a5caff':'#8edbb2',
  p.kind==='target'?'T':p.kind==='vehicle'?'V':p.assetId?.startsWith('cad-')?'C':'P');
 for(const u of project.tactical?.units??[])place(coord(...u.cell,metres),u.team==='alpha'?'#83e5ff':'#ef8c9c',u.team==='alpha'?'A':'B');
 const targets=project.placements.filter(p=>p.kind==='target').length;
 const reports=querySight(createCreatorSightWorld(project),
  {position:[3,1,-3],direction:[1,0,-1]},{range:100,fov:Math.PI*2});
 const block=reports.filter(r=>r.reason==='occluded').length;
 const tactics=project.tactical===null?null:createCreatorTacticsWorld(project);
 $('receipt').textContent=JSON.stringify({message,tool,metresPerCell:metres,selectedAssetId,assets:project.assets.length,
  placements:project.placements.length,zones:project.zones.length,
  targets,occluded:block,hasTactical:tactics!==null,tacticalUnits:tactics?.unitCount??0,
  cover:tactics?.coverCount??0,objective:tactics?.objective??null,
  perception:reports.map(r=>({id:r.id,reason:r.reason,occluderId:r.occluderId}))},null,2);
}
function nextId(prefix,used){
 let i=1;while(used.has(prefix+'-'+i))i++;return prefix+'-'+i;
}
function identifiers(draft){
 return new Set([
   ...draft.assets.map(a=>a.id),...draft.placements.map(a=>a.id),...draft.zones.map(a=>a.id),
   ...(draft.tactical?.cover??[]).map(a=>a.id),...(draft.tactical?.units??[]).map(a=>a.id)]);
}
function edit(x,z){
 interrupt();
 const draft=structuredClone(project);
 try{
  const used=identifiers(draft);
  const metres=metresOf(draft),position=coord(x,z,metres);
  if(tool==='wall'){
   draft.zones.push({id:nextId('wall',used),kind:'occluder',
    min:[x*metres,0,-(z+1)*metres],max:[(x+1)*metres,3,-z*metres]});
   if(draft.tactical)draft.tactical.cover.push({id:nextId('cover',used),x,z,w:1,h:1,height:3});
  }else if(tool==='cad'){
   const assetId=nextId('cad',used);
   draft.assets.push(creatorCADAsset({id:assetId,kind:'tower',
    options:{width:2,depth:2,height:3,bevel:.1}}));
   used.add(assetId);
   draft.placements.push({id:nextId('prop',used),kind:'prop',assetId,position});
  }else if(tool==='alpha'||tool==='bravo'){
   if(!draft.tactical)throw TypeError('project has no tactical scenario');
   draft.tactical.units.push({id:nextId(tool,used),team:tool,cell:[x,z],
    heading:tool==='alpha'?[1,0]:[-1,0]});
  }else draft.placements.push({id:nextId(tool,used),kind:tool,
   assetId:tool==='prop'?selectedAssetId:null,position});
  const proposed=createCreatorProject(draft);project=proposed;
  message='Accepted '+tool+' at '+x+','+z+'.';}
 catch(e){message='Rejected without mutation: '+e.message;}
 render();
}
$('mesh-asset').addEventListener('change',event=>{
 interrupt();selectedAssetId=event.target.value;render();
});
$('field').addEventListener('click',e=>{
 const box=$('field').getBoundingClientRect(),px=(e.clientX-box.left)*720/box.width,py=(e.clientY-box.top)*540/box.height;
 const x=Math.floor((px-left)/cell),z=Math.floor((py-top)/cell);
 if(x>=0&&x<12&&z>=0&&z<10)edit(x,z);
});
for(const button of document.querySelectorAll('[data-tool]'))button.addEventListener('click',()=>{
 interrupt();tool=button.dataset.tool;for(const b of document.querySelectorAll('[data-tool]'))
 b.setAttribute('aria-pressed',String(b===button));render();
});
function save(data,name,type){
 const url=URL.createObjectURL(new Blob([data],{type}));
 const link=document.createElement('a');link.download=name;link.href=url;
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),0);
}
$('model-form').addEventListener('input',interrupt);
$('model-form').addEventListener('submit',async event=>{
 event.preventDefault();
 const ticket=interrupt();
 try{
  const file=$('model-file').files[0];
  if(!file||file.size>CREATOR_LIMITS.bytes)throw RangeError('Choose one file up to 256 KiB.');
  const metadata={id:nextId('mesh',identifiers(project)),origin:$('model-origin').value,
   license:$('model-license').value,sourceRef:$('model-source').value.trim()};
  $('model-status').textContent='Checking geometry…';
  const data=await file.arrayBuffer();
  if(revision!==ticket)return;
  const result=await importCreatorModel(data,metadata);
  if(revision!==ticket)return;
  const draft=createCreatorProject({...project,assets:[...project.assets,result.asset]});
  await sealCreatorPackage(draft);
  if(revision!==ticket)return;
  project=draft;selectedAssetId=result.asset.id;tool='prop';
  receipts.set(selectedAssetId,result.receipt);
  message='Added '+selectedAssetId+'. Click a cell to place the mesh.';
  $('model-status').textContent=message;
  $('model-form').reset();
  render();
 }catch(error){
  if(revision===ticket)$('model-status').textContent='Mesh rejected. '+error.message;
 }
});
$('model-save').addEventListener('click',()=>{
 try{save(exportCreatorGLB(selected()),selectedAssetId+'.glb','model/gltf-binary');}
 catch(error){$('model-status').textContent='Export failed. '+error.message;}
});
$('model-sidecar').addEventListener('click',()=>{
 save(JSON.stringify(receipts.get(selectedAssetId),null,2),selectedAssetId+'.source.json','application/json');
});
$('export').addEventListener('click',async()=>{
 try{const sealed=await sealCreatorPackage(project),json=creatorPackageJSON(sealed);
  save(json,'world-foundry-v1.json','application/json');
  message='Exported SHA-256 '+sealed.sha256+'.';}
 catch(e){message='Export failed: '+e.message;}render();
});
$('import').addEventListener('change',async e=>{
 const file=e.target.files?.[0];if(!file)return;
 const ticket=interrupt();
 e.target.value='';
 try{
  if(file.size>262144)throw RangeError('file exceeds 256 KiB');
  const imported=await openCreatorPackage(await file.text());
  // Only replace after the entire import and every available sidecar validate.
  if(revision!==ticket)return;
  receipts.clear();project=imported;message='Imported verified inert world. No code executed.';render(true);return;}
 catch(error){if(revision!==ticket)return;message='Import rejected without mutation: '+error.message;}
 render();
});
$('reset').addEventListener('click',()=>{interrupt();receipts.clear();project=initial();message='Workshop reset.';render(true);});
render();
