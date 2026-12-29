# VJS-R001 — The Independent Engine

**Yes, within the same runtime and the trusted flat-world contract.** All 120
accepted HORIZON commands matched the headless racing receipt at every tick
with drawing removed, slowed, interrupted or replaced. Reversing the steering
command at tick 31 changed X on that very tick. A complete HORIZON course
requires a separate replay authority.
Bun and Chromium first differed in the last few digits of a wheel measurement.

## Reproduce the result

From a full Git checkout with the qualified runtime, run

```sh
bun scripts/js-runtime.mjs --require-qualified
bun scripts/check-independent-drive.mjs --bench
bun test --timeout 120000 ./tests/independent-drive.test.js ./tests/refinement-clock.test.js ./tests/vehicle3d-reference.test.js ./tests/input.test.js ./tests/mouse-look.test.js ./tests/chunk-grid.test.js
```

The [recorder and inspector](../scripts/independent-drive.mjs) use existing
public APIs. The [command](../scripts/check-independent-drive.mjs) checks the
working engine and HORIZON files against the fixture build before reporting
the checkout, trace, schedules, deliberate fault and optional timings.
The [tests](../tests/independent-drive.test.js) independently import and
re-execute the [original](../tests/fixtures/vjs-r001-original.json) and
[altered](../tests/fixtures/vjs-r001-altered.json) Bun receipts. Keep these
versions for regression even if a later engine needs another fixture.
The file newline is outside the canonical JSON. A digest compares bytes.
It cannot certify provenance.

## Source and qualification boundary

| Role | Git commit | Tree |
| --- | --- | --- |
| Published v3.6.0 | `a44fba969df9af058d778e92fea87824ffb574f8` | `832c24c605705f5c3f74cf8f305e2e9ef2431f6a` |
| Clean starting main, PR #162 | `ce4dbdf87586abd0bf74005e687de9568bb7d53a` | `23ff9e27c965661a324ed9069cbcce2e41ec67e9` |
| Runtime and fixture build | `72e914140a5815f3a6fee6b68e2792834fa92ced` | `5792460953047299c0210327ff877adf9c05da11` |
| Drive experiment and CPU cases | `54409812fadea11042e1969d9128d0699e3b1a39` | `43dac8c615c515e77ec43e3f8c356ff0c678e145` |
| Implementation including local Chromium check and shipped help | `dec2a141c0498a18caed43e730cb9022d3110eff` | `7a6bf3ed4c8372850bc0b42384b26f1f6a7a5365` |

