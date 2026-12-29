# VANILLAJS roadmap

## v4.0.0 — THE INDEPENDENT ENGINE

**Published** from [`5cbb360`](https://github.com/QSOLKCB/VANILLAJS/commit/5cbb36099015dbc24bd08876a1548447e7d650a3)
after [PR #176](https://github.com/QSOLKCB/VANILLAJS/pull/176).
All twelve refinement missions shipped. The [92 engine modules](MODULES.json)
remain experimental.

[Release notes](https://github.com/QSOLKCB/VANILLAJS/releases/tag/v4.0.0) ·
[Downloads and checksums](README.md#release-downloads) ·
[Reproduce the checks](docs/VJS_R012.md#reproduce) ·
[Changes since v3.6.0](https://github.com/QSOLKCB/VANILLAJS/compare/v3.6.0...v4.0.0)

### Release verification

| What ran | Result on the release tree |
| --- | --- |
| [Recorded drive](docs/VJS_R012.md) | All 120 ticks matched in Bun under nine schedules. Reversing the steering first changed the command and state at tick 31. |
| [Local checks](docs/VJS_R012.md#verification-ledger) | 1,879 Bun tests passed across 240 files. Independent maths and physics references covered 1,024 cases each. |
| [PR #176](https://github.com/QSOLKCB/VANILLAJS/pull/176) and [merged main](https://github.com/QSOLKCB/VANILLAJS/commit/5cbb36099015dbc24bd08876a1548447e7d650a3) | 23 of 23 workflows passed on the PR and 20 of 20 on the merge. Both commits have the same Git tree. |
| [Flight and Pages](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52547742450) | Seven workers ran all 52 browser checks fresh. Pages deployed successfully. |
| [Endurance](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52547742856) | Eight labs completed 1,000 fresh cycles each, 8,000 in total. |
| [Release archives](docs/VJS_R012.md#distribution) | The offline site, Agent SDK and authoring SDK reproduced the recorded SHA-256 digests. The site has 1,142 files including its manifest. |

The [downloadable report](https://github.com/QSOLKCB/VANILLAJS/releases/download/v4.0.0/qualification.json)
records the local staging run. Its `releaseAuthorized: false` field means the
tool leaves publication to the owner. The hosted results above belong to
the tagged revision. Earlier workflow failures remain recorded with the
commits that produced them.

### Open checks after v4.0.0

- **Replay across runtimes.** The original HORIZON trace first differs in
  right-front wheel slip at tick 34 by 2.22 × 10⁻¹⁶ between Bun and Chromium.
  Record the first differing field in other browser engines before extending
  the within-runtime guarantee.
- **Physical devices.** Measure native touch and controller behaviour, audio
  latency and GPU frame times on identified hardware. The Chromium checks
  used software rendering.
- **Full-race replay.** The [Agent Engine](docs/AGENT_ENGINE.md) runs up to
  128 ticks on a flat reference surface. A full race would also need to
  record the course, rivals, collisions and recovery.

## The refinement phase

The question behind v4.0.0 was whether a recorded drive could finish
identically with the renderer disconnected, running slowly or replaced.
The [replay audit](docs/REPLAY_AUDIT_001.md) and the experiments below
show which inputs and results can be compared.

[v3.6.0 · The Invariant Revolution](https://github.com/QSOLKCB/VANILLAJS/releases/tag/v3.6.0) shipped CI-INVARIANT-002 and BUN-002. The release records 1,686 passing Bun tests and 52 reused Flight checks. It ran zero new endurance cycles. The [sparse chunk query](docs/CHUNK_GRID.md) landed afterwards in the editor SDK. Its distance rings select detail for presentation. Collision and simulation still need the full world.

### VJS-R001 — THE INDEPENDENT ENGINE

**Merged in [PR #163](https://github.com/QSOLKCB/VANILLAJS/pull/163).** In the [one-second HORIZON experiment](docs/VJS_R001.md)
all 120 accepted commands produced the same per-tick states and events within
each tested runtime. The steering fault first changed X at tick 31. The first
difference between Bun and Chromium was right-front wheel slip at tick 34.

- [x] Record a flat drive within the existing 128-tick racing limit. Exercise
  headless, seven virtual rates, a stalled view and a replacement camera.
- [x] Exercise two bindings, pause, blur, touch cancellation and controller
  rearming. Account for 350 ms of discarded time separately from pause.
- [x] Check stationary support, acceleration, braking and mirrored turns
  against [independent cases](tests/vehicle3d-reference.test.js).
- [x] Keep [both receipts and the fault test](tests/independent-drive.test.js)
  separate from integer-exact replay and historical browser workloads.
- [x] Correct the [first touch cancellation failure](docs/VJS_R001.md#hosted-touch-cancellation).
  The reviewed PR tree passed all 21 workflows, including
  [52 fresh Flight checks](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52427297071)
  and [6,000 Endurance cycles](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52427296985).
- [ ] Qualify main separately. The same tree merged as `eae0813`. Six main
  workflows succeeded. Fifteen stopped at evidence gates, including
  [Flight](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52431088565) and
  [Endurance](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52431088563).
  PR results cannot automatically become reusable main evidence.
  Offline startup still produces one failed optional manifest probe per
  package under the pinned registrar.
- [ ] A complete track, rivals, collisions and recovery need separate world
  authority. Physical devices, native GPU and cross-browser numerical
  equivalence remain unqualified.

### VJS-R002 — THE MATHEMATICAL CORE

**Merged in [PR #164](https://github.com/QSOLKCB/VANILLAJS/pull/164).** The [numerical report](docs/VJS_R002.md)
records independent rotation, transform, projection and integer references.

- [x] Keep finite directions usable when their norm overflows, preserve exact
  interpolation endpoints and integrate body rotations by angular displacement.
- [x] Use the same bounded inverse transpose in scene composition and lighting.
  Reject singular inputs even when cancellation produces a nonzero determinant.
- [x] Check 1,024 seeded cases, editor ray round trips, both retained drives,
  the offline HORIZON workshop and exported players.
- [x] All 24 workflows passed on the final PR head `5141d32`, including
  [Flight](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52441973511)
  and [8,000 fresh Endurance cycles](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52441973564).
  The [initial gate failures](docs/VJS_R002.md#hosted-qualification-on-pr-164)
  remain part of the record. [PR #165](https://github.com/QSOLKCB/VANILLAJS/pull/165)
  and [PR #166](https://github.com/QSOLKCB/VANILLAJS/pull/166) established
  routine scoped hosted verification and separate protected-main checks.

### VJS-R003 — THE PHYSICS FOUNDRY

**Merged in [PR #167](https://github.com/QSOLKCB/VANILLAJS/pull/167).** The [physics report](docs/VJS_R003.md) covers
movement, contact response and independent numerical references.

- [x] Cross tile seams without snagging, bound contact separation by the
  opposing clearance and retain normal speed on moving platforms.
- [x] Stage flight updates, share a single indexed cast snapshot, preserve
  zero-turn headings and reuse vehicle transforms during suspension lift.
- [x] Check all six face directions across 1,024 seeded cases, both drive
  receipts, the offline package and the exported players.
- [x] All 24 workflows passed on PR head `bb4a418`, including
  [52 fresh Flight checks](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52467949834)
  and [8,000 Endurance cycles](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52467949844).
  All 21 workflows passed separately on merge `9e9dcc9`, including
  [Flight](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52473745197)
  and [Endurance](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52473745065).
  Contacts remain axis-aligned and frictionless. General dynamic body pairs
  and mesh contacts stay outside this contract.

### VJS-R004 — THE UNIVERSAL CONTROLLER

**Merged in [PR #168](https://github.com/QSOLKCB/VANILLAJS/pull/168).** The [controller report](docs/VJS_R004.md) covers
shared controls and the existing Block Arena command journal.

- [x] Track simultaneous keys and pointers, preserve completed taps, cancel
  stale input and keep pointer lock acquisition separate from firing.
- [x] Recheck neutral controls after invalid readings or replacement, handle
  denied gamepad access and reject ambiguous USB calibration.
- [x] Compare 1,024 seeded commands across keyboard, touch and standard pad.
  Re-execute 16 mixed-device recordings and reject 16 altered tapes.
- [x] Check Chromium from source and the extracted offline package with real
  browser events and supplied controller samples.
- [x] All 24 PR workflows passed on the scoped head. The merge at
  `ec7e1c8` had 20 successful workflows out of 21.
- [ ] [CAD-002 on main](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52489590924)
  timed out during checkout. Its browser work was NOT RUN. Physical controllers,
  native touch hardware and cross-browser parity remain unqualified.

### VJS-R005 — THE PRESENTATION BRIDGE

**Merged in [PR #169](https://github.com/QSOLKCB/VANILLAJS/pull/169).** [INTEROP-001](docs/VJS_R005.md) compares the
[HORIZON drive](demos/horizon-lab/drive.html) with its optional
[Three.js consumer](docs/INTEROP_THREE_API.md).

- [x] Verify the exact local r182 inventory and preserve native startup.
- [x] Compare 17 transforms at every recorded tick, check 1,024 seeded
  cameras and run 1,000 CPU resource lifecycles.
- [x] Submit the recorded pose through both canvases in three camera modes.
  Lose and restore WebGL 2, remove the adapter and both vendor executables
  from the isolated offline cache, reload and repeat all 120 ticks.
- [x] All 25 PR workflows passed on the scoped head. All 21 workflows
  passed separately on merge `6648971`. Physical GPU, other browsers,
  pixel equivalence and cross-runtime floating-point identity remain unqualified.

### VJS-R006 — THE ASSET GATEWAY

**Merged in [PR #170](https://github.com/QSOLKCB/VANILLAJS/pull/170).** [ASSET-001](docs/VJS_R006.md) brings
[bounded static exchange](docs/ASSET_001.md) to [World Foundry](demos/creator-interop-lab/index.html#gateway).

- [x] Admit embedded GLB and glTF directly, validate expanded geometry and
  record poses, declarations and byte identity separately from the world.
- [x] Compare the original ramp with Blender and 3DLab at the exported pose.
  Reopen a baked GLB in both tools. Test the linked variant and seeded faults.
- [x] All 24 workflows passed on the scoped PR head, including
  [52 Flight checks](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52502686743)
  and [8,000 Endurance cycles](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52502686806).
  All 21 workflows passed separately on merge `a14936e`.
  Embedded material, texture, animation and rig imports remain outside
  the static profile.

### VJS-R007 — THE ANIMATION ENGINE

**Merged in [PR #171](https://github.com/QSOLKCB/VANILLAJS/pull/171).** [ANIM-001](docs/VJS_R007.md) adds a
[native fixed-tick rig](docs/ANIM_001.md) to the existing scene graph.
Try the selected mesh in [World Foundry](demos/creator-interop-lab/index.html#gateway).

- [x] Sample step and linear tracks, blend local poses, evaluate joint
  hierarchies and attachments and deform vertices with up to four weights.
- [x] Compare the Blender ramp at ticks 0, 60 and 120. Check 1,024 seeded
  reference poses and 1,024 faults. Preserve static exports and check
  preview cancellation and rig restoration from source and offline.
- [x] All 24 PR workflows passed. The merged tree matched the tested tree.
- [ ] On merge `5097fa7`, 20 workflows passed. [QGAME-MATH-001](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52513333519)
  was cancelled during checkout. Its local oracle and 12 Bun tests passed
  separately. Hosted execution for that merge remains unverified.

### VJS-R008 — THE MATERIAL ENGINE

**Merged in [PR #172](https://github.com/QSOLKCB/VANILLAJS/pull/172).** [MATERIAL-002](docs/VJS_R008.md) adds
[procedural surface materials](docs/MATERIAL_002.md) to the existing
[World Foundry preview](demos/creator-interop-lab/index.html#gateway).

- [x] Sample an admitted static mesh at fixed UVs. Check linear-light
  mixing, metallic and roughness response and sRGB bytes against an
  independent Decimal reference.
- [x] Keep rest coordinates while posing the mesh. Isolate editable
  recipes, lighting and the optional depth buffer from world exports.
- [x] All 24 PR checks passed. All 21 merge workflows passed after retrying
  [Proof of Speed](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52518630820)
  on `7102810`. Its first checkout stalled until the job expired. Embedded
  material import and hardware equivalence remain outside MATERIAL-002.

### VJS-R009 — THE PROCEDURAL WORLD

**Merged through [PR #173](https://github.com/QSOLKCB/VANILLAJS/pull/173).** [PROC-001](docs/VJS_R009.md) adds
[seeded terrain regions](docs/PROC_001.md) to
[The Retained World](demos/world-vis-lab/index.html).

- [x] Generate complete collision tiles from global coordinates. Check
  reverse traversal, stable IDs, seams, signed boundaries and mixed detail.
- [x] Change the preview window without changing collision or replay.
  Keep the editor SDK independent and correct subnormal chunk ownership.
- [x] Reproduce stalled Git transfers. Bound low-speed fetches inside
  the existing Proof of Speed and QGAME-MATH checkout retries.
- [x] All 25 scoped PR workflows and 22 workflows on merged main
  `53fc1fa` passed. Disk streaming and procedural gameplay remain out of scope.

### VJS-R010 — THE AUDIO BRIDGE

**Merged through [PR #174](https://github.com/QSOLKCB/VANILLAJS/pull/174).**
[Engineering record](docs/VJS_R010.md) and
[experimental API](docs/AUDIO_BRIDGE.md).

- [x] Prepare native effects and compact Demolab v1 banks with verified
  stereo WAVs. Keep synthesis, recorded frames and device playback separate.
- [x] Queue, edit and replay commands in the existing CHIP-AUDIO lab.
  Compare PCM against reverse command history and independent Rust output.
- [x] All 24 scoped PR workflows passed.
- [x] All 21 workflows on merged main `e6b640f` passed. The [Flight run](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52536498334)
  still in checkout at the R011 audit completed successfully.
- [ ] Rust still prepares Demolab recipes. Physical output, device latency
  and real-time callback performance remain unmeasured.

### VJS-R011 — THE AGENT ENGINE

**Merged through [PR #175](https://github.com/QSOLKCB/VANILLAJS/pull/175).** [Engineering record](docs/VJS_R011.md) and
[portable API and CLI](docs/AGENT_ENGINE.md).

- [x] Resolve symbols, direct tests and dependencies through the existing
  module and workflow catalogues. Preserve separate research status.
- [x] Run bounded JSON requests in the Creator Hub, headless Bun and a
  portable native SDK. Check the first changed tick and reject tampering.
- [x] Verify a separate SDK against trusted checkout bytes before use.
  The existing JS engines supply the calculations. A second native
  implementation has no demonstrated benefit for these operations.
- [x] All 23 scoped PR workflows passed. The merge preserved the scoped tree.
- [x] All 20 workflows on merged main `19754bd` passed, including
  [Flight](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52542758825)
  and [Endurance](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52542758335).

### VJS-R012 — THE FINAL QUALIFICATION

**Released in v4.0.0 via [PR #176](https://github.com/QSOLKCB/VANILLAJS/pull/176).**
[Engineering report](docs/VJS_R012.md) · [Release verification](#release-verification)

- [x] Compare all 120 accepted drive ticks across nine schedules. Exercise
  the Agent Engine, lift rig and audio clock. Detect altered steering,
  replay, timing and attachment failures.
- [x] Repeat independent numerical checks, CPU measurements, offline
  Chromium checks and separate SDK imports. Check the complete worker
  template and compare all package bytes with a clean rebuild.
- [x] Check the PR and merged tree separately, rebuild the tagged source
  and verify all three archives. The [release](https://github.com/QSOLKCB/VANILLAJS/releases/tag/v4.0.0)
  includes the archives, qualification report and checksums.
- [ ] Other browser engines, physical controllers, audio devices and GPU
  performance remain unqualified. The original HORIZON drive still differs
  between Bun and Chromium at tick 34. Keep floating claims runtime-local.

<a id="proposed-refinement-tracking"></a>

### Refinement tracking

The VJS-R identifiers track work alongside established missions. They add
no prerequisites. Experimental APIs retain their documented boundaries.

<a id="next-reviews--reuse-existing-consumers"></a>

### Recheck the released features in their labs

| Feature | Where to try it | What to verify |
| --- | --- | --- |
| [INTEROP-001 merged](docs/VJS_R005.md) | Compare the recorded HORIZON pose through native WebGL 1 and optional Three.js. | Check handedness, +Y up, −Z forward, camera alignment and replay after offline removal. |
| [ASSET-001 merged](docs/VJS_R006.md) | Use one small self-contained Blender export and a deliberately linked variant from a local fixture set. | Check dimensions, pivots and bounds in an existing editor. Reject linked content without fetching it or replacing the open scene. Compare with 3D Lab's importer at the same pose. |
| [ANIM-001 merged](docs/VJS_R007.md) | Sample the admitted ramp at three times in World Foundry. | Compare joint and tip coordinates against independent lever arms. Retain the static mesh on unsupported input. |
| [MATERIAL-002 merged](docs/VJS_R008.md) | Sample a material at fixed UVs using an admitted asset and an explicit mapping. | Compare colour values independently of screenshots. Keep a static preview for unsupported features. |
| [PROC-001 merged](docs/VJS_R009.md) | Rebuild a seeded region in two traversal orders. Use the [chunk tests](tests/chunk-grid.test.js) to check negative coordinates and exact cell boundaries. | Match shared edges and stable identities. Changing the preview radius must leave simulation and replay unchanged. |
| [Audio Bridge merged](docs/VJS_R010.md) | Edit a log in the [CHIP-AUDIO lab](demos/chip-audio-lab/index.html#bridge-title) and replay it offline. | Compare complete WAVs and normalized events with Demolab at different block sizes. |
| [Agent Engine merged](docs/VJS_R011.md) | Run the same request in the [Creator Hub](demos/creator-hub/index.html#agent-engine), headless CLI and separate SDK. | Validate the source closure and match the first differing tick. Reject malformed or substituted receipts. |

Keep game rules and DOM layout with each consumer. Start with a failing example in an existing module. Add a public helper only when its behaviour, dependency direction and second use are clear. Record the contract in [MODULES.json](MODULES.json) and the API guide when the interface changes.

<a id="verification-for-these-proposals"></a>

### Verification for future changes

Use the [qualified Bun toolchain](docs/BUN_002.md) for active regression, source, build and offline checks. Verify changed browser behaviour on the packaged path and offline. Apply the [evidence policy](docs/CI_INVARIANT_002_AUTHORITY.md) and report executed, reused, archival, failed and unrun work separately. Physical GPU checks remain owner-dispatched on reviewed main.

The sections below preserve earlier plans, publication states at the time and outstanding checks. The [Third Dimension sequence](#third-dimension-programme--implementation-pending-qualification) records the implementation order.

## After v3.1.0

[v3.1.0](https://github.com/QSOLKCB/VANILLAJS/releases/tag/v3.1.0) shipped all six numbered phases of the [OSS game reuse roadmap](docs/OSS_GAME_REUSE_2026_ROADMAP.md) through REPLAY-AUDIT-001 in PR #148.

**MATERIAL-001 — Sediment Works** takes up its first conditional follow-up, procedural environmental materials. This review candidate sets a 12,288-cell ceiling and a 24,592-byte simulation buffer budget. The [lab](demos/material-lab/index.html) lets creators paint, run and restore a chamber using the [experimental material grid API](docs/MATERIAL_001.md).

## Published baseline — v2.8.0, The Game Maker API

[v2.8.0](https://github.com/QSOLKCB/VANILLAJS/releases/tag/v2.8.0) was published on
16 November 2026 from `f7cd8d6a61791128b12fd72f8c94b6481889d197`, after
[PR #103](https://github.com/QSOLKCB/VANILLAJS/pull/103) was reviewed and merged.
It adds the owned Game Maker facade, layered tile worlds/body collision and the
complete portable platform-game workflow. This is the reviewed HORIZON baseline.

The published baseline has 67 experimental modules, 48 recipes and two research
experiments; [MODULES.json](MODULES.json) describes the current tree. Publication
does not imply stability. Historical `1.0.0` metadata is unchanged. The preceding
[v2.7.0 Scene & Narrative Foundry](https://github.com/QSOLKCB/VANILLAJS/releases/tag/v2.7.0),
Sprite/Game Feel and Creator Gateway, existing labs/Workbench, maths and offline
contracts remain. Browser reuse retains its [source-bound authority rules](docs/BROWSER_CACHE.md).

## ENGINE-EXPANSION-001 — sequential creator milestones

**Build the engine first.** Implement one milestone, verify its real workflows
and obtain owner review before starting the next. Owner merge and release are
separate decisions; no automatic tagging, publishing or deployment is authorised.
**Games2 remains unmodified during this programme.**

| Release | Milestone | Status and dependency |
| --- | --- | --- |
| v2.6.0 | **SPRITE-FEEL-001 — Game Feel & Sprite Foundry** | Published; owner merged PR #101 and released v2.6.0 |
| v2.7.0 | **SCENE-NARRATIVE-001 — Scene & Narrative Foundry** | Published; owner merged PR #102 and released v2.7.0 |
| v2.8.0 | **GAME-MAKER-001 — Game Maker API** | Published; owner merged PR #103 and released v2.8.0 |
| v2.9.0 | **HORIZON-3D-001 — 3D Racing Foundry** | HORIZON-001 through 010 merged. Physical-GPU comparison, owner play-through and publication pending |

[Detailed contracts, dependencies and acceptance gates](docs/ENGINE_EXPANSION_001.md)
distinguish existing primitives from future APIs. Every milestone needs a
reusable API, working lab, creator workflow, versioned data, tutorial, agent
integration, verification evidence and a future Games2 consumer seam.

### v2.6.0 — Game Feel & Sprite Foundry (published)

- Seeded original sprites, editable RGBA palettes, transparent pixels, animation
  frames, sheets/atlases, masks and bounded versioned import/export.
- Sprite Foundry: generate, paint/erase/fill, duplicate and edit frames, preview,
  undo/redo and export real reusable source data and PNGs.
- FPS weapon feel composed with existing input, character, weapons and combat:
  responsive look, ADS/FOV/sensitivity, explicit spread/recovery, trigger buffer,
  switch protection and cosmetic recoil separated from canonical shot direction.
- Weapon Feel Lab: three original profiles, moving hittable targets, actual
  tuning controls, ray/impact/cooldown diagnostics and inert recipe export.
- Exact source-pixel fixtures, strict rejection/rollback, cadence/ray/weapon
  tests, actual packaged browser editing/gameplay and offline/stale-worker checks.

The [AFTER//ZERO audit](docs/AFTER_ZERO_GAME_FEEL_AUDIT.md) records the reviewed
source pin, behavioural observations and licence boundaries. No donor campaign
or complete engine is copied. Sprite alpha/animation integration must preserve
the current Asset Foundry project schema; source RGBA equality does not imply
browser-encoded PNG byte equality.

### v2.7.0 — Scene & Narrative Foundry (published)

[Milestone contracts, creator workflows and evidence](docs/SCENE_NARRATIVE_001.md).

The published scene-graph API adds local/world affine transforms, camera/light
metadata, tracks and nested prefabs. Workbench authoring uses a separate validated
sidecar and explicitly owned preview; existing scene/project formats remain.

The published narrative API and lab provide original dialogue/choices, typed
conditions/effects, objectives/events, structural reachability/ending checks, bounded
cycles and replay-validated progress. Stories cannot execute code or HTML.

### v2.8.0 — Game Maker API (published)

[Milestone contracts, creator workflow and verification](docs/GAME_MAKER_001.md).

The published release adds an owned drawing/input/clock/audio facade, bounded layered
tilemaps and integer whole-body sweeps composed with existing motion laws. Game
Maker Lab teaches actual playable platform rules from an empty map through sprite,
level and interaction authoring to win/lose/restart and a complete offline ZIP.

The public-module Ember Relay example can be copied independently. Native runtime
packaging, source hashes, explicit resource disposal, creator guides and the agent
catalogue define what is reusable versus game-owned. Exports support these original
example rules, not arbitrary scripts or every Workbench project. Existing schemas,
numerical proofs and historical evidence remain.

### v2.9.0 — HORIZON, foundations and final polish

1. **HORIZON-001 (merged PR #105):** optional compatible native rendering/materials, lit geometry,
   procedural scenery, elevated/banked roads, original detailed vehicles, static
   batching and bounded low/high visual profiles. [Contracts and evidence](docs/HORIZON_001.md).
2. **HORIZON-002 (merged PR #107):** world-space SI vehicle dynamics, torque/gears, driven wheels,
   steering/grip/slip, four-wheel contact, suspension, elevation/banking,
   jump/landing and collision recovery with independent numerical reference cases.
   [Driving workflow and contracts](docs/HORIZON_002.md).
3. **HORIZON-003 (merged PR #108):** Track/Vehicle Foundries, data validation and retained history,
   original engine/tyre sound, scenic playable showcase with rival, camera choices,
   checkpoints/finish, full lifecycle, polish and verified offline export.
   [Creator workflow and completion evidence](docs/HORIZON_003.md).
4. **HORIZON-004 (merged PR #110):** curved procedural automotive geometry,
   material/environment polish, safe real reverse driving, camera/HUD improvements
   and matching visual/resource evidence. [Visual and driving polish](docs/HORIZON_004.md).
5. **HORIZON-005 through 008 (merged PRs #112, #113, #114 and #116):**
   bridge rails and recovery, assisted steering, rival contact, completed-gate
   visibility, start-boundary and terrain recovery, and reverse in Vehicle Dynamics.
6. **HORIZON-009 and 010 (merged PRs #117 and #118):** conservative visibility
   culling and retained roadside details. [Visibility](docs/HORIZON_009.md) and
   [graphics budgets and hardware measurement](docs/HORIZON_010.md).

Preserve current arcade handling and `qsol.vanillajs.track.v1`; elevated roads
require a versioned sidecar or separately reviewed migration. Real world-space
steering must not be disguised lane motion. Review screenshots and measured
budgets on identified hardware; GPU images never substitute for numerical tests.
The [v2.9.0 release handoff](docs/HORIZON_2_9_0_DRAFT.md#release-acceptance)
records the exact source, hosted checks and remaining device and driving checks.
The owner tags and publishes the accepted main revision. Publication opens
the implementation gate for [THE MACHINE DREAMS (#104)](https://github.com/QSOLKCB/VANILLAJS/issues/104)
and its [1080p exporter (#106)](https://github.com/QSOLKCB/VANILLAJS/issues/106).

## Games2 → VANILLAJS Integration Programme

1. Build a Games2 game using a reviewed VANILLAJS release.
2. Keep the game independently owned inside its own monorepo directory.
3. Develop and test its specific mechanics and content there.
4. Identify and document reusable innovations.
5. Review immutable revisions, provenance/licences, tests and numerical behaviour.
6. Independently adapt or extract suitable mechanisms into VANILLAJS.
7. Demonstrate them in a new Game Lab or creator tutorial.
8. Release the validated engine improvement with separate owner approval.
9. Let Games2 games adopt it through separate reviewed changes.

There is no automatic source promotion or direct repository coupling.
[The full integration register](docs/GAMES2_INTEGRATION.md) retains every current
Games2 idea, donor reference and distinguishable earlier proposal.

### Review milestone and completion criteria

Initial configurable policy: review after **three completed Games2 games** since
the previous integration review. This is a roadmap milestone, not a CI trigger.
Earlier review is permitted for a substantial reusable system or a fix needed
by multiple games. Record the counted games, source revisions, decisions and
next threshold in the integration register when a review actually occurs.

Completed means independently runnable, required documentation present,
prescribed tests successful, and an owner-approved release or equivalent
reviewed completion milestone. A README idea is not a completed game.
Promotion always needs separate owner approval and its own VANILLAJS PR.

Games2's own current policy governs game implementation and polish PRs.
Preserve its independent directories, ideas and donor lists. The linked
integration register records its historical source snapshot; its observation
that root instructions/roadmap were absent applies to that revision only.
This engine programme neither changes Games2 nor decides when its next game starts.

<a id="later-priorities--proposals-not-v250-promises"></a>

## Longer-term inputs — proposals beyond the scoped milestones

| Priority | Existing foundation | Candidate extension requiring review |
| --- | --- | --- |
| 1: FPS and arcade | Character/collision, combat2d/3d, mod adapters, navigation | Tactical AI, weapon/physics variants, platforming and side-scrolling systems |
| 2: Worlds and vehicles | Terrain, cuboid streaming, road-arcade, exact circuits; merged scenic3d/vehicle3d | Destruction, richer dynamic collisions and later route-authoring extensions beyond the HORIZON candidate |
| 3: Strategy | Navigation/flow fields, demo-owned RTS and VOIDWARD | Formations/unit behaviour, territorial and turn-based simulation |
| 4: Mechs and space | Flight, ballistics, orbital physics, space demonstrations | Mech combat, fleet combat and ship systems |
| 5: Persistent worlds | Existing bounded primitives and game-owned saves | Survival, crafting and world streaming policy |
| Continuing: creation | Soundtrack, demo-scene/timeline, data mods, replay and packaging | Better visual FX, procedural sound, mod workflows and tutorials |

The genre catalogue informs priorities; no row promises a complete new genre
engine. Each proposal needs a bounded contract, consumer, provenance and tests.

## Replay transport after v3.1.0

The conditional network phase builds on the published P6 replay authority. The [Replay Exchange candidate](docs/REPLAY_TRANSPORT_001.md) connects two browsers directly for one bounded transfer and verifies the tape on the receiving engine. Its scope is recorded runs. Live command replication would require its own authority contract.

## Historical milestones and evidence

The preceding [v2.4.0 Demoscene Foundry](https://github.com/QSOLKCB/VANILLAJS/releases/tag/v2.4.0)
was published from `128d7c924513f7d8ac08e2e11cc6832c5b7082fb` on
16 November 2026. It joined the 2D, Arcade Combat, Block Arena FPS, racing/track,
4X, soundtrack and Visual Workbench facilities; those capabilities are preserved.

[ROADMAP_HISTORY.md](ROADMAP_HISTORY.md) preserves the complete previous roadmap,
including its original completion states and then-current release wording.
[README_HISTORY.md](README_HISTORY.md) preserves research narrative and links.
[Verification history](docs/VERIFICATION.md) and the
[Creator Gateway record](docs/CREATOR_GATEWAY_VERIFICATION.md) distinguish
historical execution from this change's results. Evidence and proofs stay intact.

<a id="third-dimension-programme--implementation-pending-qualification"></a>

## Third Dimension programme — refinement review

CI-INVARIANT-002 and BUN-002 shipped in v3.6.0. The dependency order is
INTEROP-001 → ASSET-001 → ANIM-001 / MATERIAL-002 → PROC-001. The
[recovery record](docs/THIRD-DIMENSION-RECOVERY.md) preserves the earlier
qualification attempts. The five implementations merged in R005–R009.
Their individual reports above set the experimental limits. R012 checked
their interactions and distribution for [v4.0.0](#release-verification).

The owner permits a bounded, optional locally vendored Three.js presentation
adapter. Native mathematics, physics, collision, input, audio, fixed simulation,
navigation, scene identity, generation and replay remain authoritative. The core
must work without loading Three.js. This exception does not authorize arbitrary
framework or runtime dependencies. Keep the original execution inventory and JavaScriptCore numerical evidence
with the [BUN-002 record](docs/BUN_002.md) when evaluating future toolchain changes.
