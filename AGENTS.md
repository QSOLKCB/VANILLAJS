# Repository engineering rules

- QSOL-IMC motto: **Make amazing alien tech and put it under an Apache 2.0 license.**
  Preserve Apache-2.0 SPDX headers and third-party attribution when adapting code.

- Preserve the existing Apache-2.0 licence and provenance notices.
- Runtime code uses native ES modules and browser standards. Keep third-party
  engines, npm runtime dependencies, CDNs and downloaded assets out of the core.
- Add a module only for concrete reusable behaviour. Keep game worlds, fiction,
  progression and DOM layout in demos or consuming games.
- Maintain the one-way dependencies in MODULES.json; update API contracts and
  examples when public behaviour changes. Pure core modules have no DOM, browser
  global, ambient clock or unseeded-random dependencies.
- Use SI units, +Y up, -Z forward, right-handed rotation and xyzw quaternions.
  Document frame conventions and approximation limits explicitly.
- Preserve fixed-step simulation, bounded catch-up and input cancellation on
  pause/focus changes. Gameplay tests must include relevant failure paths.
- Owner tooling policy from 3 December 2026: use explicitly pinned, qualified
  Bun for JavaScript regression and compatible development tooling. Keep native
  browser ES modules, Python standard library, uv/uvx and Git. Do not introduce
  mandatory npm execution, bundlers, containers or cloud services; do not remove
  Node or modify global system configuration.
- JavaScript regression tooling targets Bun 1.4.5, exact revision
  `a7733435cf40429e3b35c36072769df2052b80f1` and JavaScriptCore/WebKit
  `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`. Qualification status and
  remaining obligations are recorded in docs/BUN_002.md; a pin alone is not
  evidence of successful execution. Use native `bun:test`, retained qualified
  `node:assert/strict`, and `bun test --timeout 120000 ./tests/*.test.js`.
  Explicit `./` test paths prevent incidental frozen-archive discovery.
- Use `bun scripts/check.js`, `bun scripts/build.js`, and
  `bun scripts/verify-offline.js` for source and offline package checks.
  `scripts/js-syntax.mjs` uses Bun's parser with macros disabled and never
  executes checked source. Do not use Bun's `--check` as a syntax-only check.
- Preserve every original named test and negative assertion. Implementation
  changes require the complete applicable regression inventory, source checks,
  package/offline verification and archived-evidence integrity checks. Report
  failures and unavailable verification honestly. Preserve original Node/V8
  evidence and distinguish it from Bun/JavaScriptCore observations; Bun's
  compatibility `process.version` and V8 fields are not its engine identity.
- Browser automation is bounded development tooling. Admit only the pinned
  file inventory in scripts/browser-tooling-pins.json, with no dependency
  resolution or lifecycle scripts. Chromium remains a separate runtime. Old
  hardware workflows are preserved archival/manual execution boundaries;
  never run them on PR code or infer new hardware qualification from Bun tests.
- Incremental Chromium reuse requires source/environment-bound executed PASS
  evidence authenticated from protected main under an explicit named, versioned
  authority policy. The owner-authorized OWNER-CONTROLLED policy
  (`qsol.vanillajs.authority.owner-controlled-main.v1`) requires pull requests,
  no force pushes, no branch deletion and zero external approvals; owner admission
  and promotion remain explicit. Retain the stronger independently reviewed
  policy (`qsol.vanillajs.authority.independent-review-main.v1`) as an option,
  requiring its configured human approvals when selected. Keep actual GitHub
  approval requirements distinct from the selected model: this authorization
  does not alter existing rulesets or permit bypassing them.
  Current protection cannot retroactively qualify old executions:
  historical evidence needs a separate explicit owner admission bound to its
  original inputs, producer, artifacts and trust limits. Unknown inputs,
  missing receipts and failed authority checks cannot qualify for reuse.
- Keep public packaging allowlisted. Never include tooling dependencies, secrets,
  browser profiles or temporary preview configuration in the deployed artifact.
- Future features in ROADMAP.md are not implemented APIs. Mark API maturity
  honestly; do not promise cross-browser bit-exactness or unmeasured performance.
- Submit changes through a PR. Do not merge, publish a release or move an existing
  release tag as part of implementation work unless the user authorises it.

- QFLOAT-001 is a pure, native decimal-authoring adapter over integer-math, never a new arithmetic backend. Its physical Chromium witness is workflow_dispatch only on owner-approved reviewed main in VANILLAJS; allow only bytes verified against immutable ARCADE commit f29b780734a50171d55ae2f770930db8a487b31c. Never trigger PR code on the user's personal runner or silently reinstall Playwright.

## Routine PR verification

An owner assignment to implement or verify a change includes permission to
run local tests and affected GitHub-hosted checks on same-repository PRs to
`main`. Follow any narrower limits the owner sets. Prepare, update and run
the explicit PR scope for Flight, standalone active regressions and Endurance
without a separate permission prompt. A shared dependency can require every
group, including all eight labs at 1,000 cycles each.

- Inspect changed inputs, required checks and eligible evidence. If a required
  check lacks valid coverage, run it on the current candidate, including
  packaged, project-relative and offline paths where applicable. Correct scope
  estimates as logs reveal dependencies or unavailable artifacts. Report the
  revised counts and continue without a new approval request.
- Use the policy on the PR's base branch. Bind the scope to this PR, source
  tree, package, pinned tools, jobs and attempt. If CI only recognises an
  earlier PR, implement and test an equivalent binding for the current PR.
  Record the standing policy as the basis for execution. Never transfer an
  earlier decision or claim a new human approval.
- Run one pass for the affected work. After a fix or transient infrastructure
  failure, refresh the binding and retry affected checks as needed. Stop
  repeating an unchanged failure. A cache miss alone never justifies replaying
  unrelated archives or starting a measurement programme.
- Keep authority, runner, integrity and acceptance checks in force. Report
  EXECUTED, REUSED, ARCHIVAL, NOT RUN and FAILED separately with actual cycles
  and execution environments. A blocked or unrun required check still fails
  acceptance. Continue independent work and report the specific blocker.

## Post-merge CI

The first protected `main` push for an explicitly scoped PR may run the same
active checks on GitHub-hosted runners. Verify the merged PR, original base,
head tree, package, job and attempt first. A changed tree, unrelated push or
missing proof cannot use this path. Run fresh checks and keep PR results
separate from observations on `main`. The existing manual override, archival
admission and Pages verification rules still apply.

Keep explicit owner approval for full manual dispatch on `main`, archival
reruns outside the assigned work, increased workload budgets, admission or
promotion of evidence, and personal hardware on reviewed `main`. Never run PR
code on a personal or self-hosted runner. Merge and release decisions stay
with the owner.
