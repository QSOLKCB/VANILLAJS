# Standalone owner-workload qualification

These records preserve local tests of owner-controlled historical evidence admission. They are not new browser execution receipts.

* `unit.log`: 28 targeted admission tests executed with Bun 1.4.5; no browser launched.
* `probe-unit.log`: 44 authority-probe tests executed with Bun 1.4.5, including the evaluation-only gate for owner-pinned copies after readable history expiry. Missing original metadata remains unqualified; no execution or receipt admission is granted.
* `retained-source-check.json` and `.log`: original sealed API metadata replay plus current source/package checks. Authority is injected as a unit fixture, not observed.
* `local-gh-qualification.json` and `.log`: actual read-only local GitHub credential qualification. Fifteen active workloads qualified as REUSED and two measurements as ARCHIVAL, all with zero new browser cycles. The actual Actions workflow token and hosted CI were not tested by this local execution.
* `SHA256SUMS`: hashes of the scripts, logs and reports in this directory, captured at the documented implementation boundary.

Run from the repository root, with the verified package already in `dist` and the exact recorded producer Git objects available:

```sh
bun test --timeout 120000 ./tests/ci-historical-workload.test.js > evidence/CI-INVARIANT-002/owner-workload-qualification/unit.log 2>&1
bun evidence/CI-INVARIANT-002/owner-workload-qualification/check-retained.mjs > evidence/CI-INVARIANT-002/owner-workload-qualification/retained-source-check.log 2>&1
bun evidence/CI-INVARIANT-002/owner-workload-qualification/check-local-gh.mjs > evidence/CI-INVARIANT-002/owner-workload-qualification/local-gh-qualification.log 2>&1
```

The last command uses existing `gh api --method GET` authentication for bounded repository endpoints. It never prints or forwards tokens into a browser. Exact endpoint failures and the current protection snapshot are preserved in the report. Original artifact bytes, metadata and logs remain in the adjacent `owner-workload-history` directory, with their original execution identities.

The complete-package records declare the original Node/Chromium/Playwright/runner-image domain. Bun runs these local metadata and source-admission tests; it does not change the attribution of historical browser harness executions. Original timings remain archival and establish no current native GPU performance.
