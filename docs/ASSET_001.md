# ASSET-001 · The Asset Gateway

**Experimental v1** · [World Foundry](../demos/creator-interop-lab/index.html#gateway) · [Creator project contract](CREATOR_INTEROP_001.md)

To exercise a static mesh with a separate native rig, see the
[animation preview](ANIM_001.md). Embedded animation channels and skins
remain outside this GLB profile. The [material preview](MATERIAL_002.md)
uses its own recipe and derives UVs from baked vertices. Keep material
export off in Blender.

## From Blender to a placed prop

1. Model a small static mesh in metres. Set its object origin deliberately.
   The Blender world origin becomes the placement anchor. Keep any offset
   you want the placed geometry to retain.
2. Export glTF 2.0 as **GLB**, with +Y up, triangle geometry, no animation,
   no compression and **Materials → No export**. Use only the intended
   meshes and their parent transforms. Omit cameras, lights and custom data.
   Split edges and UV seams can increase the exported vertex count.
3. In World Foundry, select your local file, declare origin, licence and
   source, then choose **Add mesh**. Compare the size, bounds and orange
   pivot markers. The axonometric preview approximates depth order. Expand
   the source receipt for full precision. Click a grid cell to place a prop.
   Only authored zones and tactical edits change sight and cover.
4. **Export offline JSON** keeps the world, baked vertices, indices and
   declarations. **Save source receipt** preserves the separate original
   hash and transforms for the current session. Save it before restoring
   a project or resetting. **Save baked GLB** exports one mesh in metres
   with the geometry already positioned. Keep the original file and its
   attribution alongside the output. Restoring JSON cannot reconstruct
   the original nodes, discarded attributes or third-party notices.

## Native use

From the repository root or extracted package, pass a local ArrayBuffer
as `bytes`. In a browser, check `file.size` before `file.arrayBuffer()`.
Use a secure context such as localhost for Web Crypto.

```js
import {importCreatorModel, exportCreatorGLB} from './modules/creator-interop/glb.js';

const {asset, receipt} = await importCreatorModel(bytes, {
  id: 'ramp', origin: 'original', license: 'Apache-2.0',
  sourceRef: 'QSOL scripts/asset-blender.py'
});
console.log(receipt.bounds, receipt.poses);
const baked = exportCreatorGLB(asset);
```

- `importCreatorModel(bytes, declaration)` snapshots a nonempty ordinary
  ArrayBuffer and four own enumerable string fields before its first await.
  Use a distinct creator slug, `original` or `verified-third-party`, an
  allowed creator licence and a nonblank source reference of at most 160
  characters. Use inert records from trusted application code. The binary
  input never supplies these declarations.
- Success returns a deeply frozen 3D creator asset and a detached
  `qsol.vanillajs.asset.v1` receipt. The receipt records format, original
  SHA-256, byte and mesh counts, declarations, optional copyright, world
  bounds, anchor and depth-first poses with source node index, mesh index,
  column-major world matrix and pivot. `collisionProxy: null` means no
  collision authority. Author separate positive-volume zones as needed.
  Verify provenance independently. A digest only identifies the bytes.
- `validateCreatorAsset(record)` in `modules/creator-interop/index.js`
  returns a frozen copy under the existing creator rules. It checks one
  mesh. `createCreatorProject` still checks global IDs and relationships.
  `exportCreatorGLB(record)` accepts a valid creator mesh, including a
  planar mesh in XY, validates again after Float32 conversion and returns
  a new mutable GLB ArrayBuffer with one identity node and Uint16 indices.
  Reimport produces a 3D asset. Re-declare the source for the new file.
- Import rejects its promise on syntax, domain, range or digest failure.
  Validation and export throw synchronously. Never commit an import until
  project validation and sealing succeed and the original edit is current.
  Creator v1, sealed JSON and existing SDK imports require no migration.

## Static profile

The accepted subset of the [Khronos glTF 2.0 specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)
has no URL resolver, loader, image decoder, renderer or storage dependency.

| Resource | Admission limit |
| --- | --- |
| Input | 256 KiB total, 128 KiB fatal UTF-8 JSON, depth 16, 4,096 strings, commas and structural brackets combined. Unique decoded keys. |
| Container | Exact GLB v2 length, aligned JSON then BIN, or JSON glTF with one canonical base64 data URI of type `application/octet-stream` or `application/gltf-buffer`. One binary buffer up to 64 KiB. |
| Graph | One scene, 32 reachable nodes at depth ≤16, 16 meshes, 16 primitive instances. No repeated node. Shared mesh instances count separately. |
| Storage | Up to 64 views and 64 accessors. One tightly packed accessor per 4-byte aligned view. Zero accessor offset. No gaps except up to three zero padding bytes, overlap, unused entries, strides or sparse data. |
| Geometry | TRIANGLES only. Float32 VEC3 POSITION with exact Float32 min/max. Optional matching Float32 unit NORMAL within 1e-5 and Float32 VEC2 TEXCOORD_0 bounded by 1e7. Both are checked then discarded. Optional unsigned 8/16/32-bit scalar indices in local range excluding the restart sentinel. |
| Result | 3–256 vertices and 1–512 triangles **after** expansion. Positions bounded by ±2,000 m locally and in world space. Every face needs three distinct indices and cross-product magnitude above 1e-12 m² before and after baking. Bounds include all position entries. |
| Other content | Zero materials, textures, images, skins, morphs, clips, cameras, extensions, compression, extras or unknown fields. No external links, even on unused nodes. |

Right-handed +Y up, −Z forward. Blender (x, y, z) maps to (x, z, −y) at
export. Apply no second conversion. A local transform is either affine or
TRS with an xyzw quaternion within 1e-6 of unit length, normalized before
composition. Translation is bounded by ±1,000 m and scale magnitudes by
0.01–100. Local matrix columns must be orthogonal within 1e-6 after
normalization. World matrices and inverses must pass scene-graph limits.
Compose parent × local, check world pivots within ±2,000 m and reverse
triangle winding under reflection. Bake once to Float32, preserving the
scene origin. A source pivot need not be the centre of its bounds.
No cross-runtime bit identity or general glTF compatibility is promised.
