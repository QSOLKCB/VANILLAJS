# Third Dimension donor and native contract audit

Read-only local inspection at mission baseline `3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff`, tree `9544dfaf1eb59508136a1fc1c553e65f99d034f2`. This report records inspection, not implementation qualification. No donor files, branches, dependencies, or remotes were changed. No browser work executed.

## Checkout identities

| Repository | Format | HEAD | Tree | Initial status |
|---|---|---|---|---|
| VANILLAJS | sha1 | `3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff` | `9544dfaf1eb59508136a1fc1c553e65f99d034f2` | clean |
| FPSJS | sha256 | `f0cc54bb5b9df01b3a65ea1c90f3cbedb43050e12c1107b0c112890bff8862e7` | `7c4f84b6f368af0b7de52ef162b44dcf80e48c688f9b94c069898da8277bea00` | clean |
| NS | sha1 | `66206230bc8504dc57808468adac6f1b5ffd39b4` | `8d4e40fe285d77f67c3eeffd7d3019734cfdff6b` | clean |
| YANG-MILLS | sha1 | `998501be9b886a477424fb77b45a68c396aabde8` | `baa052be42c94d1fd6a2b9e84e576b26d332a5b1` | clean |
| OPT | sha1 | `071fedcae596f7254bbd47bbd1c55e168c5fcfd3` | `dbea3b449b5d1f8785182813bb1410c1f83e00ca` | clean |
| Games2 | sha1 | `d14e1510f932ac481d14dce8ed1e7f0d5be3b41c` | `d77b302b0020527c03b37211788c907c9de316ae` | clean |
| OFFLINE-GAMES | sha1 | `2ccc87108316327ff19b622d62952114d555aee7` | `e3544b662557b9178989aeb1570866b515a21469` | clean |
| ARCADE | sha1 | `f29b780734a50171d55ae2f770930db8a487b31c` | `db3d9c2bb11f587df8ad0204edcd486192cc8007` | clean |
| GAMES | sha1 | `7e0a9019d07b491cffc9b698fa51acdb843c49cc` | `ee98908aa0bcf428249f45dafae7bea8153ae9ec` | clean |
| QwakeTF | sha1 | `3852d20c9744350b883e38560f492a5683f2e492` | `4ec11e31ea523480ce0497d6339eca7d753daaf5` | clean |
| Ski-Shooter | sha1 | `cb384f8e2e806604fde93140d7a4c41563d6165b` | `73d23aa742406d2a6c9b33fde2eddfe806cc5887` | clean |
| AFTER-ZERO | sha1 | `406a45927b819f7383f71649d261de675552ca9c` | `148bc80e3a2d21436824518a628ec5af1325479c` | clean |
| CorpoWars3d | sha1 | `5701949e4ef7047b715db808b777450c3bf49d53` | `a84c988ac8cf0ebb05367808dcc4f8a928602664` | clean |
| CorpoWars | sha1 | `289ba406e56fbc983b27613005bc12fedfeb6752` | `d5c6b88e15db727f2df05def0d1b9de84c735f67` | clean |
| Bullet-Time | sha1 | `03d4af42107124b581e3404b2396f53cdca52016` | `2353d810eceaba7403e713fdf7aaa35721491a93` | clean |
| Quickscoper | sha1 | `8da5569b1ee7565d9ae5fb0588847d262c896648` | `1b18dbb887546fc4e05c6156dcc4b3c978d8d8e9` | clean |
| Outruin | sha1 | `c9a0839fa1f8329f3eee4c7fd8637ae78cbad8c7` | `83b1859bf93e8c1ed9a80be35a19ebe9e12eb278` | clean |
| E8-Pinball | sha1 | `64f79fe1aeba84170be273785086c644c21f5bab` | `fcf617dc1e5fdce82884cb74033c37704e9cd4b3` | clean |
| Circuit-Overdrive | sha1 | `5e569e7c66dfccf96039d83df70ea580d32e7f5d` | `49e924f51ee869bc36dfcb146f5d3ab96f3ddc7c` | clean |
| Vehicular-Warfare | sha1 | `1c1085ba2edae2e78cb77f67794c1e110da3e08c` | `e23e43093520c61c30eda1a6730ac0b38e93fd3a` | clean |

