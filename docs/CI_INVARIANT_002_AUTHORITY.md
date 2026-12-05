# CI-INVARIANT-002 authority policies

The owner selected `qsol.vanillajs.authority.owner-controlled-main.v1` on
5 December 2026. It requires protected main, mandatory pull-request integration,
no force pushes and no branch deletion. It requires zero external human approvals
for evidence admission. Owner-admitted historical evidence is not independently
human-approved evidence. Automated technical reviews are not GitHub approvals.

The optional `qsol.vanillajs.authority.independent-review-main.v1` policy retains
the stronger human-review contract. Its exact-head independent approvals and
reviewer permissions are required only when that model is explicitly selected.

## Protection and integration

Authority snapshot schema 4 binds the selected model, effective main rules,
readable ruleset sources, optional classic protection and field visibility.
Changes to these inputs change its SHA-256 identity. `configuredApprovalCount`
records GitHub's administrative setting; `requiredApprovals` records the selected
evidence model's requirement.

Selecting an evidence policy does not change GitHub's merge rules or grant bypass.
Live read-only effective-rule observations on 5 December 2026 show zero required
approvals with PR integration, deletion and force-push restrictions retained.
Inspect the live ruleset again before final acceptance; local credentials do not
stand in for the actual Actions-token qualification. No merge, protection edit, release or
tag operation is part of this implementation.

GitHub can withhold `bypass_actors` from read-only tokens. Omission records
`NOT_EXPOSED`, never an empty policy. An exposed nonempty or malformed list
rejects authority. Classic protection can return HTTP 403 while effective branch
rules and source policies remain readable. Neither is evidence of absent
protection. See the [GitHub ruleset API](https://docs.github.com/en/rest/repos/rules#get-a-repository-ruleset).

## Producer provenance

Ordinary reusable receipts require an authenticated successful GitHub Actions
execution on this repository's main, an exact merged-PR association and direct
PR identity checks. Producer commit/tree, immutable artifact ID and digest,
complete execution inputs and validated dependency closures remain mandatory.
A PR-produced cache or reused result cannot create fresh main execution evidence.

The owner path reports `OWNER-CONTROLLED`, `humanReview: false`, and zero required
external approvals. It does not require review or collaborator-permission
endpoints. Historical executions additionally need a separate explicit owner
admission bound to their original evidence and trust limitations. Current policy
does not establish the policy in effect at historical execution time.

The independent path additionally requires distinct non-author GitHub `User`
identities with latest decisive `APPROVED` records on the exact final PR head,
submitted no later than merge, and identity-matched current write/admin roles.
Comments do not revoke approvals; change requests and dismissals do. Missing,
duplicate or potentially paginated records reject. Bounds are fewer than 100
reviews and at most 32 candidate permission lookups. Current permissions do not
prove historical permissions. GitHub account identity does not prove a physical
human identity. Review of the PR head does not prove separate review of each
differing merge-tree byte.

## Receipt generations and historical admission

Flight execution v4 and compact envelope v2 carry `governanceModel` and the
authority digest. Original v3/compact-v1 records remain readable archival data;
decoding never upgrades their authority. Endurance v3 carries the selected model
and separates functional input identity from full-package provenance. Original
v1/v2 receipts remain unchanged.

Owner historical admission is a separate inference, not a new execution receipt.
It must bind complete original reports, artifact bytes, source commit/tree and
execution domain to established unchanged inputs. It reports `REUSED`,
`executed: false`, zero new cycles, original producer identity and no claim of
human approval. Timings and screenshots remain original observations; they do
not measure present performance. Arbitrary PR caches, unknown closures, changed
requested environments, missing evidence and forged identities still reject.
Concrete versioned admission records and original bytes are checked by separate
Flight, Endurance and standalone qualifiers. Their zero-cycle results and trust
limits are tracked in the recovery journal; the policy alone admits no artifact.
An explicit historical PR exception additionally requires the exact tested
checkout tree to equal its subsequently merged main tree. It never enables
dynamic PR-produced cache selection. A separately named pinned-copy retention
policy preserves authenticated original artifacts beyond remote expiry; ordinary
expired receipt discovery remains rejected.

## Probe and execution scope

The bounded read-only probe distinguishes metadata access from receipt admission.
Local `gh` access never establishes actual Actions-token capability. Owner
qualification does not depend on human-review endpoints; the optional independent
policy preserves its stronger requirements.

An explicit manual full run on main can authorize fresh execution when historical
artifacts are absent or expired, provided actual Actions context and visible
protection controls qualify. Metadata qualification remains false in that case;
no old receipt is admitted. Inaccessible mandatory endpoints or invalid policy
do not gain this exception.

Unit, source, package and archival integrity checks run independently of probe
success. A late gate blocks browser provisioning after failed qualification.
Frozen experiments, active regressions, qualified reuse and outstanding checks
are separate obligations. Missing evidence never authorizes a blanket historical
rerun or an executed PASS.
