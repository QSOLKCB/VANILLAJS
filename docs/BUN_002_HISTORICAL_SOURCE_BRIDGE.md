# BUN-002 historical source inference

The Bun migration changes the browser harness host. Historical Node executions
therefore cannot become Bun execution receipts. This bridge preserves the
original Node/browser/runner domain and separately records the new Bun/Playwright
orchestration observation. It emits no execution receipt and starts no browser.

The explicit domain is
`ORIGINAL_NODE_SOURCE_INFERENCE_WITH_SEPARATE_BUN_ORCHESTRATION_V1`.
`scripts/bun-historical-bridge.mjs` checks the exact manifest
`scripts/bun-historical-bridge.json`. The original BUN-002 revision has SHA-256
`8f85477109adfad3819d56cc12cbda5b5aa200827870bc65bf0ab5b5f6bfa5dc`.
Its 52 bounded file deltas cover 18 workflow identities. Original control and
test source bytes come from the PR1 candidate
`75c5ffce268632195692489bbb218eb71b8dd4dc`, tree
`50dbf6682d29d23229861afb96987c312b4e0464`. These are the source projection's
basis, not replacement identities for any original execution producer.

[PR #163](VJS_R001.md#pr-163-browser-qualification) updates the live manifest
to `12f908745a5a8265039cf5728e896a197772cd47913db847c4e176d673e3c9b0`.
Only the candidate identities and reversible control edits for 14 workflows
and the Flight planner changed. The original source bytes and identities,
test imports, tool pins, environment records and seven synthetic observations
are unchanged. The execution decision for that PR cannot admit any result
as a historical execution.

The manifest admits 29 native test import changes. Each one reverses exactly
to its original source file; test registrations, assertion arguments, hooks
and negative assertions remain in that file. The shared VOIDWARD scenario
admits only its runtime-identification import and receipt environment field.
Its complete functional body reverses to the original bytes. All other
projections are exact, source-pinned execution declarations, the preflight
environment record, or the Flight admission controller. Their byte edits are
bounded and reversible. The new automatic-miss gates strengthen execution
scope; they do not authorize a historical rerun.

This projection has no general source-normalization rule. An additional
import, changed assertion, unknown path, altered workflow argument, different
OS, browser, Bun revision, launch configuration, seed or iteration count cannot
match its fixed candidate pins. External runtime overrides and the manual
full-run option reject this path. Unknown source rows remain unchanged so the
independent original closure check still rejects them. Verification retains
private copies of accepted identities; mutating caller-owned metadata cannot
alter a completed projection.

The original admission gates still check current GitHub authority, the
original producer commit/tree and merged PR, complete original reports,
artifact identity/digest, original environment, and current package inputs.
Flight retains exact equality of all 1,107 packaged files. Independently
qualified standalone subsets retain their existing full inventories, imports,
assets and catalogue checks. Endurance retains its original report and
functional per-group closure. Its requirement files can project only the
three specifically admitted native test imports. Old registries, ZIPs,
Node runtime fields, timings and screenshots are unchanged.

The separate observation is
`evidence/BUN-002/browser-orchestration-local-01/qualification.json`, SHA-256
`0dbe731c142663bc0bea7beaa1b2a02e4956dc7f0d04382d4abf4a950730f4ea`.
It records seven genuinely executed synthetic checks using Bun 1.4.5,
JavaScriptCore revision `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`,
Playwright 1.64.0 and separate Chromium 156.0.8078.4. It is a local software
browser observation. No historical scenario ran. Full historical harness
equivalence, host scheduling, cross-runtime floating-point identity, native
GPU performance and equivalence to the current hosted image are not claimed.
The current hosted-image obligation is explicitly `NOT RUN` in this bridge.
Actual live execution receipts retain their strict Bun environment checks.

The original Node-domain negative matrices remain active regression tests,
using the verified original declarations. Separate tests exercise current Bun
declarations and their explicit source-inference domain. They cover unknown
edits, source mutation, new assets, environment changes, missing/forged
qualification, stale scheduling claims, ownership, symlinks and manual full
override. The final targeted command is recorded in
`evidence/BUN-002/historical-source-bridge/targeted-tests-final.log`.

For a reproducible, browser-free check of actual retained source/package
inputs, run:

```sh
bun tests/helpers/qualify-bun-historical-source.mjs NEW_OUTPUT_DIRECTORY
```

This audit explicitly uses a synthetic authority fixture and sealed historical
API responses. It cannot establish current GitHub permission or protection.
The retained local audit qualified 21 source decisions: Flight, four Endurance
groups, 15 standalone active workloads and shared VOIDWARD coverage. Each has
zero new historical cycles. Its source pins, profiles and complete diagnostics
are in `evidence/BUN-002/historical-source-bridge-final-02/`.

ALIEN, Racing and Dreamline are outside this bridge. Their PR159 results are
not treated as merged-main authority while PR159 is unmerged. The owner must
complete the prerequisite promotion and the exact producer/input admission
must then be qualified, or the corresponding new obligation remains `NOT RUN`.
The full manual main override remains available. This bridge never triggers it.
