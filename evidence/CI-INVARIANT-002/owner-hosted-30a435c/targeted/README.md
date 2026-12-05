# PR159 authorized hosted browser evidence

Exactly three owner-authorized browser workloads executed on GitHub-hosted Ubuntu and passed. No local browser, workflow dispatch, rerun or cancellation was performed while collecting these records. Original archives and JSON reports remain unmodified; extracted copies are byte-checked against their ZIP members.

Candidate commit: `30a435cfb66c30dc2dd1b160ce215c0a4294a998`.

Candidate tree: `4c594275a20729eddf6c11e01ad1b6d9f108d744`.

GitHub PR merge commit: `5dbfdcaa55d386e5d111d70128a266f237f27983`, independently observed with the same tree. ALIEN and Racing checked out that merge commit. Dreamline checked out the candidate directly, while its workflow identity remained the PR merge commit. Each original execution report preserves both identities.

| Check | Original run | Browser job | Original browser artifact | Harness duration | Captures |
| --- | --- | --- | --- | --- | --- |
| ALIEN | [47493256563](https://github.com/QSOLKCB/VANILLAJS/actions/runs/47493256563) | 145590543415 | 15920859983 | 22,659.35 ms | 2 PNGs |
| Racing | [47493256509](https://github.com/QSOLKCB/VANILLAJS/actions/runs/47493256509) | 145590545282 | 15920813519 | 95,674.34 ms | 8 PNGs |
| Dreamline | [47493256432](https://github.com/QSOLKCB/VANILLAJS/actions/runs/47493256432) | 145590543663 | 15921267595 | 96,867.18 ms | 5 PNGs |

These are harness wall-time observations, not GPU frame-time measurements or evidence of a speedup. Each report records one actual workload execution. The fifteen PNGs are original Chromium captures, not generated illustrations. No recording was produced by these three harnesses.

All three observed Chromium `156.0.8078.4`, Playwright `1.64.0`, Linux x64, GitHub-hosted image `20261129.29.1`, and Chromium revision `1248`. The actual Chromium executable SHA-256 was `4fa61f0ba0b4f89b7bec242c32ca16d3bccf69dbfef0651924a9ba8fede5f9d6`. ALIEN/Racing used Node `v22.23.5`; Dreamline used Node `v24.22.3`. Full observed runtime versions, tool-package hashes, original package inventory and host inputs remain inside each original `execution.json`. These executions establish no native GPU qualification.

ALIEN's original terminal output confirms that the delayed-module race was reproduced, the real verifier passed, and missing initialization remained detectable. Racing's original terminal output confirms all seven modes and Track Foundry author/export/reject/reimport/apply/clear behavior. Dreamline's original report records five sample positions, terminal sample `4320000`, offline playback and PCM SHA-256 `82a2683b79ef7631876276acf3079eb8467356a8479ae92e79b592515dc5dab9`.

Dreamline's original job log includes ffmpeg rejection and Node `EPIPE` output during the intentional `test_encoder_failure_cleans_staging` negative test. That test and its twelve-test video suite completed successfully before the separate browser playback step. These negative diagnostics are preserved in the raw log; they were not removed or represented as a browser failure.

## Preserved files

* `*-run-final.json`, `*-jobs-final.json` and `*-artifacts-final.json` are final GitHub API responses; earlier snapshots remain alongside them.
* `*-artifact-metadata.json` records direct immutable artifact metadata, including the API digest and original PR producer.
* `*.zip` retains original immutable downloads. The three browser archives match their API SHA-256 digests; scope-decision archives are separately retained and remain pre-execution NOT RUN decisions.
* `*-inventory.json` lists every archive member's byte count and SHA-256. `contents/` contains original JSON and PNG copies only.
* `*.log.gz` stores the complete original job log, gzip-compressed with timestamp zero. Download manifests also record its uncompressed SHA-256.
* `candidate-*.json` and `checkout-*.json` preserve authenticated Git commit/tree records.
* `qualification-summary.json` and `validation.log` record independent local integrity checks. They are not replacement execution receipts.
* `SHA256SUMS` hashes every retained file except itself.

GitHub connector GETs supplied direct run, job-list, artifact-list and commit metadata. The connector rejected workflow-run listing with a `head_sha` filter and direct artifact metadata endpoints; existing local `gh api --method GET` supplied those reads and binary downloads. No token was printed or passed to any browser.

Representative collection commands, with the original numeric IDs above:

```sh
gh api --method GET repos/QSOLKCB/VANILLAJS/actions/artifacts/15920859983
gh api --method GET repos/QSOLKCB/VANILLAJS/actions/artifacts/15920859983/zip
gh api --method GET repos/QSOLKCB/VANILLAJS/actions/jobs/145590543415/logs
python3 evidence/CI-INVARIANT-002/owner-hosted-30a435c/targeted/validate-evidence.py
```

The validator reads retained evidence only, checks ZIP/API hashes, exact member copies, authenticated run/job/producer bindings, independently recomputes each canonical input identity, and verifies the original successful execution flags. These are explicit owner-authorized PR executions. Ordinary main-only receipt admission remains a separate contract.
