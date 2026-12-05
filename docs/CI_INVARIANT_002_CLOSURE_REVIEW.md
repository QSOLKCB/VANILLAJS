# CI-INVARIANT-002 source closure review

This is an agent source/dependency review against baseline
`3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff`, with candidate CI changes in the
working tree. It is **not independent GitHub approval**, a browser execution,
or admission of any historical artifact. Exact inspected source hashes are in
[`closure-review-sources.json`](../evidence/CI-INVARIANT-002/closure-review-sources.json).

The Flight execution domain retains all seven existing service-worker consumers
and the complete verified offline package. No dependency is omitted merely
because a changed-file list calls it unrelated. The review updates exact source
pins after inspecting local imports, resource-producing and resource-consuming
operations, public contracts, relevant tests, and the browser dispatch inventory.
The bounded dependency recognizer remains a conservative aid, not a general
JavaScript parser or a proof. A successful scan alone did not authorize a pin.

## Reviewed source families

Paths below are relative to the repository root. The machine-readable inventory
enumerates each file separately and binds its exact SHA-256.

| Sources | Inspected boundary and resource reasoning | Existing contract / negative tests |
| --- | --- | --- |
| `modules/airframe/index.js`, `modules/cockpit-rig/index.js`, `demos/cockpit-physics-lab/{app,missiles}.js` | Literal native flight/math/input/render/time/vehicle imports; procedural geometry, owned finite pose/configuration records and bounded fixed ticks. Missile source is demo-owned arithmetic. No file loader, network resource, script constructor or dynamic module name. | `COCKPIT_PHYSICS_001.md`; airframe, cockpit-rig, cockpit-missiles tests cover malformed/accessor inputs, fixed-tick repeatability and presentation independence. |
| `modules/{blit,copper,chip-audio}/index.js`, matching lab `main.js` / `start.js` | Pure bounded typed pixel/PCM storage. Labs draw original generated pixels or copy generated PCM into Web Audio. Chip WAV object URL is a downloadable Blob with an explicit filename and revocation, not a fetched or executable resource. | `BLIT_001.md`, `COPPER_001.md`, `CHIP_AUDIO_API.md`; independent minterm/scanline oracles, malformed admission, PCM range/WAV and storage ownership tests. |
| `modules/cad-geometry/index.js`, `demos/editor/{app,cad-profile-workshop,geometry-forge}.js` | Literal module imports; bounded authored polygons/profiles, OBJ text and canvas workplanes. Editor file reads feed existing data validators. DOM creation uses fixed button/span/option/canvas tags. JSON Blob downloads are explicit exports. New geometry panels do not import the dormant copied VOIDWARD application, audio or renderer. | `CAD_001.md`, `CAD_002.md`, `CAD_003.md`; CAD geometry/profile/forge tests include getter/sparse input, pentagram rejection, source ownership, existing project round trips and independent volume calculations. |
| `modules/creator-interop/index.js`, `demos/creator-interop-lab/app.js` | Literal scene/sensing/tactics/CAD dependencies. Source-provenance strings remain inert; Web Crypto hashes bytes, never retrieves the claimed source. Local file input passes `openCreatorPackage`; output is JSON download. | `CREATOR_INTEROP_001.md`; package tampering, executable fields, duplicate identities, invalid occupancy, coordinate and byte bounds. |
| `modules/material-grid/index.js`, `demos/material-lab/{app,chambers,view}.js` | Existing integer PRNG and fixed clock; chambers are source-owned arrays. Canvas backing storage is local. Imported files restore bounded JSON snapshots; export Blob is not executed. | `MATERIAL_001.md`; independent labelled-grid oracle, conservation, maximum storage, snapshots, rejected edits and cadence parity. |
| `modules/projection25d/index.js`, `demos/projection25d-lab/start.js` | Pure finite projection with original in-source rectangles. Canvas preview does not fetch models or use the separate OBJ CLI. | `PROJECTION25D_API.md`; ownership, visual/collision separation, sorting and malformed data tests. |
| `modules/replay-audit/index.js`, `demos/replay-audit-lab/{app,scenarios}.js` | Literal simulation imports and Web Crypto SHA-256. Host callbacks receive presentation samples; imported records cannot supply callbacks. Local files go through independent replay admission. The lab exports JSON Blobs and uses a source-owned baseline identity. | `REPLAY_AUDIT_001.md`; forged/stale/truncated receipts, invalid commands, exact export round trips and rendering-cadence authority checks. |
| `api/replay/{peer,wire}.js`, `demos/replay-link-lab/app.js` | Wire data is bounded inert receipt bytes. `createReplayPeer` explicitly creates `RTCPeerConnection({iceServers:[]})`; this is a network capability, not a claim of a pure/offline-only API. Lab startup creates no peer; pairing requires its explicit button. Existing Flight dispatch does not invoke that pairing flow. The files are still fully packaged and hashed. Future peer-execution reuse must also bind its signaling/peer inputs and execution domain; this registration does not qualify network results. | `REPLAY_TRANSPORT_001.md`; sequence/size/build validation, malformed UTF-8, invalid pairing, cancellation during verification and local receipt replay. |
| `modules/sensing/index.js`, `demos/sensing-lab/{app,mission}.js` | Existing collision/geometry imports and source-owned immutable mission data. Display rows use fixed DOM tags and `textContent`; no resource loader or executable user content. | `SENSING_API.md`; independent slab oracle, invalid input rejection, 38-command training route, blocked move preservation. |
| `modules/tactics/index.js`, `demos/tactics-lab/{app,scenario}.js` | Existing sensing/navigation authority; finite source-owned scenario and seeded tie handling. DOM rows/options display inert fields. No deferred code loading or external AI source. | `TACTICS_API.md`; real occlusion, inaccessible paths, occupied objectives, atomic rejection and independent fixed-turn replays. |
| `modules/trajectory/index.js`, `demos/trajectory-lab/app.js` | Literal sensing/lead/collision imports; finite actor/wall records and bounded point/AABB stepping. Preview uses source-owned data and no model/image loader. | `TRAJECTORY_001.md`; swept contact, wall ties, split-step equality, unknown IDs and malformed inputs. |
| `modules/world-vis/index.js`, `demos/world-vis-lab/{app,world}.js` | Literal geometry/math/material and existing HORIZON scenery imports. Owned retained vertices/materials feed the native renderer; context restoration uses the supplied renderer. No external texture or mesh loading is introduced. | `WORLD_VIS_001.md`; independent corner oracle, physical-source preservation, resource budgets, retention/rebind/disposal. |
| `modules/fx-pipe/index.js`, `modules/render-packing/index.js` | These occur in the complete editor-generated namespace. Fixed owned Float32 buffers; FX imports only integer scale, packing has no imports. Neither has a DOM, network, image, texture, worker or executable-content loader. | `FX_PIPE_001.md`, `RENDER_PACKING_001.md`; independent BigInt transform / historical box-byte references, overflow rejection and backing-store reuse. |
| `demos/racing-lab/{app,run,world}.js` | Native literal imports; physical simulation and replay records remain source/data. Speed markup is a numeric value plus a fixed `small` tag. Export is a JSON Blob. No new executable import or remote asset. | `tests/racing-lab.test.js`; original mode/route/replay and rejected-input obligations remain unchanged. |
| `demos/dreamline/{app,film,geometry,horizon,music,production,raster,transport}.js` | Literal E8/native timeline/scene/HORIZON imports; production is an in-source inert score, geometry is generated, and audio uses generated PCM. Project/score files are JSON parsed and validated; there is no texture/music download. Blob URL is a project export. | `tests/dreamline.test.js`; source score admission, generated soundtrack/film timing and existing native scene integration. |

