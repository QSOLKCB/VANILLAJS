# MATERIAL-002 · Surface materials

**Experimental v1** · [World Foundry](../demos/creator-interop-lab/index.html#gateway) · [Static asset profile](ASSET_001.md) · [Pose a mesh](ANIM_001.md)

Select a mesh, open **Surface material** and check **Shade mesh**. Try
**Stone grain** at 0.75 tiles per metre, then change the seed. Compare
**Unlit colour** with **Studio** to separate the paint from the light.
Scrub the lift rig to see how a moving face catches the light. The three
readouts belong to the selected triangle even if another face hides it.
Clear the checkbox for the original preview.

**Save material JSON** saves just the recipe. Use **Load material** to
apply it to another mesh. A mesh change keeps the recipe but starts with
shading off and triangle zero. The light and selected triangle belong to
the viewer. GLB, rig, sealed world, collision, simulation and replay never
consume or store this preview state.

## Native ES module

```js
import {SurfaceSampler, SURFACE_FORMAT} from './modules/render-lit/surface.js';

const paint = {
  format: SURFACE_FORMAT, colorSpace: 'srgb',
  baseColor: [23/255, 137/255, 143/255], accentColor: [1, 189/255, 99/255],
  pattern: 'checker', frequency: 1, seed: 41,
  roughness: 0.48, metalness: 0.18, emission: 0
};
const studio = {
  normal: [1, 0, 0], view: [1, 1, 1], direction: [0.65, 1, 0.4],
  radiance: [Math.PI, Math.PI, Math.PI], ambient: 0.22
};
const face = new SurfaceSampler(paint, studio);
face.sample(5.5, 1.875).rgb8;                // [20, 110, 115]
new SurfaceSampler(paint).sample(5.5, 1.875).rgb8; // [23, 137, 143]
const json = JSON.stringify(face.material);
```

The pure `surface-material` entry depends only on `math`. Construct once per
material and set of directions, then sample any number of points in any
order. Inputs are ordinary same-realm data records (Object or null prototype)
with exactly the named enumerable own data properties. Use plain dense
three-element arrays. All numbers must be finite. Ranges include endpoints.
Unknown fields, accessors, typed arrays and unsupported formats fail.
Use parsed data for interchange. This API offers no isolation from executable
JavaScript such as a Proxy. Shape errors throw TypeError and out-of-range
numbers throw RangeError. Invalid sampling leaves the sampler usable.

| Required material field | Meaning and domain |
| --- | --- |
| `format` | `qsol.vanillajs.surface.v1` |
| `colorSpace` | `srgb` or `linear-srgb`, same primaries and white point |
| `baseColor`, `accentColor` | Opaque RGB triples in [0, 1] in the declared space |
| `pattern` | `solid`, `checker`, `bands` or `stone` |
| `frequency` | 0.01–64 repeats per UV unit |
| `seed` | Integer 0–4294967295, used by stone only |
| `roughness` | Perceptual roughness 0.04–1, minimum keeps the specular peak finite |
| `metalness` | 0 for dielectric through 1 for metal |
| `emission` | 0–4 multiplier of linear albedo, no light cast on other faces |

The sampler owns a frozen copy at `.material` and retains no caller buffers.
Omit lighting or pass null for albedo alone, including when emission is
nonzero. For lighting, provide all five fields in the example. The vectors
`normal`, `view` (toward camera) and `direction` (toward source) share
one orthonormal frame. Components are within ±1,000,000 and each length
must be at least 1e-8. The sampler normalises them. `radiance` is a
linear RGB triple in [0, 16] and `ambient` a scalar in [0, 4].

`sample(u,v)` accepts each coordinate within ±1,000,000. It returns a
fresh record with scalar accent `weight` and four independent RGB arrays.
`baseLinear` is linear albedo, `linear` is the resulting unclipped colour,
`srgb` is display-encoded after clipping to [0, 1] and `rgb8` rounds
255 times those values to nearest, halves up. No tone map, alpha or
colour management beyond sRGB. Only the two colour fields undergo the
[sRGB transfer](https://www.w3.org/TR/css-color-4/#color-conversion-code).
Decode at or below 0.04045 by dividing by 12.92. Encode at or below
0.0031308 by multiplying by 12.92. Mix and light in linear space.

## Mapping and light

Multiply UV by frequency. Solid gives weight 0. Checker takes parity of
the sum of the floors of twice each coordinate. Bands takes parity of
the floor of twice their sum. Exact boundaries enter the new cell, including
for negative coordinates. Stone repeats an 8 × 8 seeded lattice, mixing
the four adjacent unsigned 32-bit hash values divided by 4294967295
using cubic smoothstep on each axis. It needs no texture allocation,
random stream or clock. Point sampling can alias. Floating arithmetic
near cell and byte boundaries can select a neighbour across runtimes.

For the direct term use [GGX and Schlick Fresnel](https://google.github.io/filament/main/filament.html#materialsystem/specularbrdf)
with **separable** Smith masking and a Lambert diffuse term. Let l, v and h
be the clamped normal cosines of the light, view and normalised half vector H.
Let C be linear albedo, m metalness and a² the fourth power of roughness.

```text
F0 = (1 − m) 0.04 + m C
F  = F0 + (1 − F0) (1 − clamp(V·H, 0, 1))⁵
D  = a² / (π (1 − h² + h² a²)²)
G(x) = 2 x / (x + sqrt(a² + (1 − a²) x²))
direct = radiance l ((1 − F) (1 − m) C / π + F D G(l) G(v) / (4 l v))
linear = C (ambient + emission) + direct
```

Cancel common factors before division. Direct light is zero for l or v
equal to zero or a light plus view length below 1e-10. The ambient
term is a studio approximation. There are no shadows, normal maps,
environment integration, reflection transport or claim of photometric
calibration. The [HORIZON WebGL renderer](RENDER_LIT_API.md) and
[material cell simulation](MATERIAL_001.md) keep their existing contracts.

## World Foundry limits

The consumer uses right-handed metres, +Y up and −Z forward. It maps
each baked rest triangle by its largest absolute normal component
(first wins X, Y, Z). The coordinate pairs are (−Z,Y), (X,−Z) and (X,Y)
respectively. Projection can have seams. Posing keeps these UVs and
recomputes flat normals, facing them toward the orthographic camera
(1,1,1). Studio uses the example light. Side uses (1,0.2,−0.25) and
Rim uses (−0.55,0.25,1) with the same radiance and ambient. Each probe
takes half the UV of one corner and a quarter of each other corner in
triangle order. The table shows up to five UV and six linear decimals.

The viewer accepts up to 2,048 bytes of UTF-8 material JSON, with
standard JSON.parse semantics. Rejected files preserve the current
recipe. Swatches display 8-bit sRGB. Imported values keep their original
precision until edited. Colour edits convert back to the declared space.

The optional CPU preview tests depth at pixel centres, greatest X+Y+Z
first, first triangle wins exact ties. It shades each covered pixel once.
The 720 × 352 image, depth and face index buffers use 3,548,160 bytes
of payload together. Clearing the option releases the references.
A collapsed face (cross length ≤ 1e-12 m²), no visible samples, unsupported
size or more than 4,194,304 candidate pixels across triangle bounding boxes
restores the original drawing path. Edge-on projections below 1e-8 in
absolute pixel determinant are skipped. The rig and static exports remain
available independently. Keep embedded materials and image resources out
of the static gateway.