FPSJS is a SHA-256 Git repository. Do not truncate its identifiers, use a 40-character validator for its provenance, or assume Git object IDs are content SHA-256 hashes. The other inspected checkouts use SHA-1. Root licence observations: GAMES is MIT; YANG-MILLS is MPL-2.0; NS uses an explicit Apache-2.0/software and marked CC-BY-4.0/prose scope map; the remaining roots are Apache-2.0. Root licences do not qualify every nested donor asset. No donor code or assets have been selected for copying.

## Native architecture to reuse

- `modules/math/index.js:60` already implements seededRandom with 32-bit Mulberry-style arithmetic. It coerces arbitrary seeds with `>>> 0`; add strict seed admission through a new bounded wrapper/API without changing existing streams. Named substreams should derive from admitted master seed, version and stable names, not consume the parent stream. Integer selection must disclose/avoid bias and bound rejection attempts.
- `modules/time/index.js` owns FixedClock and bounded debt/catch-up. Presentation consumes explicit time; do not introduce a second authoritative scheduler.
- `modules/scene-graph/index.js` already owns IDs, hierarchy, full affine matrices, inherited visibility, caller-time transform tracks and nested prefabs. It rejects cycles, missing targets, accessor/sparse data, singular matrices and duplicate identities. Limits: 128 expanded nodes, 16 hierarchy levels, 16 prefabs, 8 prefab nesting levels, 128 tracks, 32 keys/track, 256 KiB serialized graph, 0.1–300 s duration. SceneGraph snapshots validated input and samples without revalidating on every call. Use it for scene identity/prefab composition and retain its nonuniform-scale/shear semantics.
- `modules/navigation/index.js` supplies immutable X/Z NavigationGrid, four-neighbour A*, deterministic ties and bounded flow-field BFS. Grid admits 1–65536 cells. Use it as an independent physical-layout route check after generation, not only a room-graph connectivity check. An independent BFS over the carved walkable grid is suitable as a second oracle.
- `modules/collision/index.js` already supplies aabb, sweepAABB, moveAndSlideAABB and castSegment. `modules/geometry/index.js` supplies box batches, conservative AABB/frustum tests and StaticAABBIndex. Keep these authoritative; visual mesh admission does not turn a GLB into a collider.
- `modules/render-webgl/index.js` uses WebGL1 and native math projection/view matrices. `modules/render-lit/index.js` is a separate WebGL1 path with retained ownership, explicit profiles, normal matrices, finite materials and transactional mesh operations. Neither should receive Three.js types or share its context. Existing lit profiles have strict mesh/draw/pixel budgets; copy no numeric budget without new workload qualification.
- `modules/render-packing/index.js` supplies bounded reusable XYZ/RGB box streams (216 floats/box, maximum 4096 boxes). Preserve this native path for generated-layout preview instead of creating duplicate box geometry machinery.
- `modules/world-vis/index.js` supplies immutable retained source batches and conservative view selection; its RetainedLitWorld controller owns existing LitRenderer handles. Whole-triangle coarse LOD is deliberately an opt-in visual study that can have holes. Do not describe it as geometry-preserving simplification or use coarse visuals for collision.
- `modules/creator-interop/index.js` reuses validateSceneGraph and CAD presets; admits indexed assets with declared provenance, 24 assets, 256 vertices/512 triangles each, 64 placements and zones, 256 KiB package. It SHA-256 seals original assets and packages but explicitly treats hashes as integrity, not attribution signatures. Add GLB admission beside/within its existing interop namespace; do not silently replace this format or relax its budgets for imported models.
- `modules/cad-geometry/index.js` already generates lathe/primitive/convex extruded/bevelled geometry, exports deterministic OBJ and inspects topology/volume. CAD source has retained DabbleCAD attribution. Reuse public original geometry output for fixtures where suitable; do not claim all procedural formulas were newly authored in this mission.
- `modules/terrain/index.js` already supplies immutable triangular Heightfield, sampling/normals/triangles and bounded segment crossings. CellsX/Z are 1–128, finite coordinate domain. Height generation is intentionally caller-owned. Seeded height generation can produce its admitted samples; another heightfield/sampler is unnecessary.
- `modules/material-grid/index.js` is integer sand/water transport, not a graphics-material library or generic cellular-automaton generator. It uses integer-math.nextRandom; retain its distinct simulation contract.
- `modules/replay-audit/index.js` already audits display schedules using frozen callbacks and authoritative trace hashes. Its build pins currently require 40-hex SHA-1. Reuse its cadence methodology for adapter fixtures but do not silently claim the four existing model replay kinds support arbitrary scenes or SHA-256 Git repositories.

