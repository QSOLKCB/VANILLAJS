# Third Dimension recovery

Status: implementation in progress; no milestone accepted, no browser suites run.

Working branch: `codex/ci-invariant-002`. Initial clean HEAD:
`3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff`; tree
`9544dfaf1eb59508136a1fc1c553e65f99d034f2` (SHA-1). Live main confirmed
identical on 2026-12-05 through GitHub. No open PRs at discovery.

Published release is v3.5.0, tag commit
`9d95d74b355ec17add32db0b55f0f71130f9c004`. README's v2.8.0 claim is stale;
private package/catalogue 1.0.0 is not the published release identity.

Completed discovery: root AGENTS, README, ROADMAP, MODULES, package, LICENSE,
NOTICE; CI scripts and tests; local donor/API and Bun audits in progress.
Only root AGENTS exists under the target. Donors are read-only.

Live effective rules and ruleset 28804290 confirm active required PR approval,
stale-review dismissal, deletion/force-push prevention, no bypass actors.
Existing local gh credential can read these when network access is allowed.
Sandbox DNS failure initially appeared as an invalid credential; it is not
evidence that credentials need replacement. Connected GitHub app rejects the
rules/branches endpoint in its URL allowlist; this is not absence of protection.
Actual Actions-token access remains NOT RUN pending the authority-only job.
Repository Actions policy explicitly admits pinned oven-sh/setup-bun commit
0c5077e51419868618aeaa5fe8019c62421857d6. No policy modifications made.

Evidence: `evidence/CI-INVARIANT-002/github-discovery.json` contains live
branch, releases, PR #158, open-PR inventory and historical artifact metadata.
Historical endurance artifacts still exist; no admission decision has occurred.

Commands executed: git status/rev-parse/tag/remote; rg file/contract inventories;
read-only GitHub API GETs for branch, releases, pulls, artifacts, effective rules,
ruleset, allowed Actions and tag identity. No historical browser execution.

Next: finish authority-only probe and explicit no-execution-on-miss gates;
repair reviewed generated closure inheritance; preserve original artifacts;
run targeted regression/oracle checks; commit PR1 qualification boundary.
PR2–PR6 remain unimplemented. No PRs pushed or opened yet. No pending CI.

Exact candidate SHA/tree belongs in the subsequent boundary record (a commit
cannot embed its own hash). Preserve failed observations and all old archives.
