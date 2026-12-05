# BUN-002: HORIZON-004 contact reference

The original HORIZON-004 assertion protects the road and terrain contact data
while decorative geometry changes. Its recorded road hash belongs to the
Node/V8 execution domain. The [scenic API](SCENIC3D_API.md) already promises exact
source arrays within one JavaScript runtime and explicitly excludes a promise
of cross-engine bit identity.

The Bun test therefore compares current contact records **exactly** with the
independently frozen pre-change implementation executing in the same pinned Bun
runtime. It also executes the original Node road and terrain hash assertions
against their unchanged, SHA-256-verified archival JSON. The current terrain
still satisfies its original literal hash directly. No current Bun road hash
has become an expected golden, and no production geometry changed.

## Immutable reference

Original repository: `https://github.com/QSOLKCB/VANILLAJS`.
Reference commit: `f263d43627970d8c3cfb2d54eed8fdeed2e7c457`.
Reference tree: `36101a461469f39c4ba3af86c5f79579bc6c2aeb` (SHA-1).
This is the pre-change main revision named by the original test. The visual
implementation changed later at `3bb5c5925dd7741cf307fc0b41134900875035e3`;
using that later implementation as the reference would undermine independence.

The [test fixture](../tests/fixtures/horizon-004-reference/provenance.json)
contains exact original blobs, the original commit object and seven ancestor
tree objects. Before importing reference code, the loader reconstructs their
Git identities, binds each regular file to the original tree, verifies SHA-256,
and rejects extra/missing files, symlinks, changed import edges or provenance.
All reference imports stay inside the frozen closure; none resolves to the
current engine. The three engine files and original authored recipe total
38,223 bytes. Original Apache-2.0 and donor attribution headers are preserved.

| Original path | SHA-256 |
| --- | --- |
| `modules/scenic3d/index.js` | `ff7a8193648e807a72c4017d4b1f129f77d4e731646e0d29928e6db603d649c1` |
| `modules/terrain/index.js` | `500756acf093f44e2e6c7e993a4b8f3f6f720abaf32db99fe0189d9b65fdc186` |
| `modules/math/index.js` | `4f4ebf0786b97342c11004b8830a535890b16693458a0436edb1fc581a411da7` |
| `demos/horizon-lab/scenery.js` | `f6618721b2ad4365292300d0ff534f1ce2f47712ebc5c740381b250a32068acf` |

The scenery source also equals the independently retained
[HORIZON-004 baseline snapshot](evidence/horizon-004/shader-reuse/baseline-geometry.js.txt).
Both original before/after package manifests corroborate all four source hashes.
Existing archival files were neither replaced nor relabeled as new execution.
The fixture and helpers live under `tests/`, outside the public package allowlist.

## Numerical contract

The finite admitted fixture is Cape Aster, seed 7331, both low/high profiles,
192 road triangles and all 3,136 terrain cell triangle arrays. Within the pinned
Bun/JSC domain every current field must equal the frozen reference exactly,
including normal components, points, UVs, identities, order and terrain values.
A one-ULP normal mutation fails this gate even if below the supplemental bound.

Between the archived Node result and Bun, every nonnormal road field and every
terrain coordinate must still match exactly. Unit-normal components have the
separately declared absolute bound `2^-48` (sixteen binary64 machine epsilons).
This is a bounded fixture qualification, not a universal guarantee about
JavaScript `Math.hypot`, and it never replaces exact current/reference equality.

A Python-standard-library oracle starts from the exact shipped Float32 point
values, independently computes cross products and normalized directions using
Decimal square roots at 100 and 160 digits, and requires their rounded reference
values to agree. Both archived Node and freshly computed Bun normals must stay
inside that bound. Degenerate geometry, wrong winding, nonfinite values,
non-Float32 positions and excessive/inverted normals reject. Thus changing
the normalization direction cannot be excused as a runtime rounding difference.

The original 17 test names, all existing negative assertions, analytic normals,
seams, wheel arches, UV checks and geometry budgets remain. The changed road
assertion's runtime domain is explicit: the archival Node literal remains an
executed integrity assertion; current Bun geometry is compared to the historical
algorithm executing under Bun. This is not a claim that the Node hash describes
fresh JSC output.

## Reproduction and evidence

```sh
bun test --timeout 120000 ./tests/scenic3d-polish.test.js ./tests/scenic3d-runtime-reference.test.js
bun tests/helpers/qualify-horizon-contact.mjs
```

The qualification command refuses to overwrite a prior result. Its report binds
the actual source files, Bun executable/revision, JavaScriptCore revision,
Python version, original commit/tree and complete contact outputs. Identical
serialized outputs share a content-addressed data file; each independently
computed current/reference/profile identity remains explicit in the report.

[Qualification report](../evidence/BUN-002/horizon-contact/qualification.json)
and raw contact data record this bounded CPU execution. No Node executable or
browser is launched. This gate alone does not complete BUN-002: the entire
original regression inventory, tooling checks and separately scoped Chromium
orchestration still require qualification.
