# VJS-R008 — The Material Engine

**MATERIAL-002 · experimental · 29 December 2026.** The same three points
on an admitted Blender ramp produced the expected six display colours
for two procedural finishes. The largest absolute difference from the
independent reference was 2.23e-16 or less per linear channel. Shading,
posing and reloading a recipe left the GLB and sealed world byte-identical
in [World Foundry](../demos/creator-interop-lab/index.html#gateway).

## Source and authority

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [PR #171](https://github.com/QSOLKCB/VANILLAJS/pull/171) | `5097fa706ecf76a58e486e61e6049642b8b4069d` | `a8ead9c563928b117779ae639895547b30b025a1` |
| Sampler, consumer and independent regression cases | `b419b0bcec51a1d6fb24cd86af0ecb38606975c3` | `19b5ce7d11de801e704a568810f10764a75cad52` |
| Corrected preview and runtime identity | `74dbdb53281eda95ab542c8188d4d6d4bb5e58c0` | `239905d86a28d29455d38226b648e79cd5702876` |

The published baseline remains v3.6.0. PR #171 passed 24 workflows.
Its merge preserved the tested tree. Twenty main workflows passed and
[QGAME-MATH-001](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52513333519)
was cancelled during checkout. The local oracle and 12 tests ran separately.
No historical result supplies this branch's qualification.

[MODULES.json](../MODULES.json) now records 90 experimental entries,
52 recipes and two experiments. [SurfaceSampler](../modules/render-lit/surface.js)
is a pure entry beside the browser-only HORIZON renderer. Both the
numeric inspector and the CPU rasteriser use it. Keeping the dependency
on `math` alone permits headless samples and requires no WebGL, Three.js,
image loader, DOM, simulation, wall clock or randomness source. See the
[contract and example](MATERIAL_002.md) for units, input bounds and light
equations. Existing [cell materials](MATERIAL_001.md), HORIZON lighting,
[static GLB admission](ASSET_001.md) and [native joint animation](ANIM_001.md)
retain their formats.

The static importer bakes vertices and does not carry texture coordinates
into the project. The preview derives metre-space coordinates once per
face evaluation from **rest** positions. It uses posed geometry for
normals and depth. Dominant-plane mapping keeps a pattern attached to a
moving surface but can introduce seams between faces. The separate
recipe is intentionally reusable on other meshes. No dependency from
simulation to presentation was added.

## Related implementations

- QSOL-IMC, Trent Slade and contributors, Apache-2.0.
  [3DLab surface.js](https://github.com/QSOLKCB/3DLab/blob/8c5623ec22029657bf5d4cb6fd26a406a0a44343/site/src/surface.js)
  and [foundry.js](https://github.com/QSOLKCB/3DLab/blob/8c5623ec22029657bf5d4cb6fd26a406a0a44343/site/src/foundry.js),
  tree `9b1a3d090526a1ace26b93d4206215f392ffe818`. Decode sRGB
  before filtering, keep metallic and roughness factors linear and
  separate the studio light from the asset.
- QSOL-IMC, Apache-2.0.
  [Weapon Model Foundry texture.js](https://github.com/QSOLKCB/WEAPON-MODEL-FOUNDRY/blob/c16418a06eb5d38b487bc7d7306703f290accd56/texture.js),
  tree `c6978d6ff935679251ac3035fcb4a575712e913c`. Map paint in
  rest space, separate colour channels from data and bound texture seeds.
  This implementation uses its own periodic integer lattice and probes.
  No donor source, images or models were copied.

## Numerical evidence

The [fixture](../tests/fixtures/asset-gateway/ramp.glb) has SHA-256
`376c25061ce11e44ea77374068596b91e28707c0179ad35779bb30990cd93cd6`.
Triangle zero faces +X. In right-handed, +Y-up, −Z-forward space its
mapping is (−Z,Y). Give each corner in turn half weight and the others
one quarter each. The [Decimal calculation](../scripts/material-reference.py)
starts with the analytic coordinates below. It uses 60-digit arithmetic,
a tangent-based GGX distribution, separate Smith terms and a weighted sum
of the four lattice values. It reads no rendered pixels or engine outputs.

| UV in metres | Checker at 1 tile/m | Stone at 0.75 tiles/m |
| --- | --- | --- |
| 5.5, 1.875 | `#146e73` | `#707a6b` |
| 7, 1.875 | `#c69650` | `#998563` |
| 5.5, 2.25 | `#c69650` | `#8f8265` |

Studio light, seed 41, base `#17898f`, accent `#ffbd63`, roughness
0.48, metalness 0.18 and emission zero. The [six records](../tests/fixtures/asset-gateway/surface.json)
include weights, linear albedo and lit RGB. The [regressions](../tests/surface-material.test.js)
require 1e-12 absolute agreement here and identical bytes. The six-place
browser table allows 5.1e-7 per channel. Its unlit checker showed both
original paint colours. At lift tick 60 the +X face kept its colour as
expected for rotation about X. Other ramp faces changed lighting at
fixed rest UVs.

The seeded test uses 1,024 coplanar pairs of angles in [−1.5,1.5)
radians and their arithmetic half-angle, roughness in [0.1,1), analytic
masking and coloured light. The bound is 1e-11 times max(1, absolute
reference). Separate tests cover minimum roughness, opposition, grazing,
signed zero, all 256 byte codes, transfer thresholds, negative tiling,
ownership, unsupported fields, invalid directions, occlusion, collapsed
faces, buffer reuse and overdraw rejection. No cross-engine bit-exact
floating-point claim follows.

## Verification and observations

- **EXECUTED** on Ubuntu 26.04.1 x64, AMD Ryzen 9 5950X, Bun 1.4.5
  `a7733435cf40429e3b35c36072769df2052b80f1`, JavaScriptCore/WebKit
  `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`. The 39 focused cases
  passed. The corrected full run passed all 1,844 tests in 233 files.
  Source checks covered 775 JavaScript files and 90 module contracts.
  A separate local scan checked 1,567 links including 116 anchors.
  External URLs were excluded from that scan.
  CI invariant, Alien Math 004/005 and QGAME oracles, integer, donor,
  geometry and replay checks passed. The editor authoring SDK built and
  returned the expected chunk. The independent drive matched at 120 ticks
  in all nine schedules. Altered steering first changed X at tick 31.
- **EXECUTED** in pinned Playwright 1.64.0 and Chromium 156.0.8078.4
  headless SwiftShader. [The local check](../scripts/check-asset-gateway.mjs)
  ran under project-relative HTTP on the storage-denied checkout and from
  an extracted, service-worker-controlled package with networking disabled.
  Both produced the table above, rejected linked and oversized recipes,
  kept the last good result, preserved static exports and restored the
  original canvas. Zero requests during the gateway exercise after load.
  Local inspections at 390 and 1,100 CSS pixels found no page overflow.
- **FAILED during development, corrected and retested.** Enable stone,
  create a lift rig, scrub to 60 and return to rest. The restored canvas
  differed even though the probes agreed. The shaded path skipped the
  outlines that set the stroke width. Axes and pivots inherited 2 pixels
  from the rig instead of 1.5. Explicitly setting 1.5 before drawing the
  axes restored byte equality. The first full run overlapped this edit
  and detected the stale preview digest (1 failure, 1,843 passes).
  The live pin now covers the corrected file and its focused test passed.
- **ARCHIVAL**. CI historical evidence and RTX 001–005 integrity checks
  passed. Original Node/V8 evidence remains separate. **REUSED** locally
  none. Zero historical browser cycles. **NOT RUN** locally on physical
  hardware, other browsers or hosted runners. PR and post-merge results
  have independent identities. No evidence promotion or release.

The [local sampling measurement](../scripts/check-surface.mjs) used four
warm-up batches and nine measured batches of 4,096 samples on a 64 × 64
grid, including output allocation and an RGB checksum. Median batch time
per sample was 248 ns for checker (219–378 ns) and 264 ns for stone
(255–371 ns). These are CPU observations on one machine, excluding setup,
rasterisation, display and browser overhead. The preview reuses 3,548,160
bytes of pixel, depth and index storage while enabled. This excludes
JS objects and canvas internals. No frame-rate or speedup claim.

The verified offline inventory grew from 1,124 files and 10,886,441 bytes
to 1,129 files and 10,919,382 bytes (+32,941). Additions are the sampler,
its editor runtime copy, two World Foundry scripts and the material guide.
Other changes update existing guides, consumer files, catalogue and runtime
identities. The source, public and editor entries agreed on all six samples.
Package manifest SHA-256
`81b798016a86bd5ce202b9b08aa397119d3cf13945a00555f196bda4ae254e3d`.

## Reproduction

```sh
bun scripts/js-runtime.mjs --require-qualified
uv run --no-project python scripts/material-reference.py --check
bun test --timeout 120000 ./tests/surface-material.test.js ./tests/animation-rig.test.js ./tests/asset-gateway.test.js ./tests/material-grid.test.js ./tests/render-lit.test.js
bun scripts/check-surface.mjs
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
```

With the existing pinned inventory under `$RUNNER_TEMP/flight-browser`
and its browser path configured, run

```sh
bun scripts/flight-browser-preflight.mjs
stage=$(mktemp -d)
tar -C dist -cf - . | tar -C "$stage" -xf -
bun scripts/check-drive-browser.mjs "$stage"
```

Follow [PROC-001](../ROADMAP.md#the-refinement-phase) with seeded
terrain seam and traversal tests after review. Texture file admission,
embedded glTF materials, hardware shading equivalence and animated
material tracks remain outside this experiment.
