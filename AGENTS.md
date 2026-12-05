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
- BUN-002 migration is incomplete; see docs/THIRD-DIMENSION-BUN-AUDIT.md.
  The current compatibility-suite command is
  `bun test --timeout 120000 ./tests/*.test.js`; explicit `./` paths exclude
  incidental frozen-archive test discovery. Preserve every original named test
  and negative assertion, report failures, and do not claim native `bun:test`
  migration or Node independence before qualification. Never substitute Bun's
  `--check` for Node's syntax-only check: Bun can execute the checked source.
- Implementation changes still require the complete applicable regression
  inventory, source checks, package build, offline verification and archived
  evidence integrity checks. Until their Bun replacements are qualified,
  retained `node scripts/check.js`, `node scripts/build.js` and
  `node scripts/verify-offline.js` remain explicit migration obligations, not
  permission to omit these checks. Preserve historical Node/V8 attribution.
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
  original inputs, producer, artifacts and trust limits. Unknown closures,
  missing receipts or failed authority checks
  remain unresolved NOT RUN obligations and must fail the acceptance gate;
  they are never executed PASS or successful skipped verification.
- Do not automatically rerun historical browser workloads on a cache miss or
  because a module was added. Frozen archives ordinarily receive integrity and
  provenance checks. Changed active workloads and new functionality still need
  appropriate targeted actual browser verification through an explicit qualified
  execution scope, including packaged/project-relative and offline checks where
  applicable. Missing scope or evidence is outstanding work, not an exemption.
- Retain the explicit manual full-browser override on main. Obtain owner
  authorization for necessary expensive historical reruns; do not launch them
  merely to manufacture a fresh receipt. Record EXECUTED, REUSED, ARCHIVAL,
  NOT RUN and FAILED distinctly, with actual cycles and execution domains.
  Never trigger PR code on the owner's personal self-hosted GPU runner.
- Keep public packaging allowlisted. Never include tooling dependencies, secrets,
  browser profiles or temporary preview configuration in the deployed artifact.
- Future features in ROADMAP.md are not implemented APIs. Mark API maturity
  honestly; do not promise cross-browser bit-exactness or unmeasured performance.
- Submit changes through a PR. Do not merge, publish a release or move an existing
  release tag as part of implementation work unless the user authorises it.

- QFLOAT-001 is a pure, native decimal-authoring adapter over integer-math, never a new arithmetic backend. Its physical Chromium witness is workflow_dispatch only on owner-approved reviewed main in VANILLAJS; allow only bytes verified against immutable ARCADE commit f29b780734a50171d55ae2f770930db8a487b31c. Never trigger PR code on the user's personal runner or silently reinstall Playwright.
