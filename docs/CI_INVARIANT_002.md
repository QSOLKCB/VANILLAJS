# CI-INVARIANT-002 — qualification candidate

The first milestone is implemented and hosted qualification passed for source
`30a435cfb66c30dc2dd1b160ce215c0a4294a998`, tree
`4c594275a20729eddf6c11e01ad1b6d9f108d744`. All29 workflows succeeded.
This is PR1 qualification, not a merge, release, Bun migration or graphical engine
delivery. The owner controls promotion; independent human approval is not required
under the selected authority policy.

Actual Actions-token probes qualified with main approvals0. Flight reused52
original checks in seven suites; Endurance reused four groups/eight labs. Their
browser provisioning, preflights and workloads were skipped. Standalone results:
16 REUSED, two ARCHIVAL, one optional measurement NOT RUN. No new execution
receipts were fabricated from those inferences.

Exactly the three owner-authorized hosted checks executed successfully:

| Existing check | Harness duration | Original artifact | GitHub SHA-256 digest |
|---|---:|---:|---|
| ALIEN |22.65935s|15920859983|`00c986bb0b4bbab866a7b0a66f49d01d46d063097774c817c2c34b9b69e98629`|
| Racing |95.67434s|15920813519|`461c1aae3d0dc5c61fc25a7ecb4bc1059c62bf6047e716afc86879a23a2b938c`|
| Dreamline |96.86718s|15921267595|`e1eacf5a81f1b8278161ef3128c2e53f8268d525405d8f16601a7940ce875ce8`|

These durations exclude provisioning. They are observations, not speedup claims.
All used Chromium156.0.8078.4/Playwright1.64.0 on hosted image20261129.29.1.
ALIEN/Racing used Node22.23.5; Dreamline used Node24.22.3. Candidate and synthetic
merge checkout identities are recorded separately; their trees are equal.
Actual reports, screenshots, input inventories, raw logs and immutable artifact
metadata are in `evidence/CI-INVARIANT-002/owner-hosted-30a435c/`.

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
Pages. The 22 standalone jobs now have source-inspected dispositions: active
regressions require qualified evidence, while three measurement programmes retain
manual execution and archival observations without a current performance claim.
The owner separately authorized only ALIEN, Racing and Dreamline on hosted
Chromium for PR #159; their exact scope and source pins are in
`evidence/CI-INVARIANT-002/proposed-targeted-browser-scope.json`.
No Flight or Endurance scene execution is authorized by that exception.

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

Endurance execution v3 has per-group functional identities: racing93, combat76,
creator50 and visual52 runtime files. Original runner and offline registrar bytes
are pinned; independent tests exercise the registrar with blocked workers and
show which observable DOM behavior depends on the manifest. The original full
manifest and generated-namespace inventories remain provenance inputs. Relevant
module catalogue entries, host fixtures, seeds, iterations, tooling and workflow
configuration remain bound. Changes to unknown imports/assets, relevant contracts
or target configuration reject. Timing and scheduling observations remain archival;
no present performance equivalence is claimed. The current complete package also
matches the original, so today's admission does not require a projection-only
relaxation. [Source review](CI_INVARIANT_002_CLOSURE_REVIEW.md) records the limits.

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

The owner directive is represented by separately named, versioned conditional
admission records in `scripts/owner-evidence-admissions.json`,
`ci-owner-workload-admissions.json` and `ci-small-workload-admissions.json`.
Qualifiers independently compare original artifacts, source objects, complete
reports and admitted current inputs. They never write a fresh execution receipt.
Original Flight artifacts14919427452/14919539148 preserve the package and52
successful checks. The four Endurance execution/report pairs retain their original
v1 receipts. Current owner authority is checked independently of those historical
executions, which predate the present policy.

The small BLIT/COPPER/FX exception is explicitly historical PR admission: exact
original synthetic checkout `e1bbcab0e67ebd1739d7a306f0b3fc01850dda10` has the same
tree `ee9f7e103ff43aeea67a29f77033ec94ac087c5c` as PR155's main integration
`9d95d74b355ec17add32db0b55f0f71130f9c004`. The run's API head, checkout and
integration identities remain distinct. This is not dynamic PR-cache authority.
Source-inspected copied runtime roots, transitive imports, full harnesses,
contracts and target configuration are checked; no service worker or global
manifest is consumed in these explicitly worker-blocked fixtures.

Preserved original artifact bytes may outlive remote retention only under
`qsol.vanillajs.owner-preserved-artifact.v1` or the Flight/Endurance equivalent
explicit pinned-copy contract. Original nonexpired API metadata, exact digest
and preserved byte identity remain mandatory. Ordinary expired cache discovery,
missing copies and changed bytes still reject. A 404 for a deleted remote
artifact is distinct from failed authentication or an inaccessible endpoint.

Local qualification records distinguish `LOCAL_CREDENTIAL_DOMAIN` from actual
workflow-token observations. Fifteen standalone active checks qualify locally
for REUSED and two measurement archives qualify for ARCHIVAL. The FPS benchmark
has no retained artifact and makes no current observation: NOT RUN, manual
measurement scope. VOIDWARD additionally reuses the exact15 shared Flight assertions under a
separate checked coverage bridge; its standalone wrapper is not represented as
newly executed. Further disposition details are in the workload classification.

## Verification and next milestone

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
candidate. PR1 implementation is qualified; owner acceptance and promotion remain separate.
BUN-002 now follows as its own stacked change, including the retained numerical
contract failure. Later milestones must obtain their own acceptance evidence.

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
