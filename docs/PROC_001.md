# PROC-001 · Seeded terrain regions

**Experimental v1** · [The Retained World](../demos/world-vis-lab/index.html) · [Heightfield](TERRAIN_BALLISTICS.md) · [HORIZON visibility](WORLD_VIS_001.md)

In the visibility console choose **World → PROC-001 · Seeded terrain**.
The initial 7 × 7 window uses full detail on the central 3 × 3 tiles.
Move two tiles east and set **Preview radius** to zero. The origin is now
outside the view. At seed 876 its ground height remains 0.14453125 m.
Select **Coarse everywhere**. The single visible tile uses 216 triangles
instead of 512. Change the seed to 0 and choose **Apply seed**. The origin
height becomes −11.69140625 m. Switch back to HORIZON for the original
camera and frustum controls.

## Native module

```js
import {TerrainRegion, TERRAIN_REGION_FORMAT} from './modules/terrain/region.js';

const world = new TerrainRegion(876, [[0, 0], [-1, 0], [1, 0], [2, 0]]);
const ground = world.sample(0, 0);
const preview = world.query(0, 0, 2).map(({x, z, detail}) =>
  world.mesh(x, z, detail));
const saved = JSON.stringify(world.snapshot());

const data = JSON.parse(saved);
if (data.format !== TERRAIN_REGION_FORMAT) throw Error('Unknown terrain format');
const restored = new TerrainRegion(data.seed, data.coordinates);
```

The pure `terrain-region` entry depends only on `terrain`. It needs no
browser, renderer, cache, clock, random stream or external assets. Use
metres, right-handed axes, +Y up, +X east, −Z north. Each signed integer
pair (i,j) names the half-open footprint [32i,32i+32) × [32j,32j+32).
A shared edge belongs to the tile on the positive side. The outermost
excluded edge can appear in a mesh without being a valid query point.

- `new TerrainRegion(seed, coordinates)` accepts an integer seed from 0 to
  4294967295 and 1–128 distinct pairs of integers in [−256,255].
  Use dense, ordinary same-realm arrays of own enumerable data properties.
  Missing elements, accessors, extra properties and typed arrays fail with
  TypeError. Invalid numeric domains and duplicates throw RangeError.
  Negative zero becomes zero. Each instance owns a fixed set of tiles.
  Rebuild when the seed or membership changes.
- `snapshot()` returns detached plain data with format
  `qsol.vanillajs.terrain-region.v1`, seed and coordinates sorted by
  Z then X. Use a bounded input size before parsing any untrusted JSON.
  A tile's stable string ID joins `terrain-v1`, seed, signed X and signed Z
  with hyphens, for example `terrain-v1-876--1-0`. Identity ignores
  insertion order, neighbour presence, camera and mesh detail.
- `sample(x,z)` takes finite world coordinates in [−8192,8192). It returns
  null in a hole or a detached `{id,height,normal,cell,triangle}` from the
  complete tile's Heightfield. Cell indices are local. Physics uses the
  exact face normal for the chosen triangle. Adjacent slopes can differ.
- `query(x,z,radius=1)` uses the same coordinate domain. Radius is an
  integer 0–8 in tiles. At most 289 lookups return up to 128 detached
  `{id,x,z,ring,detail}` records in Z then X order. X and Z in these
  records are **tile indices**. Ring is the maximum absolute tile-index
  difference along either axis. Rings 0 and 1 suggest `full`, others
  suggest `coarse`. Queries can start in a hole. Missing tiles are absent.
- `mesh(i,j,detail='full')` returns `{id,detail,positions,normals,indices}`.
  Positions and smooth unit normals are 17 × 17 row-major XYZ triples
  in separate Float32Arrays. The Uint16Array contains +Y triangle indices.
  Each call returns owned buffers, including unused vertices in the coarse
  grid. Unknown tile indices and other detail values throw RangeError.

## Generation and precision

V1 uses a signed global lattice at 2 m intervals. At each octave add
the seeded offset to the low 32 bits of lattice X times 0x9e3779b1
and Z times 0x85ebca77. Mix with xor shifts 16, 15, 16 and intervening
32-bit multiplies 0x7feb352d and 0x846ca68b. Divide the unsigned result
by 2³¹ and subtract 1. Blend four corners using cubic smoothstep.
Let N(p,k) use period p in lattice steps and seed XOR k.

```text
ridge = 1 − abs(N(16,17))
metres = 10 N(32,0) + 19 ridge² − 6 + 4 N(8,37) + 1.5 N(4,73) + 0.5 N(2,131)
```

Round to 1/256 m nearest, ties toward positive infinity. Heights lie
within ±29 m. Signed Int16 samples and Float32 vertices represent these
values exactly. The one-step halo supplies lighting normals by central
differences even on a missing neighbour's side. Smooth normals are rounded
to Float32. The numeric reference covers the tested seeds and runtime.
There is no general cross-browser bit-exactness guarantee.

Full detail uses the Heightfield diagonal and both triangles in every
cell. Coarse detail spans 2 × 2 cells at a time. A fan around each boundary
block's centre retains its external midpoints. Every tile keeps 16 edge
segments on each side at either detail. Collision always uses the 512
original triangles. Coarse triangle heights inside tiles can differ.

## Ownership and budgets

The consumer keeps 121 complete tiles at all times. Each stores a 19 × 19
Int16 halo grid and a 17 × 17 Float64 Heightfield, 3,034 bytes of numeric
payload before object overhead. Its preview streams **mesh handles** only.
Radius 0–3 admits at most 49 handles. At full detail the 11-float WebGL
format uses 3,311,616 bytes of vertex data for these 49 tiles. Keep
overlapping tile IDs with unchanged detail. Evict other handles, including
on seed change, context recreation, mode switch or disposal. There are no
background fetches or persistent edits.

The editor SDK's sparse 3D chunk grid stays separately packaged. The XZ
query covers fixed terrain footprints only. It cannot replace general
3D collision, navigation, world streaming or the bounded flat-drive
replay authority. The HORIZON renderer retains its original detail policy.
