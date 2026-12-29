# VJS-R012 — The Final Qualification

**Local engineering record · 30 December 2026 · review candidate.** The
same 120 HORIZON commands produced matching state and event traces under
nine schedules in qualified Bun. The first deliberate steering change
altered the state at tick 31. An offline build from committed files matched
the working distribution exactly. Release approval stays with the owner.

## Revisions and scope

| Work | Commit | Tree |
| --- | --- | --- |
| Main after [PR #175](https://github.com/QSOLKCB/VANILLAJS/pull/175) | `19754bd51b41885c09da6c7bf3285daa07c42299` | `b743028d1e05ac0c4a9eb394b203e10d11f87cc7` |
| Offline verifier and negative cases | `93565cdba214a939d62373b3913f67f5dbb9e085` | `e6487c67360ff9cf1a8362b7ff79f04c23c55284` |
| Integrated experiment and tests | `5c6235e0d22544143f0f009c9d9356c6258fc267` | `7ccaedfa54bea128db447ad2af7eb0eee770b47c` |
| Staging, numerical results and local qualification | `a76e60817e10a8d46dc5d6fac7a1de8184d07769` | `7a2f46bc9e34564648f441154f28bc0ccc562e90` |

The PR records the documentation and hosted scope commits separately.
The merged R011 tree matched its scoped head. All 23 workflows there
and all 20 on merged main succeeded. The [v3.6.0 record](../ROADMAP.md#the-refinement-phase)
is historical. This change leaves the 92 experimental modules, 52 recipes,
two research entries, native runtime, public package allowlist and dependency
graph unchanged. The private package version does not select a release tag.

## What ran together

[The CPU experiment](../scripts/check-refinement.mjs) records the actual
[HORIZON input](../scripts/independent-drive.mjs) once. The Agent Engine
receives 120 one-tick segments. A direct [REPLAY-AUDIT-001](REPLAY_AUDIT_001.md)
plan uses the same commands, arcade preset, default spawn, zero-height
plane, unit friction and automatic gears. The agent's reviewed module build
is `e6b640fe6e4363bde09502806a67eb29150f3835`. The original HORIZON
fixture starts moving and has a separate identity. Comparing the two
vehicles' final positions would test different initial conditions.

Each schedule checks the direct vehicle against the sealed reference
after every 1/120 s tick. It compares inputs, complete state digests,
events and terminal identity. The 128-tick limit and trusted flat world
remain in force. No terrain mesh, animation or sound can feed back into
this simulation. The resulting trace SHA-256 is
`9b44748d88c0ea1bb84ea38e856d5052ae768ac4dea8be671bbe356f11f506f1`.

| Schedule | Draws | Accepted ticks | Paused / discarded time |
| --- | ---: | ---: | --- |
| Headless | 0 | 120 | 0 / 0 |
| 30, 60, 90, 120, 144, 165, 240 Hz | 30, 60, 90, 120, 144, 165, 240 | 120 each | 0 / 0 |
| Uneven, disabled, paused and stalled | 56 | 120 | 2 s / 350 ms |

- All 905 draw callbacks sample the existing [World Foundry lift](ANIM_001.md)
  at the latest accepted tick. For the [admitted ramp](ASSET_001.md),
  add two 3 m links at absolute angles of half and one quarter degree per
  tick to the anchor (2.5, 1.5, −4) m. Use +Y up, −Z forward, right-handed
  rotations and xyzw quaternions. Peak tip component error was
  5.96 × 10⁻⁸ m against 2 × 10⁻⁶ m.
- An independent clock replays the command edges in 1,024 seeded cases
  (seed 5,390,354). They vary fractional frame lengths, gain, pan and
  pull boundaries around a pause and 450 ms stall. The catch-up cap is
  12 steps. Each changed command marks the **start** of its accepted tick
  with a single diagnostic impulse. At 48 kHz, commands 1, 31, 55 and 79
  start at frames 0, 12,000, 21,600 and 31,200. The independent stereo
  reference uses full level `100 × gain` and attenuated level
  `gain × (100 − |pan|)`. All other samples must be zero. The round-tripped
  [audio logs](AUDIO_BRIDGE.md) matched exactly in 24,721 blocks covering
  49,152,000 stereo frames. These are CPU cases, zero browser cycles.
- [Faults](../tests/refinement.test.js) include an early sample, swapped
  channels, a one-tick pose lag and a non-finite attachment. Steering
  +1 changed to −1 at tick 31 gave the first command **and** state
  difference there. Replacing this input inside the old receipt produced
  `FAILED / MISMATCH`. The unaltered receipt verified all 120 ticks.

## Independent references

| Reference | Local result | Limit |
| --- | --- | --- |
| [R002](../tests/helpers/math-reference.mjs), 1,024 cases | Peak rotation error 8.88 × 10⁻¹⁵, inverse 2.84 × 10⁻¹⁴, editor 0.000337 px rounded up | 10⁻¹², 10⁻¹¹, 0.01 px |
| [R003](../tests/helpers/physics-reference.mjs), 1,024 cases, 1/32 s | Peak position error 3.55 × 10⁻¹⁵ m, orientation 3.33 × 10⁻¹⁶, time and energy error zero | 10⁻¹² m, 10⁻¹³, 10⁻¹⁴ and 10⁻¹⁰ |
| [Material sampler](../scripts/material-reference.py) | Six Decimal samples, peak linear error 2.22 × 10⁻¹⁶ | Below 10⁻¹² and exact RGB8 |
| [Terrain](../scripts/check-terrain-region.mjs) | Seed 876, 121 tiles, opposite traversal, full and coarse geometry, packaged and editor copies | Equal digests |
| [Demolab](VJS_R010.md) | 2.0.1 CLI from `c7db817bc27b9d4e8434c5ff74847778ab21e912` reproduced the 8,193-frame effects fixture, ten events and 133 clipped samples | Exact WAV and normalized event bytes |
| [QGAME](../scripts/qgame_math_001_oracle.py) | 81 matrices, 3,888 affine states, 6,561 products, 32 events, 384,000 PCM frames and two Decimal trajectories | Existing oracle checks |

Packaging parity and reverse traversal check consistency. The separate
references above supply the numerical comparisons. R003 uses a different
integration step from the drive.

## A verifier defect and two levels of checking

Appending a comment to the generated worker and updating only its
manifest length and digest passed the previous verifier on a disposable
copy (11,021,723 bytes). It extracted the correct embedded inventory and
version without checking the rest of the code. The [verifier](../scripts/verify-offline.js)
now reconstructs the complete expected worker from the trusted template
and independently checked rows. The same modified worker fails. The
[package tests](../tests/offline-qualification.test.js) also reject
symlinks, duplicate or reordered rows, extra files, wrong versions and
unexpected manifest fields. Use the current builder to regenerate an
older hand-edited manifest.

A self-consistent manifest alone cannot establish which application
bytes were intended. The [staging tool](../scripts/qualify_refinement.py)
requires a clean tracked checkout, rebuilds trusted HEAD in a temporary
directory and compares every file and directory with local `dist/`.
It never imports the candidate. A same-length substitution or a stray
file introduced by a recursive copy fails this second comparison.
Use a trusted local repository and keep the inputs stationary throughout.
This is a repeat build with the same builder. It does not independently
audit that builder or authenticate a Git author.

The first SDK probe incorrectly assumed a closed upper bound. The
[editor contract](CHUNK_GRID.md) is half-open. The corrected extracted
SDK probe finds index 0, ring 0 at −Number.MIN_VALUE and nothing at zero
for a box spanning [−8, 0) on X. The extracted Agent SDK verifies against
checkout bytes and locates its example's first changed state at tick 31.

## Distribution

Before and after R012, **1,141 files / 11,021,691 bytes**, excluding
`manifest.json`. Manifest SHA-256
`a00da890486071e1ae4b0a67c68ad0fc1333e44e90a2cffb6d5ecebd1bf82bd5`.
Two clean builds gave identical ZIP bytes. ZIP counts include the manifest.
Each archive stores the files verbatim, sorted with fixed metadata.

| Local output | Entries | ZIP bytes | SHA-256 |
| --- | ---: | ---: | --- |
| offline.zip | 1,142 | 11,463,038 | `7e29bfc5c6ca2b3fb1cc5e7c87e19a11451d6d84be8b1f2381fd414334835bb2` |
| agent.zip | 29 | 207,047 | `4f3225c0e220e72fc9314a7b99dc50f12af81ffadea080c5c4d7198fef93be32` |
| authoring.zip | 6 | 33,218 | `4b9bdceab80ec8176c56f3fc5fa7a1567fffed6689fab4b41fba7d00476744ff` |

The staging command reads back each archive before copying to a new
destination. Treat an interrupted output without a complete, matching
`qualification.json` as incomplete. The report includes CPU observations,
commit, tree and file identities. Timing data varies between runs. The
report, test fixtures and checkout tools stay out of the site.

## CPU measurements

Linux x64 7.0.0-48-generic, AMD Ryzen 9 5950X, Bun 1.4.5
`a7733435cf40429e3b35c36072769df2052b80f1`, JavaScriptCore/WebKit
`d6375c72affe0f70222cdcb45012b10f0bf3a9d5`. Local medians, no
performance threshold or GPU speed claim.

| Work | Warm-up and samples | Median |
| --- | --- | --- |
| Standard controller read | 3 + 7 batches of 50,000 | 76.4 ns |
| One vehicle / four, per car per tick | 3 + 7 full traces | 80.48 / 80.71 µs |
| Headless / 60 Hz / irregular inspection per tick | 3 + 7 full traces | 139.51 / 144.54 / 139.79 µs |
| Skinned ramp | 240 poses then 9 batches of 480 | 22.10 µs |
| Checker / stone sample | 4 + 9 batches of 4,096 | 220.8 / 280.9 ns |
| Build 121 tiles / one ground sample | 4 + 9 batches of 1 / 4,096 | 6.405 ms / 0.118 µs |
| Mix 8,193 frames | 4 + 9 batches of 24 | 258.50 µs |
| Agent terrain / drive / compare / verify | 4 + 9 per example | 0.307 / 8.407 / 17.153 / 9.084 ms |

The drive benchmark used the integrated experiment commit and original
HORIZON model. Its process peaked at 85,552 KiB RSS. Inspection includes
state hashing. The separate Agent example has 60 ticks.

## Verification ledger

- **EXECUTED locally** · All 1,879 Bun tests in 240 files passed. Source validation
  covered 798 JavaScript files and all 13 agent workflows. Seven browser
  dependency plans had zero issues. Five Python staging tests passed.
- **EXECUTED locally** · Pinned Playwright 1.64.0, Chromium 156.0.8078.4,
  headless SwiftShader. The existing [browser check](../scripts/check-drive-browser.mjs)
  exercised project-relative source with denied storage, extracted offline
  site, race and maker exports, and isolated Agent SDK. It exercised
  touch cancellation, controller changes, the optional adapter and native
  fallback, import, animation, materials, terrain and effect replay.
  The expected failed offline registration probes were counted separately.
  There were no unexpected requests or page errors.
- **Runtime limit** · The original HORIZON source and offline Chromium
  trace matched each other. Bun versus Chromium still first differed at
  tick 34 in `state.wheels.1.slip` by 2.22 × 10⁻¹⁶. Claims of exact
  floating replay apply only within the measured runtime.
- **ARCHIVAL** · Verified historical CI integrity, RTX 001–005 records,
  COMMENT-001 and preserved archive hashes. Original Node/V8 observations
  retain their own identities. Local **REUSED** count was zero.
- **NOT RUN locally** · Historical endurance reruns, physical GPU,
  controller and audio hardware, other browsers and cross-platform
  timing. The scoped PR record tracks hosted checks independently.
  Post-merge validation requires the actual reviewed main tree. No
  admission, promotion, signing, tag or publication is part of this tool.

## Reproduce

Use a full checkout, qualified Bun, Git and Python 3.12+ via uv (observed
3.13.14). The staging directory must be new, with an existing parent
outside `dist/`. The staging command is a CPU and distribution check.
The full regression and browser steps remain separate.

```sh
bun scripts/js-runtime.mjs --require-qualified
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
bun scripts/check-refinement.mjs
bun scripts/check-independent-drive.mjs --bench
uv run --no-project python -m unittest tests.test_qualify_refinement
uv run --no-project python scripts/material-reference.py --check
uv run --no-project python scripts/qgame_math_001_oracle.py --check
out=$(mktemp -d)
uv run --no-project python scripts/qualify_refinement.py "$out/review"
uv run --no-project python -m zipfile -e "$out/review/offline.zip" "$out/site"
uv run --no-project python -m zipfile -e "$out/review/agent.zip" "$out/agent"
bun scripts/agent.mjs verify "$out/agent"
bun "$out/agent/scripts/agent-run.mjs" < "$out/agent/examples/compare.json"
```

With the existing isolated [pinned browser tooling](BROWSER_CACHE.md)
configured, run `bun scripts/flight-browser-preflight.mjs` and
`bun scripts/check-drive-browser.mjs "$out/site"`. With the separately
built [R010 reference CLI](VJS_R010.md), run
`uv run --no-project python scripts/check-audio-reference.py "$DEMOLAB"`.

Before release, review the scoped results, outstanding device coverage
and version choice. Repeat staging on the selected main commit and
compare archive digests. Investigate any drift before publication.
Preserve the [authority rules](CI_INVARIANT_002_AUTHORITY.md) and the
separate owner decision on evidence promotion.
