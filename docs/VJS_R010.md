# VJS-R010 — The Audio Bridge

**Experimental · 30 December 2026.** The [CHIP-AUDIO lab](../demos/chip-audio-lab/index.html#bridge-title)
can edit and replay native effects and prepared Demolab cartridges.
The [public contract](AUDIO_BRIDGE.md) explains the two bank types, exact
frame clock, numerical rules and file limits. The engine runs without a
device, browser or external renderer.

## Source identity

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [PR #173](https://github.com/QSOLKCB/VANILLAJS/pull/173) | `53fc1fa25b4e3f4fce9081147e652c20a794ffc2` | `1bd80aec2d9a1b0fb42bd8d0a96b2cad1194a197` |
| Engine, tests and Rust fixtures | `ec57d2da3fadaf21987cecc5a7a53afbb372cadc` | `0df07d4048295026e92eac249a7e126fb8e6714d` |
| Runtime including lab | `a74039e7e5939ea48ebf340a5f0569c6a59365a7` | `660c3aa4d6e23b014c5e441f7705b69204d46ba8` |

## Independent reference

Demolab 2.0.1 by QSOL-IMC, Trent Slade and contributors, Apache-2.0,
commit `c7db817bc27b9d4e8434c5ff74847778ab21e912`, tree
`a04c0176e83cbd0c8f963e5b5afed81974c3ae60`.
See [NOTICE](https://github.com/QSOLKCB/Demolab/blob/c7db817bc27b9d4e8434c5ff74847778ab21e912/NOTICE),
[cartridge layout](https://github.com/QSOLKCB/Demolab/blob/c7db817bc27b9d4e8434c5ff74847778ab21e912/docs/CARTRIDGE.md)
and [bank admission, event queue and integer mixer](https://github.com/QSOLKCB/Demolab/blob/c7db817bc27b9d4e8434c5ff74847778ab21e912/src/cartridge.rs).
The local sibling checkout was older. The independent runs used a
separate build of that published commit with Rust 1.90.0 and frozen
offline dependencies. No Demolab runtime or source is redistributed.

The [original effect recipes](../tests/fixtures/audio-bridge/bank.json)
produce a 675-byte DMLB bank with 21,696 bytes of decoded PCM. The two
WAVs in the fixture are single-play outputs of that CLI, one complete
pass each. The fixture and generated effects are Apache-2.0.
The [10-command log](../tests/fixtures/audio-bridge/events.json) spans
8,193 frames. At frame 13 three simultaneous impacts deliberately
overload the output. The rotor-like relay loops, changes pan at frame 317
and restarts on the same frame as a global stop at 4,609.

**EXECUTED.** Rust agreed at blocks 1, 128, 317 and 4,096. Bun also
checked 127. The [reference report](../tests/fixtures/audio-bridge/reference.json)
records four simultaneous voices, one replacement, peak magnitude 32,768
and 133 clipped channel samples. Rust accepted the normalized JavaScript
log as well. The following are SHA-256 digests.

| Object | Digest |
| --- | --- |
| Complete bank | `8457183cb8b8ef5cc32f8659afa9e8a624ff76ae79683d110ffa2379aab24cbc` |
| Normalized event log | `64067b6e425aaab0fc4dcd0826b0ce0de492bcc0ad824a59db32afcecc88bc3e` |
| 32,816-byte stereo WAV | `f96ce2004d978ba35fd7e28fe31f8774c86aa6c25f087e8d7c29a271d4ff348f` |

## Why a bridge

The existing audio2d and CHIP-AUDIO scores bind their own synthesis
rules and return mono and stereo respectively. Neither owns a bank of
prepared clips or a game command log. The new pure module depends only on
those two modules. Games can submit commands online before each pull or
open a saved log. They keep the asset recipes and the mapping from game
events to slots. The lab uses the same interface for native and Demolab
runs. No score implementation, soundtrack, vehicle audio, existing
effect player or gameplay replay authority changed.

The full bank hash separates runs with the same asset names but
different sample data or loop policy. Plain native recipes need no WAV
files. Demolab requires the small cartridge **and** one local WAV per
ID. The bridge checks the envelope and those prepared outputs.
Only the upstream compiler can independently regenerate the embedded
recipes. No URL resolution, file-system access or persistent state lives
in the mixer. There is no dependency on Wasm or a Rust installation.

One 60 Hz tick maps to 800 stereo frames. Fractional frames per tick are
handled with absolute integer positions. Simulation pauses or discarded
catch-up time add no commands. Pulling more data advances only that
cursor. Rendering and exporting use separate cursors. A per-capture
ceiling bounds history even if the caller drains every pending event.
The bounded log is stricter than an indefinitely replenished live queue.

## Faults and observations

- **Late playback.** The former lab waited for device resume before
  creating a source. A focus change during that wait could let the
  phrase start after the user had left. Start a run, hold resume, blur
  and release the promise. Both players now share a cancellation counter
  and disconnect their source. The [browser regression](../scripts/check-audio-bridge.mjs)
  observed zero late starts after a real resume in both environments.
- **Independent checks.** The [Bun regression](../tests/audio-bridge.test.js)
  walks command history backwards for each frame, determines clip age
  by subtraction and scales samples using BigInt division. All 1,024
  seeds matched exactly in live partitions and after JSON replay.
  The comparison uses the original synthesizers as its source PCM.
  A pan mutation changed the WAV. Invalid commands left state intact.
  Header, manifest, digest, sidecar, over-budget and ownership cases
  include caller mutation while asynchronous preparation is pending.
- **EXECUTED in pinned Chromium.** Playwright 1.64.0 and headless
  Chromium 156.0.8078.4 on Linux. A project-relative checkout with
  storage denied and a separately extracted, service-worker-controlled
  package with networking disabled both exported the Rust reference
  WAV and normalized log. Each added zero requests during audio
  interaction. The edited native capture, with another impact at tick
  60, saved and reopened identically in both. WAV SHA-256
  `80d96a86c14cc106ec3e0a885137c1f03d37e77dc8ca7271219e25ae3195b3d2`.
  A missing clip or wrong bank left the previous recording usable.
  The original NTSC filtered phrase exported 576,044 bytes. Layout
  was checked at 390 and 1,360 CSS pixels. The broader harness still
  observed its six expected offline registrar probes across the lab
  and two exported projects.
- **FAILED attempts.** The first full suite had 1,862 passes and one
  failed capsule test. Python reported disk quota exceeded in system
  temporary storage. During the same run a browser repeat timed out
  waiting for the animation lab download. The exact cause of that
  timeout is unknown. The unchanged browser checks passed with scratch
  space on the workspace volume. No assertions or timeouts changed.

## Local CPU and distribution

Ubuntu 26.04.1 x64, Linux 7.0.0-48-generic, AMD Ryzen 9 5950X.
Qualified Bun 1.4.5 `a7733435cf40429e3b35c36072769df2052b80f1`,
JavaScriptCore/WebKit `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`.
The [local measurement](../scripts/check-audio-replay.mjs) used the
prepared 8,193-frame fixture, four warm-up batches and nine measured
batches. Medians include output allocations and exclude preparation,
device playback and browser orchestration.

| Operation | Calls per batch | Median per call |
| --- | ---: | ---: |
| Open and validate log | 256 | 3.27 µs |
| Detached snapshot | 512 | 0.25 µs |
| Complete stereo PCM | 24 | 242.00 µs |
| Complete WAV | 24 | 254.12 µs |

The source entry, public package and editor runtime all produced the
reference WAV. The offline package grew from 1,133 files and 10,946,656
bytes to 1,137 files and 10,988,784 bytes (+42,128). The four additions
are the 10,760-byte module, its editor copy, the lab adapter and the API
guide. The existing HTML, player wiring, catalogue and guides changed.
The fixture bank, reference clips and tooling remain checkout-only.
Manifest SHA-256
`ae2900444d407d881a61e5099945b87f29782fe17cef64d10b67437160908887`.

## Qualification boundary

- **EXECUTED.** The full unchanged Bun inventory with workspace
  temporary storage passed 1,863 tests across 236 files with zero
  failures. This includes seven new tests. The audio and soundtrack
  subset separately passed 54 tests across 10 files. Syntax, source
  imports, 92 module contracts, two research experiments and 13 agent
  workflows passed. All seven local browser plans had no closure issues.
  The independent drive, numerical references, Three.js provenance,
  editor SDK packaging and signed-coordinate grid smoke check passed.
- **ARCHIVAL.** CI historical evidence and RTX 001–005 integrity checks
  passed. Original Node/V8 observations remain historical. **REUSED**
  locally none. Zero historical browser cycles.
- **NOT RUN.** No physical device, hardware runner, audio latency,
  long-duration streaming or additional browser engine was qualified.
  GitHub-hosted results belong to the assigned PR and its exact head.
  Post-merge checks, owner review and release remain separate.

VJS-R011 is the proposed next refinement. Keep tool discovery separate
from the mixer and retain the upstream recipe compiler as the authority
for Demolab content.

## Reproduce

```sh
bun scripts/js-runtime.mjs --require-qualified
bun test --timeout 120000 ./tests/*audio*.test.js ./tests/soundtrack*.test.js
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
bun scripts/check-audio-replay.mjs
bun scripts/check-independent-drive.mjs
```

With a verified browser inventory under `$RUNNER_TEMP/flight-browser`
and its browser path configured, run the targeted local check.

```sh
bun scripts/flight-browser-preflight.mjs
stage=$(mktemp -d)
tar -C dist -cf - . | tar -C "$stage" -xf -
bun scripts/check-drive-browser.mjs "$stage"
```

For independent regeneration, build the pinned Demolab checkout in
separate scratch space with `cargo +1.90.0 build --frozen --offline --release`
and its cached dependencies. Then run the [reference check](../scripts/check-audio-reference.py)
from this checkout.

```sh
uv run --no-project python scripts/check-audio-reference.py /path/to/demolab
```

To test the reverse direction, open `switch.dmlb`, `impact.wav` and
`relay.wav` together from [the fixture directory](../tests/fixtures/audio-bridge).
Load `events.json`, save the log unchanged and pass that saved path as
the second argument. The CLI comparison is optional for consumers.
