# VJS-R009 — The Procedural World

**PROC-001 · experimental · 29 December 2026.** The [existing WebGL viewer](../demos/world-vis-lab/index.html)
can stream a window of a seeded terrain region. At seed 876 and radius
three, mixed detail drew 13,248 triangles and full detail drew 25,088.
After moving east and shrinking the window to one tile, the excluded
origin still returned 0.14453125 m. See [the API and example](PROC_001.md).

## Revisions

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [PR #172](https://github.com/QSOLKCB/VANILLAJS/pull/172) | `710281069322a8209d400525bc4200305293ea1c` | `eba4afe139074b4e26f6d6ab5d04f7158be6055d` |
| Checkout fix and regressions | `b723c85d982a7a2848c87c8374717d9b6f29a7e4` | `837ee5627053b4e77c7e9328567f156d057944c7` |
| Editor boundary fix | `4c663c49f8f6b5470f7c98de1360de778f5eec74` | `7655b6268a13e44d0f882d0ebf269d27683973fb` |
| Region, stream and terrain tests | `97df1d8dc187b8af179529f7c140ee1b34feed01` | `9b3e41107adb0a1158346cccbd1c7c4a3dcb7019` |
| Runtime including active canvas description | `e67747071305e6ff9e674a11ffd5b0ab1e7070e0` | `b469029833aaa10ad277776ffff2db5e62aaeb66` |

## Checkout incident

The R008 merge matched the reviewed tree. Its [Proof of Speed job](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52518630820/job/162482105684)
started a shallow Git fetch at 12:16:33 UTC. The 18-minute job timeout
cancelled it at 12:34:31 before Bun setup, tests or measurements.
The preceding [QGAME-MATH checkout](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52513333519/job/162464275451)
had consumed its five-minute budget the same way. The logs establish
where both stalled. The underlying network cause is unknown.

**EXECUTED**. A [single hosted CPU job retry](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52518630820/job/162495233362)
on unchanged R008 main passed, including its 14 Bun tests and checksum.
All 21 workflows on that merge then showed success. This retry used the
old workflow. It supplies no evidence of the new timeout.

Both jobs now set [Git low-speed limits](https://git-scm.com/docs/git-config)
only for the pinned checkout step. Git can terminate a transfer staying
below 1,024 bytes per second for 30 seconds. The existing
[checkout fetch](https://github.com/actions/checkout/blob/11d5960a326750d5838078e36cf38b85af677262/src/git-command-manager.ts)
uses its [bounded retry helper](https://github.com/actions/checkout/blob/11d5960a326750d5838078e36cf38b85af677262/src/retry-helper.ts).
Job limits, pinned revisions, failure propagation and evidence checks
remain in force. Slow but progressing transfers can still time out.
This does not bound every kind of checkout failure.

**FAILED before correction, passed afterwards**. All three
[checkout regressions](../tests/checkout-stall.test.js) failed against
the original workflow files. Two inspect the environment of the pinned
step. The live fixture uses Git against an isolated loopback HTTP server,
shortening the interval to one second. It withholds the reference
advertisement, requires Git to fail for a low-speed timeout before the
process watchdog and verifies the exact advertised ref on the next
healthy attempt. This exercises Git's transport. It does not simulate
a hosted Actions runner or inject a fault into GitHub.

## Engine boundaries and independent checks

[MODULES.json](../MODULES.json) has 91 experimental entries, 52 recipes
and two experiments. The new [terrain-region](../modules/terrain/region.js)
entry depends only on the existing [terrain](TERRAIN_BALLISTICS.md)
module. Each active tile owns one full Heightfield, independent of
visibility. The [consumer](../demos/world-vis-lab/terrain.js) owns camera,
colour, radius, choice of mesh and GPU handles. The native HORIZON
coast, physics, race recordings and replay schema are unchanged.

The implementation follows the global lattice and central-difference
halo technique in [3DLab terrain.js](https://github.com/QSOLKCB/3DLab/blob/8c5623ec22029657bf5d4cb6fd26a406a0a44343/site/src/terrain.js),
tree `9b1a3d090526a1ace26b93d4206215f392ffe818`, QSOL-IMC, Trent
Slade and contributors, Apache-2.0. That implementation uses 24 cells at
8 m, forward s mapped to −Z, and its own diagonal and shore treatment.
Here we use 16 cells at 2 m, signed world XZ and the original VANILLAJS
Heightfield diagonal. No donor world, code, assets or game rules were
imported.

The [terrain tests](../tests/terrain-region.test.js) compare forward,
reverse and individual construction. A BigInt reference evaluates
tensor-product interpolation with common denominator 2⁶¹, squares the
ridge before final rounding and checks 1,024 seeded neighbourhoods.
At one selected vertex per case the quantised elevation, full ground
height and rounded normal must agree exactly. Both shared edges per
case compare all 17 positions and normals against coarse neighbours.
Injected height, normal and topology faults must be detected. For each
detail, oriented edge pairing, projected area of 1,024 m² and 64
two-metre perimeter edges rule out dropped triangles at transitions.
All 512 fine triangle interiors also agree with Heightfield samples.

An independent 120-point path through the region checks detached mutation
and changing visibility. Headless, 30 Hz, 144 Hz and irregular playback
compare the existing 120-tick flat-drive receipt with and without terrain
inspection. Separately, all nine independent drive schedules agreed and
the altered steering command first changed X at tick 31. The terrain is
a presentation workload for that replay. No off-road authority is implied.

### Signed editor boundary

**FAILED before correction, passed afterwards**. The [separate SDK](CHUNK_GRID.md)
placed `-Number.MIN_VALUE` in cell zero at 32 m and rejected a box
straddling zero by one subnormal on either side. Division before rounding
underflowed to signed zero. Integer cell sizes allow rounding minima and
probes down and maxima up before dividing, followed by the original cell
rounding. [The regression](../tests/chunk-grid.test.js) checks both sides
on three axes at 2, 32 and 1,024 m. The extracted SDK passed the 32 m
case. Its package inventory stays separate. Terrain queries agree with
the editor oracle for equivalent XZ footprints including holes.

## Local qualification

- **EXECUTED** on Ubuntu 26.04.1 x64, AMD Ryzen 9 5950X, qualified
  Bun 1.4.5 `a7733435cf40429e3b35c36072769df2052b80f1`,
  JavaScriptCore/WebKit `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`.
  All 39 focused terrain, editor, visibility and scenic reference
  cases passed. The full inventory passed 1,856 tests in 235 files.
  Source checks covered 780 JavaScript files and 91 module contracts.
  A local scan checked 1,595 documentation links including 116 anchors.
  Independent integer, geometry, replay, CI invariant, Alien Math 004/005,
  QGAME and Decimal material checks passed.
- **EXECUTED** in Playwright 1.64.0 and Chromium 156.0.8078.4 headless
  SwiftShader. The [local browser check](../scripts/check-drive-browser.mjs)
  passed on storage-denied source and an extracted service-worker
  package under project-relative HTTP with the network disabled.
  Moving two columns at full detail uploaded 14 new meshes.
  The one-tile coarse view drew 216 triangles. Invalid seed rejection,
  reseeding, WebGL context loss and restoration and return to the
  original coast plan passed with zero additional terrain requests.
  Initial visual inspection at 390 and 1,360 CSS pixels showed no horizontal
  overflow. No physical GPU speed claim follows.
- **ARCHIVAL**. CI and RTX 001–005 integrity checks passed. Node/V8 and
  historical research records remain unchanged. **REUSED** locally none.
  Zero historical cycles. **NOT RUN** locally on physical hardware or
  other browser engines. The PR records separate GitHub-hosted results.
  Owner review, post-merge verification and any release remain separate.

The [CPU observation](../scripts/check-terrain-region.mjs) used four warm-up
batches and nine measured batches on seed 876. Median per-operation times
include construction of returned data and exclude WebGL and drawing.

| Operation | Per batch | Median |
| --- | ---: | ---: |
| Construct 121 tiles and probe origin | 1 | 6.984 ms |
| Full ground sample | 4,096 | 0.135 µs |
| Radius-three query | 512 | 0.717 µs |
| Detached mesh, mixed detail | 49 | 9.881 µs |

The verified package grew from 1,129 files and 10,919,382 bytes to
1,133 files and 10,946,656 bytes (+27,274). Added the region entry, its
editor runtime copy, viewer adapter and API guide. Existing guides, viewer
and catalogue changed. No tooling or fixture was added to the package.
The source, public and editor entries produced the same canonical recipe,
IDs and mesh buffer digest in this runtime, including reverse input order.
The SHA-256 was `9cf5f9a92d214df739814affc92eebce38c4dbd904588036631f50c276a23a6e`.
Offline manifest SHA-256
`a9003d5e41a392cd64316eda922ec552ab4a5e45ef2fb00c387a5824e854d82f`.

## Reproduce from the checkout

```sh
bun scripts/js-runtime.mjs --require-qualified
bun test --timeout 120000 ./tests/checkout-stall.test.js
bun test --timeout 120000 ./tests/terrain-region.test.js ./tests/chunk-grid.test.js ./tests/terrain.test.js ./tests/world-vis.test.js ./tests/scenic3d-runtime-reference.test.js
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
bun scripts/check-terrain-region.mjs
bun scripts/check-independent-drive.mjs
```

With the verified pinned inventory under `$RUNNER_TEMP/flight-browser`
and its browser path configured, run

```sh
bun scripts/flight-browser-preflight.mjs
stage=$(mktemp -d)
tar -C dist -cf - . | tar -C "$stage" -xf -
bun scripts/check-drive-browser.mjs "$stage"
```

The next refinement is the proposed VJS-R010 Audio Bridge. This region
implements finite, sparse heightfields and visual mesh residency only.
It does not implement asynchronous disk streaming, procedural gameplay,
overhangs or a persistent terrain editor.
