# ANIM-001 · The Animation Engine

**Experimental native API.** [World Foundry](../demos/creator-interop-lab/index.html#gateway)
uses the same sampler available in [scene-graph](../modules/scene-graph/index.js).
It works without a DOM, renderer, wall clock or Three.js.

## Try the joint preview

1. Select a mesh or bring in your own [static Blender export](ASSET_001.md).
   Choose **Try lift rig**. The editor fits two yellow joints and a pink tip
   along the longer horizontal extent. This is a generated test rig. It
   makes no assumptions about a model's original bones.
2. With **lift** selected, scrub to ticks 0, 60 and 120. Compare elbow
   and tip coordinates in metres. At tick 120 set **Blend** to 100% to
   sample the end of **fold**, whose own duration is 60 ticks.
3. Choose **Play** to advance once. Scrubbing pauses playback. Losing
   focus or hiding the page also pauses. Resume explicitly. **Static mesh**
   removes the preview. Selecting another mesh or restoring a project
   clears the rig, so save it first if needed.
4. **Save rig JSON** writes a separate packet for **Load rig for this mesh**.
   It contains exactly `{sha256, rig}` within 256 KiB. The lowercase SHA-256
   identifies the UTF-8 bytes of `JSON.stringify([mesh.vertices, mesh.triangles])`
   in creator order. It guards against binding weights to a different layout.
   It does not authenticate authorship. The rig is an independent editable
   declaration. Preserve the asset receipt and licence separately.

The canvas is a diagnostic view. The static world, source pivots, bounds
readout, baked GLB, placement anchor, collision, sight and cover retain their
original data. A mismatched file cannot attach a rig. Unsampleable poses
fall back to the static mesh. Large meshes beyond the rig's local position
limits may still be valid static assets.

## Native sampling

The following rig has a single joint, a socket one metre ahead, and no
skin. At tick 60 the socket is at (−1, 0, 0) within floating-point error.

```js
import {AnimationRig, ANIMATION_FORMAT} from './modules/scene-graph/index.js';

const rest = {position:[0,0,0], rotation:[0,0,0,1], scale:[1,1,1]};
const rig = new AnimationRig({
  format: ANIMATION_FORMAT, tickRate: 120,
  joints: [{id:'arm', parent:null, transform:rest}],
  attachments: [{id:'socket', joint:'arm', transform:{...rest, position:[0,0,-1]}}],
  clips: [
    {id:'turn', ticks:120, tracks:[{joint:'arm', interpolation:'linear', keys:[
      {tick:0, transform:rest},
      {tick:120, transform:{...rest, rotation:[0,1,0,0]}}
    ]}]},
    {id:'idle', ticks:60, tracks:[]}
  ],
  weights:[]
});
const socket = rig.sample('turn', 60).attachments[0];
const mixed = rig.sample('turn', 180, {loop:true, blend:{clip:'idle',weight:0.5}});
```

- `new AnimationRig(definition, vertices = [])` validates and owns the data.
  It orders parents before children and computes the bind inverses once.
  Pass the admitted asset's **baked** vertices for skinning. Do not apply
  the source node matrices again.
- `rig.snapshot()` returns an independent copy of the definition. Bind
  vertices belong to the mesh and stay outside this copy.
- `rig.sample(clip, tick, options = {})` returns fresh
  `{clip, tick, joints, attachments, vertices}`. Each joint supplies
  `id, parent, transform, matrix, position, skinMatrix`. Each attachment
  supplies `id, joint, matrix, position`. Transforms are local. Matrices
  and positions are in the mesh's baked world frame. Apply placement
  separately. Returned arrays may be modified without affecting later
  calls. There is no internal playback state or resource to dispose.
- A tick is a nonnegative safe integer. One tick lasts `1 / tickRate`
  seconds. Default playback clamps to the final key domain including
  the end tick. With `loop:true`, time wraps into [0, duration).
  The optional second clip is evaluated at the same normalized phase,
  including fractional secondary ticks. A weight of 0 selects the primary,
  1 the secondary. Blending happens in joint-local space before parenting.
  Caller time determines the pose regardless of skipped or repeated draws.
- Invalid records, tick values, clips, options and out-of-domain matrices
  throw. A failed sample leaves later calls independent. Admission checks
  bind inverses and track data. Each request checks its composed affine
  products. No promise is made that every intermediate pose fits.

## Versioned profile

`qsol.vanillajs.animation.v1` accepts exactly the six fields in the example.
Use inert plain records, dense arrays and distinct slug IDs as in
[scene composition](SCENE_COMPOSITION.md). No executable values or unknown
fields. The canonical definition has a 256 KiB limit.

| Data | Limit |
| --- | --- |
| Tick rate | 1–1,000 integer ticks per second |
| Joints | 1–32 with a nullable parent, acyclic hierarchy of depth ≤16 and bind transform |
| Attachments | 0–32 fixed local transforms on named joints. IDs distinct across joints and attachments |
| Clips | 1–8 distinct clip IDs, positive integer duration up to 300 seconds, 0–32 unique joint tracks per clip |
| Keys | 1–32 per track, 1,024 total. Strictly increasing integer ticks in the clip range |
| Skin | At most 256 XYZ vertices within ±2,000 m. One row of 1–4 distinct positive `{joint, weight}` entries per vertex. Each weight ≤1. Sum within 1e-6 of one, normalized once |

Use right-handed metres, +Y up, −Z forward, xyzw unit quaternions
(length tolerance 1e-6), local translations bounded by ±1,000 m and
positive XYZ scales in [0.01, 100]. A missing track holds the bind pose.
Outside its keys, a track holds the nearest endpoint. `step` takes the
latest key at or before the sample. `linear` interpolates translation and
scale linearly and uses shortest-arc spherical rotation. At exactly 180°
the first nonzero component in w,x,y,z order is made positive on each
endpoint before choosing the arc. For absolute dot products above
1 − 1e-10 the sampler uses normalized linear interpolation.

World transforms use column-major parent × local multiplication. A socket
uses joint world × socket local. Each skin matrix is current world ×
inverse bind world. Skinning sums the weighted transformed bind positions
in the declared order. This linear method can shrink twisting geometry.
There are no animated normals, morph targets, constraints, material tracks,
root motion events, general glTF skin import or gameplay callbacks.
[SceneGraph](SCENE_COMPOSITION.md) retains its existing seconds-based
normalized interpolation. Existing scene, asset and world formats require
no migration.