GitHub's [release](https://github.com/QSOLKCB/VANILLAJS/releases/tag/v3.6.0)
confirms CI-INVARIANT-002 (#159) and BUN-002 (#160). PR #161 added the
separate editor SDK before the refinement roadmap. The qualification journals
retain their original dates and pending states. The release's 1,686 tests in
217 files, 32 PR workflows, 24 main workflows, 52 reused Flight checks and
zero new endurance cycles are historical. The active baseline was measured
again. Local effective rules required a PR, zero approvals, no force push or
deletion. The [authority contract](CI_INVARIANT_002_AUTHORITY.md) distinguishes
the optional independent review model. A local check does not establish
Actions-token authority. The PR added a source-bound workflow execution path.
Existing evidence policies, admissions and repository protections remain intact.

## The drive

The HORIZON Vehicle Dynamics starter supplies the arcade recipe and asphalt
coefficient 1. The explicit spawn is (0, 0.7034411764705882, 0) m, velocity
(0, 0, −8) m/s, yaw, pitch and roll zero, identity xyzw quaternion. World
coordinates are right-handed, +Y up, −Z forward. Positive steering turns
right, toward +X and negative yaw. The plane is at Y = 0 with upward normal.
No random source is needed. No barriers exist. The empty barrier and event
lists are compared too. Wheel support is separate from barrier contact.

`DriveInput({directional:true})` samples the demo's real mapping at the start
of each interval. Each row has throttle, brake, steer and gear. Gear is null
throughout so automatic selection stays with the vehicle. Receipt ticks 1–30
have throttle alone, 31–54 add full right, 55–78 switch to full left, 79–120
apply the independent brake alone. The [existing authority](REPLAY_AUDIT_001.md)
seals the 120 rows. There is no new receipt type or sampling API.

The second consumer steps the public vehicle at 1/120 s. It compares the
canonical digest of every state with the corresponding sealed row, including
world pose, linear and angular velocity, steering, gear and timers, RPM, spin,
brake, all four wheels, support geometry, compression, loads, velocities,
slip, surface IDs, collisions, truncation and recovery. It checks commands,
events, length and terminal state separately. A mismatched state triggers a
bounded reconstruction up to that tick and a field walk in vehicle record
order. Comparison uses zero tolerance within one engine. JSON canonicalises
signed zero. Absolute error is |actual − expected| and relative error divides
by |expected| when nonzero. The inspector keeps at most one 12-step batch
plus interpolation endpoints and the bounded receipt. Imported evidence
must first pass the normal independent verifier.

| Virtual schedule | Frames | Draws | Draws with no update | Most steps per frame |
| --- | ---: | ---: | ---: | ---: |
| Headless | 0 | 0 | 0 | — |
| 30 Hz | 30 | 30 | 0 | 4 |
| 60 Hz | 60 | 60 | 0 | 2 |
| 90 Hz | 90 | 90 | 0 | 2 |
| 120 Hz | 120 | 120 | 0 | 1 |
| 144 Hz | 144 | 144 | 24 | 1 |
| 165 Hz | 165 | 165 | 45 | 1 |
| 240 Hz | 240 | 240 | 120 | 1 |
| Irregular | 60 | 56 | 25 | 12 |

All nine schedules matched. Each draw computes an X/Z heading marker.
A second 165 Hz consumer built 165 finite view matrices with the same result.
These are virtual intervals, independent of device refresh or pixel speed.
The irregular run includes zero and quarter-tick bursts, repeated 100 ms
intervals, three frames with drawing disabled while physics continues,
a separate 2 s pause and a 450 ms stall. Its 3.35 s wall budget splits into
1 s accepted, 2 s paused and 0.35 s dropped. The 100 ms frame cap and 12-step
budget match the lab. The last accepted row stops a batch. Time beyond a
shorter tape's end is reported separately as tail.

- Bun trace SHA-256 was `8490fb829149f38a04c3f8e76198c157dc3c6689e1ce2b73b875a6f232103f89`.
  Final state was `d8d7cf6fff92750761e5c59e8f9ad58d812682b2d10c102e95c35896faccd702`.
- Changing only zero-based row 30 from steer +1 to −1 first changed
  `state.position.0` at receipt tick **31**, substep 62, from
  +0.000030256168698319257 to −0.000030256168698319257 m. Absolute error
  0.000060512337396638513 m, relative error 2. The altered final digest was
  `0f234c282784b43a409478089123d40a699b5349f16b686f37a573abeb58587b`.
  A separate change to 0.95 on row 31 produced only an input difference
  because the steering rack was still rate-limited.
- Chromium source and offline traces both gave
  `a57e0b10cac855a2671f426dcf1976c8491dc9a1cec8f34dbd01421ab2f36902`.
  The first cross-runtime difference was `state.wheels.1.slip` at tick 34,
  0.6965730819582433 in Bun and 0.6965730819582435 in Chromium, absolute
  2.220446049250313e−16. Their final digests differ. The cause within the
  numerical libraries was not isolated. Keep the integer-exact contract
  separate and compare floating receipts within their execution domain.

## Engineering audit

The main [catalogue](../MODULES.json) has 87 experimental modules, 94 declared
dependency edges, 52 recipes and two research experiments. The graph has no
cycles. There are 82 pure-js entries, two WebGL entries and three mixed or
opt-in adapters. The editor index has its own catalogue. No new core entry,
runtime dependency, stable interface, game or lab was added. The source checker
validated catalogue imports and scanned pure entries for browser, random and
clock globals. This static screen cannot prove the absence of every possible
ambient dependency. Replay hashing explicitly needs standard Web Crypto.

| Area inspected | Contract or finding | Decision |
| --- | --- | --- |
| math, scene-graph, projection25d, cockpit-rig | Vector normalisation suppresses norms ≤1e−12. Near-zero quaternions reject. The caller must validate finite vectors. Scene inversion validates affine matrices. View/projection outputs are Float32. | Test rotation, inverse, sign equivalence, interpolation and invalid transforms here. Leave full projection, unprojection, cancellation and extreme-domain work to R002. |
| integer-math, integer-time, integer-engine, integer-replay, qfloat and exact authoring | Checked Q16.16 and integer microsecond phase have their own bounds. The floating clock had inconsistent rounding and interruption semantics. | Preserve integer arithmetic, signed rounding and oracle archives. Use the existing integer clock's explicit abort model for the float clock. |
| time, time-domains, input, gamepad, weapon-feel, character | Action edges coalesce until consumed. Hardware sampling, binding lifetimes, enabled predicates and aim conversion belong at the device boundary. | Keep held input separate from edge consumption. Retain consumer sensitivity, axis inversion and steering policies. |
| vehicle3d, flight, airframe, collision, projectiles, ballistics | Vehicle angular velocity is world-space. Its quaternion update multiplies on a different side from the body-rate flight helper. Vehicle supports are sampled at mounts. Barrier sweeps use a conservative circumscribed box. | Do not combine superficially similar rotation kernels. Full course barriers, opponents, airborne recovery and checkpoint logic stay in HORIZON. |
| geometry, sensing, navigation, navigation-pool, terrain, scenic3d | Static AABB candidates, flow fields, pooled search, triangle heights and sampled road planes have different boundary and ordering rules. | Keep authoritative collision data available at all detail levels. Avoid allocating or traversing a new full scene per presentation sample. |
| sprite2d, scene-graph, demo-timeline, render-lit, render-webgl, render-optional, world-vis | Sprite durations, scene tracks and absolute sample cursors have distinct time units. Presentation batching and visibility already have native consumers. | Test detached interpolation. Reserve GLB admission, animation, material and procedural extensions for their own milestones. |
| vehicle-audio, audio2d, chip-audio, soundtrack, mod-sdk, creator-interop, Workbench and Game Maker | Sound generation consumes explicit data. The browser player owns device time. Inert project parsing, package inventories and runtime copies protect the editor and exports. | Preserve schema versions, transactional validation, licence data and independent SDK packaging. Regenerate affected portable source archives. |

### Timing, cancellation and defects

Clock input is elapsed wall seconds. HORIZON converts differences of browser
timestamps from ms, clamps backwards deltas to zero and resets its timestamp
on resume. Scale 0 freezes, 1 is normal, 4 is the maximum. The cap drops
scaled excess wall time and whole over-budget ticks. Pause explicitly clears
fractional phase and snap drift. Interpolation samples previous and current
poses with the residual fraction. Repainting never calls the tick callback.
The tape indexes accepted commands independent of elapsed wall time.
At 48 kHz, 120 Hz events fall every 400 sample frames if their origins coincide.
A browser's playback offset, latency or resampling cannot advance a vehicle.
Float phases eventually lose fractional precision. Use moderate frame sizes
and safe integer tick counts. The [clock contract](API.md#fixedclock) documents
boundary rounding, callbacks and migration after an interrupted update.

The following failures were reproduced before correction. The dedicated
[clock](../tests/refinement-clock.test.js), [mouse](../tests/mouse-look.test.js)
and [input](../tests/input.test.js) checks now pass.

| Expected behaviour and reproduction | Before and cause | Correction and observed result |
| --- | --- | --- |
| No steps from zero elapsed with step 1e−13 s | Absolute 1e−12 epsilon issued all 32 updates. | Bound rounding in step units as well as seconds. Zero updates. |
| Step 0.1 s, frame cap 1 s, one update allowed, advance 0.3 then 0 | Subtraction and floor classified debt differently. Dropped 0.1 s and the next call ran a phantom step. | Classify all whole ticks once. Drop 0.2 s, alpha 0 and zero subsequent steps. |
| Reject unsafe counts or overflow before callback | Maximum finite seconds at scale 4 yielded infinite dropped time. Unsafe integer budgets could lose increments. | Reject unrepresentable durations and counters. The same elapsed value at scale 1 stays bounded. |
| Throw from update two of a batch | The failed step left debt on a live clock and could be retried inadvertently. | Retain one completed tick, pause, clear pending time and propagate the error. Reject recursive advance and reset during updates. |
| Cancel mouse acquisition before its legacy lock response | Drag reset left the request wanted. A late lock still engaged. A locked cancellation could also leave fire held. | Revoke cancelled acquisition, exit late lock, clear locked mouse input. Keep ordinary lost pointer capture separate. |
| Reconnect with a NaN axis or infinite trigger then hold left | Sanitised zero falsely armed the controller. | Require finite neutral readings before rearming. Steering remains zero until a genuine neutral sample. |

Drive also lacked the race player's fallback for a cancelled touch gesture.
The workshop now clears held controls on canvas blur and outstanding touches
on global cancellation. A fresh Chromium test held two steering keys, released
one, moved focus and cancelled two touches. The flight and FPS consumers already
clear input on pause and hidden tabs. The workshop maps S/down to brake then
reverse below its 0.5 m/s threshold, with Space independent. Gamepad direction
was tested through the standard flight adapter during a turn. The HORIZON
workshop has no new hardware controller mapping. Wheel zoom, absolute editor
coordinates, calibrated USB hats and multiple physical controllers have no
new qualification. Relative pointer lock and drag remain separate.

### Physical references and failure cases

The [vehicle references](../tests/vehicle3d-reference.test.js) use the
simulation preset, 1,200 kg, four 34,000 N/m springs, 9.81 m/s² gravity,
flat ground and an equilibrium start. Remove drag, rolling and engine braking.
Use all-wheel drive and friction 0.15 for the saturated straight runs. With
equal mounts the four springs support mg. A saturated tyre budget gives
|a| = 0.15g. The exact constant-acceleration speed is v₀ + at and distance
is v₀t + at²/2. Right-endpoint integration at h = 1/240 s has a distance
error bound |a|th/2. Every public 1/120 s sample was checked for one second.
No first failing tick was observed.

| Case | Expected at 1 s | Observed | Acceptance |
| --- | --- | --- | --- |
| Stationary | COM 0.7034411764705882 m, zero horizontal speed | Height unchanged, zero horizontal motion | Height within 1e−12 m, total support within 1e−8 N |
| Full throttle from rest | 1.4715 m/s, 0.73575 m | 1.4714999999999958 m/s, 0.7388156250000001 m | Speed error <1e−10 m/s, distance ≤0.003065625 m plus 1e−10 m |
| Full brake from 8 m/s | 6.5285 m/s, 7.26425 m | 6.5284999999999656 m/s, 7.261184374999982 m | Same bound. Speed error about 3.46e−14 m/s |
| Steering ±0.23 at 8 m/s | Reflect X, reverse yaw and roll, swap paired supports | X ±0.540316056241484 m, yaw rate ∓0.191171467481354 rad/s | Polar, axial and quaternion components within 1e−11 in their units, loads within 1e−8 N |

The steering oracle uses reflection symmetry independently of the implementation.
The existing suite covers low-speed turning radius, load transfer, damping,
split grip, impact and recovery. Transform checks use 1e−12 for vector rotation
and 1e−11 m for the affine round trip. The display uses shortest-arc normalised
linear quaternion interpolation for adjacent steps. Near-singular scene
matrices, invalid quaternions, nonfinite and excessive coordinates reject at
their respective admission boundaries.

Seeds 1 through 1,000 generate 4–12 admitted commands and a variable friction
coefficient. Each gets one headless seal, one comparison with the schedule
rotated across nine choices and one isolated brake inversion checked at its
first affected tick. These are Bun regression cases inside one named test,
zero endurance cycles. Separate tests cover 0, 128 and 129 frames, malformed
or duplicate command shapes, signed zero, forged events, wrong source or
surface, shorter tapes, interpolation mutation, failed drawing and restart.
A pair of clocks also ran 100,000 independent frames for 1,000,000 and 50,000
accepted updates before repeated suspension. No ambient timing was used.

### Presentation and world ownership

A display callback receives only the tick and newly owned frozen position and
orientation arrays. No wheel, input, clock or scene reference crosses the
boundary. Repeated draws at the same tick may interpolate differently. An
exception ends that inspection without a successful result. Uninterrupted
replay remains available. In the live lab, a failed view still pauses the UI
as designed. Removing the renderer in this experiment exercises simulation,
not a claim that the WebGL workshop can be played without a view.

For INTEROP-001, key resources by authoritative scene ID. Keep scale, geometry
and material IDs, visibility hints and sampled animation in a detached
presentation record only when a consumer needs them. Supply previous/current
transforms and derive the camera in the view. Retire renderer resources on
replacement, context loss and disposal. Copy into an adapter-owned buffer
only under an explicit lifetime contract. Keep physics, input, contact,
navigation, identity, generation, event scheduling and replay independent of
that adapter. No Three.js path is implemented here.

The [editor index](CHUNK_GRID.md) snapshots half-open, signed XYZ membership.
1–1,024 m power-of-two cells, ±1,000,000 m coordinates, 8,192 boxes, 65,536
references and radius 0–8 keep query loops bounded. Existing 1,000 brute-force
probes cover overlap and nearest-ring order. Added tests cover both cell
extremes, inclusive reference ceiling, source order, detached hits, local edits
and rebuilding. Only the preview list changes. The authoritative vehicle path
never reads that list. The six-file SDK includes its own manifest and unchanged
2,216-byte index. It stays separate from the playable package.

## Consumer source review

Read-only implementation samples from QSOLKCB, credited to the respective
QSOL-IMC project authors, Trent Slade and contributors. Each listed project
declares Apache-2.0 at repository level. This is a design comparison. No code,
art, models, recordings, third-party vendor files or other assets were copied.
File-specific notices and separate asset rights would need review before any
future extraction. These are inspected revisions, without a claim that every
local donor branch is its latest published release.

| Project and revision | Paths inspected | Relevant behaviour and limits |
| --- | --- | --- |
| GameTricks `de55e4d9aeb2cb3226332028e8452f2cf181852c` | `src/kernels.js`, `src/grip.js`, `src/vehicle.js`, `src/control.js`, `src/stable.js`, `src/occlusion.js` | 1/240 s spring study, 320 kg corner, combined friction circle and 1 ms traction controller. Separate shadow sample alignment and visibility from contact. VANILLAJS lacks an independent driven-wheel slip controller. |
| 2DLab `de2bf0af5922cf579610f57bf135b2909747af64` | `src/sequence.mjs`, `src/sprite-input.mjs`, `src/terrain-grid.mjs`, `src/tactical-command.mjs`, `examples/sdk/replay.mjs` | Sample loops at absolute tick starts, release pointer capture, keep tactical pose and collision trace inspection separate from changes to the model. |
| 3DLab `dde91497c2722f1cae162401501a0eceb7ef61d1` | `site/src/sim.js`, `site/src/test-track.js`, `site/vendor/clock.js`, `site/src/terrain.js`, `site/src/software.js`, `site/src/glb.js`, `cli/src/glb/bounds.rs`, `tools/agent-api.js` | Copper Run fixes commands at 120 Hz for chassis and lateral comparisons up to 90 s. Its road-local axes differ from a world-space sprung chassis. Terrain uses 24 cells at spacing 8. URI rejection, finite transformed bounds, independent depth storage and bounded API calls inform later exchange work. |
| Demolab `b95ccce2f7d7404eb8faf623c102deb6908decbc` | `src/conductor.rs`, `src/cartridge.rs`, `src/game_abi.rs` | Map 60 Hz controls to an absolute sample cursor, with scheduled events, 32-asset bank and bounded pulls. Preserve the scheduling idea for R010. |
| WEAPON-MODEL-FOUNDRY `266806cb8e3ce1edf2a8701f73c2bebdb09be928` | `app.js`, `art/kestrel.py` | Blender meshes in art units, selectable materials and compact GLB views aligned to four bytes. Require explicit scale and pivot admission before any mechanical animation. |
| RailShooterLab `3bd6801247e58a3e18cca9bba744558d541176ea` | `site/src/tape.js`, `site/src/inspect.js`, `site/src/pilot.js`, `tools/replay.js` | Up to 72,000 ticks with input change rows. Compare expanded command n separately from state n+1. The pilot has an explicit stopping budget. Retain VANILLAJS's 128-row bound. |
| Outruin3D `d745fafebd4052fb4081d8e3c512e28b58e4b466` | `src/game.js`, `src/race.js`, `src/road.js`, `tools/second-run.js`, `tools/package.py` | 120 Hz steering rack, driver corrections and bounded 180 s controls. Separate adaptive driver decisions from accepted commands. Keep road and traffic rules local. |
| PhaseOne `ef4878c1a17a3562379dc45ac30e4d7e9429f608` | `src/web/input.mjs` | Clear pending commands and clock backlog on reset even if pointer lock stays active. |
| BlackSector `6dc9d1eb3ccb7d05cc3de028a9505c9271a73c27` | `src/game/input.js` | Suppress capture press and drain input at lock transitions. |
| Level-Edit `846be8f420d2a3b78f202224595b42fc796b49ee` | `src/engine.js` | Require positive grid regions inside the border. Inclusive last tile x+w−1 differs from a continuous half-open box. |
| Vehicular-Warfare `1c1085ba2edae2e78cb77f67794c1e110da3e08c` | `game/drive-controls.js` | Both Shift keys can brake. Independent ownership matters when one is released. |
| CorpoWars3d `5701949e4ef7047b715db808b777450c3bf49d53` | `src/physics.js` | Finite ballistic step up to 0.1 s, constant gravity and explicit touchdown clamp. |
| QwakeTF `3852d20c9744350b883e38560f492a5683f2e492` | `src/input.js` | Already credits VANILLAJS. Standard controller rearming and rescaled 0.16 per-axis dead zone. Keep the consumer's look curve local. |

## Measurements and qualification

Local Linux x86-64, Ubuntu 26.04.1 LTS, kernel 7.0.0-48-generic, AMD Ryzen 9
5950X 16-Core Processor. The runtime helper observed Bun 1.4.5 revision
`a7733435cf40429e3b35c36072769df2052b80f1` and JavaScriptCore/WebKit
`d6375c72affe0f70222cdcb45012b10f0bf3a9d5`. Original Node/V8 evidence
retains its producer. No compatibility version fields were used as identity.

The diagnostic at `dec2a14` used three warm-ups and seven timed batches per
case. Times below are medians in microseconds per operation. Microbenchmarks
use 10,000 operations per batch. Drive batches use 120 vehicle ticks per car
including setup. Inspection includes plan validation, hashing, comparisons and
the scheduled consumer. Verification re-executes the complete sealed receipt.

| Operation | µs |
| --- | ---: |
| Sample directional input / advance clock with empty update | 0.632 / 0.035 |
| Clone whole state / freeze seven copied scalars / reuse Float64 scratch | 8.242 / 1.359 / 0.183 |
| Detached interpolated pose / pose and marker | 1.435 / 1.801 |
| Find first input field in the changed tape | 28.081 |
| Vehicle tick, one car / four cars serially per car | 102.010 / 103.768 |
| Verify receipt per tick | 257.494 |
| Inspect per tick headless / 60 Hz / irregular | 222.286 / 265.849 / 203.019 |

An initial allocation design probe before implementation measured 9.616 µs
for cloning the full spawn state, 0.879 µs for freezing seven copied numbers
and 0.108 µs for scratch reuse with the same batch counts. A borrowed buffer
would let subsequent draws rewrite a retained frame. Detached frozen numbers
keep ownership simple and bound the payload to two small arrays and a record.
The timed process reported 85,456 KiB peak RSS. Heap used was 2,229,622 bytes
after initial forced collection, 6,796,501 at the end and 2,598,730 after
another collection. These include the harness, retained objects and runtime.
No allocation rate, long-term leak conclusion, startup latency, speedup,
native GPU performance or physical FPS is inferred.

| Measured inventory | Starting main | Initial submission (`eca5ccf`) |
| --- | ---: | ---: |
| Active named Bun tests / files | 1,691 / 218 | 1,709 / 220 |
| Failures after environment qualification | 0 | 0 |
| Parsed JavaScript files | 732 | 737 |
| Time / input source bytes | 2,752 / 8,154 | 3,485 / 8,637 |
| Offline manifest entries / summed bytes | 1,107 / 8,584,171 | 1,107 / 8,601,757 |

The **17,586-byte** increase comprises time copies +6,597, input copies +2,898,
Game Maker archive copies +2,496, HORIZON file and runtime copies +3,042,
drive workshop copies +452 and API, replay and agent help +2,101. Across
299 paths under renamed content-derived namespaces there was no change in
logical file membership. In total 37 logical files changed bytes, including
equal-length HTML rewrites and the generated worker. Baseline manifest SHA-256
`2237c78ae9fe73df2f352c20341543acae2f7a75900c76ffe70d31783243d998`
became `e03b7636c5fa06880a14b97b4551b965793e02a242885d87a2c427c73a87786d`.
The build allowlist excludes the diagnostic, fixtures, engineering report,
browser tools, profiles and editor distribution.

### Verification ledger

- **EXECUTED** locally. Full qualified Bun regression, source contracts,
  documentation audit, build, independent offline verification, SDK inventory
  and direct imports, replay, integer and donor CPU checks, independent ALIEN
  004/005 and CI invariant oracles, 006 source pins. Original named tests and
  negative assertions remain. The 1,000 new cases are counted once inside
  the inventory.
- **EXECUTED** locally. The [bounded browser check](../scripts/check-drive-browser.mjs)
  used 175 verified Playwright 1.64.0 files, Chromium 156.0.8078.4 and software
  SwiftShader. One final run used four fresh contexts. The source workshop ran
  with local and session storage access denied and an empty response for the
  optional source manifest probe. The extracted build and both exported players
  loaded at nested project URLs with service workers, then reloaded offline.
  Both workshops exercised driving, keyboard focus, two touches, pointer lock
  and cancellation. The separate lock canvas was disposed. Both exported
  players advanced and paused offline. Source ran the irregular drive.
  Packaged replay ran its public 30/60/144 comparison. Neither replay import
  added enumerable window keys. No off-origin requests, missing runtime assets
  or uncaught page exceptions were observed.
- **FAILED observations** retained here. The first restricted baseline blocked
  two child-process writes (1,689 pass, two fail). Repeating with functional
  pipes passed all 1,691. The original tooling cache failed admission because
  of extra command symlinks. Isolating only the existing pinned packages
  passed byte and mode verification without installation. Initial offline
  attempts disconnected before control was established. The test now waits
  for the active registration and checks controlled navigation first. Each of
  three offline reloads still logged exactly one `ERR_INTERNET_DISCONNECTED`
  for its own uncached manifest. The [registrar](../offline/register.js)
  catches that probe. The harness asserts and reports those three console
  diagnostics explicitly. This is not a clean-console claim. The registrar
  remains pinned by the [Endurance contract](CI_INVARIANT_002_CLOSURE_REVIEW.md).
- **ARCHIVAL**. Verified all eight historical CI artifacts against producer
  `3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff` and the RTX 001–005 and
  COMMENT-001 integrity checks. No archived scenes or hardware jobs ran.
- **REUSED**. Zero claimed by this local experiment. No historical cycles.
- **NOT RUN** locally. New historical suite executions, hosted admission,
  independent human review, physical devices, native GPU, Lean proof reruns
  and a full HORIZON world authority. See the PR for actual hosted outcomes.
  An unknown or changed closure cannot inherit earlier qualification. The
  PR159 exception cannot authorize a new execution. Targeted artifact expiry
  still requires the applicable retention decision. No acceptance is inferred.

### PR #163 browser qualification

At `eca5ccfc8c9cde9c120c4b704feffc86c8bf7f64`, [Flight preparation](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52416132808/job/162140189741)
passed all 1,709 tests and verified the package. The browser gate rejected
the new manifest. Thirteen standalone checks also observe the complete
package. [Endurance](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52416133051)
reused visual and rejected racing, combat and creator. Both authority probes
qualified. The resulting 15 failed workflows ran zero historical cycles.

The [live profile](../scripts/browser-cache-profile.json) still named the
previous bytes of six checked-in files. Review found no change to the import
graph. The clock and input changes use existing dependencies. The workshop
adds cancellation listeners. Independent regeneration reproduced both
HORIZON archives and the Game Maker archive byte for byte. Only these six
source pins changed. Generated copies still require package provenance.

The [checkout regression](../tests/browser-live-inputs.test.js) reported all
six stale paths with the old profile. It checks 325 runtime sources and 64
harness inputs before packaging. It runs separately from the smaller research
capsule fixture, which lacks the full engine tree. With the updated pins, all
seven Flight suites and four Endurance groups resolve statically. This permits
inspection of the changed code. It cannot establish historical equivalence.

The Endurance qualifier now checks each current group member against the
archived inventory before applying the live pins to old files. Otherwise an
old file could appear to be an unreviewed live dependency. The first changed
paths were `demos/horizon-lab/drive-app.js` for racing, `demos/block-arena-lab/index.html`
for combat and `demos/game-maker-lab/index.html` for creator. The latter two
select new content-addressed runtimes. Matching members still require the
full original dependency graph, including checks for omitted files.

The [proposed execution scope](../evidence/VJS-R001/proposed-targeted-browser-scope.json)
identifies the package, 13 standalone harnesses, 52 Flight checks and six labs
at 1,000 cycles each. Visual stays outside the proposal. The owner separately
[authorized this execution](../scripts/ci-pr163-authorization.json) for PR #163.
The [scope check](../scripts/ci-pr163-scope.mjs) requires the exact proposal,
changed package manifest, repository, branch, PR, base, previous head, workflow,
job, hosted Ubuntu 24.04 runner and first attempt. Material and Replay Transport
check out the actual PR head. Other jobs use GitHub's two-parent merge checkout.
The source digest covers the NUL-delimited recursive Git tree listing except
the decision file containing that digest. Its fields are validated separately.
The preflight checks the Playwright file inventory and Chromium version.

The original BUN-002 and PR #159 observations retain their producer identities.
The ALIEN fixture reverses the one workflow change in memory and verifies the
original digest. A negative control rejects the live workflow as historical
evidence. Flight still verifies every assigned shard. Endurance still checks
each lab's count and terminal report. The updated execution controls cannot
publish PR results as reusable main evidence, authorize a later PR or alter
the manual main overrides. See [PR #163](https://github.com/QSOLKCB/VANILLAJS/pull/163)
for the actual execution results. Main still needs its own qualification.

### Hosted touch cancellation

The first owner-authorized run tested `1e9407f80ff0379ddaaff53bd9a519b6a278cfa5`,
tree `0e646edb3727437d0ce48b061f9087cc5dd74a38`. [Flight preparation](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52424878438/job/162169897675)
passed 1,717 Bun tests in 222 files. All 13 standalone workflows passed.
[Endurance](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52424878190)
**EXECUTED** 6,000 cycles across six labs at seed 7337. The visual group
**REUSED** the admitted Node result with zero new cycles. Its performance
remains **ARCHIVAL**.

**FAILED** in [Flight Foundry](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52424878438/job/162171334645).
At 320 × 900, hold throttle and left for 30 ticks, then cancel both touches
through Chromium. The immediate read still reported throttle 1 and steer −1.
The harness assumed the command reply proved page dispatch. That read had no
event witness, so the original log cannot distinguish delayed delivery from
stuck controls. Across all seven workers, 36 checks passed and one failed.
The 15 remaining scenarios in that worker were **NOT RUN**. [Final verification](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52424878438/job/162175998514)
rejected the incomplete inventory. The other 20 workflows succeeded.

The [updated check](../scripts/browser-horizon-drive.js) arms a one-shot
listener after the app's listener. It snapshots the first cancellation
synchronously and allows five seconds for delivery. It requires a trusted
event, a running drive, zero held pointers and all four commands neutral at
dispatch. It then repeats the original neutral-state check. A later release
cannot repair the first sample. No runtime or packaged bytes changed.

**EXECUTED** locally in the pinned browser. The immediate read succeeded in
16 normal and 32 CPU-throttled probes. These did not reproduce the hosted
failure. The corrected check passed on source and offline builds. At 320 × 900
the 30-tick gesture and subsequent 20-tick Space press passed four times at
normal speed and four times with Chromium CPU throttling set to 8.
The source diagnostic injected throttle for one task during cancellation
and confirmed rejection of that sample and subsequent release of the key.
A separate gesture still tests the synthetic fallback. Isolated probes
accepted a deliberately early acknowledgement and rejected untrusted and
missing events. All 1,717 local Bun tests passed in 222 files. Only the
hosted workflow can establish the outcome for its own checkout.

### Recheck the package

```sh
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
bun scripts/package-authoring.mjs /tmp/vjs-r001-new-sdk
bun scripts/replay-audit-workload.mjs --check
bun scripts/verify-integer.js --check
bun scripts/donor-upgrade-workload.js --check
uv run --no-project python scripts/verify-ci-historical-evidence.py
uv run --no-project python scripts/ci_invariant_oracle.py --check
uv run --no-project python scripts/alien_math_004_oracle.py --check
uv run --no-project python scripts/alien_math_005_oracle.py --check
uv run --no-project python scripts/verify_alien_math_006.py --pins-only
```

Use an unused SDK destination. For the explicit local VJS-R001 scope only,
set `RUNNER_TEMP` to an absolute isolated directory already containing the
qualified `flight-browser` inventory and its matching headless shell. A fresh
extraction of the complete build can be supplied as the optional directory
argument. The check compares it against the generated manifest.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$RUNNER_TEMP/flight-browser/browsers"
uv run --no-project python scripts/browser-tooling.py --root "$RUNNER_TEMP/flight-browser" --verify
bun scripts/flight-browser-preflight.mjs
bun scripts/check-drive-browser.mjs
git diff --check
```

Keep [INTEROP-001 next](../ROADMAP.md#third-dimension-programme--implementation-pending-qualification).
Use the same source-bound flat tape to compare a native pose and an optional
adapter after explicit qualification. A change to the world, controller
policy or evidence authority needs its own review.
