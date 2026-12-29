# VJS-R005 — The Presentation Bridge

**INTEROP-001 · experimental · 29 December 2026.** In the pinned Chromium
run, HORIZON drew the same recorded car through native WebGL 1 and a second
WebGL 2 canvas. Removing the optional code from the offline cache and
reloading preserved the full 120-tick trace. The two JavaScript engines
still differ at tick 34.

## Source and ownership

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [PR #168](https://github.com/QSOLKCB/VANILLAJS/pull/168) | `ec7e1c8e8d2112d9095e2a0e966895687d348363` | `fe7ab34239c28d73c72e7513d792e490f0b8a9c8` |
| Runtime and new drive recording pin | `b959ed6baaab1b4bcc5024bbc68b0cf57c60101a` | `498756651645706b90e6c06e763b8f4d1014adc7` |
| Browser comparison and capsule checks | `3c52387cec2c4dccfbbc6efa1b1af835dbdf3b50` | `7a20faff9169f07f9378f14d26ad9ae66a9f5f04` |

The published baseline remains v3.6.0. On the starting merge 20 workflows
passed. [CAD-002](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52489590924)
timed out in checkout before its browser step. Keep the PR and main results
separate.

The [earlier worktree](THIRD-DIMENSION-RECOVERY.md) contained an uncommitted
prototype on `e238dccb466eaae373cbd215cfe8029995a61225`. Its adapter,
inventory verifier, contract and CPU tests formed the starting point. The
new integration uses the existing [driving study](HORIZON_DRIVING.md#compare-two-views).
The prototype lab, policies and historical observations were left out.

[MODULES.json](../MODULES.json) now describes 88 experimental modules,
52 recipes and two research experiments. Only the HORIZON driving recipe
adds the optional `interop-three` consumer. Its native imports are `math`
and `scene-graph`. The core has no reverse edge. The adapter, tests and
consumer are Apache-2.0. Three.js retains the original [MIT licence](../vendor/three/LICENSE).

## What crosses the boundary

- [DriveView](../demos/horizon-lab/drive-view.js) copies the camera, viewport,
  actual model matrices and brake lamp emission only while observing.
  Native IDs identify meshes. Metres, +Y up, −Z forward, right-handed
  xyzw rotations and column-major affine matrices carry through unchanged.
- On attachment or scene replacement, HORIZON also sends detached geometry
  and material descriptions. The [consumer](../demos/horizon-lab/drive-bridge.js)
  splits the native 11-float stream into position, normal and RGB triples.
  The pad retained 47,058 vertices in 17 geometries, 1,694,088 attribute
  bytes, 17 meshes and 18 materials. One pose batch copies 17 × 16 × 4 =
  1,088 matrix bytes before adapter validation. These counts exclude JS
  objects, renderer internals and GPU memory. Subsequent poses reuse resources.
- The [adapter](INTEROP_THREE_API.md) validates the entire pose batch before
  committing it. A matrix with shear stays affine, without TRS decomposition.
  The second renderer owns its resources and context listeners. It never
  steps physics, samples inputs, advances audio, assigns scene identities
  or schedules a simulation frame. Three.js registers its upstream
  `window.__THREE__` marker on explicit load.
- The slider clips the second canvas. The native image remains underneath.
  Two brake light levels, a fixed background and standard materials illustrate
  the geometry. Surface patterns, sky and lighting vary. Full asset loading,
  animation and materials remain separate milestones. No speedup, pixel
  parity or physical GPU qualification is claimed.

## Measurements

The [R001 recorder](../scripts/independent-drive.mjs) still admits only the
trusted racing surface. It recorded 120 commands at 120 Hz, within the
128-tick limit. The study supplies the car and visual backdrop. Course
geometry does not enter the replay authority. The original R001 fixtures
keep their historical build identity.

| Local check | Outcome |
| --- | --- |
| Bun headless, 30/60/90/120/144/165/240 Hz, irregular and alternative | Same accepted trace. Irregular presentation paused 2 s, dropped 0.35 s and accepted at most 12 ticks per frame. Changing steer at tick 31 first changed `state.position.0` at 31. |
| Bun recorded drive with the native submission observer and real Three CPU classes | All 17 matrices matched on every tick. Mutating returned poses and the overlook camera target left the independent control state intact. Replacing pad, ramp and coast released all 58 geometry allocations. |
| 1,024 independent Three cameras, seed `0x501` | Largest absolute view/world element errors 7.391e-6 / 7.330e-6 or less, against 3e-5. Projection error below 4.518e-7 against 1e-6. Negating each quaternion preserved the view. |
| 1,000 real CPU scene lifecycles | 1,000 geometry and 1,000 material disposals. Zero GPU cycles in this test. |
| Chromium from source with storage denied and from the extracted package offline | Each reconstructed the last recorded state, verified its digest, rendered three cameras at 480 × 270 and drew again after real WebGL 2 context loss and restoration. A refused target also fell back and reopened. |

The [browser diagnostic](../scripts/check-drive-bridge.mjs) reads the native
WebGL view-projection uniform and compares it with the product of the
adapter camera matrices. It also compares all 17 native transforms with
the Three mesh matrices. Readback checks that each buffer has more than
eight distinct RGBA values and the renderer made draw calls. The following
observations held on both paths. Color counts are descriptive only.

| Camera | Max model error | Max view-projection error | Native / Three distinct colors |
| --- | ---: | ---: | ---: |
| Chase | 0 | 0 | 2,790 / 266 |
| Bonnet | 0 | 0 | 1,637 / 195 |
| Overlook | 0 | 0 | 1,284 / 169 |

The disposable offline profile then dropped the adapter entry and both
Three.js executables. A fresh page drew natively with the network disabled,
without the Three marker. Resealing every tick matched the Chromium trace
and final state before removal.

| Domain | Trace SHA-256 | Final SHA-256 |
| --- | --- | --- |
| Bun 1.4.5 | `8490fb829149f38a04c3f8e76198c157dc3c6689e1ce2b73b875a6f232103f89` | `d8d7cf6fff92750761e5c59e8f9ad58d812682b2d10c102e95c35896faccd702` |
| Chromium 156.0.8078.4 | `a57e0b10cac855a2671f426dcf1976c8491dc9a1cec8f34dbd01421ab2f36902` | `44035dc87f2f263f2130963dcedae989d9edcd32b46dc0473f7672351370123a` |

The first cross-runtime difference was `state.wheels.1.slip` at tick 34,
0.6965730819582433 versus 0.6965730819582435. Absolute error was
2.220446049250313e-16. Same-runtime comparisons retain zero tolerance.

## Distribution and provenance

The [upstream tag](https://github.com/mrdoob/three.js/tree/a58e9ecf225b50e4a28a934442e854878bc2a959)
r182 is unsigned. Its tag object, commit, tree, licence and both build blob
IDs matched the [inventory](../vendor/three/PROVENANCE.json). The build and
offline verifier check exact bytes, hashes, regular files and the import
graph. Only `three.module.js` imports `./three.core.js`. The live browser
profile binds the 1,408,569-byte core to its exact digest and separately
checked empty import list. The general scanner retains its 1 MiB bound.
The upstream space before a tab at core line 48781 remains byte-exact.

| Manifest inventory | Files | Bytes |
| --- | ---: | ---: |
| Starting merge | 1,109 | 8,705,154 |
| VJS-R005 | 1,117 | 10,799,419 |
| Delta | +8 | +2,094,265 |

The four vendor files contribute 2,041,875 bytes. The adapter, two drive
scripts and public guide contribute 44,610. Updated files, generated worker
and native namespace changes account for the other 7,780. There is one
adapter copy outside all generated native namespaces. The editor SDK and
portable race and Game Maker exports omit the renderer. The full offline
worker precaches it so that a first comparison works while disconnected.
The package manifest SHA-256 is
`6a37bd63ca0b41af465e0afb9ee6e9043366efd54606b34f1b34d1d57611fe4d`.

## Reproduce

Use a full checkout and the [qualified local environment](VJS_R002.md#reproduce).
Set RUNNER_TEMP and PLAYWRIGHT_BROWSERS_PATH to the existing verified
tooling locations with CI unset. The local observations used Linux x86-64,
Ryzen 9 5950X, Bun revision `a7733435cf40429e3b35c36072769df2052b80f1`,
JavaScriptCore/WebKit `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`,
Playwright 1.64.0 and headless Chromium 156.0.8078.4 with SwiftShader.

```sh
bun scripts/js-runtime.mjs --require-qualified
bun scripts/verify-three-vendor.mjs
bun test --timeout 120000 ./tests/interop-three.test.js ./tests/interop-drive.test.js ./tests/three-vendor.test.js
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check-independent-drive.mjs
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
bun scripts/flight-browser-preflight.mjs
bun scripts/browser-suite-cache.mjs plan
stage=$(mktemp -d)
tar -C dist -cf - . | tar -C "$stage" -xf -
bun scripts/check-drive-browser.mjs "$stage"
```

## Verification ledger

- **EXECUTED** locally. All 1,817 Bun tests in 230 files passed, including
  44 new tests in three files. Source and documentation checks, seven browser
  dependency plans, the editor SDK query, agent catalogue, independent
  oracles, geometry, integer, donor and replay checks passed. The browser
  also exercised the offline standalone race and Game Maker exports. Six
  expected uncached manifest probes failed offline across the three packages.
  There were no other failed requests or console errors in the final runs.
- **FAILED** during development. A shared NOTICE change disturbed the
  unrelated Demoscene receipt. Keeping attribution with the exact MIT
  files preserved that receipt. Restoring WebGL within the loss event was
  too early. Waiting until the next task passed. The initial full regression
  run had 1,816 passes and one failure because the isolated capsule lacked
  the new verifier. Its revision-dependent inventory now includes the
  verifier and exactly four vendor inputs. All 22 capsule checks passed.
- **ARCHIVAL**. Historical CI and RTX evidence integrity checked. Original
  Node/V8 observations retain their domains. No frozen evidence changed.
- **REUSED**. No local reuse claims and zero historical browser cycles.
- **NOT RUN** locally. Physical devices, personal runners, unrelated historical
  reruns, other browser engines and post-merge qualification. Hosted execution
  and final delivery identities belong to the PR. ASSET-001 follows acceptance.
