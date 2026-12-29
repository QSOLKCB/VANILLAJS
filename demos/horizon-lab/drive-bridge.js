// SPDX-License-Identifier: Apache-2.0
// Convert the immutable-for-this-scene XYZ/normal/RGB/UV stream once. The
// optional standard material has no dependency on native procedural shaders.
function geometry(vertices){
  const size=vertices.length/11*3;
  const positions=new Float32Array(size),normals=new Float32Array(size),colors=new Float32Array(size);
  for(let i=0,j=0;i<vertices.length;i+=11,j+=3){
    for(let k=0;k<3;k++){
      positions[j+k]=vertices[i+k];
      normals[j+k]=vertices[i+k+3];
      colors[j+k]=vertices[i+k+6];
    }
  }
  return {positions,normals,colors};
}

export function driveBridge(visual){
  let ids=[],width=0,height=0,braking=false;
  return frame=>{
    if(frame.resources){
      for(const id of ids){
        visual.removeObject(id);
        visual.deleteGeometry(id);
        visual.deleteMaterial(id);
      }
      if(ids.length)visual.deleteMaterial('braking');
      ids=[];
      braking=false;
      for(const {id,vertices,material} of frame.resources){
        const {color,roughness,metalness,opacity,emission}=material;
        const paint={color,roughness,metalness,opacity,doubleSided:true};
        visual.defineGeometry(id,geometry(vertices));
        visual.defineMaterial(id,{...paint,emissive:color.map(channel=>channel*emission)});
        if(id==='tail-lights'){
          visual.defineMaterial('braking',{...paint,emissive:color.map(channel=>channel*(emission+2))});
        }
        visual.createObject({id,geometry:id,material:id});
        ids.push(id);
      }
    }
    if(width!==frame.width||height!==frame.height){
      const viewport=visual.resize(frame.width,frame.height);
      if(viewport.pixelWidth!==frame.width||viewport.pixelHeight!==frame.height)
        throw RangeError('Comparison exceeds the shared viewport budget');
      width=frame.width;
      height=frame.height;
    }
    visual.setCamera(frame.camera);
    visual.applyPoses(frame.poses);
    // The comparison uses two lamp materials. No per-frame material creation.
    if(braking!==(frame.tailEmission>.06)){
      braking=!braking;
      visual.assignMaterial('tail-lights',braking?'braking':'tail-lights');
    }
    return visual.render();
  };
}
