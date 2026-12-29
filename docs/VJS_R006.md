# VJS-R006 — The Asset Gateway

**ASSET-001 · experimental · 29 December 2026.** World Foundry admitted an
original Blender ramp from local bytes, displayed its dimensions and pivots,
placed it on the grid and reopened the baked export. A linked variant
caused zero requests and left the sealed world byte-identical in both
local Chromium sessions. See the [profile and export guide](ASSET_001.md).

## Identity and boundary

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [PR #169](https://github.com/QSOLKCB/VANILLAJS/pull/169) | `66489711f17ab45feda41ae0b19cae827052ae07` | `922e2d9ce641d690f71d661be2cb126017bdc0f2` |
| Runtime, fixtures and drive recording pin | `298793780b37bf6690d85403d80f2a470506651e` | `8421b79c1d56b0a34433a01c4ede967aebce588f` |

The release baseline remains v3.6.0. All 21 workflows succeeded on the
starting main commit. [MODULES.json](../MODULES.json) describes 89
experimental modules, 52 recipes and two research experiments. The separate
[asset-gateway entry](../modules/creator-interop/glb.js) depends on
`creator-interop` for the same asset checks as sealed projects and
`scene-graph` for transforms. The existing creator entry never loads the
parser. Both the editor and headless conversion use the same native path.
Three.js, Blender and donor tools are absent from this dependency chain.

The importer validates a closed subset before exposing any data. It checks
the container, JSON complexity and duplicate keys, all referenced spans,
optional attributes, topology, reachability, local transforms and expanded
instance budgets. It checks faces again after Float32 conversion. A triangle
with two vertices separated by 1e-6 m at x = 1,000 m can collapse during
conversion. The [regression](../tests/asset-gateway.test.js) requires
rejection before export. Mirrored instances reverse winding. The byte hash
covers the exact pre-await copy. The separate source receipt preserves poses
and declarations without changing the creator v1 schema or inferring rights.

The editor used to accept only native creator JSON and generated meshes.
Now each model import stages a candidate project, checks its sealed size
and commits only while current. A new edit, restore or reset invalidates a
pending read. The recorded source pivots belong to that session. Baked
geometry, declarations and separately authored zones survive JSON restore.
The grid remains a placement view. No GLB can add sight blockers or cover.

## Independent references

The [generator](../scripts/asset-blender.py) uses Blender 5.0.1 with
Khronos glTF Blender I/O v5.0.21. In Blender metres a right triangular
cross-section (0,0), (3,0), (0,1) in XZ is extruded from y = 0 to 2.
Apply scale (2,0.5,1.5), offset (1,−1,0.5), parent +90° about Z and
translation (2,3,1). The six expected Blender corners have x in {2,3}
and (y,z) in {(4,1.5),(10,1.5),(4,3)}. Exporting (x,z,−y) gives
bounds (2,1.5,−10) to (3,3,−4), size (1,1.5,6), parent pivot
(2,1,−3) and mesh pivot (3,1.5,−4). Face splits give 18 vertices
and eight triangles. Tolerance is 2e-6 m per component for this small
fixture, allowing Float32 export, quaternion normalization and composition.

| Measured component | VANILLAJS | 3DLab | Largest absolute difference in m |
| --- | --- | --- | --- |
| Original size XYZ, m | 1.0000001192, 1.5, 6 | 1.0000009405, 1.5, 6.0000009405 | 9.406e-7 or less |
| Original mesh pivot, m | 2.9999999404, 1.5, −3.9999998808 | 2.9999999404, 1.5, −4.0000001495 | 2.688e-7 or less |
| Original bounds, unrounded | All vertex positions | Precise world box | 9.557e-7 or less |
| Baked size, bounds and origin | One identity node | One identity node | 0 |

The independent Blender reimport checked all six corners after rounding to
six decimals. Maximum component errors were approximately 1e-6 m on the
original and zero on the baked output. The Blender export reported an
unavailable optional Draco library. This profile rejects compression.
The [positive fixture](../tests/fixtures/asset-gateway/ramp.glb) has
1,416 bytes and SHA-256 `376c25061ce11e44ea77374068596b91e28707c0179ad35779bb30990cd93cd6`.
The [negative fixture](../tests/fixtures/asset-gateway/linked.gltf)
uses the same JSON with a linked buffer on a reserved invalid domain.

### Donor review

- [3DLab](https://github.com/QSOLKCB/3DLab/tree/8c5623ec22029657bf5d4cb6fd26a406a0a44343),
  tree `9b1a3d090526a1ace26b93d4206215f392ffe818`. QSOL-IMC, Trent Slade
  and contributors, Apache-2.0. `site/src/glb.js` checks ranges before
  decoding within its 32 MiB envelope. `site/src/model.js` stages a
  selection and measures the resulting world geometry. The comparison ran
  its actual `openModels` path through `site/src/decode.js` with the donor's
  own local MIT Three.js r169 and inspected the unrounded box. The separate
  locally available `lab3d validate` CLI reported size (1.000001,1.5,6.000001)
  using the bounds approach in `cli/src/glb/bounds.rs`. That installed
  binary was not independently rebuilt.
- [Weapon Model Foundry](https://github.com/QSOLKCB/WEAPON-MODEL-FOUNDRY/tree/b35c66c0dbc592953c178fa078695f0564aa3311),
  tree `23297be58d7293f7676ee9121f03ab603ba383ea`. QSOL-IMC, Apache-2.0.
  Studied the four-byte alignment in `app.js`, snapshot before hashing and
  separate pivot metadata in `interchange.js` and basis conversion in
  `tests/package_blender.py`. Its 2 MiB model allowance would exceed the
  creator project limit. VANILLAJS retains 256 KiB for the entire sealed
  project. No donor implementation or artwork is distributed.

## Reproduction

Use the [Bun pin](BUN_002.md). The checked-in fixtures suffice for normal
regression. Regenerate only in a clean disposable checkout with the same
Blender exporter if comparing file identity.

```sh
bun scripts/js-runtime.mjs --require-qualified
bun test --timeout 120000 ./tests/asset-gateway.test.js ./tests/creator-interop.test.js
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
```

For the optional independent comparison, use the reviewed sibling 3DLab
revision in a fresh temporary directory. Map its browser import locally.
The first bare-import experiment could not resolve `three` and attempted
a package lookup. The following invocation disables installation. No
dependencies were installed. Blender runs its own embedded Python for bpy.

```sh
lab=$(mktemp -d)
git -C ../3DLab archive 8c5623ec22029657bf5d4cb6fd26a406a0a44343 site/src site/vendor | tar -C "$lab" -xf -
echo '{"compilerOptions":{"paths":{"three":["./site/vendor/three/three.module.min.js"]}}}' > "$lab/tsconfig.json"
bun --no-install scripts/compare-asset.mjs "$lab"
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/asset-blender.py -- check "$lab/baked.glb"
```

To regenerate the pair, replace `check "$lab/baked.glb"` with `generate`.
The headless comparator writes once to a new file. Its baked GLB with
node ID `ramp` has SHA-256 `2518bc13957d038777b561295383f24d8160cf00aa3cb229954acf4d2406ecc1`.
The editor uses generated ID `mesh-2`, so compare the geometry across
the two consumers. With the pinned isolated tooling already verified
under `$RUNNER_TEMP/flight-browser` and its browsers path configured, run

```sh
bun scripts/flight-browser-preflight.mjs
stage=$(mktemp -d)
tar -C dist -cf - . | tar -C "$stage" -xf -
bun scripts/check-drive-browser.mjs "$stage"
```

## Qualification

Local Linux x64, Ubuntu 26.04.1, Bun 1.4.5
`a7733435cf40429e3b35c36072769df2052b80f1`, JavaScriptCore/WebKit
`d6375c72affe0f70222cdcb45012b10f0bf3a9d5`. Browser observations use
the pinned Playwright 1.64.0 and headless Chromium 156.0.8078.4 with
SwiftShader. The local environment has no hosted evidence authority.

- **EXECUTED**. All 1,825 Bun tests in 231 files passed. Source checks
  covered 766 JavaScript files, all 89 module contracts and two research
  experiments. Eight new named tests include 1,024 signed-axis placements
  and 1,024 paired corruptions, the exact mesh limits, malformed inputs,
  read ownership, and native CAD conversion. Source with storage denied
  and extracted offline HTTP both passed the new editor checks. Each
  checked a visible mesh, pivot, placement, unchanged perception, source
  receipt, linked rejection, byte-identical sealed project, GLB reimport,
  delayed read cancellation and restore. Both recorded zero requests
  during the asset operations. Canvas layouts were inspected at 1,100 and
  390 CSS pixels. Drive, controller and exported player checks passed.
  Bun and Chromium still first diverge at driving tick 34.
- **EXECUTED**. Seven dependency plans had zero issues. Agent catalogue,
  editor SDK chunk query, integer, geometry, replay, donor and independent
  oracle checks passed. Baseline 1,117 files and 10,799,419 bytes became
  1,121 files and 10,844,571 bytes (+45,152). The four net additions are
  the gateway, its editor runtime copy, the preview and the profile guide.
  The hashed editor directory changed. Fixtures, donor files, comparison
  tools and this report stay outside the package. Manifest SHA-256
  `ca0abe62a3383f16a1e2821e6e22a8e75c98d035399576b27fe5573782f8534b`.
- **ARCHIVAL**. Historical CI and RTX integrity checks passed. Original
  Node/V8, browser and research receipts retain their own domains.
- **REUSED**. No local browser evidence claimed. Zero historical cycles.
- **FAILED** during development. The first catalogue audit caught the
  inventory change from 88 to 89. The exact expected count now includes
  the new entry. The unresolved bare donor import is described above.
- **NOT RUN** locally. Hosted PR gates, post-merge checks, personal hardware,
  other browsers, donor game workloads and historical endurance reruns.
  The PR records final delivery identities and hosted results. Material,
  rig and animation support require their own profiles and evidence.