## Bounded choices for later implementation

INTEROP: optional `modules/interop/three/` explicit import, local vendor closure, original Apache integration / upstream MIT files. Do not import it from core. Start independent canvases with one caller-owned authoritative scene snapshot; retain native fallback with an explicit reason. Verify native matrices against Three camera/pose matrices, not screenshot similarity.

ASSET: renderer-independent GLB parser/admission before any GLTFLoader call. Admit a narrow versioned subset with JSON complexity/bytes, chunk, range, index, hierarchy, texture decode, skin and animation quotas. Reject external URIs, unsupported extensions/compression and all unknown structural variants. Preserve a separate explicit collision-proxy record and provenance sidecar. Successful loader completion does not establish admission.

ANIM: scene-graph already samples TRS tracks. Three AnimationMixer may handle qualified skin interpolation as presentation, driven by absolute caller time with explicit state transitions. Game state never depends on mixer events. Preserve existing native renderer and material-grid APIs.

PROC: a coherent initial public generator can use admitted integer cell bounds, BSP partitions, guaranteed-connected carved rooms/corridors, stable region IDs, reserved cells and scene-graph prefab placement. Keep structural and cosmetic streams separate; validate room graph AND carved-grid routes AND finite nonoverlapping collision geometry. Flat integer topology supports exact same-contract round trips; terrain floats need explicit tolerance/runtime qualification. No current catalogue module is a complete general-purpose BSP/room generator.

## Donor source observations and selection

The following source headers, imports, exports and representative implementation sections were inspected to identify overlap, not to certify whole repositories:

| Repository/source | SHA-256 of inspected file | Observation |
|---|---|---|
| `FPSJS/modules/proving-ground/mesh.js` | `952506dd5be3759658dcd0cbf59b93428f8532f17349f50944aad9aff180b7fb` | Existing native MeshAtlas; directly consumes vendored VANILLAJS boxVertices. Design reference only; do not vendor engine back from consumer. |
| `OFFLINE-GAMES/VAGRANT_STARS/js/sim/models.js` | `7ec8d7c970d73ec9b0fe146f514c08e6959715cf95382d4aa1dec2ac4f62e82d` | Original pure-data mesh Builder and seeded rocks/stations, but imports game mod-api/HULLS. Avoid transplanting game closure. |
| `GAMES/LATTICE_CORSAIR/renderer.js` | `a70658366f5c6815469508184df485b8f60b0d2cca2fc5c54c9d915f877fbcea` | Retained shapes and seeded starfield; globals QsolNative and game hull skins. MIT attribution applies if later copied. |
| `QwakeTF/src/models.js` | `d09dd0a61097807f391eb04f20b7d6527219ba09e3b103b0023edd39fb98f183` | Brush models refer to named LibreQuake textures; asset rights and full closure need separate inspection. No donor assets selected. |
| `Ski-Shooter/site/src/world.js` | `ac5824ae0d21a2a55e06562e2bbcad91096aec33e1b882b9bdcee40d2985a0f4` | Triangulated heightfield/segment logic already extracted into native terrain with historical provenance; do not duplicate. |
| `AFTER-ZERO/public/src/arena-geometry.js` | `a59a79d9f4f3d57f8b2746f00236033d968cbaee93baf240ad94bba570611f6f` | Two-entry complete-tile-signature geometry cache captures owned inputs; game Navigation/worldFor dependencies. Concept already matches native retained ownership. |
| `CorpoWars3d/src/renderer.js` | `09252b0d844c72bd35e13d37926615912ec3a760bf82e768478e8e332b5ba7bd` | Native instanced renderer with CPU fallback; imports city/fps/objectives/skins; existing upstream appearance/packing covers useful generic overlap. |
| `CorpoWars/src/renderer.js` | `4733aa41d65074f10d3d2ab0fe6dda00765db76b863e32809f064db04d3e7c9f` | Retained faceted character/material templates and native WebGL2. Uses different world convention; not a general skin/GLB pipeline. |
| `Bullet-Time/src/world.js` | `4112f642fe325ef7eb2ba60053160fd31d18367e00d10d1de8658e9e21b6942d` | Game-owned static concourse geometry with distinct solid/glass lists. Reference collision/presentation separation only. |
| `Quickscoper/src/world.js` | `e04202e5d43cb45c0c603c4b13b1675e87048b32c2f33338c567223980e3531c` | Game world creation; no selected reusable GLB admission or skeletal pipeline. |
| `Outruin/js/render.js` | `cfb0a0f3bd141bfc0964c36646c8a48040574f3a6b3a64a474e51be319b56d29` | Road renderer and game targeting; prior VANILLAJS road-arcade/pursuit provenance already records extraction. |
| `E8-Pinball/game/core/route-geometry.js` | `1bd1cb24c33d8de569cbf33bd9fc7d3db2c930bea413f97d35b41a9187ba05ff` | Explicit bounded elevated-route geometry and physical transition ownership; units are table-specific, not SI general engine contract. |
| `Circuit-Overdrive/src/geometry.js` | `ffea518eb5f0bd166cbb7a62d74aa1ecdd18734be482721f84d9b63c3d4baa81` | Native triangle/quad geometry and road-frame transforms consume VANILLAJS math; keep artwork game-owned. |
| `Vehicular-Warfare/game/models.js` | `b3995e7917d033e4e164f6bd7d18194b3cfdf5cf36ebdca6f51211beb78bb619` | Original vehicle models use VANILLAJS math/boxVertices, -Z forward. No reason to copy fictional models for required new original assets. |
| `NS/research/crucible_contract.json` | `46f0e954f511687e7db46dcd1b78079dd3439f2269a7fd511b38c855152bfdc8` | Domain-neutral failure records and explicit evidence authority; no numerical physics code selected. |
| `YANG-MILLS/contracts/YM-EVIDENCE-V1.json` | `f5b773262d65f6d8fb65bccfd9670eff170d83257da4fdca446cb50bff8fddd1` | Evidence binds source/contracts/toolchain/tolerances; hash is identity and integrity only, numerical observations are not proof. |
| `OPT/optimizations/OPT-TRUST-001-integrity-is-not-authenticity.md` | `19d490b736c4e3ee1ce16baf15f3be638b84741bc44982ee1827330f76d13619` | Qualify bytes and producer separately; complete paid lifecycle and failed observations must be retained. |

