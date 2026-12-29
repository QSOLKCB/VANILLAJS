# VJS-R011 — The Agent Engine

**Experimental · 30 December 2026.** The [Creator Hub](../demos/creator-hub/index.html#agent-engine),
checkout CLI and portable SDK now accept the same [versioned requests](AGENT_ENGINE.md).
In the comparison example the two drives have identical first 30 ticks.
At tick 31 the steering commands are 0.05 and −0.05. The first differing
authoritative state digest occurs at that tick too. Changing the second
command to 0.05 removes both differences.

## Revisions

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [PR #174](https://github.com/QSOLKCB/VANILLAJS/pull/174) | `e6b640fe6e4363bde09502806a67eb29150f3835` | `609a9edb5114977bc47965df38fd9a04fccc96d1` |
| Native API and tests | `65a1e72a11d960ebac380212c284d85dbf3077d7` | `8a4dc8facc2d07fad50a54d4167bef0562893a53` |
| Discovery, SDK and CLI | `ea8ce3f52d4bfd84a1e42ec9c39c6682d3f61d07` | `b64de5d383bde43e2c7d4a819b6eb600011aaa89` |
| Runtime including Creator Hub | `e6bcbd82480b7d0b62ec5b904f892b7f12b16806` | `b465fe7b61dd2531b84a7b01d09aebd4992a29f2` |

The R010 merge matched its scoped PR tree. v3.6.0 remains the latest
release. The engine source for flat racing is pinned to the R010 merge.
No files in modules/ changed. The 17-module closure has SHA-256
`c31d3958e178454c9d861969f3cc54e2d74017cb30ab077f6d50cddea39e777f`.
The separate SDK manifest binds the added API, runner and documentation.
Build provenance is a declaration, distinct from byte verification and
from authority to publish.

## Architecture and references

The original 13 workflows describe ways to use the engine. They cover
only part of its public surface. [Discovery](../scripts/agent-catalogue.mjs)
joins them with [MODULES.json](../MODULES.json), static import and export
scans, directly importing tests and the live operation contract.
The 170 records comprise 92 experimental modules, 52 recipes, two
research entries, seven API index files, 13 workflows and four
operations. No second hand-maintained module registry was added.
Optional dynamic imports stay visible separately. No operation executes
a discovered validation command, loads an input-specified module or
writes to an input-specified path. Only the explicit host packaging
command accepts a new destination.

The [adapter](../api/agent/index.js) calls terrain-region, vehicle3d and
replay-audit. It uses the existing trusted flat plane, automatic gears,
120 Hz tick and 128-tick ceiling. A compact input expands into complete
commands before simulation. Verification independently supplies the
pinned build and re-executes the whole racing receipt. Comparison reports
the first input and state differences separately and never compares
different accepted tick numbers. A comparison can succeed while finding
a mismatch. A verification mismatch fails the CLI. The separate terrain
operation samples full ground with an independent visibility radius.
There is no course, world streaming or renderer authority in this API.

The following local QSOL-IMC checkouts informed the design. Both are
Apache-2.0, Trent Slade and contributors. No donor code, data, models
or binaries were copied.

- [3DLab agent protocol](https://github.com/QSOLKCB/3DLab/blob/8c5623ec22029657bf5d4cb6fd26a406a0a44343/site/agents/api.js),
  [SDK](https://github.com/QSOLKCB/3DLab/blob/8c5623ec22029657bf5d4cb6fd26a406a0a44343/site/agents/sdk.js)
  and [Rust host](https://github.com/QSOLKCB/3DLab/blob/8c5623ec22029657bf5d4cb6fd26a406a0a44343/cli/src/main.rs)
  at `8c5623ec22029657bf5d4cb6fd26a406a0a44343` share a versioned
  request, structured errors, bounded input and comparable runs. Its
  1 MiB CLI bound and vehicle settings belong to that project.
  Here the 384 KiB envelope accommodates a 256 KiB receipt.
- [2DLab SDK](https://github.com/QSOLKCB/2DLab/blob/e599141730be3d3d632bc0bde8ec03b08f084ce2/sdk/v1/index.mjs)
  and [replay description](https://github.com/QSOLKCB/2DLab/blob/e599141730be3d3d632bc0bde8ec03b08f084ce2/sdk/v1/replay.mjs)
  at `e599141730be3d3d632bc0bde8ec03b08f084ce2` separate imports
  from startup and describe controls and settings. Its 60 Hz and
  2,400-tick limits do not apply to VANILLAJS.

The [Bun CLI](../scripts/agent.mjs) can run the same ES modules directly.
A second numerical implementation in Rust would need independent parity
maintenance without a demonstrated benefit for these bounded operations.

## Faults and independent checks

- **Catalogue containment.** A symlink named MODULES.json pointing to
  malformed JSON outside the checkout triggered a parse error before
  the containment check. The [regression](../tests/agent-tools.test.js)
  failed against the original validator. It now observes rejection of
  the escaping link before any parse. An initial test expectation omitted
  math from the terrain closure. The direct terrain import and module
  inventory both require it. The test now checks all three entries.
- **Replay.** A separately constructed uncompressed 60-command tape
  matched every receipt field. A changed frame, state digest, event,
  trace length or terminal digest failed verification. The test also
  covers different tape lengths and configuration-only changes.
  This tests the adapter against the original authority. It supplies no
  independent physical vehicle model.
- **Terrain.** All 1,024 seeded queries matched a brute-force grid scan
  for visibility and a direct single-tile sample for ground. Cases cover
  holes, signed edges, an exact origin, negative subnormal ownership,
  radius limits, 128 tiles and the maximum seed. See the
  [API regressions](../tests/agent-engine.test.js).
- **Inert inputs.** Duplicate and escaped duplicate names, malformed
  UTF-8, excessive bytes or nesting, unknown IDs, cyclic dependencies,
  executable-looking text, stale source IDs and invalid numerical fields
  are covered. Output is rendered as text in the existing Hub.
- **Packaging.** Two exports into new directories matched. The
  [verifier](../scripts/agent-sdk.mjs) derives the expected bytes from
  the trusted checkout and rejects extra, missing, modified or linked
  files including a replaced manifest. It checks the package before
  import and assumes no concurrent filesystem mutation.

## Local observations

Ubuntu 26.04.1 x64, Linux 7.0.0-48-generic, Ryzen 9 5950X.
Bun 1.4.5 `a7733435cf40429e3b35c36072769df2052b80f1` and
JavaScriptCore/WebKit `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`
passed the repository identity gate. The [CPU observation](../scripts/check-agent-engine.mjs)
checks source, site and editor copies, then uses four warm-ups and
nine samples per operation. Medians include JSON parsing and hashing.
They exclude process startup, catalogue discovery, devices and rendering.

| Input | Median |
| --- | ---: |
| Terrain, three tiles at seed 876 | 0.271 ms |
| Drive, 60 ticks | 8.982 ms |
| Compare, two 60-tick drives | 18.321 ms |
| Verify a 60-tick receipt | 10.081 ms |

The 29-file SDK is 203,525 bytes including its manifest. Manifest SHA-256
`d064750d9fd81bd0c8f645f3e07f6dbea72e6419156b18a47666936e3803f042`.
The full site grew from 1,137 files and 10,988,784 bytes to 1,141 files
and 11,021,691 bytes (+32,907). The additions are the API, its editor
copy, the Hub adapter and the guide. Existing Hub markup, styles and
guides changed. The separate CLI, test files and private SDK tooling
stay out of the public site. Offline manifest SHA-256
`a00da890486071e1ae4b0a67c68ad0fc1333e44e90a2cffb6d5ecebd1bf82bd5`.

## Verification domains

- **EXECUTED locally.** 1,873 passes across 238 Bun files, zero
  failures. Ten new named tests. The focused five-file run passed 30.
  The parser checked 795 JavaScript files. All seven active browser
  plans resolved. Independent drive, CI and numerical references,
  Three.js inventory, SDK and chunk-grid checks passed. Documentation
  checks included local paths, heading anchors, image references and
  frozen archive hashes. External URLs were counted separately.
- **EXECUTED in pinned Chromium 156.0.8078.4 with Playwright 1.64.0.**
  The [targeted test](../scripts/check-agent-browser.mjs) ran the Hub
  with browser storage denied at a project-relative checkout and with
  networking disabled in an extracted offline build. Each observed
  tick 31, a matching 60-tick verification and 0.14453125 m at the
  origin. Downloads included the input, contract and report. Tampering
  and an interrupted run were exercised. A separate context imported
  exactly 18 native SDK sources from a nested path, disabled networking
  and reproduced the results. No extra requests during Agent operations
  or SDK global registrations were observed. The Hub adds one expected
  offline manifest probe to the broader harness, now five for the full
  site and one each for the standalone race and maker.
- **ARCHIVAL.** CI historical and RTX 001–005 integrity and provenance
  checks passed. Node/V8 observations and original archives are intact.
  **REUSED** locally none. Zero historical cycles.
- **NOT RUN.** Other browsers, physical hardware and large-scale
  orchestration. This interface admits one bounded request at a time.
  It installs no service or general-purpose agent. Source, package and
  editor comparisons in Bun do not establish cross-browser bit equality.
  See the PR for separate hosted results for its precise revision.
  Review, merge and post-merge verification remain separate.

## Reproduce

```sh
bun scripts/js-runtime.mjs --require-qualified
bun scripts/validate-agent-catalog.mjs
bun scripts/agent.mjs inspect module terrain-region
bun scripts/agent.mjs example compare | bun scripts/agent.mjs run
bun test --timeout 120000 ./tests/agent-engine.test.js ./tests/agent-tools.test.js ./tests/creator-gateway.test.js ./tests/replay-audit.test.js ./tests/terrain-region.test.js
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
bun scripts/check-agent-engine.mjs
bun scripts/check-independent-drive.mjs
sdk=$(mktemp -d)/sdk
bun scripts/agent.mjs pack "$sdk"
bun scripts/agent.mjs verify "$sdk"
bun "$sdk/scripts/agent-run.mjs" < "$sdk/examples/terrain.json"
```

With pinned tooling already verified under `$RUNNER_TEMP/flight-browser`
and the browser path configured, run

```sh
bun scripts/flight-browser-preflight.mjs
stage=$(mktemp -d)
tar -C dist -cf - . | tar -C "$stage" -xf -
bun scripts/check-drive-browser.mjs "$stage"
```

Keep [VJS-R012](../ROADMAP.md) focused on cross-module qualification
and release preparation. Future adapters should first establish a
concrete need and a reference case against these native calls.
