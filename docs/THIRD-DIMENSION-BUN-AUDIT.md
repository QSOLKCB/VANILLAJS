# THIRD DIMENSION — Bun baseline audit (BUN-002 preparation)

Status: **NOT QUALIFIED**. This audit preserves failures; it is not a completed
BUN-002 migration or browser receipt. No browser was launched. No donor source,
Node installation, system configuration, release or branch protection was changed.

## Original inventory

Observed baseline commit: `3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff`, tree
`9544dfaf1eb59508136a1fc1c553e65f99d034f2` (SHA-1).
The explicit `./tests/*.test.js` inventory contains **195 files and 1,444 executed
named tests**. All original files import `node:test` and `node:assert/strict`.
There are 1,403 static registration sites; loops expand those registrations.
The lexical inventory has **7,442 static assertion call sites**, including
1,276 `throws` and 70 `rejects`. These are not executed assertion counts.
Bun's JUnit `assertions="0"` counts its expect API, not retained strict assertions.

[Inventory](../evidence/CI-INVARIANT-002/bun-baseline/inventory.json) records each
original file hash, every executed name/result, assertion method/line, imports
and cleanup hooks. There are 134 lexical asynchronous registration sites, four
`t.after` registration sites across three files, no `node:worker_threads`
imports, and no runner mock/skip/todo/only registrations found. Handwritten fake
browser, DOM, audio and renderer objects remain ordinary unit fixtures.
There are 21 Python test files in tests/, plus separate scripts/dreamline Python
regressions; the JavaScript count does not incorporate their nested executions.
Three additional node:test files in evidence/Q16-FORMAL-002/frozen-inputs are
archival, outside the active 195-file glob, and must retain their original bytes.

## Explicit test discovery is required

Bun treats bare path arguments as discovery filters. Do not mechanically change
`node --test tests/*.test.js` to `bun test tests/*.test.js`: the latter also
matches frozen archive test paths. Pass explicit relative paths beginning `./`.

Bounded actual checks under Bun 1.4.5 demonstrated the distinction:

- `bun test --timeout 120000 ./tests/integer-math.test.js`: 4 passed, one active file.
- `bun test --timeout 120000 tests/integer-math.test.js`: 8 passed, the active file
  plus evidence/Q16-FORMAL-002/frozen-inputs/tests/integer-math.test.js.

The original 1,444-test baseline used `./tests/*.test.js`. All 195 JUnit file
names and all 195 log headers were reconciled against `git ls-tree` at the
original baseline: exact match, no missing or extra files. Its count includes
no archived duplicate registrations. A later root-agent broad-filter run is a
separate overbroad observation, not a replacement for this original count.
The bounded discovery logs and JUnit reports are preserved beside the baseline.

## Actual runtime

Installed Bun: `1.4.5`, revision
`a7733435cf40429e3b35c36072769df2052b80f1`; JavaScriptCore/WebKit revision
`d6375c72affe0f70222cdcb45012b10f0bf3a9d5`.
Executable SHA-256:
`f05d28a3862f4b84395c7fa32480b835dd47482e80b7e7a49a115227f0c06083`.
Bun reports compatibility `process.version` v26.3.0 and a compatibility V8 field.
Those fields must **not** identify Bun as Node or V8 in new receipts.
The comparison below used the already installed historical Node v22.18.0.

Local, preinstalled Playwright 1.64.0 resolves under Bun from
`~/.local/share/qsol/browser-tools/node_modules/playwright`. This was a resolver
check only; launching Chromium and validating its orchestration remain NOT RUN.
No dependency was installed.

## Executed observations

All logs, JUnit reports and hashes are in
[evidence/CI-INVARIANT-002/bun-baseline](../evidence/CI-INVARIANT-002/bun-baseline/manifest.json).

1. `bun test ./tests/*.test.js --reporter=junit --reporter-outfile=/tmp/third-dimension-bun-baseline.xml`:
   **1,439 passed / 5 failed / 0 skipped**, 1,444 total, 97.28 seconds.
   This uses Bun's node:test compatibility, not the requested native bun:test migration.