Games2 inspected at root catalogue and voxel-sandbox rules: that candidate is explicitly documentation-only scaffolding; it is not an implemented procedural-world donor. ARCADE has established FrameGate/integer/tooling references already represented in VANILLAJS; no new source selected. Any future source copying still requires complete file/dependency and nested-licence inspection.

## Research transfer boundary

OPT checkout exactly matches v1.6.0 requested commit and tree above. Read README4AI.md, OPTIMIZATION-PROBLEM.md, CATALOG.md and the eight requested optimization records. Apply OPT-INV-001 complete-equivalence reuse; OPT-ID-001 semantic identity; OPT-INV-002 cheap necessary discriminators only (a collision still needs full identity); OPT-REDUCE-001 sound conservative reduction; OPT-CRIT-001 actual critical dependency/cost measurement; OPT-LIFE-001 exact task coverage/outcome/teardown; OPT-OBS-001 retain failures; OPT-TRUST-001 authenticity distinct from hashes. Records do not establish target speedup. Required target contract is P=(X,F,f,d,C,B,S), with bounded test/measurement budgets and rollback on invariant failure.

NS research supports explicit admission, prohibited states, append-only failed-attempt records and target-domain validation. NS survival counts are not proofs; copied research prose may be CC-BY-4.0 by explicit marking. YANG-MILLS is a conceptual evidence-contract reference only; its MPL code is not selected.

## Blender and packaging observations

`command -v blender` returned no path on the available PATH. No install was attempted. Blender export execution is NOT RUN; inspectable hand-authored GLB fixtures remain feasible. This does not prove no Blender installation exists anywhere on disk.

`scripts/build.js` currently copies modules/demos/api/offline plus licences/catalogue, explicit research kernels and Markdown documentation; it does not copy a root vendor directory. Adding root vendor/three requires an explicit inventoried vendor allowlist and matching verifier updates, not recursive blanket vendor copying. Existing precache is capped at 16 MiB before worker generation. Three/GLB additions must be budgeted and project-relative. Build generates per-byte SHA-256 manifest and service-worker namespace from all files plus template bytes; new dependency reuse must account for the relevant worker behavior without interpreting full-package churn as every lab changing.

## Verification status

EXECUTED: read-only Git identity/status inspection, root policy/license inspection, catalogue/API/source inspection, file SHA-256 calculations, Blender PATH probe. NOT RUN: donor code, donor tests, any browser workloads, Blender, GLB loading, adapter/procedural acceptance. No donor implementation copied and no performance measured.
