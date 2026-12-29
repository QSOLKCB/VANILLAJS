# VJS-R004 — The Universal Controller

At 60 Hz, Block Arena can receive jump, reload and weapon change from
several devices in one tick. The [arena mapper](../demos/block-arena-lab/controls.js)
now drains every edge on that tick. The observed journal begins with
`[0,0,0,0,6,1]` at the simultaneous press. Each of the next three rows is
`[0,0,0,0,0,1]`. Source and offline Chromium agreed.

## Source and authority

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [#167](https://github.com/QSOLKCB/VANILLAJS/pull/167) | `9e9dcc99318874945bdbee0c7487fb554ceb452d` | `aaaf3c0c400e2e49286790e21f0ea7e512b3784e` |
| Runtime, regression cases and recording source | `54d1500b5fc60bf530c8d706f0df75115a1d6865` | `101ff030a6a78442253a018d50b2b6093a84453b` |

The published release remains v3.6.0. All 21 workflows on the starting
merge succeeded. [MODULES.json](../MODULES.json) retains 87 experimental
modules and the original dependency graph. The input module imports math.
The raw profile mapper remains independent. No new top-level engine export,
replay format, demo, dependency or qualification policy.

## Device boundary and defects

See the [API and migration notes](API.md#input-and-rendering) and the
[regressions](../tests/universal-controller.test.js). Nine new checks
initially failed on main, including cases for new source ownership and
bounded polling. The following failure paths now have passing checks.

| Reproduction | Previous behaviour and cause | Revised behaviour |
| --- | --- | --- |
| Hold W, remap it to fire, repeat and release | Events looked up the new action. Fire could start and forward stayed held. | Store the action at keydown and release that exact binding. Ignore inherited codes and composition. |
| Focus editable text or hide the page with movement pending | The shared adapter only watched blur. Content-editable typing could also enter gameplay. | Clear held and queued keys, suppress stale repeats and detach listeners at disposal. |
| Cancel one of two touches or cancel fire before the first tick | One boolean lost ownership. Interaction Lab marked pointerdown as a separate pending shot even after cancellation. | Track source IDs until release. Only assistive activation uses the extra fire pulse. Preserve another hold or completed tap. Block Arena retains its full cancellation rule. |
| Lose capture then cancel a pending mouse request | The drag ID was already gone, so late capture could succeed. A nonfinite drag also poisoned the next delta. | Track the requesting pointer until settlement, release owned capture and ignore invalid coordinates. [Mouse tests](../tests/mouse-look.test.js) retain both legitimate capture and late rejection. |
| Supply an empty or sparse standard sample, then hold right trigger | Array predicates skipped missing channels. A malformed armed poll could still drive other channels. | Require a complete neutral sample after invalid input. Keep button values in a private snapshot and clear them on reset or disconnect. |
| Unplug and reconnect between polls, or deny polling | ID polling could miss the interruption. A thrown browser exception could stop the frame loop. | Flight, Arcade Combat and Block Arena forward matching disconnect events and use guarded polling. Denial follows the absent-pad path. Flight discards the resume frame and disarms before motion. |
| Press a calibration button while moving an axis by 0.5 | Early return accepted the button before testing ambiguity. | Check both channel families against the confirmed centre. Invalid or ambiguous samples cannot bind. |
| Jump on both keyboard and pad, or change weapons on both pad and touch | Short-circuit evaluation skipped a second edge. A held button or pending touch could repeat on the next tick. | Drain every source before combining. The journal records one command per accepted tick. |

The standard path inspects at most 16 slots, 32 axes and 128 buttons.
The first four axes and ten buttons are required. Each controller retains
132 Float64 values (1,056 payload bytes). No host objects enter a command.
A sample cannot detect an identical reconnect without an observed gap or
a disconnect event. Callers own event forwarding, focus and pause.
[USB calibration](SUBHUNT_INTEGRATION.md#pure-gamepad-mapping) retains
±16 raw centres, the 0.22 relative activation threshold, optional D-pad
fallback and four-position hats. Profile compilation determines circular
spacing once. Steering curves, wheel zoom, screen layout and absolute editor
coordinates remain application policies. No global wheel listener was added.

## Command and replay experiment

Seed `0x524004` generates 16 sequences of 64 commands. Each case selects
signed unit movement and three booleans. The reference builds integer
channels directly from intent and the preceding jump and reload state.
For each row, keyboard actions, touch actions and a supplied standard pad
must separately equal all six reference integers, with zero tolerance.
Rotate the recording source every tick. After acceptance, overwrite the
caller's row and verify that the exported recording still owns the original.

- **EXECUTED**. 1,024 reference rows, 3,072 device comparisons. All 16
  recordings re-executed in `FPSSession`. All 16 last-tick yaw changes to
  250,000 µrad were rejected for state mismatch. The [existing journal](FPS_FOUNDATION_001.md#replay-and-source-identity)
  retains its 36,000-tick limit, simulation identity and 8 MiB bound.
- The arena uses movement milliunits, look microradians, flags and a weapon
  index. Full right stick turn is 2.4 rad/s, hence 0.04 rad per tick before
  sign and sensitivity. Apply mouse deltas once, invert pitch if requested
  and clamp to ±π before rounding. Right is +X, forward is −Z, up is +Y.
  USB device Y is positive down. Camera and SI world conventions are unchanged.
- Both retained [HORIZON drives](VJS_R001.md#the-drive) agreed at all
  120 accepted ticks within Bun. Seven rates, stalls, headless and replacement
  view matched. Reversed steering first changed X at tick 31. The 128-tick
  trusted flat-world authority is separate. The first Bun versus Chromium
  difference remains right-front slip at tick 34, absolute error
  2.220446049250313e−16. No cross-engine equality claim.

## Browser and distribution

**EXECUTED locally** using the verified 175-file Playwright 1.64.0 tooling
inventory, Chromium 156.0.8078.4 and SwiftShader. The
[diagnostic](../scripts/check-drive-browser.mjs) served a storage-denied
checkout and an extracted package at nested paths. It disabled networking
after worker activation. Both paths exercised pointer lock acquisition and
cancellation, two-finger cancellation, the simultaneous arena command,
denied polling and keyboard fallback, editable focus and replay verification.
Interaction Lab cancelled a real press before the first tick and accepted the
next tap. Flight resumed at 0 m/s with a held stick and paused on disconnect.
Gamepad readings and disconnect events were supplied. No physical controller
or native GPU qualification follows.

The Race and Game Maker exports started offline. Five expected offline
manifest probes failed, one each for HORIZON, Block Arena, Flight and the two
exports. No unexpected network requests, missing assets or uncaught errors.

The existing allowlist grew from 1,107 files and 8,671,552 bytes to
1,109 files and 8,705,154 bytes (+33,602). Both additions are the arena
mapper in source and its versioned runtime. 233 paths changed namespace.
Input copies added 19,140 bytes, raw mapping 404, Game Maker 6,544,
arena net 2,000, other apps net 473, guides 4,614, catalogue 58 and
worker 369. Manifest SHA-256
`6e7cd32d095fff73196af6def75c9e14cf042b3d76a1fa8a57aac09ec7199748`.

## CPU measurements

Ubuntu 26.04.1 x64, Linux 7.0.0-48-generic, AMD Ryzen 9 5950X.
Qualified Bun 1.4.5 `a7733435cf40429e3b35c36072769df2052b80f1`,
JavaScriptCore/WebKit `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`.
[Local benchmark](../tests/helpers/controller-benchmark.mjs), baseline first,
three warm-ups and seven timed batches of 50,000 calls per row. All five
checksums agreed. Times include loop and result handling.

| Operation | Main ns/call | Revised ns/call |
| --- | ---: | ---: |
| Press, release and consume | 57.6 | 170.1 |
| Standard flight sample | 158.0 | 164.8 |
| Capture a single axis | 156.9 | 37.5 |
| Compiled standard profile | 1,015.6 | 76.8 |
| Compiled raw hat profile | 3,089.7 | 94.5 |

Source ownership added work per transition. Standard flight checks more
channels. The raw mapper avoids rebuilding direction groups and sorting
them on every sample. These are single-host CPU observations. No render,
input latency or stable speedup claim.

## Related implementation review

Read-only comparisons of QSOLKCB Apache-2.0 sources. No code or assets
imported. [SubHunt provenance](SUBHUNT_INTEGRATION.md#source-pins-and-boundaries)
still applies to the existing raw mapper.

| Repository at inspected revision | Source | Relevant boundary |
| --- | --- | --- |
| RailShooterLab `b418df411339a4a9501afbce1049f74b8e615fe9` | `site/src/tape.js` | Change rows at tick start, 72,000-tick budget there. Keep the arena's own dense rows. |
| PhaseOne `ef4878c1a17a3562379dc45ac30e4d7e9429f608` | `src/web/input.mjs` | Clear backlog and pending controls on reset. |
| Outruin3D `ae4d135782901a22818ffa611ef169d664d67f70` | `src/raid-input.js` | Separate capture from fire and retain game-specific mouse scaling. |
| 2DLab `6aa2e914ed3771b27628222d8fe251710dec96b5` | `src/sprite-input.mjs` | Cancel only the active pointer and return capture. |
| QwakeTF `3852d20c9744350b883e38560f492a5683f2e492` | `src/input.js` | The consumer credits VANILLAJS. Preserve a 0.16 rescaled axis dead zone and separate neutral admission. |

## Reproduction and verification ledger

Use a full Git checkout for verification. Only the timing comparison uses
an exported baseline. In the [pinned local Chromium environment](VJS_R002.md#reproduce),
set RUNNER_TEMP and PLAYWRIGHT_BROWSERS_PATH to the existing isolated
tooling locations and leave CI unset.

```sh
bun scripts/js-runtime.mjs --require-qualified
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check-independent-drive.mjs
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
bun scripts/audit-docs.mjs
bun scripts/flight-browser-preflight.mjs
stage=$(mktemp -d)
tar -C dist -cf - . | tar -C "$stage" -xf -
bun scripts/check-drive-browser.mjs "$stage"
base=$(mktemp -d)
git archive 9e9dcc99318874945bdbee0c7487fb554ceb452d modules scripts | tar -xf - -C "$base"
mkdir -p "$base/tests/helpers"
cp tests/helpers/controller-benchmark.mjs "$base/tests/helpers/"
bun "$base/tests/helpers/controller-benchmark.mjs"
bun tests/helpers/controller-benchmark.mjs
```

- **EXECUTED**. Main 1,758 passes in 226 files. Revised 1,773 passes
  in 227 files with zero failures. The seeded experiment counts once
  in the regression inventory. Source, documentation, offline build,
  seven browser profiles, editor SDK query, agent catalogue, independent
  oracles, integer, donor, geometry and replay checks passed.
- **FAILED** during development. Sandboxed subprocess pipes failed twice
  on main. Exporting a plain archive then lacked Git objects for two
  provenance checks. A full local clone with working pipes passed.
  A focused run hit Bun's default five-second timeout on the 36,000-tick
  replay. The prescribed 120-second timeout passed. Seven changed live
  source pins were stale before review. Updated those pins and added the
  mapper. No frozen input changed.
- **ARCHIVAL**. CI historical evidence and RTX archive integrity checked.
  Original Node/V8 observations remain historical.
- **REUSED**. No local claims of browser reuse. Zero historical cycles locally.
- **NOT RUN** locally. Hosted jobs, physical USB and touch devices, owner
  hardware and protected-main checks. The PR records current hosted results
  and exact delivery identities separately. A later merge requires separate
  verification. The next planned presentation work remains INTEROP-001.