2. Targeted four-file rerun with `--timeout 120000`:
   **32 passed / 2 failed**, 34 total, 86.98 seconds.
   The unchanged 36,000-tick Block Arena and full-season football tests passed.
   The initial five-second test limit was insufficient for these existing obligations.
3. ALIEN-MATH-006 production bridge failed writing child stdout in the sandbox
   (`EPERM`). A bounded escalated rerun passed the finite production oracle.
   Its separate source-pin test then rejected concurrent PR1 workflow edits.
4. The capsule unit regression's nested Node runner timed out inside the sandbox.
   Escalated execution exposed a real missing current capsule dependency,
   `scripts/ci-execution-scope.mjs`. The active allowlist and extraction fixture
   now include that file; no frozen manifest was changed. A later failure exposed
   the newly inserted live-profile source test reading files outside the bounded
   capsule. That new test is separated from the capsule unit inventory.
5. The exact scenic road hash differed under JSC. It remains an unresolved
   numerical contract gate, detailed below. No expected hash was replaced.

The original suite ran while other agents developed PR1. During the first run
all 195 regression files still matched the supplied baseline; subsequent
workflow/profile files changed. Therefore these are exploratory observations,
not a clean exact-candidate acceptance record. Subsequent failures in edited
policy files must not be misattributed to Bun. The full suite must run again
from the eventual coherent BUN-002 candidate, with its complete inventory.

## Road-normal numerical boundary

`tests/scenic3d-polish.test.js` requires the frozen HORIZON-004 JSON hash of
192 road triangle records. Existing Node 22.18.0 reproduces it:
`b83bd3c7a11521f579f6ac1c90638ca6fe19be4ad665a78986effbea9acc85bd`.
Bun 1.4.5 produces:
`a73f737e4919c2c6542df1682b172531212bb1b24c1dfb538dad5f34f51693f0`.

Independent Python comparison of the two serialized low-profile worlds finds
48 differing numbers, exclusively normal components in 16 of 192 triangle
records. Maximum absolute difference: **4.440892098500626e-16**. All triangle
points, UVs, surface/structure/segment identities and other fields are exactly
equal. All 3,136 terrain cell triangle arrays are exactly equal, preserving
`379a32a11d531ca218b369c017d37f784a4b63e4631610452e37cf5fba3163ab`.
Raw outputs and difference examples are retained. This is one scene/profile,
not universal cross-runtime geometry qualification.

The current road code normalizes with `Math.hypot`; the observation is consistent
with runtime-dependent final rounding. This audit does not prove the particular
internal arithmetic cause. Do not change production geometry merely to make a
tooling migration green, relabel the old V8 receipt as JSC, or silently relax
the original exact assertion. BUN-002 needs an explicit admitted numerical
contract and independent oracle/reference evidence that preserves the historical
source-bound invariant and all existing negative assertions. One possible path
is independently extracting the exact reviewed pre-change implementation and
its transitive mathematical closure, then comparing frozen reference and current
outputs exactly within Bun's own execution domain while retaining the V8 archive
checks separately. That reference extraction and qualification is NOT RUN;
simply adopting the observed current Bun hash as a new golden is insufficient.

## Scoped migration obligations

- Replace original runner imports with native bun:test while preserving names
  and bodies. Rewrite four t.after cleanup registration sites in
  browser-shards.test.js, flight-browser-preflight.test.js and rtx-playwright.test.js
  with equivalent guaranteed cleanup; Bun callbacks must not be mistaken for
  Node test contexts. Preserve the Node strict-assertion API and add negative
  compatibility controls as Seclusion did.
- Bun 1.4.5 `--check` means type-check **then execute**, not Node's syntax-only
  check. scripts/check.js:19 must use a qualified parser-only API; a mechanical
  substitution can execute every module/test/script. The source-check obligation
  must remain and include intentionally invalid syntax controls.
- A default five-second Bun test budget is narrower than existing regression
  execution. Declare sufficient bounded per-test or suite timeout and report
  it; do not drop slow original tests.
- Fourteen JavaScript test files import child_process. Most JavaScript children
  already use process.execPath, but Python capsule code invokes literal Node.
  tests/test_alien_math_bundle.py and scripts/alien_math_bundle.py require paired
  command migration; scripts/verify_alien_math_006.py enforces Node 22 and uses it
  for the finite bridge. Preserve historical archive bytes and runtime attribution.
