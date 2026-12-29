# VJS-R003 — The Physics Foundry

The [movement solver](API.md#collision) lets a body slide across a seam.
A closed segment still detects the same edge. The [physics regressions](../tests/physics-foundry.test.js)
exercise both interpretations in the existing engine.

## Source and scope

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [#166](https://github.com/QSOLKCB/VANILLAJS/pull/166) | `480ffc3c5a19d37e766d1fe717726213efd6096f` | `bc880dc19f22a0ad5ac407f1c09654c78dfd5b81` |
| Runtime, generated exports and new recording pin | `8a05274c5479f1f65fb3c56547b33ba1d407f1f6` | `d5874cbc5e5d01a0d2aa0abbaf7216dd7b6f0525` |

All 21 workflows on the starting main succeeded, including
[Flight](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52457393413)
and [Endurance](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52457393431).
The published baseline remains v3.6.0. The catalogue still has 87 experimental
modules. Only the collision description changed. No dependencies, public
exports, game worlds, replay formats or rendering adapters were added.

## What failed and why

The first eleven regression cases all failed on main. The following cases
use SI units, right-handed +Y up, −Z forward, xyzw orientations and positive
half-extents. All now pass.

| Case | Failure mechanism | Correction |
| --- | --- | --- |
| A cube of half-width 0.5 glides from (−1, 0.5, 0) to (1, 0.5, 0) over a tile beginning at X = 0 with top Y = 0 | A parallel axis counted boundary equality as interior. The solver stopped at X = −0.500001. HORIZON rails and flight bodies could snag. | Require entry into the open expanded volume. A single edge graze is free. The closed segment cast still hits at fraction 0.25. |
| Short sweeps | Absolute cutoffs ignored 2⁻⁴¹ m of travel or the entire 10 m path over 10⁻¹¹ s | Use exact zero for parallel motion. Consume every positive remainder within the slide budget. Keep inward contact at the endpoint. |
| Two opposing faces leave 0.2 µm of clearance | The 1 µm separation bias pushed the centre into the opposite wall while reporting success | Place the centre on the contact plane and limit the bias to the nearest opposing bound. This also applies during initial recovery. |
| A body approaches a 1 m/s moving wall at 10¹⁷ m/s in a numerical stress test | Subtracting the relative speed left zero | Assign the surface speed along the contact axis. Preserve tangential speed. |
| Scalar movement overflow or malformed geometry | The scalar path could return infinity or accept invalid geometry | Validate scalar and rectangular travel through the same path. Both now require 1–32 slides. Use the defaults and check `truncated`. |
| Apply an overflowing force and a valid torque to a 0.5 kg body | Integration threw after altering velocity, spin and pose | Compute both velocities, orientation and collision response before committing the mutable flight body. |
| Indexed query with a changing Y coordinate, or changing collider ID | Duplicate coordinate and ID reads could change the query or return a different identity | Read each index once and share the same segment between broad and narrow phases. Validate and use one collider ID. |
| Target offset by 10⁻⁷ m at 100 m and turn rate zero | The dot product rounded to one. The shot acquired an unintended X component near 10⁻⁹. | Skip guidance entirely for zero turn rate. Positive rates use a double cross and atan2 to measure the turn. |

An initial small-angle fix kept an arbitrary fallback axis for tangents below
10⁻¹². A target 10⁻¹¹ m below boresight at 100 m then steered sideways.
The fallback now applies only for a zero tangent. The regression checks a
−10⁻¹⁴ Y component with absolute tolerance 10⁻²⁴ and zero X. A separate
getter test caught five reads of a single ID in the old index.

The [vehicle](VEHICLE3D_API.md#contacts-and-solid-barriers) keeps its
conservative chassis cube. The frozen recipe fixes the radius and local
mounts. Suspension lift never rotates the body, so it can reuse the four
rotated end offsets and the up direction. Surface sampling still observes
the corrected position. The dynamic model and 1/240 s quantum are unchanged.

## Independent checks

The [reference generator](../tests/helpers/physics-reference.mjs) constructs
a wall at a chosen impact fraction instead of searching for the first hit.
Seed `0x524003` gives 1,024 cases, 170 or 171 per signed axis. At 1/32 s
the relative travel is 1–4 m and the fraction is one of 1/8 through 8/8.
The platform moves at up to 8 m/s per axis. Body half-extents are 1/8 to 1 m.
The expected post-contact normal position is the face offset by half-width
and separation, plus the full platform translation. In its rest frame,
specific kinetic energy drops by half the squared normal approach speed.

Each case also ends a projectile's lifetime exactly at impact, reverses the
order of 18 indexed boxes including equal-time twins, and advances a free
rigid body 1–16 times. With constant acceleration, the displacement is
`n h v₀ + n(n+1) h² a / 2`. A constant principal-axis spin rotates through
`n h ω`. These checks use binary fractions to isolate roundoff.

| Maximum absolute error in Bun | Observed | Limit |
| --- | ---: | ---: |
| Contact and projectile time, s | 0 | 1e−14 |
| Body position, m | 3.553e−15 | 1e−12 |
| Velocity, m/s | 0 | 1e−12 |
| Specific energy, J/kg | 0 | 1e−10 |
| Projectile and free flight position, m | 0 | 1e−12 |
| Quaternion component | 3.331e−16 | 1e−13 |

All cases passed. Neither traversal missed an expected candidate. Extra
tests check the 240-substep airborne chassis against gravity and the
geometric sum of damped principal spin, and vertical ballistics against
continuous motion through touchdown. General rigid-body pairs, mesh or
rotating obstacle contact and arbitrary extreme floating-point inputs
remain outside this scope. The skin is a bias, not physical compliance.
Check truncation and apply the documented recovery policy.

## Replay and browser observations

Both original [R001 receipts](VJS_R001.md#the-drive) retained their source
identity and matched all 120 states and events in Bun. The same fixed inputs
at 30, 60, 90, 120, 144, 165 and 240 Hz, headless, stalled (350 ms discarded)
and with the replacement view agreed. Steering reversal still first changes
X at tick 31. The flat-world limit remains 128 accepted ticks.

- Bun trace SHA-256 `8490fb829149f38a04c3f8e76198c157dc3c6689e1ce2b73b875a6f232103f89`.
- Chromium source and extracted trace SHA-256 `a57e0b10cac855a2671f426dcf1976c8491dc9a1cec8f34dbd01421ab2f36902`.
  The first difference between runtimes remains right-front slip at tick
  34, absolute error 2.220446049250313e−16. No cross-engine equality claim.

**EXECUTED** locally in Chromium 156.0.8078.4, SwiftShader and the pinned
Playwright 1.64.0 inventory. Both workshops passed seam, rollback, lift,
indexed cast and zero-turn checks. The platform struck at 0.5 s. The straight
shot hit at fraction 0.5 of tick 100. Source denied storage. The extracted
build, Race and Game Maker exports reloaded at nested paths offline. The
three optional manifest probes still logged one failed request each.
No unexpected missing assets, off-origin requests or uncaught exceptions.

## Reproduction and cost

Use a full Git checkout. The script below runs the measured baseline in a
temporary tree. For Chromium follow the [pinned local extraction procedure](VJS_R002.md#reproduce)
with the rebuilt distribution.

```sh
bun scripts/js-runtime.mjs --require-qualified
bun tests/helpers/physics-reference.mjs
bun scripts/check-independent-drive.mjs
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
base=$(mktemp -d)
git archive 480ffc3c5a19d37e766d1fe717726213efd6096f modules scripts | tar -xf - -C "$base"
mkdir -p "$base/tests/helpers"
cp tests/helpers/physics-benchmark.mjs "$base/tests/helpers/"
bun "$base/tests/helpers/physics-benchmark.mjs"
bun tests/helpers/physics-benchmark.mjs
```

Ubuntu 26.04.1 x64, Linux 7.0.0-48-generic, Ryzen 9 5950X.
Bun 1.4.5 `a7733435cf40429e3b35c36072769df2052b80f1`,
JavaScriptCore/WebKit `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`.
[CPU diagnostic](../tests/helpers/physics-benchmark.mjs) medians in ns per
call, three warm-ups and seven timed batches per row, baseline run first.

| Operation | Calls/batch | Main | Revised |
| --- | ---: | ---: | ---: |
| Rectangular slide, 16 boxes | 5,000 | 6,397 | 2,914 |
| Cube slide, 16 boxes | 5,000 | 4,597 | 2,881 |
| Free rigid-body step | 20,000 | 612 | 663 |
| Indexed cast, 16 boxes | 5,000 | 5,998 | 5,255 |
| Straight trajectory, 32 ticks | 500 | 201,563 | 108,680 |
| HORIZON vehicle, one 120 Hz step | 500 | 82,729 | 75,149 |

All six accumulated results agreed. The free-body step cost more. An earlier
exploratory indexed measurement went the other way (6,474 to 6,837 ns).
Treat timings as local observations. No rendering or stable speedup claim.

## Verification ledger

- **EXECUTED**. Baseline 1,743 tests in 225 files. Revised 1,758 tests in
  226 files, zero failures. The 1,024 cases count once within this inventory.
  Checked 87 module contracts, the editor SDK import, both export archives,
  integer, donor, geometry and replay workloads, CI invariant and ALIEN
  004/005 oracles, ALIEN 006 source pins, and the agent catalogue.
- **EXECUTED**. The offline allowlist still yields 1,107 files. Bytes went
  from 8,657,926 to 8,671,552 (+13,626). Runtime copies added 7,193 bytes,
  HORIZON exports 3,715, five guides 2,699 and the catalogue 19. There were
  248 content-addressed path changes and 36 files with different bytes.
  Manifest SHA-256 `5f4df5b6a5c5ad53f1e61073d4102f0b0f23a15228c8a6b58788099ed022a018`.
- **ARCHIVAL**. CI and RTX archive integrity checks passed. Original
  Node/V8 observations remain in their historical domains.
- **REUSED**. No historical browser results claimed by local checks.
- **FAILED**. Baseline counterexamples and the intermediate tiny-turn failure
  above were corrected and retested.
- **NOT RUN** locally. Zero historical browser cycles, no personal GPU or
  protected-main dispatch. The PR records the final hosted counts and
  source binding separately under [routine verification](../AGENTS.md#routine-pr-verification).
  A protected-main result requires its own exact merge proof.
