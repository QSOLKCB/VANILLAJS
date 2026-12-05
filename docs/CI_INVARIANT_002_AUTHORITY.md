# CI-INVARIANT-002 limited-visibility authority

The workflow token must establish the facts it can observe, and every reused
producer must independently satisfy the review contract. A readable protection
endpoint is not proof that a particular execution was independently reviewed.

GitHub documents that `bypass_actors` is returned only to callers with ruleset
write access. The actual first workflow probe could read effective main rules,
ruleset 28804290, successful runs, artifact metadata/digests, associated merged
PRs and producer commits/trees; classic branch protection returned HTTP 403.
The probe failed because the implementation treated withheld bypass metadata
as a malformed policy. That failure is preserved under
`evidence/CI-INVARIANT-002/ci-first-attempt/`. No browser workload ran.

Source: [GitHub repository ruleset API](https://docs.github.com/en/rest/repos/rules#get-a-repository-ruleset).

## Observable policy and unknown fields

Authority snapshot schema 3 binds the exact effective rules, readable source
policies, optional classic protection response and explicit field visibility.
Required effective controls remain at least one approval, dismissal of stale
approvals, force-push prevention and branch-deletion prevention. Source rulesets
must be active branch policies targeting main with no exclusion. An exposed
nonempty or malformed bypass list rejects authority. An omitted list records
`NOT_EXPOSED`; it is never converted to `[]` or described as an empty policy.
Snapshot changes, including visibility changes, change the authority digest.

The classic-policy fallback still requires explicit equivalent controls,
administrator enforcement and empty user/team/app review-bypass lists. No
administrative credential, write permission, bypass or ruleset change is needed
for the limited-visibility path. Owner observations under local credentials do
not establish what the workflow token can read.

This snapshot establishes visible controls only. It does not establish the
complete hidden bypass configuration or historical enforcement. Those limits
are present in machine-readable authority and probe results. Earlier authority
schemas cannot qualify through the schema 3 digest.

## Independent producer approval

Flight and endurance receipt admission now reads the exact associated merged
PR directly, verifies its merge commit against the producer SHA and reads its
complete bounded review inventory. A qualifying review must:

- Be submitted by a distinct GitHub `User` identity other than the PR author.
- Be `APPROVED` on the exact final `pr.head.sha` before or at merge time.
- Remain the latest decisive review from that identity; a later dismissal,
  change request or approval of another head cannot revive an older approval.
- Have a matching immutable user ID and login in a currently readable
  collaborator-permission response with `write` or `admin` permission.

Only distinct qualifying reviewers count. Their number must meet the current
required approval count. Comments do not revoke an approval; pending reviews do
not qualify. Missing, malformed, duplicate, ambiguous or potentially paginated
inventories reject. The initial bound is fewer than 100 reviews and at most 32
candidate reviewer permission lookups. Nothing edits reviews or supplies an
approval on behalf of a person.

The permission observation is current, not proof of the reviewer's permissions
at historical merge time. GitHub user type and identity establish an independent
GitHub account, not the physical identity of a person operating it. Approval is
of the exact PR head; the normal GitHub merged-PR relationship binds the producer
merge commit. This does not claim a second independent review of every byte in
a merge tree that differs from that head. Existing immutable artifact digest,
source tree, workload, environment and policy checks remain mandatory.

Review qualification sidecars are retained in Flight's plan and endurance reuse
reports without modifying original execution receipts. Endurance v1 remains
archival. Existing Flight v3 and endurance v2 receipts must match the new
authority digest and independently pass review admission before any reuse.

Sources: [GitHub review records](https://docs.github.com/en/rest/pulls/reviews#list-reviews-for-a-pull-request),
[current collaborator permissions](https://docs.github.com/en/rest/collaborators/collaborators#get-repository-permissions-for-a-user).

## Access qualification and execution scope

The authority-only probe distinguishes a readable review endpoint from a
qualified producer. A successful response containing `[]` establishes read
access and records producer approval as `NOT QUALIFIED`. It never admits a
receipt. An inaccessible review endpoint remains an access failure. Missing
reviewer permission evidence blocks admission even when review records are
readable. The actual workflow token must demonstrate these endpoint abilities;
local `gh` observations cannot stand in for it.

Browser status stays `NOT RUN`, with zero cycles, throughout this probe.
Historical records without qualifying approval still require a separately
reviewed admission decision; a merged PR alone cannot substitute for one.
The existing explicit manual main full-run override and failing `NOT RUN`
cache-miss gates remain unchanged.

## Regression evidence

Targeted tests cover hidden versus exposed bypass metadata; visible protection
controls; readable empty versus inaccessible review records; exact head, author,
bot, timestamp and reviewer-count rejection; revoked approvals; duplicate and
paginated data; current role checks; and unchanged valid reuse in the limited
visibility domain. Raw results are retained separately from any browser evidence.
These tests use synthetic API records and do not prove current GitHub endpoint
access or qualify an actual historical producer.