- Forty workflow/action files contain Node invocations; 24 install npm Playwright.
  Browser tooling is pinned 1.64.0 and must remain bounded and separately qualified.
  Do not assume replacing npm with unrestricted bun install satisfies admission.
  Use a pinned, reproducible development-tool closure and preserve Chromium as
  its own execution environment. Keep owner GPU workflows manual and authorized.
- Thirty-six scripts emit process.version provenance. Introduce explicit Bun
  version/revision/JSC identity without rewriting old Node/V8 receipts. Cache
  environment identities must change when harness runtime semantics change.
- agents/catalog.json, agents/catalog.schema.json and
  scripts/validate-agent-catalog.mjs admit literal Node validation vectors.
  Migrate them together with package scripts, README, AGENTS, guides and tests.
- Qualify crypto, Buffer, files, vm/service-worker stubs, subprocess pipes and
  timing behavior. No worker-thread API was found in the original tests.
  Include bounded PATH isolation with Bun, Python, Git, Bash/tar and any genuinely
  required utilities; original capsule tests currently invoke Node, so this
  audit does not demonstrate independence.
- Validate oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 admission
  for VANILLAJS itself. This audit did not query enterprise policy; Seclusion's
  success is a methodological reference, not authorization for this repository.

## Frozen verification versus active workflow

scripts/verify_alien_math_006.py pins the exact sharded Flight workflow and
formal/alien-math-006/manifest.json binds its historical source. New PR1 workflow
bytes correctly fail the old exact-source test. Preserve those immutable
witnesses. The live workflow now has a separately explicit verification contract in
scripts/alien-math-live-tooling.json. Its only override paths are the Flight
workflow and its Python source-pin verifier. The policy binds the immutable
original manifest SHA-256, each original file hash and each exact candidate
hash. Unknown paths, mathematical/proof/oracle/test changes, changed source,
symlinks, missing members and claims of independent approval reject. This does
not authorize historical receipt reuse or retroactive review. The original
sharded workflow remains a distinct admitted historical witness.

The updated verifier leaves the frozen manifest and all old evidence unchanged.
It reports REVIEW_CANDIDATE and independentApproval=false for live tooling,
including in any newly generated report. There is no automatic repinning.
**Five unchanged original Python boundary tests and four new overlay tests
passed**, including all original workflow mutants and distinct historical/current
workflow checks. Source-pins-only verification passed with explicit Lean/proof
execution NOT RUN. Policy promotion and independent review remain outstanding.
The active capsule allowlist carries the separate tooling overlay for new
capsule reproductions; existing archives are untouched.

This resolves the local source-admission conflict for the exact current
candidate, separately from the JSC numerical gate. Claiming that new workflow
bytes executed under the old proof's source pin would still be false.

## Reference estate

Seclusion was inspected read-only on local branch codex/sec-205-free-city,
commit `956c7a98c04275f24aad64ee31b8b94f469938ac`, tree
`fe62a7df9d921dd2740a2540c9268f9c8df4a39f` (SHA-1), clean.
Read docs/BUN-001.md, docs/BUN-001-baseline.json, scripts/qualify_bun.py and
tests/bun-runtime.test.js. BUN-001's original implementation commit is
`96697a01731a4c55e0adb7897e6f9ba03510e7a0`; its documented qualified candidate is
`986ec4bbe74fa91499105fb5de55e055212fea00`.
The read local BUN-001 guide SHA-256 is
`6f071fb0fc1389aafb9ca26733fea5496a033ca5f7d36e50dacdb2a904126e99`.
No Seclusion code, counts, test result or release identity is represented as a
VANILLAJS qualification. Its 81 original tests are not this project's 1,444.

No BUN-002 implementation or acceptance is complete. Historical browser
workloads: **NOT RUN**. Native bun:test migration: **NOT RUN**.
Node/npm PATH isolation: **NOT RUN**. Actual new Chromium qualification:
**NOT RUN**. Independent review and owner acceptance remain outstanding.
