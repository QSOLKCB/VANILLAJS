# CI-INVARIANT-002 — qualification candidate

This is an incomplete first milestone of the Third Dimension programme. It is
not approval to merge, historical admission, Bun migration, or graphical engine
delivery. No new browser workload has been executed by this candidate.

## Architecture and execution scope

The native engine is unchanged. CI authority and reuse remain development tools.
The runtime package does not import the diagnostic, credentials or test tools.

`scripts/ci-authority-probe.mjs` performs bounded read-only qualification before
Flight and Endurance can reach any browser work. Independent unit, package and
archival checks run even if that lookup fails; a later explicit gate prevents
browser provisioning after unsuccessful authority/execution qualification.
The probe reads effective main rules,
their source policies, successful main runs, direct immutable artifact metadata,
digests, producer-associated merged PRs, and exact commit/tree objects. It records
unreadable endpoints separately from absent protection. Classic protection may
be unavailable while active ruleset protection remains readable. An unsuccessful
required read preserves its diagnostic JSON. Historical metadata qualification
and authorization for an explicit full run on main are separate outcomes: an
expired or missing artifact does not disable the manual override. The override
still requires an actual workflow-token context and the required visible main
policy. It never converts missing historical evidence into a qualified receipt.

`probeAuthority({api, mode, now, context})` accepts a trusted read-only API adapter,
an explicit credential domain and finite observation time. It caps calls at 128,
run listings at 30 per workflow and artifact listings at 100 per run. It neither
downloads archive bytes nor creates receipts. `workflowTokenQualified` can only
be true in actual Actions context with a successful workflow-token probe; local
`gh` observations remain a distinct credential domain. Arbitrary API error text
is not serialized, and browser children receive no authority token.

`executionDisposition` reports `REUSED`, `EXECUTE` or `NOT RUN`. Missing authority,
missing evidence and unknown closures retain outstanding regression obligations.
They do not authorize automatic historical browser execution. The manual full
override requires `workflow_dispatch` on `refs/heads/main`. `NOT RUN` exits with
failure, so it cannot manufacture an executed PASS, publish a receipt, or stage
Pages. Other hosted historical workflows also stop before browser provisioning
unless explicitly dispatched on main; their original checks remain in place.
These blocking gates are not evidence of invariant reuse. Completing their
individual admission/closure contracts is outstanding work.

Flight's source-bound immutable receipt also requires an exact merged-PR producer.
All exposed source policy fields and their visibility domain are bound into the
schema-4 authority digest, including the selected governance model. Withheld
bypass metadata is NOT_EXPOSED, never an empty list. Observed bypass actors reject.
The owner-controlled policy requires exact merged-PR provenance without external
human approval. The optional independent-review policy additionally requires
qualified exact-head reviews and current eligible reviewer permissions. See the
[authority contract](CI_INVARIANT_002_AUTHORITY.md). Flight execution v4 and
Endurance execution v3 carry their governance identity. Older records remain
unchanged and cannot automatically acquire the new authority.

## Dependency review

[Closure review](CI_INVARIANT_002_CLOSURE_REVIEW.md) records inspected source,
resource boundaries and negative tests. Generated namespace copies can inherit
an existing copy-specific opaque review only after independent package rebuilding
and exact byte checks. New code, changed mappings, missing dependencies and new
assets remain fail-closed. New contracts add obligations to the frozen policy;
they cannot remove its requirements.

All seven Flight profiles have zero static dependency-analysis issues after the
review. This is not a browser execution or reuse result. Whole-package service
worker coverage remains: the workloads observe complete offline manifests.

**Dependency-specific Endurance is unfinished.** Blocking service workers in the
browser does not eliminate `offline/register.js` fetching/parsing the complete
manifest. The generated namespace provenance contract also validates complete
inventories. Removing these dependencies would require an explicit qualified
execution domain or a changed harness with its own verification. A changed-file
list cannot establish this independence. No per-group savings are claimed.

## HISTORICAL-EVIDENCE-ADMISSION-001