The six changed browser harnesses were inspected separately:

- SubHunt and HORIZON Drive retain fixed local page navigation, ordinary local
  helper imports, Web Audio/native input fixtures and output-only downloads.
- Demoscene retains its source-bound portable package generator/local map server;
  its new ordinary helpers are traversed rather than ignored as URL syntax.
- VOIDWARD's three page-relative dynamic imports map explicitly to its own
  `js/render.js`, `js/core.js` and retained surface-detail vendor source. The
  complete campaign inputs and full manifest remain bound. Diagnostic `new URL`
  calls do not introduce a new execution source.
- Game Maker API retains exactly three literal `/VANILLAJS/` module roots and
  the existing API example. Its clock controls do not change dependency mapping.
- HORIZON Race retains exactly three browser-relative imports of race view,
  project and model. The ordinary host imports remain separate and bound.

No browser workload source was changed during this review. Updating a harness
pin records the changed harness as a new input; it does not make an old
execution with different harness bytes reusable.

The Game Maker portable archive, HORIZON race archive and HORIZON local-file
archive are source-owned JSON/string tables. Their builders were inspected and
both existing exact-source verifiers executed successfully, without `--write`.
Their entire bytes and generator source remain bound. This does not treat an
arbitrary downloaded JavaScript archive as admitted content.

