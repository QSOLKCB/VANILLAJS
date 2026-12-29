# VJS-R007 — The Animation Engine

**ANIM-001 · experimental · 29 December 2026.** The [World Foundry preview](../demos/creator-interop-lab/index.html#gateway)
posed the admitted Blender ramp at three requested ticks. The largest
component difference from the two-link reference was 5.961e-8 m or less.
Changing poses and restoring a rig preserved the sealed world and static
GLB byte-for-byte from source and in the extracted offline package.

## Revisions and design

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [PR #170](https://github.com/QSOLKCB/VANILLAJS/pull/170) | `a14936ef1cf19f3d246624a19920d0f4190a7f8f` | `d6aaa861dbbf859ed3c8f954c4ce34ed36d33760` |
| Runtime and regression cases | `6f6724639ce436fe9007b35a9b437e33ee59da44` | `c611efa7a078f922078894a8bf9463d9775b828d` |

The release baseline remains v3.6.0. The [rig API](ANIM_001.md) reuses
the [scene graph](../modules/scene-graph/index.js) record checks, parent
ordering, transform limits, column-major affine products and inversion.
[MODULES.json](../MODULES.json) retains 89 experimental modules, 52 recipes,
two research experiments and the original dependency directions.
No new public module, rendering adapter, browser global or clock enters
the sampler.

The earlier seconds-based scene tracks use normalized linear quaternion
interpolation. For a half-turn sampled at a quarter of its duration the
rotating component was 0.31622777. Constant angular speed requires
sin(π/8) ≈ 0.38268343. Changing old scenes would change their motion.
The new native profile uses spherical interpolation, integer tick keys,
explicit step holds and phase-matched local blends. The old sampler and
serialized formats remain intact. Joint world matrices are composed after
blending. Bind inverses and normalized vertex weights are computed once.

The editor alone maps elapsed presentation time to requested ticks. It
never sends frame deltas into the rig. Seeking, looping, paused playback
and late draws have no effect on the authoritative world. A geometry
digest protects the correspondence between a rig and the baked vertex
order, without conferring trust or asset rights. A failed read cannot
install a rig on a replacement selection. A preview outside its numeric
domain returns to static geometry. Imported GLB skin and animation chunks
remain outside the [gateway](ASSET_001.md). The sidecar carries native
joint tracks separately.

### Related work

- [3DLab](https://github.com/QSOLKCB/3DLab/tree/8c5623ec22029657bf5d4cb6fd26a406a0a44343),
  tree `9b1a3d090526a1ace26b93d4206215f392ffe818`, QSOL-IMC, Trent Slade
  and contributors, Apache-2.0. `site/src/motion.js` seeks the second
  action at the primary clip's normalized phase. `site/src/glb.js` checks
  reachable channels, skin joints and a single set of four weights.
  VANILLAJS samples by caller tick and caps rigs at 32 joints.
- [Weapon Model Foundry](https://github.com/QSOLKCB/WEAPON-MODEL-FOUNDRY/tree/64547c2fc7e103562d8721fe47cd96b6640e3d7e),
  tree `db55e604edc86e0ca217e56799d185d9d91077c3`, QSOL-IMC, Apache-2.0.
  `motion.js` checks increasing timed poses, converts degree keys to
  quaternions and applies explicit hinge pivots. The native profile takes
  xyzw directly. Hermite curves and game-specific motion stay outside it.
- No donor code or artwork was copied. The independent regression uses
  the existing [MIT Three.js r182](../vendor/three/LICENSE) in tests only.

## Independent checks

The [original fixture](../tests/fixtures/asset-gateway/ramp.glb) has
SHA-256 `376c25061ce11e44ea77374068596b91e28707c0179ad35779bb30990cd93cd6`.
Its 18 vertices and eight triangles span six metres along −Z. The
[editor preset](../demos/creator-interop-lab/lift.js) places the hinge at
the centre of the near edge, with two 3 m links. For lift tick t in
0…120, let a = πt/360. The elbow is the ideal hinge (2.5, 1.5, −4)
plus (0, 3 sin a, −3 cos a). Add (0, 3 sin(a/2), −3 cos(a/2)) to
get the tip. Check all components within 2e-6 m, allowing for baked
Float32 geometry. The largest residual was the inherited X offset of the
baked mesh. The displayed coordinates below are rounded to six decimals.

| Tick at 120 Hz | Elbow XYZ in m | Tip XYZ in m |
| --- | --- | --- |
| 0 | 2.5, 1.5, −7 | 2.5, 1.5, −10 |
| 60 | 2.5, 3, −6.598076 | 2.5, 3.776457, −9.495854 |
| 120 | 2.5, 4.098076, −5.5 | 2.5, 5.598076, −8.098076 |

At 50% blend on tick 120 the two link angles become 30° and 60° in world
space. This swaps the end-pose link angles and preserves the tip position.
Checking the elbow separately catches a missed blend. At full fold the
tip is (2.5, 4.5, −7).

The [regressions](../tests/animation-rig.test.js) use seed `0x7001`,
1,024 randomized poses and 1,024 paired invalid rigs. They independently
compose relative axis-angle rotations, nonuniform scales, inverse binds
and two-weight skinning with Three.js math. The component tolerance
for joint and attachment matrices and skinned points is 1e-9 in these
small generated domains. Other cases exercise seven draw cadences,
maximum safe ticks, sign-equivalent rotations, bind fallbacks, exact
limits, reordered parents, singular inputs, mutation and recovery.

**FAILED during development.** A direct Three.js quaternion comparison
failed the matrix check near equal rotations. In `three.core.js`,
`Quaternion.slerp` switches to normalized linear blending at absolute
dot ≥0.9995. The native switch is above 1 − 1e-10. The independent
axis-angle calculation keeps the 1e-9 matrix criterion across all cases.
A separate comparison checks the vendor rotation against the reference
within 1e-11 outside that approximation and 6e-7 within it. An explicit
0.06 radian case checks the native quarter rotation within 1e-11.

## Local verification and cost

**EXECUTED** on Ubuntu 26.04.1 x64, Linux 7.0.0-48-generic, AMD Ryzen 9
5950X, qualified Bun 1.4.5 `a7733435cf40429e3b35c36072769df2052b80f1`,
JavaScriptCore/WebKit `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`.

- All 1,835 tests in 232 files passed. Ten new named tests cover rigs.
  Seven browser plans had no issues. Independent oracles, integer,
  geometry, replay, donor checks, Three.js inventory, agent catalogue
  and the authoring SDK chunk query passed. The existing ten HORIZON
  schedules still agree within Bun over 120 ticks. The first Bun versus
  Chromium difference remains tick 34.
- The [CPU observation](../scripts/check-animation.mjs) used 240 warm-up
  calls then nine batches of 480 looping samples each, blending 35%
  toward fold. The two-joint median was 18.93 µs per sample (17.81–23.47)
  without vertices and 21.11 µs (20.28–22.54) with the ramp. This includes
  detached output and a checksum, excludes rig admission and drawing and
  establishes no frame-rate improvement or performance gate.
- Pinned Playwright 1.64.0 and Chromium 156.0.8078.4 SwiftShader ran
  [the editor checks](../scripts/check-asset-gateway.mjs) on the
  storage-denied source checkout and network-disabled extraction over
  project-relative HTTP. Both observed zero asset-operation requests,
  correct poses, pause on blur, replay to the end, unchanged static
  exports, rig save and restore, rejection of a parent cycle and refusal
  to bind a different mesh. Desktop and narrow layouts were checked at
  1,100 and 390 CSS pixels. Local browser results have no hosted authority.
- The offline package grew from 1,121 files and 10,844,571 bytes to
  1,124 files and 10,886,441 bytes (+41,870). The three additions are
  two World Foundry scripts and the API guide. Changes include the public
  scene graph and copies in the editor and Narrative Foundry runtimes.
  All three entry points agreed on the same three-tick sample. Manifest
  SHA-256 `5dbbc9dd98924f0d12cde11b2d97b2b9f274a5a0d2c77f400c11b7df11183641`.
- **ARCHIVAL**. CI and RTX integrity checks passed. The original Node/V8
  and research records remain unchanged. **REUSED**. No local evidence
  reuse and zero historical browser cycles.
- **NOT RUN** locally. Physical hardware, other browser engines, historical
  reruns and post-merge qualification of this branch. Hosted execution
  and delivery identities are recorded separately on the PR. Materials
  remain the independent MATERIAL-002 milestone.

## Reproduce

```sh
bun scripts/js-runtime.mjs --require-qualified
bun test --timeout 120000 ./tests/animation-rig.test.js ./tests/scene-graph.test.js ./tests/asset-gateway.test.js ./tests/creator-interop.test.js
bun scripts/check-animation.mjs
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
```

For local browser observations, use the verified pinned inventory in
`$RUNNER_TEMP/flight-browser` and its configured browser path. Then run

```sh
bun scripts/flight-browser-preflight.mjs
stage=$(mktemp -d)
tar -C dist -cf - . | tar -C "$stage" -xf -
bun scripts/check-drive-browser.mjs "$stage"
```