The earlier independent-review proposal was **NOT ADMITTED**. The owner has since
authorized a separately versioned owner-controlled historical admission policy;
each concrete artifact still requires exact input/provenance qualification.
All eight original artifacts of run `45392966405` are preserved unchanged in
`evidence/CI-INVARIANT-002/`, including four execution ZIPs and four report/screenshot
ZIPs. GitHub metadata and SHA-256 digests accompany them. The execution producer
is `3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff`, tree
`9544dfaf1eb59508136a1fc1c553e65f99d034f2`, merged PR #158. No current commit
has been substituted into these reports.

`python3 scripts/verify-ci-historical-evidence.py` checks original archive bytes,
the successful run, complete reports, original workload fingerprints and harness
blobs against the producer tree. Its output is `ARCHIVAL`, with zero new browser
cycles and admission `NOT RUN`. The reports retain Node 22.23.5 / Chromium
156.0.8078.4 / software SwiftShader attribution and original failed/raw evidence
where present. Their historical timing is not a current performance result.

Owner-controlled admission needs an explicit owner decision binding these
exact archive digests, producer/workflow identity, complete original reports,
input/environment identity and trust limitations. Execution predates current
protection; no statement that it ran under today's approval policy is permitted.
Current policy approval does not establish historical review retroactively.
The live PR #158 reviews endpoint returned an empty list on 2026-12-05; the
merged association alone cannot meet the optional independent producer-approval
gate. The owner-controlled policy does not impose that human-review prerequisite.
Changed harness/source/runtime identities also need a justified equivalence
contract before any historical observation could satisfy current obligations.

## Verification and outstanding work

Raw unit, oracle, integrity, static-closure, build and offline verification logs
are under `evidence/CI-INVARIANT-002/`. Counts and exact boundary identities are
updated in [the recovery record](THIRD-DIMENSION-RECOVERY.md). The full original
Bun compatibility baseline has 1,444 executions, with failures retained;
[Bun audit](THIRD-DIMENSION-BUN-AUDIT.md) describes the numerical and tooling gaps.
It is not native `bun:test` migration evidence or Node independence.

Status vocabulary: EXECUTED means the named check actually ran; REUSED requires
qualified prior evidence; ARCHIVAL preserves history; NOT RUN is an outstanding
obligation; FAILED retains a failed check. No screenshots, receipts, performance
claims, lifecycle counts or procedural seed counts for PR3–PR6 exist yet.

Required order remains CI-INVARIANT-002, BUN-002, INTEROP-001, ASSET-001,
ANIM-001/MATERIAL-002, PROC-001. Only the first has implementation changes here.
Owner acceptance remains required. Independent human approval is an optional
stronger authority policy, not a universal reuse prerequisite. No merges, tags,
releases, rule changes or personal GPU runner execution are authorized by this
candidate. Resolve the remaining CI admission/dependency scope before claiming
the milestone accepted or presenting later milestones as complete.

## First hosted qualification observations

Candidate `2b2044f902c20d6c3200d6c656a2b66397948886` ran 29 workflows: five
succeeded and 24 failed. All 22 guarded hosted browser jobs stopped before
provisioning. Flight and Endurance stopped at the original overly strict
policy-visibility check. Their actual token read effective rules, run/artifact
metadata, PR associations and producer trees; classic protection returned 403.
The correction records hidden fields as unknown and separates readable review
endpoints from actual review qualification. It adds no token or write permission.
The initial capsule's independent manifest check also failed; its corrected inert
overlay validation retains the complete old manifest and external Git binding.
Raw first-attempt diagnostics, artifacts and job outcomes are preserved, including
those failures. They are not relabelled as passing later results.

The corrected source candidate `dcb53c8fd7d5821987f62e4cfd905a0e4aba0b7f`
completed hosted qualification. Both actual-token probes passed; direct PR #158
review reads returned no approvals. The legacy Node/V8 suite executed 1,513 tests
with zero failures. Seven Flight profiles had zero closure issues but no matching
qualified executions; all seven stopped NOT RUN. All four Endurance groups also
stopped with zero cycles. The capsule reproduction job passed. Five Chromium
launch/version checks ran, with no scene workloads; no graphical capability or
performance evidence is claimed. The workflow set remains five success and 24
failure because those browser obligations are unfulfilled. See
`evidence/CI-INVARIANT-002/ci-followup/` for exact source-bound outcomes.
