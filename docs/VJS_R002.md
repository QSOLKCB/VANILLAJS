# VJS-R002 — The Mathematical Core

Both retained HORIZON drives still match their original states and events
at all 120 ticks in qualified Bun. The new checks exposed finite directions
collapsing to zero, a lost animation key, and singular transforms that
could pass through to lighting and scene composition.

## Reproduce

Run from a full checkout. The [math API](API.md#numerical-boundaries-vjs-r002)
defines the inputs and migration guidance. The [reference](../tests/helpers/math-reference.mjs)
prints the seed, limits and observed maxima. The [regressions](../tests/math-core.test.js)
include the counterexamples below.

```sh
bun scripts/js-runtime.mjs --require-qualified
bun tests/helpers/math-reference.mjs
bun scripts/check-independent-drive.mjs
bun test --timeout 120000 ./tests/*.test.js
bun scripts/check.js
bun scripts/build.js
bun scripts/verify-offline.js
```

With the existing [pinned Chromium environment](BROWSER_CACHE.md) prepared
locally, extract the verified package into a clean directory. Leave CI
unset. The [local diagnostic](../scripts/check-drive-browser.mjs) checks
the tooling inventory, source revision and all package entries before use.

```sh
stage=$(mktemp -d)
tar -C dist -cf - . | tar -C "$stage" -xf -
bun scripts/check-drive-browser.mjs "$stage"
```

| Role | Commit | Tree |
| --- | --- | --- |
| Main after [#163](https://github.com/QSOLKCB/VANILLAJS/pull/163) | `eae08133a8b260bc53178fb7c9acdb25c2e2f8cc` | `dd232faf3ec03b760ae57d0019b4ebf5230a1000` |
| Runtime and new recording identity | `61d14f6b8b1540ffc769d7f07249c53859cbc7a3` | `72c00b1fa4d8b3b84bf1332ba63f6fbfcb9bd9d4` |
| Implementation including replay and Chromium checks | `52795e022b15ef1550c89b42c81638c15173b9a3` | `77e5019a549a0c34839716cc0bae304dc5b13721` |

## Findings and corrections

The catalogue has 87 experimental modules. Sixteen depend directly on
`math`, which remains pure and has no imports. Scene composition and lit
rendering already depended on it. Both computed the same cofactors with
different traversal orders. They now use one experimental export,
`normalMatrix3`. Lighting needs the inverse transpose. Scene composition
transposes it back and applies the inverse translation. Both retain their
own admission and output bounds. No module or dependency edge was added.

In the following examples M is `Number.MAX_VALUE`. The first ten new tests
all failed on the baseline, including the test for the missing shared export.

| Reproduction | Previous result and cause | Current check |
| --- | --- | --- |
| Coordinate getter returns 1 then NaN | A second copy could return an unvalidated value | Read each index once into detached storage |
| Normalize [M,M,0] or Flight orientation [0,M,0,M] | The norm overflowed and its reciprocal zeroed every component | Rescale before dividing, preserving direction and the original tiny-input cutoffs |
| Rotate [M,0,0] by a half turn around Y | Doubling the cross product overflowed | Leave four bits of headroom and recover [−M,0,0] exactly |
| Interpolate M to −M halfway, or sample an interior scene key at 1e−15 m after 1000 m | The difference overflowed or subtraction erased the key | Weighted fallback returns zero at the midpoint. Exact endpoints preserve the authored key |
| Y rate 1e−13 rad/s over π/2 × 10¹³ s | A speed threshold selected a linear approximation for a quarter turn | Branch on half-angle. Forward maps to −X within 1e−14 |
| Perspective with near 1 and far M | The far × near term overflowed during doubling | Use near / (far − near). Entry 14 is −2. Invalid clip domains and unrepresentable matrix outputs throw |
| Duplicate rows [100.1,102.1,103.1] with the third offset by [1e−7,0,−1e−7], or the transpose | Cancellation left a determinant above the old absolute cutoff | Both consumers reject the singular transform. The relative guard scales with the six absolute triple products |

These are bounded corrections. The determinant guard can reject some
invertible inputs. It does not bound the error of every accepted inverse.
Float32 still loses depth resolution at distance. Ordinary dot and cross
products require representable intermediates. No general projective inverse,
arbitrary precision arithmetic or change to the integer runtime was needed.

## Independent references

The 1,024 cases start at seed `0x524002`. Coordinates use metres, +Y up,
−Z forward, right-handed xyzw rotations and column vectors. Test positions
span ±50 m, vector components ±10, angles ±3 rad and positive scales
0.25 to 4. The projection uses 1 and 128 m clips, depth 5 to 100 m,
vertical field of view 0.6 to 1.6 rad and aspect 0.7 to 2.2.
These are maximum absolute component errors on this run, rounded up.

| Comparison | Observed bound | Limit |
| --- | ---: | ---: |
| Quaternion versus Rodrigues rotation | 8.89e−15 | 1e−12 |
| Either sign of the endpoint versus half-angle rotation | 1.16e−14 | 1e−12 |
| Body roll at 3 rad/s for 1/120 s before world rotation | 1.25e−14 | 1e−12 |
| Scene point versus scale, rotate, translate | 3.56e−14 m | 1e−11 m |
| Inverse applied to independently constructed world point | 2.85e−14 m | 1e−11 m |
| Normal versus reciprocal scale then rotation | 1.78e−14 | 1e−12 |
| WebGL normalized coordinates versus pinhole projection and depth (129 − 256/d)/127 | 1.45e−6 | 2e−5 |
| Editor pixel to ray and back at 20 m, 640×900 and 1600×900 | 0.000337 px | 0.01 px |

Each case also checks signed 32-bit inputs with independent BigInt
expressions for raw dot, cross and squared distance, interpolation with
denominator 65,536, and multiply-divide with truncation toward zero or an
overflow exception. Zero discrepancies and no failing case. These exact
contracts remain separate from floating-point replay.

## Replay and browser observations

The [R001 fixtures](VJS_R001.md#the-drive) keep their original source
`72e914140a5815f3a6fee6b68e2792834fa92ced`. Import under the new identity
fails as required. Replaying each command sequence with the current build
gave the same traces and terminal hashes as its own fixture. Flat asphalt,
120 Hz and the 128-tick limit are unchanged. Headless, 30/60/90/120/144/165/240 Hz,
irregular presentation (350 ms discarded) and the replacement camera agreed.
The deliberate steering change from +1 to −1 first moved `state.position.0`
at tick 31 by 0.000060512337396638513 m.

- Original command trace in Bun, before and after the changes
  `8490fb829149f38a04c3f8e76198c157dc3c6689e1ce2b73b875a6f232103f89`.
- Source and extracted offline Chromium trace
  `a57e0b10cac855a2671f426dcf1976c8491dc9a1cec8f34dbd01421ab2f36902`.
  The first cross-runtime difference remains `state.wheels.1.slip` at tick
  34, absolute error 2.220446049250313e−16. No cross-engine equality claim.

**EXECUTED locally** with the pinned Playwright 1.64.0 inventory, Chromium
156.0.8078.4 and SwiftShader. Four fresh contexts exercised storage-denied
source, the extracted build and the two offline HORIZON Race and Game Maker
players under project prefixes. Both workshops checked extreme directions,
interpolation, projection, three singular matrix rejections, the drive and
input cancellation. Nine 1280×720 ray probes peaked at 0.00008761 px in
each. No off-origin requests, missing runtime resources or uncaught errors.
All three offline reloads logged one failed optional manifest request each,
as in R001. No physical GPU result follows from these observations.

## Cost and distribution

Local Ubuntu 26.04.1, Linux 7.0.0-48-generic x64, Ryzen 9 5950X.
Bun 1.4.5 `a7733435cf40429e3b35c36072769df2052b80f1` with
JavaScriptCore/WebKit `d6375c72affe0f70222cdcb45012b10f0bf3a9d5`.
For a short CPU diagnostic use v = [1,2,3], q = [0,0.6,0,0.8],
a = viewMatrix(v,q), m = Array.from(a). Use three warm-up batches then
seven timed with performance.now(), accumulating result[i % 3] per call.
These single-host medians include returned arrays and loop overhead.
Rendering performance and retained memory were outside this measurement.

| Call | Calls per batch | Baseline ns/call | Revised ns/call |
| --- | ---: | ---: | ---: |
| finiteVector(v,3) | 100,000 | 51.9 | 14.5 |
| rotate(q,v) | 100,000 | 138.4 | 77.9 |
| multiplyMatrices(a,a) | 50,000 | 62.6 | 53.5 |
| inverseSceneMatrix(m) | 10,000 | 1,726.4 | 1,548.7 |
| litNormalMatrix(m) | 10,000 | 2,757.5 | 1,669.3 |

Both manifests list 1,107 files. Total bytes increased from 8,601,757 to
8,657,926 (+56,169). After matching content-addressed runtime directories
by logical path, 322 paths moved and 46 files changed bytes. The 11 math
copies added 35,255 bytes. Three copies each of scene and lighting saved
714 and 957. Game Maker added 6,544 and HORIZON added 11,859. The six
guides, VOIDWARD provenance and catalogue added 3,868, 274 and 40.
Remaining changes were same-length identities. No new public files.

- Baseline manifest SHA-256
  `e03b7636c5fa06880a14b97b4551b965793e02a242885d87a2c427c73a87786d`
- Revised manifest SHA-256
  `01a8a6880d84a774c0fc618e6dec66a1684fbdcf949474e2ef244f2c6de6eac1`

## Qualification ledger

- **EXECUTED** locally. 1,732 Bun tests across 223 files, zero failures.
  The 1,024 new cases run within one test. Source checks covered 742
  JavaScript files, 87 contracts and two research experiments. Verified
  the build, offline contents, exported runtimes, five-file editor SDK and
  direct SDK import, integer and replay workloads, donor checks, agent
  catalogue, CI invariant oracle, ALIEN-MATH-004/005 oracles and 006 pins.
- **FAILED** during development. A full run reported 1,713 passes and
  three failures including a setup failure. FX-PIPE and Racing positive
  admission fixtures loaded live math into historical inputs. Their
  synthetic sources now use the existing identical HORIZON-004 bytes
  and the original FX-PIPE catalogue description. New negative tests
  reject changed source, package or catalogue. Live admission is unchanged.
- **ARCHIVAL**. Historical CI and RTX integrity checks passed. The Demoscene
  verifier pins the original receipt separately. The live closure changes
  only math (3,042 to 6,247 bytes). Project and PCM/WAV checks remain exact.
  Original Node/V8 observations retain their original domain.
- **REUSED**. Zero historical browser receipts claimed by this local run.
- **NOT RUN** locally. Zero historical browser cycles, no personal hardware,
  no main admission or promotion. [PR #163](https://github.com/QSOLKCB/VANILLAJS/pull/163)
  passed 21 workflows but its one-shot authorization ended there. The
  [roadmap](../ROADMAP.md#vjs-r002--the-mathematical-core) records the
  outstanding hosted scope. Keep the full main and PR results separate.
  Follow up with bounded contact and trajectory references in VJS-R003.

### Hosted qualification on PR #164

The first [PR #164](https://github.com/QSOLKCB/VANILLAJS/pull/164) head
was `f0c26d449a6748e68a1453bbaf7ff7d6426cd2de`, tree
`51aff535ffddd5b6997d71fa40e1150f524e3331`. Seven workflows passed.
Seventeen **FAILED** at evidence gates. The blocked browser checks remain
**NOT RUN**. Both read-only authority probes passed.

- **EXECUTED**. [Flight preparation](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52433659237/job/162199315112)
  passed the full 1,732-test inventory and verified the same offline package.
  A clean local Git archive reproduced its manifest byte for byte. The
  [research capsule](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52433659209)
  job succeeded independently of that workflow's blocked browser race.
- **REUSED**. [BLIT](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52433659214)
  and [COPPER](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52433659253)
  each ran the full Bun suite and reused only their unchanged browser
  inputs in the original domain. Zero fresh browser cycles.
- **NOT RUN**. Flight and 13 standalone jobs rejected the changed package.
  FX-PIPE rejected the changed math source. Racing could not retrieve
  artifact `15920813519` (HTTP 404). Even if recovered, the old Racing
  closure differs at `modules/math/index.js`. The [Endurance groups](https://github.com/QSOLKCB/VANILLAJS/actions/runs/52433659197)
  first differed at the HORIZON drive app, Block Arena identity, Game
  Maker index and Demoscene index. No browser worker started in these jobs.

The [proposal](../evidence/VJS-R002/proposed-targeted-browser-scope.json)
records the affected harnesses, source, package, tooling and scope for
review. It grants no permission to execute or reuse results. The visual
pair now needs qualification along with the other six labs. Main and any
future promotion still require their own decisions.