## Generated namespace handling

`packageProvenance` rebuilds and byte-verifies all supported runtime namespaces.
`inheritVerifiedCopyAudits` already carries ordinary exact source audit pins to
their byte-identical copies. It now also carries a previously reviewed
**copy-specific** opaque record when the namespace name changes:

1. The original and current copy must both equal the prior reviewed SHA-256.
2. The prior copy must itself have an agreeing executable audit pin.
3. Only paths inside that old namespace are relocated to the verified new one;
   explicitly original resource roots remain original.
4. It never invents an opaque rule from a source-module rule. Copied relative
   resources can differ from original resource resolution.

This preserves the existing narrowly reviewed dormant editor copies without
pretending their absent vendor directories are executable entry points. Any
new importer or changed source needs its own reviewed hash. Every generated
member still belongs to the full package identity.

The live profile can now add contract/test requirements by module prefix.
Extensions merge with frozen requirements; they cannot remove or replace them.
Malformed prefixes, escaping paths, empty sets and duplicates reject. The
frozen policy, historical fixtures and old schemas remain intact. Changes to
these module contracts or negative tests therefore invalidate relevant reuse.

`scripts/ci-execution-scope.mjs` was inspected and added to live shared inputs:
it selects explicit execution/reuse/not-run dispositions and removes named
credential variables from child environments. It neither reads files nor loads
modules, so it adds no new runtime root.

## Executed verification and limitations

- Bun 1.4.5 `(a7733435c)`: **174 tests passed across 21 source-contract files**;
  **11 passed across 2 additional FX/packing files**. Raw logs are in
  `evidence/CI-INVARIANT-002/closure-unit.log` and `closure-extra-unit.log`.
- Profile/provenance tests: **14 passed across 3 files**, including adversarial
  namespace changes, changed source/review identity, missing copies/resources,
  newly added unknown executable source and relevant asset modification.
- Existing Game Maker and HORIZON exact-source archive verifiers: **EXECUTED**.
- Frozen independent Python closure oracle: **EXECUTED**, unchanged SHA-256
  `285e8aee6e447c0c4be5da298b83856735bf4d7334444f6b2fb37ffd0c320ddf`.
- Static full-package profile: zero analysis issues for all seven suites at
  this reviewed boundary. The diagnostic uses an explicit fixture environment,
  so it cannot establish browser identity or qualify execution reuse.
- Historical and current browser execution: **NOT RUN** by this review.

The intermediate diagnostic is retained, including its then-outstanding
71/60 issue counts. The reviewed diagnostic records the later inspected source
boundary. Neither document is an execution receipt. Unit test success is not
independent human review, rendered screenshot evidence, performance evidence,
or permission to run historical suites.

The original review left Endurance dependency projection unresolved. The later
owner correction now adds a separately bounded functional contract in
`scripts/lab-endurance-identity.mjs`: exact runner/registrar, blocked workers,
per-group runtime closure, independent generated-output reconstruction, original
catalogue subset, host fixtures and workflow seed/iteration/toolchain mappings.
Tests execute the exact registrar in an isolated VM against changed manifests;
they do not claim that browser startup timings are invariant. Historical timings
remain archival. New relevant assets, unreviewed imports and catalogue changes
reject; unrelated module changes qualify only under the established projection.
All four current group comparisons qualify with zero new cycles. Full current
package identity also matches the original; no performance saving is measured.
