# API contracts — 1.0.0 (experimental)

All paths are native ES modules. Public numerical routines require finite values
unless otherwise stated. Vector arithmetic expects correctly sized numeric arrays;
`finiteVector` is available for validation at application boundaries. Returned
math arrays are new arrays. Body state is deliberately mutable and owned by the
caller; do not replace its fields with invalid values between simulation ticks.

ARCH-OMI-001 is a separate research surface in `experiments/arch-omi/index.js`.
Its strict integer encoding, delta/XOR operations, tetrahedral relations and
bounded orbit API are documented in [ARCH_OMI.md](ARCH_OMI.md#experimental-api).
The Brass Engine’s staged mechanism and replay schema are demo-owned contracts
documented in [BRASS_ENGINE.md](BRASS_ENGINE.md); they are not core game APIs.
The Clockwork Vault adds demo-owned puzzle, expedition and replay contracts in
[CLOCKWORK_VAULT.md](CLOCKWORK_VAULT.md). The 1.0.0 showcase version does not change
the experimental maturity recorded in `MODULES.json`. Core game modules do not
depend on the research entry.



## Integer engine (experimental)

The four `integer-*` modules use strict integers and owned snapshots, in contrast
to the mutable legacy bodies described above. Their full public contracts,
rounding, overflow, tick units and runnable composition example are in
[INTEGER_ENGINE.md](INTEGER_ENGINE.md). Integer Foundry is the first consumer.

## COPPER-001 — original scanline palette and scroll commands

`modules/copper/index.js` exports `createCopperProgram` and `CopperDisplay`, accepting a validated inert scanline command list to change indexed pixel palette and horizontal sample position per row. It uses owned RGBA output and does not mutate `BLIT-001` source pixels; no ambient clock or Amiga Copper hardware. See [the complete COPPER-001 contract](COPPER_001.md) and [the Raster Conductor lab](../demos/copper-lab/index.html).

## BLIT-001 — packed bitplane graphics processor

`modules/blit/index.js` exports `BitplaneSurface` (up to 512×384 pixels, four indexed 16-bit word planes), general eight-bit three-input Boolean blits, cookie-cut masks (0xCA), overlap-safe copying, rect fills, Bresenham lines, indexed pixels and owned RGBA export. It is pure, bounded presentation data; no Amiga/ST hardware emulation, graphics driver or collision authority. See [the BLIT-001 contract](BLIT_001.md) and [the live Bitplane Forge](../demos/blit-lab/index.html).

## FX-PIPE-001 — optional Q16 graphics preparation

`modules/fx-pipe/index.js` provides `FxGraphicsPipe`: a bounded, retained `Float32Array` writer for original Q16.16 affine transforms and RGB sprite-card / triangle batches. It accepts **integer raw Q16.16 coordinates** and 0–255 RGB bytes, and emits interleaved XYZ/RGB vertices usable by the unchanged WebGL1 `Renderer.update()`. It is presentation-only and **not** an emulated Super FX chip, projection matrix, texture system or authoritative simulation. See [the complete input and numerical contract](FX_PIPE_001.md).

## Optional low-allocation box streaming (RENDER-PACKING-001)

`render-packing` is a pure, opt-in bounded Float32 XYZ/RGB writer that can feed the existing WebGL1 `Renderer.update` with a single live typed view per frame. It is a presentation tool, not a garbage collector, physics kernel or new combat projectile cap. See [bounds, byte-parity tests, ownership and workload protocol](RENDER_PACKING_001.md).

## Optional static geometry layer (layer 2)

```js
import {boxMeshBatch,StaticAABBIndex,classifyAABBFrustum} from '../modules/geometry/index.js';

// Builds GPU-ready triangles with exact parity to
// new Float32Array(boxes.flatMap(b => boxVertices(b.center,b.size,b.color))).
const mesh=renderer.mesh(boxMeshBatch(boxes));
const staticIndex=new StaticAABBIndex(staticColliders);
const hit=staticIndex.castSegment(start,displacement,{halfSize:0,ignoreIds:[]});
// hit.index remains the original staticColliders index, or null for a miss.
const state=classifyAABBFrustum(bounds,[[1,0,0,2],[0,1,0,3]]);
// -1 definitely outside; 0 intersects or uncertain; +1 definitely inside.
```

`boxMeshBatch` takes an array of at most 16,384 boxes. Each box has finite
three-coordinate `center`, `size`, `color`. It rejects malformed input
before output allocation and returns one new owned Float32Array of precisely
216 values per box (36 XYZ/RGB vertices). Geometry on the GPU, not the
pre-upload JS-number representation, is the exactness contract. Signed-zero
and Float32 byte parity with the legacy builder are regression-tested.

`StaticAABBIndex` owns a frozen copy of at most 65,536 unique named static
colliders, each `{id,box:{min,max}}` with a positive-volume AABB. It builds
a balanced median-split bounding hierarchy. Both the collider coordinates and
cast origin/displacement/endpoint must stay within ±1e9 metres; halfSize is a
finite value from zero to 1e9. A query returns sorted original candidate indices,
allowing false positives but not false negatives. `castSegment` invokes the
existing canonical collision narrowphase on those candidates, preserving
stable ID tie-breaks and the original collider index. It is **not** safe to
reuse after moving, resizing or replacing world collision boxes: create a new
index from the new snapshot. This implementation covers static segments only,
not translating targets, rotated bodies or general rigid-body collision.
Queries copy three indexed coordinates per vector. Both phases of a cast use
that same snapshot. Custom iterators cannot substitute different coordinates.

`classifyAABBPlane(box,[nx,ny,nz,d])` and
`classifyAABBFrustum(box,planes)` use classical ternary containment status:
-1 = certainly outside, 0 = crossing/numerically uncertain, +1 = certainly
inside. The accepted halfspace is non-negative plane signed distance. A
coefficient normalization plus relative and absolute subnormal-roundoff margins protect exact boundaries. Zeroed **or nonzero-subnormal** normalized coefficients are conservatively uncertain, preventing magnification of division rounding errors by large box coordinates. The functions are
pure helpers; they do not automatically cull or alter draw order. Only -1
authorizes skipping geometry.

An independent research entry,
`experiments/e8-geometry/index.js`, offers `generateE8Roots()` and
`projectE8RootPoints({scale})`. The first returns 240 eight-component
vectors; the second emits 240 Float32 XYZ/RGB point vertices using a
declared authored 3D linear projection. It is **not** a distance-preserving E8
embedding, gameplay collider, or audio/QEC simulation.

Detailed source pinning, benchmark boundaries, and rollback:
[Geometry layer 2](GEOMETRY_LAYER2.md). This layer does not depend on the
separate OPT renderer optimization PR #13.

## Navigation

```js
import {NavigationGrid,findPath,formationSlots} from '../modules/navigation/index.js';
const grid=new NavigationGrid({width:24,height:16,cellSize:1,origin:[0,0],blocked:[[8,7]]});
const route=findPath(grid,[3,4],[21,8],{maxExpanded:4096});
if(route.status==='found') console.log(route.path,route.cost); // endpoints; metres
const closed=grid.withBlocked([[8,4]],true); // new snapshot; original is unchanged
const group=formationSlots(closed,[21,8],6,{exclude:[[21,9]],maxExpanded:4096});
```

`NavigationGrid` is immutable and owns its occupancy bits; constructor/edit input
arrays are copied. `width`/`height` are positive integers, with at most 65,536 cells.
`cellSize` is finite positive metres; `origin` contains finite world `[X,Z]` for
the minimum corner. Extents and maximum route length must remain finite. Scales
too small to represent cell centres relative to world bounds are rejected.
Columns increase along +X, rows along +Z; +Y remains height outside this module.

Cells are two safe integers. `contains(cell)` tests bounds; `walkable(cell)` also
tests occupancy. Both return false outside the grid, and throw for malformed
cells. `cellCenter(cell)` returns a new world `[X,Z]` and rejects out-of-bounds
cells. `worldToCell([X,Z])` uses half-open bounds: minimum included, maximum
excluded; outside returns null, malformed/nonfinite input throws. Standard
floating-point boundary rounding applies. `withBlocked(cells,boolean=true)`
returns a new grid snapshot after validating all edits, and rejects out-of-bounds
cells. It never changes the original; duplicate edits are harmless. Returned
arrays, including centres, routes and slots, are owned by the caller.

`findPath(grid,start,goal,{maxExpanded=4096})` performs four-neighbour A* with
uniform edge costs. No diagonals or corner cutting; cells represent points,
not swept bodies. `maxExpanded` must be an integer in 1..65,536 and counts settled
cells including the goal. It bounds search work, not elapsed milliseconds; arrays
are allocated for the whole grid and heap work also depends on its frontier.
Exact ties use total cost, Manhattan heuristic, then row-major cell index.

| `status` | Meaning | `path` / `cost` |
| --- | --- | --- |
| `found` | Shortest path on this immutable grid | Both endpoints; distance in metres |
| `blocked` | Either endpoint is outside or occupied | Empty / null; zero expansions |
| `unreachable` | Entire reachable component exhausted | Empty / null |
| `budget` | More work remains after the expansion limit | Empty / null; no partial route |

The result also includes `expanded`. Start equal to goal returns one cell, zero
cost and one expansion if walkable. Route lengths optimise uniform grid steps,
not turning radius, terrain weight, moving obstacles or future traffic. A caller
must replan against changed terrain and validate movement separately.

`formationSlots(grid,anchor,count,{exclude=[],maxExpanded=4096})` collects nearby
walkable cells in breadth-first order, using north/west/east/south neighbours.
`count` is 1..256. Excluded in-bounds cells can be traversed but are never selected.
Returns `{status,slots,expanded}`: `found` means exactly the requested number;
`partial` means the connected component has too few available cells; `budget`
means more search remains; `blocked` means an occupied/outside anchor. Partial and
budget results contain only the slots found so far. Consumers requiring a whole
formation must reject both. Slots are unique and reachable from the anchor on the
supplied grid; this does not prove every agent can reach them. Assignment, spacing,
unit footprint, collision avoidance and multi-agent scheduling belong to callers.
There is no DOM, clock, random source or other module dependency.

### Shared flow fields (0.7.0)

```js
import {FlowFieldSearch} from '../modules/navigation/index.js';
const build=new FlowFieldSearch(grid,[[21,3],[21,12]]);
// Call from your own fixed update, skipping it while paused.
const progress=build.step(32);
if(build.status==='ready'){
  const field=build.result;
  const sample=field.sample([3,4]);
  // sample.next is one cardinal cell; validate occupancy before moving a body.
}
```

`new FlowFieldSearch(grid,goals)` takes a `NavigationGrid` and an array of 1..256
cells. It copies inputs, removes duplicates and sorts goals by row-major order.
Malformed cells/arguments throw. If any goal is occupied or outside the grid,
the whole request has status `blocked`, zero expansions and no result. Otherwise
the status starts as `building`. Construction allocates/initialises O(grid cells)
storage synchronously; incremental stepping does not eliminate this setup cost.

`step(maxExpanded=256)` accepts an integer 1..65,536. It settles at most that many
cells and returns `{status,processed,expanded,pending}`. `processed` is work in
this call; `expanded` is the cumulative count; `pending` is the queued frontier.
Each reachable cell is settled once. Total work is bounded by 65,536 cells per
build. Uniform edges permit breadth-first integration; no heap is needed here.
One cell expansion includes up to four neighbour checks. These limits count
algorithmic work, not milliseconds, allocation or a browser frame-rate budget.

`grid`, `status`, `expanded`, `pending` and `result` are read-only getters.
`result` is null until the entire reachable region has been settled and status
becomes `ready`. No partially built direction map is exposed. `cancel()` changes
a building search to `cancelled`, clears pending work and leaves `result` null.
Terminal states (`ready`, `blocked`, `cancelled`) remain terminal; later valid
`step` calls process zero cells, and `cancel` does not discard a ready result.
Invalid step budgets always throw without changing state.

A completed field exposes its immutable `grid`, a deeply frozen `goals` list,
and `sample(cell)`. Samples are new owned objects/arrays:

| Sample `status` | `cost` | `next` / `direction` | `goal` |
| --- | --- | --- | --- |
| `reachable` | Shortest distance in metres | Next cardinal cell / unit `[X,Z]` vector | Nearest reachable goal |
| `goal` | 0 | null / `[0,0]` | This cell |
| `unreachable` | null | null / `[0,0]` | null |
| `blocked` | null | null / `[0,0]` | null |

`blocked` includes out-of-bounds cells; malformed cells throw. Equidistant goals
prefer the smallest row-major goal, independent of input order or build chunking.
Equal-cost next steps toward that goal use north/west/east/south order. A reachable
step reduces cost by exactly one `cellSize`; following these steps reaches a goal
on this snapshot without loops. A* may return a different equally short route.
`sample` examines at most four neighbours and owns no moving-agent state.

Fields never update automatically: after a terrain edit, old fields still describe
the old snapshot. Check `field.grid===currentGrid` and track the active destination
generation in the consumer. Cancel superseded builds and publish only the current
completed result. Destination edits also require a rebuild, even on the same grid.
Fields optimise distance, not congestion, exit capacity, formation shape, physical
collision or mutual steering. See [the lab composition](FLOW_FIELDS.md).

## Maths

`add`, `subtract`, `scale`, `dot`, `cross`, `length`, `normalize`, `mix`, `clamp`,
`finiteVector`; `quatNormalize`, `quatConjugate`, `quatMultiply`, `rotate`,
`integrateOrientation`, `quatInterpolate`; `perspective`, `viewMatrix`,
`multiplyMatrices`, `normalMatrix3`, `seededRandom`.

World +Y is up and forward is -Z. Positive rotations use the right-hand rule:
positive yaw turns forward toward -X. Vectors have three elements; quaternion
storage is `[x,y,z,w]`. Rotation functions expect unit quaternions. Zero vector
normalisation returns a zero vector; zero quaternion normalisation throws.
Matrices are column-major Float32Arrays for WebGL. Perspective takes vertical
field of view in radians, aspect ratio, and positive near/far clip distances.
Callers must provide `0 < fov < π`, `aspect > 0`, `0 < near < far`.

### Numerical boundaries (VJS-R002)

- Use ordinary numeric arrays for arithmetic. `finiteVector(value, size)`
  reads each indexed value once into a new ordinary array, including from
  typed arrays. Supply the expected dimension. Missing and nonfinite entries
  throw. Custom iterators no longer determine the returned coordinates.
- `normalize` maps norms ≤ 1e-12 to zero. `quatNormalize` requires four
  components and throws below 1e-12. Both reject nonfinite directions and
  rescale finite inputs if the norm overflows. `length` itself can still be
  infinite. Arithmetic such as dot and cross requires representable products
  and sums. Rotation requires a representable result.
- `mix(a,b,t)` copies exact endpoints and uses weighted terms if subtracting
  finite endpoints overflows. Use `0 ≤ t ≤ 1` for interpolation. Extrapolation
  remains unclamped. `quatInterpolate` uses shortest-arc normalized linear
  interpolation, intended for adjacent poses. A negative dot reverses the
  second representation. At exactly zero dot the supplied sign breaks the tie.
  It does not guarantee constant angular speed.
- `integrateOrientation(q, omega, dt)` postmultiplies a **body-frame** rotation
  in radians per second over seconds. Keep speed and speed × dt finite. The
  small-angle branch uses half the angular displacement below 1e-8 rad in
  magnitude. Vehicle world-frame angular velocity uses the opposite order.
- `viewMatrix` and `quatInterpolate` require unit orientations within 1e-5
  in length. Normalize usable inputs explicitly. Invalid perspective domains,
  zeroed projection scales, malformed matrix products and nonfinite Float32
  outputs now throw. Column vectors use `multiplyMatrices(projection, view)`.
  A very remote far plane can round to the infinite-distance limit. Float32
  cannot preserve arbitrary depth precision or separate all close planes.

`normalMatrix3(matrix)` returns nine detached column-major Numbers, the
inverse transpose of the linear part of a finite column-major 4×4 affine
matrix. Translation does not affect the result. The last row must be
`[0,0,0,1]` and all entries must be within ±10⁷. It rejects determinant
magnitude below 1e-10 or at most eight times `Number.EPSILON` times the sum
of absolute triple products in the determinant expansion. This guards
cancellation, without guaranteeing a particular condition number. Keep the
last accepted transform if editing fails. [Scene composition](SCENE_COMPOSITION.md)
and [lit rendering](RENDER_LIT_API.md) retain their stricter limits.

```js
import {normalMatrix3} from '../modules/math/index.js';
const model = [2,0,0,0, 1,3,0,0, 0,0,-4,0, 7,8,9,1];
const normal = normalMatrix3(model);
// The first column maps a local +X normal to [1/2, -1/6, 0].
// Normalize the transformed normal before lighting.
```

## FixedClock

```js
import {FixedClock} from '../modules/time/index.js';
const clock = new FixedClock({step: 1/120, maxFrame: 0.25, maxSteps: 32});
const {steps, alpha, dropped} = clock.advance(wallSeconds, update, timeScale);
clock.setPaused(true);
```

`advance` calls `update(step)` zero or more times. `alpha` is the interpolation
fraction between previous/current poses. `dropped` counts discarded simulated
seconds. Times must be finite and nonnegative, with `timeScale` in `[0,4]`.
Scale zero freezes updates and displays the current pose. Paused calls do no
work. `setPaused` clears the accumulator, while `reset` also clears tick count.
The caller must reset its wall-clock timestamp on resume; see the build guide.
An update can pause the clock to stop the current catch-up batch.

Use a positive safe integer for `maxSteps`. The clock classifies whole ticks
once before splitting the update budget from discarded time. A boundary can
round up by at most the smaller of 1 ps and 1e−10 of a step. Keep the total
tick count and the whole ticks due per call within safe integer range.
Unrepresentable counts or nonfinite discarded time throw before updates.
For precise sub-tick phases use ordinary frame sizes well below that limit.
Recursive advance and reset inside an update throw. If an update throws,
completed ticks remain counted, the clock pauses and clears its backlog,
and the error propagates. Restore any caller-owned state before resuming.
Pause clears pending time separately from frame and step budget losses.

## Flight

```js
import {createBody, flightConfig, stepFlight} from '../modules/flight/index.js';
const body = createBody({mass: 2, halfSize: 0.45, position: [0, 0, 10]});
const config = flightConfig({assisted: false, acceleration: 20});
const result = stepFlight(body, {
  thrust: [0, 0, -1], // local x/y/z; -z is forward
  turn: [0, 0.5, 0], // local pitch/yaw/roll
  brake: false,
}, 1/120, config, staticBoxes);
```

`createBody` clones and validates position, velocity, orientation, angularVelocity,
mass, halfSize and optional positive diagonal inertia. Its default inertia is that
of a uniform cube with side length `2*halfSize`: `(2/3) * mass * halfSize²`.

`integrateBody(body, {force, torque}, dt, boxes)` accepts world-space force in N
and body-space torque in N·m. It applies acceleration `force/mass` and body-space
angular acceleration `I⁻¹(torque − ω × Iω)`. Translation is semi-implicit Euler.
Orientation uses the updated angular velocity. `dt` is in `[0,0.05]` seconds;
zero leaves the body unchanged. Use fixed ticks and validated static geometry.
On an ordinary mutable body returned by `createBody`, a rejected integration
leaves position, orientation and both velocities unchanged. A returned
`truncated` movement is a committed partial result. Inspect that flag before
advancing the rest of the world.

`stepFlight` clamps each input channel to `[-1,1]` and limits each three-axis
command to magnitude one. It builds force/torque then calls `integrateBody`.
Acceleration-based tuning intentionally scales force with mass. For fixed-force
thrusters whose acceleration changes with mass, use `integrateBody` directly.

| Config | Units / meaning | Default |
| --- | --- | --- |
| assisted | enable velocity and angular feedback | false |
| acceleration | maximum magnitude of commanded linear acceleration, m/s² | 22 |
| maxSpeed | assisted target speed, m/s; no inertial speed cap | 32 |
| response | assisted velocity feedback gain, s⁻¹ | 3 |
| angularAcceleration | maximum commanded angular acceleration per axis, rad/s² | 3 |
| turnSpeed | assisted target angular speed, rad/s | 1.5 |
| angularResponse | angular feedback gain, s⁻¹ | 5 |
| brake | explicit exponential velocity damping rate, s⁻¹ | 4 |

Numerical config values must be finite and nonnegative. Create config through
`flightConfig`; caller edits must preserve those invariants. A non-spherical
inertia can produce gyroscopic acceleration beyond the commanded acceleration.
General asymmetric rotation can become unstable at large angular rates: smaller
steps or a more advanced integrator are needed for demanding rigid-body work.

Both integration calls return collision contacts and `truncated`. `snapshot(body)`
copies the pose for interpolation. The movement result agrees with the final body
velocity, including explicit braking. Zero-duration calls return only empty contacts
and `truncated:false`, without changing the body.

`lookFlight(body, {pitch=0, yaw=0})` is an opt-in kinematic controller for
mouse look. Deltas are finite radians, not angular rates: positive yaw turns
left around world +Y, positive pitch looks up around local +X. It derives the
current heading/pitch, adds the deltas, levels roll, clamps pitch to
`±(π/2 − 0.01)`, normalizes orientation and zeros angular velocity. Position and
linear velocity are unchanged. A zero-delta call deliberately takes over and
stops existing spin. It does not change `stepFlight` torque/inertia semantics;
keyboard/gamepad flight remains fully 6DOF when the mouse is idle.

## Grounded character (0.3.0, stance extension in 0.4.0)

`createCharacter({position=[0,0,0], velocity=[0,0,0], halfExtents=[.35,.9,.35],
eyeHeight=1.62, crouchHalfHeight=halfExtents[1]*.6,
crouchEyeHeight=eyeHeight*.6, yaw=0, pitch=0})` creates mutable, caller-owned state. Position
is the **centre of the feet**, velocity is world m/s, and the upright collider
centre is `position + [0,halfExtents[1],0]`. Vectors are cloned and finite;
extents must be positive and eyeHeight strictly inside the full body height.
The initial `grounded:false` is resolved against real support on the first tick.
The initial stance is standing. State retains `standingHalfHeight`,
`standingEyeHeight`, `crouchHalfHeight`, `crouchEyeHeight` and `crouched`.
`halfExtents[1]` and `eyeHeight` describe the **current** stance. Crouch half-height
must be positive and smaller than standing half-height; its eye must be positive,
below crouch full height and below standing eye height. Do not mutate these
fields to invalid values between calls.

`characterConfig(options)` validates and returns these finite values:

| Setting | Default | Meaning |
| --- | --- | --- |
| walkSpeed / sprintSpeed | 5 / 8 | Local horizontal target speed, m/s |
| crouchSpeed | 2.5 | Crouched target speed, m/s; overrides sprint |
| groundAcceleration / airAcceleration | 40 / 8 | Horizontal acceleration limit, m/s² |
| gravity | 22 | Positive downward acceleration, m/s² |
| jumpSpeed | 7.2 | Vertical take-off velocity, m/s |
| stepHeight | 0.3 | Maximum attempted static stair rise, m; zero disables stepping |
| groundSnap | 0.12 | Maximum downward ground-follow distance, m; zero disables snap |

All settings are nonnegative, with strictly positive gravity. The config remains
caller-owned; edits must preserve its invariants.

`stepCharacter(character, {move=[0,0], sprint=false, jump=false, crouch=false}, dt, config, boxes)`
mutates pose, velocity and grounded state. `move` is local `[x,z]`, with **-z
forward**; components are clamped and diagonals limited to magnitude one. Movement
uses yaw only, so looking up never turns walking into flight. Ground acceleration
also brakes toward rest; airborne motion keeps horizontal momentum when there is
no movement command. Gravity uses semi-implicit Euler. `jump` is a **fresh-press
request**, ignored without actual support; callers consume an input edge once.

`dt` must be in `[0,.05]` seconds; zero changes nothing. Return value is
`{contacts:[{index,normal}], grounded, crouched, standBlocked, jumped, stepped, truncated}`. Contacts refer
to the supplied static box array. Grounded state is probed at the final position,
not inferred from a contact left behind earlier in the tick.

`crouch` is held state, not a press edge. Stance changes are instantaneous at
tick start, preserve feet position and use the same acceleration/gravity rules.
Releasing requests standing. If its full candidate body has positive-volume
overlap with any static box, the smaller stance remains and `standBlocked:true`
reports that decision. Face tangency is allowed; walking free of the roof permits
standing on the next tick. Blocked-standing checks occur before movement. Zero
dt returns current stance and `standBlocked:false` without a geometry query.
Crouched jumping is allowed; the smaller collider still hits ceilings. In air,
changing stance does not anchor the head or change the feet's ballistic path.
The eye changes with stance; render interpolation is the consumer's choice.

The controller shares the rectangular swept/slide solver. While grounded and
horizontally obstructed it compares the direct path with a bounded up/across/down
step. A step needs full overhead clearance, landing support and improved forward
progress. Ground snap follows only short downward drops and never pulls a jumping
character down. Support probing uses 2 mm; comparison tolerance is 10 µm. This is
an arcade controller for metre-scale environments, not force-based biomechanics.

`lookCharacter(character,{yaw=0,pitch=0})` consumes finite relative **radians**.
Yaw wraps, pitch clamps to `±(π/2 − .01)`, and no angular velocity is stored.
`characterView(character)` returns owned `{position,orientation}` arrays for the
current stance eye height and roll-free yaw/pitch view. Positive yaw turns toward -X,
positive pitch looks up. Input deltas are applied once, without multiplying mouse
movement by dt; keyboard angular rates are converted to deltas using dt.

The static `stepCharacter` API has no moving platforms, slopes, capsules, coyote
time, jump buffering or head bob. Use the explicit platform controller below
for translating surfaces. Shot queries alone never carry or push a body.
The eye lies inside the body; this is not a separate third-person camera sweep.

### Platform character (0.5.0)

`stepCharacterPlatforms(character, input, dt, config, colliders)` uses characters
from `createCharacter`, the same movement/crouch/jump/look conventions and `[0,.05]`
second dt limit. Every surface is `{id,box,displacement?}`: unique nonempty string
id, start-of-tick AABB and world translation over the whole tick. Omit displacement
for a stationary wall/floor. IDs must persist while riding a surface. Supply **all**
obstacles, including static walls/ceilings. Initial body overlap is rejected.

Unlike `stepCharacter`, this controller uses continuous relative-motion body
queries and does **not** run stair stepping or the `groundSnap` distance pass;
`stepHeight` and `groundSnap` are unused. The small 2 mm support probe still applies.
It supports walking/sprinting/crouching, gravity, landing and fresh-press jumps.
There is no rotation, resizing, slopes, capsules or reciprocal body dynamics.
Choose one controller for a world instead of invoking both in the same tick.

`createCharacter` now also initializes `supportId:null` and
`supportVelocity:[0,0,0]`. Platform updates set these to the final support's id and
world m/s, or null/zero when airborne. **`character.velocity` remains world m/s**:
horizontal target speeds are relative to support. An attached rider adjusts for
changes in support velocity, so acceleration/reversal does not accumulate carry.
A resting spawn can acquire a descending surface. Landing resolves normal speed;
horizontal motor acceleration then matches the surface plus commanded movement.

Jump adds `jumpSpeed` to the support's vertical speed, retaining horizontal world
velocity. Walking off retains world velocity too. Subsequent airborne ticks do
not add carry again; existing air control/gravity apply. Support is re-probed at
the final world pose using relative vertical velocity; exact ties use string id.
Crouch keeps feet anchored and checks standing headroom against start boxes;
continuous movement detects approaching ceilings later in the tick. The static
controller clears support metadata on a successful nonzero update.

Returns `{contacts,grounded,crouched,standBlocked,jumped,stepped:false,truncated,
blocked,supportId}`. Moving contacts are `{id,index,normal,time}` with time in
seconds from tick start. Successful calls mutate body state. If the collision
budget is exhausted or geometry cannot fit the body, `blocked` and `truncated`
are true and **every character field is unchanged**. Transition flags are false;
contacts describe the rejected attempt. Invalid input throws without mutation;
zero dt returns current state without geometry queries.

The caller MUST NOT advance collider poses after a blocked attempt. Stage all
riders/world objects if a game has more than one actor; this API is not a global
transaction manager. FPS Lab rejects that platform tick, then updates the rider
against stopped surfaces so they can duck or move clear. Collision skin is 1 µm;
provide real clearance, rather than relying on an exactly body-sized enclosure.

## Weapon timing (0.3.0)

`new WeaponTimer({magazineSize=8, ammo=magazineSize, reserve=32, interval=.2,
reloadTime=1.2})` owns magazine, cooldown and reload state, with no geometry, input,
randomness, renderer or damage policy. Magazine size is a positive safe integer;
ammo is a safe integer in `[0,magazineSize]`; reserve is a nonnegative safe integer.
Both timings are finite seconds, at least `.05`.

`step(dt,{fire=false,reload=false})` accepts `dt` in `[0,.05]`. Zero is inert.
Fire is a request at the tick start: a fresh edge gives single-shot behaviour;
a held request gives automatic fire. At most one shot occurs per call, and
cooldown-blocked requests are discarded, never queued for a later burst. With
fixed ticks, cadence rounds conservatively to a tick boundary. The minimum
interval matches the maximum step size.

Reload takes priority when the magazine is not full and reserve is available.
It preserves existing rounds and transfers only the missing amount at completion.
Held fire cannot interrupt reload or fire on its completion tick. No automatic
reload, chambered extra round, ammo pickup or trigger-edge tracking is implicit.

| Event | Fields |
| --- | --- |
| shot | `type:'shot', time:0, id` (monotonic integer) |
| reload-start | `type:'reload-start', time:0` |
| reload-complete | `type:'reload-complete', time, rounds` |

Event time is seconds within the supplied tick. A reload started and completed
in one call reports both events in order. Empty or blocked fire emits no event.
`snapshot()` returns an owned record with `ammo`, `reserve`, `magazineSize`,
`cooldown`, `reloadRemaining`, and `phase` (`ready`, `cooldown`, `reloading`,
`empty`). Not calling `step` pauses all timers. Clear gameplay input at pause;
this timer cannot distinguish a fresh physical press from a caller's stale flag.

## Collision

`aabb(min,max)` validates positive box volume. `sweepBox(origin, displacement,
halfSize, box)` returns `{time,normal}` in the segment interval `[0,1]` or null.
Supply finite 3-vectors, positive halfSize and validated box geometry. This low-level
sweep does not recover initial overlap; use `moveAndSlide` for movement.

`moveAndSlide(position,velocity,dt,halfSize,boxes,maxSlides=6)` returns cloned
`position`, `velocity`, `contacts: [{index,normal}]`, and `truncated`. It resolves
strict initial penetration, sweeps and slides. Separation is at most 1e-6 m,
limited by the nearest opposing face. Box order breaks exact time/depth ties.
There is no friction, restitution, rotating collider or dynamic-body collision.
Colliders are not spheres: corner contacts are intentionally box-shaped.
An impossible overlap may remain unresolved; `truncated` is a caller-visible
failure to complete motion, not a promise that every supplied world is solvable.

**VJS-R003 movement rules.** A body blocks when it would enter the interior
of the expanded box. Flush travel along a face and a single instant grazing
an edge are free. An inward entry at the interval endpoint counts as contact.
Only exactly zero travel is parallel. A positive interval is processed even
when shorter than 1e-10 s. Segment and projectile casts still count closed
boundary touches. Collider IDs used for tie breaking are read once per query.

Both static movers now require an integer slide budget from 1 to 32, as
for moving bodies. Retain the defaults or reduce larger custom budgets and
handle `truncated`. Scalar cube queries also validate extents, finite travel
and box bounds. Supply dense arrays of positive-volume boxes. Empty worlds
still check for endpoint overflow.

### Rectangular body queries (0.3.0)

`sweepAABB(origin,displacement,halfExtents,box)` has the movement sweep's semantics,
with positive xyz half-extents. It sweeps an upright rectangular **centre** against
one static AABB; initial overlap is not recovered. It validates finite vectors,
positive box volume and representable expanded extents.

`moveAndSlideAABB(position,velocity,dt,halfExtents,boxes,maxSlides=6)` performs
bounded penetration recovery, continuous collision and sliding with rectangular
extents, returning the same shape as `moveAndSlide`. It validates the supplied
geometry and nonnegative finite dt, without mutating inputs. Exact contact ties
retain box-array order. The existing `sweepBox` and `moveAndSlide` scalar cube
APIs keep their signatures and behaviour; ray/projectile queries keep their
separate closed-volume initial-overlap semantics.

### Moving rectangular-body solver (0.5.0)

`moveAndSlideMovingAABB(position, velocity, dt, halfExtents, colliders, maxSlides=8)`
uses a body's **centre**, finite world m/s and positive xyz half-extents. dt is
finite and nonnegative; the slide budget is an integer in `[1,32]`. Collider
records use unique IDs, validated tick-start boxes and optional finite translation
for the same dt. Static geometry omits translation. Zero dt returns copies of the
input pose/velocity with empty contacts, fraction one and no geometry query.

For each remaining subinterval it sweeps relative body/surface displacement,
chooses earliest contact (exact ties by string id), advances both on the same
clock, nudges the body by at most 1 µm and copies the contacted surface's
normal velocity component directly, avoiding subtractive cancellation.
Tangential surface velocity is not automatically inherited: the character layer
supplies riding behaviour. Initial penetration is not recovered; it returns a
truncated attempt. No friction, restitution, mass, angular motion or mutual push
response is modeled. All paths are linear within the supplied interval; split
at discontinuities. There is no claim of general constraint solving.

Returns `{position,velocity,contacts,fraction,truncated}`. `fraction` is the
normalized resolved time; contacts contain `{id,index,normal,time}` with time in
seconds. An exhausted budget, initial overlap or unresolved penetration sets
`truncated:true` and returns zero velocity and the partial candidate position.
That position can belong to an unresolved enclosure: **never blindly commit it
or full collider end poses**. Roll back the whole transaction, or use a separate
world-level recovery policy. `stepCharacterPlatforms` handles body rollback.
Finite vector/box/relative-travel overflows throw; supplied arrays are not mutated.

### Finite queries (0.2.0)

`castSegment(origin, displacement, colliders, {halfSize=0, ignoreIds=[]})` returns
null or `{id,index,time,distance,point,normal,startedInside}`. Colliders are
`{id: 'unique-nonempty-string', box: aabb(min,max)}`. All supplied boxes and ids
are validated, including ignored colliders. Vectors must be finite, box volume
positive, and `halfSize` nonnegative. An unrepresentable segment/box extent throws.

- `displacement` is end minus origin in world metres. `time` is its fraction in
  `[0,1]`; `distance` is metres travelled, and `point` is the moving **centre**.
- The segment and expanded box are closed. Tangency and endpoint contact count.
  Starting inside or on the box gives time zero, `startedInside:true`, normal
  `[0,0,0]`, even when moving outward. A stationary query only finds start overlap.
- Positive halfSize expands boxes for a world-axis-aligned cube; it is not a
  sphere/capsule sweep. Zero is a point query.
- Nearest contact wins; exact-time ties use ascending string id (JS code-unit
  ordering), independent of input order. `index` still identifies the input row.
- These query semantics are separate from the older movement sweep's boundary
  semantics. Query results do not resolve penetration or slide a body.

`raycast(origin,direction,maxDistance,colliders,options)` normalizes a nonzero,
finite direction and delegates to the segment query. Range is finite and
nonnegative, in metres; the returned time is still a fraction of that range.

### Translating-target queries (0.4.0)

`castMovingSegment(origin, displacement, colliders, options)` has the same result,
options, id validation, closed-volume contact and exact-time tie rules as
`castSegment`. Each collider adds optional `displacement:[dx,dy,dz]` (default
zero), a finite **world translation over the entire query interval**. Its box is
at interval start. Query displacement and all collider displacements share that
interval. Geometry may translate only: no rotation, scale change or teleport.

The query subtracts collider translation from segment translation, then sweeps
against the start box. A moving box can therefore hit a stationary shot; its
`distance` stays zero. The result `time` is a normalized shared-interval fraction,
`point` follows the shot's **world-space centre**, and `normal` is the box-face
normal at contact. It is not a target-relative point or a rendered decal position.
`startedInside` checks time zero. A target that escapes the path before arrival
is missed even if a static snapshot would intersect. Walls and moving targets
compete in the same nearest-hit ordering.

Motion is validated even on ignored colliders; non-finite or unrepresentable
relative travel/translated expanded extents throw. Inputs are not mutated. Split
queries at path changes; this is linear continuous collision, not continuous
collision for arbitrary curved/rotating bodies. Static `castSegment` and
`raycast` deliberately ignore extra `displacement` fields and keep their original
instant/static semantics.

## Projectiles

`new ProjectileSystem({capacity=128})` requires a positive safe integer capacity.
It owns constant-velocity point/cube motion. `step` treats targets as static;
`stepMoving` accepts their translation over the tick.
It has no timer, renderer, damage model, gravity or automatic source exclusion.

```js
const shots = new ProjectileSystem({capacity:64});
const result = shots.spawn({position:[0,0,0], velocity:[0,0,-100],
  lifetime:1.5, halfSize:0.08, ignoreIds:['my-ship'], data:{kind:'pulse'}});
const events = shots.step(1/120, colliders);
```

`spawn` validates finite vectors, positive finite lifetime in seconds, nonnegative
finite halfSize in metres and an array of string ignoreIds. It clones vectors,
ignoreIds and structured-cloneable `data` (default null). Velocity is world m/s.
Success returns `{accepted:true,id,reason:null}`. At capacity it returns
`{accepted:false,id:null,reason:'capacity'}` without consuming an id. Invalid input
throws, including non-cloneable data. Ids are monotonically increasing integers;
exhausting safe integer ids throws. `clear()` cancels shots without emitting
events or reusing ids. Read-only `size/capacity` report bounds; `snapshots()`
returns owned copies including remaining lifetime.

`step(dt,colliders)` accepts finite nonnegative seconds. Zero is an immediate
no-op. Use fixed ticks for composition with other modules. Travel is clipped to
remaining lifetime, so a shot cannot hit beyond expiry. Contact at the exact
lifetime endpoint takes precedence over expiry. The first hit consumes the shot.
All motion is staged before commit: an invalid query leaves the system unchanged.

`stepMoving(dt,colliders)` has the same lifecycle and event semantics, using
`castMovingSegment`. Collider displacement covers **all dt**, not the shorter
lifetime of an individual shot. For each shot the system scales target travel by
`min(dt,remaining)/dt`, so a box cannot hit it after expiry. Event `time` is seconds
from this tick's start; nested `hit.time` remains a fraction of that shot's clipped
travel interval. World impact point/normal follow the query contract. Omit
collider displacement for static walls. Zero dt is inert, and an empty system
performs no collision query. The caller advances target boxes after the query;
the system neither owns target paths nor resolves target/target collisions.

| Event | Fields |
| --- | --- |
| hit | `type:'hit', projectileId, time, hit, data` |
| expired | `type:'expired', projectileId, time, position, data` |

Here event `time` is **seconds from this step's start**, while nested `hit.time`
is a fraction of the shot's lifetime-clipped segment. Events sort by event time,
then projectile id. A consumed shot never emits a second event. Metadata is
cloned on output. A consumer applies effects once, in event order; this module
does not deduplicate events re-submitted by a consumer. Complexity is a direct
scan of active projectiles × colliders; no spatial acceleration is claimed.

## Interactions

`createInteractionResolver(rules)` validates and snapshots declarations, returning
an object with `evaluate({source,target,context={}})`. Each input is a record;
source and target need nonempty `kind` strings. Evaluating never mutates inputs.

```js
const resolver = createInteractionResolver([{
  id:'pulse-hull', priority:0, match:{source:'pulse',target:'drone'},
  requires:[{scope:'context', key:'shield', equals:false,
    code:'shield-active', message:'The shield is active.'}],
  effects:[{type:'damage',amount:25}],
  reason:{code:'hull-hit',message:'Shield open; hull damaged.'}
}]);
const result = resolver.evaluate({source:{kind:'pulse'},target:{kind:'drone'},
  context:{shield:false}});
```

- Rule ids are unique nonempty strings. Priority is a safe integer (default 0).
  Match source/target are exact kind strings. Highest priority wins, then ascending
  id; declaration order does not affect selection.
- Requirements default to `[]`. They compare an **own**, flat field in source,
  target or context using strict equality. Expected values are strings, booleans,
  finite numbers or null. Missing fields fail, including when `equals:null`.
  Each requirement supplies a nonempty reason code and message.
- A selected rule with unmet requirements blocks and reports every failing
  requirement in declaration order. It cannot fall through to a permissive rule.
- Effects default to `[]`; each is a flat scalar record with a nonempty `type`.
  Effects describe requested changes; application and unit meanings belong to
  the consumer. They contain no executable strings or callbacks.
- Outcome is `applied` (default) or `resisted`. Resisted rules must have no
  effects. Every rule requires a reason `{code,message}` for its successful match.

Results are `{status,ruleId,effects,reasons}` with fresh mutable arrays/records.
Statuses: `applied`, `resisted`, `blocked`, `unmatched`. Unmatched pairs have null
ruleId and a `no-rule` reason. Blocked, resisted and unmatched results emit no
effects. No rule chaining, state mutation, global event bus or domain vocabulary
is implicit. Recipes decide when to sample conditions; Interaction Lab samples
them at impact and applies hits in chronological order against updated state.

## Input and rendering

`Actions` provides `set(name,down,source=name)`, `cancel(name,source=name)`,
`value(name)`, `axis(negative,positive)`, `consume(name)`, `clear()` and a
detached flight command via `flight()`. Existing two-argument calls keep one
source per action. Use a stable distinct ID per simultaneous key or pointer.
Use a finite game-owned action vocabulary and end each source on release or
cancellation. Storage follows active sources and unconsumed action names.

The first hold queues a press. Additional holds keep the action down until
all release. A normal release preserves a quick tap for the next simulation
tick. Cancelling the last hold drops a pending press unless a tap already
completed. Duplicate releases do nothing. Presses coalesce until `consume`
returns true once. `clear()` cancels everything. Opposite holds give axis zero.

```js
import {Actions} from '../modules/input/index.js';
const touch = new Actions();
touch.set('jump', true, 7);
touch.set('jump', true, 8);
touch.cancel('jump', 7);      // pointer 8 still holds jump
touch.set('jump', false, 8);  // normal release before the tick
const jump = touch.consume('jump'); // true once
```

`attachKeyboard(target,actions,options)` takes optional bindings/enabled
predicate and returns `clear/dispose`. Give the adapter its own Actions
instance. Blur, focus entering a form control or editable region, and
document hiding clear it. Only own binding fields count. Editing a binding
applies to the next fresh keydown. Keyup releases its original action even
if the binding disappeared or the adapter became disabled.
After adapter `clear()` or blur, auto-repeat cannot re-arm an untracked key:
release it and press again. Repeats of a tracked key retain its held state without
creating another action edge. Ignored repeats still suppress gameplay-key browser
defaults while the adapter is enabled and focus is outside an editable control.
Text fields, controls, buttons and IME composition retain their ordinary
keyboard behaviour. Call the adapter's `clear()` when pausing.

`attachMouseLook(canvas, options)` is an opt-in browser adapter. Options:
`enabled=()=>true`, positive finite `sensitivity=0.0025` radians per pixel, and
`onLock(event)`, `onUnlock(event)`, `onError(errorOrEvent)` callbacks. A primary
mouse press on the canvas requests Pointer Lock; touch/pen or failed capture
uses relative drag deltas. Browser support and user permission determine capture.
The adapter does not query globals at import time. Pass a canvas with an owner
document and ordinary focus/pointer-capture methods.

- `consume()` returns `{pitch,yaw,primary,pressed}`. Look deltas and the primary
  button edge are drained once; primary held state remains until mouseup.
  Rightward/upward movement produces negative yaw/positive pitch. Queued angles
  are bounded to ±π per consume; non-finite movement is ignored.
- Consume **inside a physics tick**, before updating flight or spawning shots.
  Do not multiply deltas by `dt` or repeatedly feed them into torque. A quick
  click survives until consumed; the initial capture click never fires.
- `locked` reports capture state. `release()` discards queued/held input and
  exits owned capture without invoking `onUnlock`. Unexpected capture loss clears
  input and calls `onUnlock`; apps must pause and clear other adapters there.
- Call `release()` on pause, blur, hidden tabs, reset and mode switches. Resume
  requires a new canvas press. Late acquisition after cancellation is exited.
  A matching pointer cancellation revokes pending acquisition even after loss
  of pointer capture. Capture loss alone can accompany successful lock.
  Invalid drag coordinates leave the last valid CSS pixel position intact.
  Release also relinquishes any drag capture still owned by the adapter.
  Cancelling a locked mouse press clears movement and firing.
  `dispose()` releases capture and removes listeners (pending legacy requests
  retain only settlement listeners until they finish). Promise rejection and
  `pointerlockerror` report failure once; arrows remain available.

```js
import {attachMouseLook} from '../modules/input/index.js';
import {lookFlight} from '../modules/flight/index.js';
const mouse = attachMouseLook(canvas, {
  enabled: () => running,
  onLock: () => lookFlight(body), // stop any prior keyboard-driven spin
  onUnlock: () => pause(),       // pause() also calls mouse.release()
});
// Within each fixed update, before stepFlight / projectile spawning:
const look = mouse.consume();
if (look.pitch || look.yaw) lookFlight(body, look);
// Optional fire input: look.primary || look.pressed.
```

`fpsBindings` maps WASD to movement actions, C to held crouch, Space to jump, either Shift to
sprint, arrows to pitch/yaw, F to fire and R to reload. `flightBindings` is
unchanged. FPS consumers use `Actions.axis` and consume jump/reload/fire edges;
`Actions.flight()` remains a flight-specific convenience.

`new FlightGamepad().sample(pads)` reads supplied data without polling.
Keep one instance per player. It returns fresh `thrust` and `turn` triples
plus `brake`, `connected` and rising-edge `pause`. The first connected
standard pad in the first 16 slots of an iterable or array-like list owns
the sample. `poll(navigator)` calls the supplied host once. Missing or
denied polling produces a disconnect. `disconnect(event.gamepad)` clears a
matching index and ID, returning true once. Forward that event even when
an identical controller can return between polls. Call `reset()` at pause.

**VJS-R004 admission.** Supply dense arrays of 4–32 finite axes and 10–128
buttons with numeric levels in [0,1] or a boolean `pressed` when value is
absent. Short or invalid readings leave a selected device connected but
disarmed. Connection, replacement, reset and invalid samples require one
neutral poll with every axis in the dead zone, every level ≤0.1 and no
pressed buttons. That poll emits zero. Use the [raw profile mapper](SUBHUNT_INTEGRATION.md#pure-gamepad-mapping)
for partial layouts, custom centres and USB hats. Update abbreviated
standard-pad fixtures to supply all four axes and at least ten buttons.

On an armed poll, `button(i)` reads a copied level until the next sample,
reset or disconnect. Missing and invalid indices return zero. Thrust uses
axes 0 and 1 on X and Z, and buttons 7 minus 6 on Y. Pitch and yaw negate
axes 3 and 2. Roll uses buttons 4 minus 5. Brake and pause use buttons 0
and 9 above 0.5. `deadzone(x,z=0.16)` returns positive zero for invalid
samples, invalid zones or |x| ≤ z. Otherwise it restores the sign of x
after clamping (|x| − z)/(1 − z) to [0,1]. Valid zones satisfy 0 ≤ z < 1.
The [arena journal](FPS_FOUNDATION_001.md#replay-and-source-identity)
records movement and aim after sensitivity, inversion and quantisation.

`new Renderer(canvas)` requires WebGL 1. `mesh(data,primitive)` uploads
interleaved XYZ/RGB vertices with `triangles`, `lines` or `points`.
`begin(position,orientation,options)` clears, resizes and sets the camera;
`draw(mesh)` draws. `clearMeshes()` deletes buffers; `dispose()` also deletes the
program. `boxVertices` and `ringVertices` generate original simple geometry.
`update(mesh,data)` replaces an owned mesh's interleaved XYZ/RGB vertices using
a dynamic buffer upload, retaining its primitive. It rejects a mesh cleared or
owned by another renderer. Supply a finite numeric array with length divisible
by six, just as for `mesh`; geometry validity remains the caller's responsibility.
Storage grows to the exact byte length when necessary and is reused with
`bufferSubData` for equal/smaller updates. Empty updates draw zero vertices; old
tail bytes are never drawn. Capacity remains at the mesh's largest upload until
`clearMeshes()` or `dispose()`. Ordinary input arrays still convert to Float32; prepacked `Float32Array` views
are passed directly to WebGL without a redundant CPU conversion/copy. WebGL
copies submitted bytes to its buffer before returning, so changing the input
after upload cannot alter a draw. No global pool or cross-renderer reuse is used.

`updateRange(mesh,firstVertex,data)` uploads only a **whole-vertex contiguous
subrange** of the existing live XYZ/RGB data (six floats per vertex). The
zero-based `firstVertex` is not a byte offset, its range must fit
`mesh.count`, and the draw count and existing GPU allocation are unchanged.
Invalid or stale handles and out-of-draw-range writes are rejected before upload.
An empty range at the end is a no-op. The caller tracks dirty vertices and
supplies the complete replacement values for that range; the renderer does not
infer dirty state. Upload errors propagate; a GL failure does not constitute a
transactional rollback guarantee. These are optional APIs, and the default full
`update` path remains available for fast-changing complete meshes.

The application owns context-loss policy and animation scheduling.

## Optional CPU / GPU graphics and space labs

See [the GPU/WASM and Space Game Lab guide](OPTIONAL_GPU_WASM.md) for the experimental
CPU-first renderer, explicit player opt-in, editor project setting and playable
HTML export, exact-math preparation, resource limits, and local test commands.
The project v2 envelope preserves graphics policy; legacy v1 projects still load.
Existing WebGL APIs remain supported.

## Exact D4 authoring symmetry (experimental)

`modules/exact-d4/index.js` exports `D4_ELEMENTS`, `composeD4`, `inverseD4`,
`determinantD4`, `transformPoint2`, `transformBox2` and `squaredDistance2`.
Composition applies the right operand first. Actions use existing genuine rational
XY points/boxes; reduced squared-distance overflow rejects rather than quantizes.
See [ALIEN-MATH-004](ALIEN_MATH_004.md) for the complete bounded contract and example.

## Exact graph authoring (experimental)

`modules/exact-graph/index.js`: `ExactGraph`, `MAX_VERTICES`, `breadthFirst`,
`depthFirst`, `connectedComponents`, `relabelGraph`, `graphInvariants`,
`characteristicPolynomial`, `closedWalkCounts`. Simple undirected graphs with
0–16 vertices; no loops or duplicate edges. Exact BigInt polynomial coefficients
are in descending powers. See [ALIEN-MATH-005](ALIEN_MATH_005.md) for bounds,
traversal tie rules, input admission, invariance limits and the standalone lab.


## QGAME-MATH-001 experimental modules

`gf3` provides bounded exact finite-field vectors, matrices, affine transformations, syndromes and directed state graphs. `symbolic-events` declares deterministic composition rules and adapts canonical events to existing audio2d reference PCM. `mod-experiment` adds typed inert experiment admission over MOD-SDK-001. See [the API, schemas and numerical boundaries](QGAME_MATH_001.md). Existing gf3-lattice, exact math, course and registry APIs are unchanged.


## SubHunt release integration (experimental)

`gamepad` provides pure, bounded raw/standard input mapping and calibration capture with game-owned action names. `soundtrack` composes existing audio2d phrases into owned, bounded PCM loops with exact tick positions and WAV export. `api/audio` is an explicit opt-in Web Audio player. See [contracts, examples, source pins and limitations](SUBHUNT_INTEGRATION.md). Existing input and audio2d APIs are unchanged.

## Football management integration (experimental)

`modules/football` provides the SOCCERWEB-derived 60 Hz spectator match facade,
management performance parameters, validated live tactics/substitutions and
versioned replay verification. `modules/mod-football` adds typed club, roster,
formation and rules packs over `mod-sdk`. `api/football` renders matches with the
original animated Canvas2D presentation. See [Football SDK](FOOTBALL_SDK.md) for
signatures, schemas, commands, errors, budgets, provenance and the explicit Q8
pixel/+Y-down compatibility frame. Career progression and UI belong to the
[Touchline demo](../demos/football-manager/index.html).


## Outruin-derived road, display and PCM effects (experimental)

- `modules/road-arcade/index.js`: `createRoadVehicle(options)` returns immutable
  SI handling settings and stateless `step(state, input, curvature, dt)`.
  `createRoadCurve(bends, {segmentLength})` owns periodic smooth curvature.
- `api/display/index.js`: `createDisplayController({root, initial, onChange,
  onTransition, save})` owns explicit-root fullscreen transitions and exposes
  `setMode`, `snapshot`, `dispose`; the caller owns layout and pause/input policy.
- `api/audio/index.js`: `createEffectPlayer(context, options)` supplies bounded
  PCM caches/voices, `play`, `stop`, `stopAll`, `snapshot`, `dispose`. Scores must
  be authentic `createSound2D` results (`isSound2D` checks identity).

See [full units, limits, lifecycle and examples](OUTRUIN_INTEGRATION.md) and
[play the Pursuit Lab](../demos/pursuit-lab/index.html). These APIs do not add
missions, world data, layouts or a new synthesizer to the core.

## Experimental arcade combat and packs

See [ARCADE-FOUNDATION-001](ARCADE_FOUNDATION_001.md) for `combat2d` immutable worlds, atomic ticks, bounded integer hit resolution, attack windows, and `mod-arcade` typed data-pack admission over DataModRegistry. Both playable modes in Arcade Combat Foundry use these contracts. Game progression/replay sessions remain game-owned; this is not a stable general game framework.

## Experimental FPS combat and packs (FPS-FOUNDATION-001)

`combat3d` composes existing collision, projectiles and WeaponTimer into bounded
Float64 3D combat. `mod-fps` admits inert arena packs through DataModRegistry.
See [complete APIs, hit ordering, schemas and bounds](FPS_FOUNDATION_001.md).
`WeaponTimer.addReserve(rounds, limit=10000)` adds bounded reserve without changing
magazine/cooldown/reload state. `Renderer.begin` accepts optional vertical `fov`
(0.2–2.5 radians), with the previous default unchanged.
[Public-module example](../api/fps/example.js) has no demo-directory dependency.

## Demoscene production (experimental)

`api/demoscene/index.js` composes `demo-timeline`, `demo-scene`, `mod-demo` and
the opt-in browser `SampleAudioTransport`. The pure APIs evaluate absolute integer
sample positions, bounded effects and strict inert compositions; the browser
adapter owns Web Audio nodes and device timing. See [DEMOSCENE_001.md](DEMOSCENE_001.md)
for the 48 kHz / 60 second profile, schemas, frame endpoints, borrowed geometry
buffers, rejection behaviour and reproducibility scope.
## v2.6.0 additions (experimental)

The experimental [Sprite Foundry API](SPRITE_FOUNDRY.md) adds bounded seeded
generation, editable animation data, source RGBA and atlas/mask export through
`modules/sprite2d/index.js`.

The experimental [weapon-feel API](WEAPON_FEEL.md) adds responsive look, ADS,
bounded trigger buffering, accuracy and cosmetic feedback through
`modules/weapon-feel/index.js`, composed with existing combat timers.

These are opt-in additions. Existing module signatures, FPS packs, Workbench
project formats and track formats remain unchanged. The
[milestone contract](SPRITE_FEEL_001.md) records identity boundaries and checks;
future [programme APIs](ENGINE_EXPANSION_001.md) are proposals.

## v2.7.0 additions

`scene-graph` supplies bounded hierarchical scene data, affine transforms,
components, keyframed sampling and nested prefab expansion.
[Scene Composition](SCENE_COMPOSITION.md) describes the pure contract and its
Workbench sidecar, including explicit preview resource ownership.

`narrative` supplies typed inert story graphs, conditions/effects, objective state,
diagnostics, deterministic choice traversal and replay-validated saves. Read the
[Narrative API](NARRATIVE_API.md) and [authoring tutorial](NARRATIVE_FOUNDRY.md).
Events are application-owned mappings, never executable content. Neither module
changes existing public signatures or Workbench/Mod SDK schemas.

[Compatibility and verification](SCENE_NARRATIVE_001.md).

## v2.8.0 candidate additions

The [Game Maker facade](GAME_MAKER_API.md) at `api/game-maker/index.js` owns one
supplied Canvas2D surface, asset caches, fixed clock, buffered input snapshots,
particles and bounded existing audio playback. It installs no input listeners or
animation loop; the caller owns devices and elapsed time. Existing public module
signatures/defaults remain unchanged.

The pure [tilemap API](TILEMAP_API.md) adds validated layered worlds, Sprite
Foundry tileset frames, separate collision, markers, camera follow and integer
body sweeps composed with `motion2d`. One tile is 256 subunits; rows grow downward
while world Y grows upward. It is not a slopes or dynamic-rigid-body solver.

[Game Maker Lab](GAME_MAKER_LAB.md) consumes both APIs. Its [ZIP export](GAME_MAKER_EXPORT.md)
contains the original example rules and complete native runtime, rather than
claiming to compile arbitrary game scripts.

## HORIZON-001 optional rendering and scenery

The [render-lit API](RENDER_LIT_API.md) adds explicitly owned WebGL1
meshes with normals/materials, procedural texture patterns, directional/ambient
light, atmosphere/fog and bounded profiles. Existing `render-webgl.Renderer`
callers are unchanged. Shader/material behavior is approximate and separate from
simulation, exact arithmetic and proof claims.

The pure [scenic3d API](SCENIC3D_API.md) validates versioned environment/road data,
generates original static scenery and detailed vehicle visuals, and exposes
samples of the same road triangles used for rendering. Geometry uses metres,
+Y up/-Z forward. Explicit road surface IDs and a separate terrain heightfield
avoid conflating bridge decks with ground underneath them.

[Scenery Atelier](HORIZON_LAB.md) consumes these APIs for actual visual authoring
at `demos/horizon-lab/scenery.html`. The main HORIZON `index.html` opens the race.
Its project export is inert configuration, not a complete race. HORIZON-001
is merged; [Race Foundry](HORIZON_RACING.md) provides the separate complete race workflow.
[Compatibility and review gates](HORIZON_001.md).

## Agent Engine

The experimental [Agent Engine](AGENT_ENGINE.md) exposes
`describeAgent()` and asynchronous `runAgent(text)` through
`api/agent/index.js`. Run the same inert JSON in the [Creator Hub](../demos/creator-hub/index.html#agent-engine)
or a headless host. Its four operations sample terrain, record a flat
drive, compare two drives and verify a racing receipt. Existing modules
retain their authority. The agent never interprets gameplay code.

## Audio Bridge

The experimental [audio-bridge contract and examples](AUDIO_BRIDGE.md)
cover `audioFrame`, `createAudioBank` and `loadDemolabBank`. Queue
absolute frames, pull stereo PCM16 and save detached event logs.
The [existing lab](../demos/chip-audio-lab/index.html#bridge-title) owns
file selection and playback. Existing players and scores need no migration.

## PROC-001 seeded terrain

The experimental `terrain-region` entry in `modules/terrain/region.js`
exports `TerrainRegion` and `TERRAIN_REGION_FORMAT`. Pass a uint32 seed
and 1–128 signed tile pairs. Use `sample` for authoritative ground and
`query` and `mesh` for a disposable view. See the [terrain contract and
example](PROC_001.md) for half-open bounds, ownership and reconstruction.

## MATERIAL-002 surface materials

The experimental pure `surface-material` entry in
`modules/render-lit/surface.js` exports `SURFACE_FORMAT` and
`SurfaceSampler`. Construct with an owned recipe and optional light.
Call `sample(u,v)` for detached linear albedo, lit RGB and display values.
See the [recipe, lighting model and UV example](MATERIAL_002.md).
This additive API leaves the existing WebGL and cell simulation APIs unchanged.

## ANIM-001 joint animation

The [native rig API](ANIM_001.md) in `scene-graph` samples bounded TRS
tracks by integer tick, blends local poses and computes skin matrices,
weighted vertex positions and attachment transforms. Try the two-joint
preview in [World Foundry](../demos/creator-interop-lab/index.html#gateway).

## ASSET-001 embedded geometry

The experimental [asset gateway](ASSET_001.md) reads bounded GLB or
embedded glTF bytes with `importCreatorModel` and writes a single baked
mesh with `exportCreatorGLB`. [World Foundry](../demos/creator-interop-lab/index.html#gateway)
uses this pure path independently of any renderer.

## INTEROP-001 optional presentation

The experimental [Three.js adapter](INTEROP_THREE_API.md) consumes copied
geometry, stable native IDs and column-major world matrices on a separate
WebGL 2 canvas. Import `modules/interop/three/index.js` explicitly and await
`loadThreePresentation()` only when requested. Keep the native view available
if the import or context fails. The [HORIZON comparison](HORIZON_DRIVING.md#compare-two-views)
shows how to reuse native poses without advancing simulation. Existing
WebGL, scene, vehicle and replay consumers need no migration.

## HORIZON-002 vehicle dynamics

The experimental [vehicle3d API](VEHICLE3D_API.md) adds strict versioned vehicle
parameters, an explicit fixed-step world-space controller, four-wheel contact and
suspension, torque/gearing, tyre friction, braking and swept barrier response.
The caller supplies trusted surface queries and owns scheduling, inputs, rendering
and game rules. The [driving tutorial](HORIZON_DRIVING.md) uses these contracts in
a real tuning experiment. Existing road-arcade and track formats are unchanged.

## HORIZON-003 vehicle sound and race composition

The pure [vehicle-audio API](VEHICLE_AUDIO_API.md) synthesizes original engine,
exhaust, tyre and gear feedback from explicit telemetry. Versioned profiles,
seeded noise and owned sample state permit same-runtime comparisons independent
of Web Audio. It has no DOM, device, clock or vehicle-simulation dependency.

[Race Foundry](HORIZON_RACING.md) composes vehicle3d, scenic3d, render-lit and
vehicle-audio. Route/rival rules and named content are lab-owned. The separate
`qsol.vanillajs.horizon-race.v1` format does not replace Track Foundry v1, visual
studies, vehicle recipes or driving studies. [Compatibility/export boundaries](HORIZON_003.md).
