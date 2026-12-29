# The Agent Engine

**VJS-R011 · experimental.** Inspect the actual engine inventory and run a
bounded experiment locally. No model account, API key, remote host or
network is required. The checkout CLI uses qualified Bun. The SDK also
runs as native ES modules in a secure browser context.

## Start in the checkout

```sh
bun scripts/agent.mjs list
bun scripts/agent.mjs search audioFrame
bun scripts/agent.mjs inspect module terrain-region
bun scripts/agent.mjs inspect workflow horizon
bun scripts/agent.mjs inspect recipe horizon-drive
bun scripts/agent.mjs inspect api agent
bun scripts/agent.mjs inspect operation drive
bun scripts/agent.mjs contract
bun scripts/agent.mjs example compare | bun scripts/agent.mjs run
```

Use the **Agent Engine** section of the existing Creator Hub to edit
the same requests, run them offline and save a report. Choose **Compare
drives**. The first steering command and state difference both occur at
tick 31. Set both steering values to 0.05 and repeat. The first
differences become null. Choose **Record drive**, run it and use
**Verify receipt** to re-execute the saved commands.

### Discovery

The checkout reads MODULES.json, validates the existing agent catalogue
against its schema and scans local imports and named exports with Bun's
parser, macros disabled. Lookup never constructs an import from your
query. CLI commands, including `pack` and `verify`, are explicit host
actions. Text in catalogues, projects and reports never triggers commands.

- `list` and `search TEXT` return summaries. Search is a case-insensitive
  substring match on name, kind, title, description, path or export.
- `inspect KIND ID` returns one record. Kinds are `module`, `experiment`,
  `recipe`, `workflow`, `api` and `operation`. API discovery covers
  api/*/index.js entry points. Helper imports remain separate. A
  research experiment is outside the reusable module inventory.
- Code records include SHA-256, bytes, named exports, resolved imports
  and directly importing test files. A direct test reference says
  nothing about coverage. `closure` lists registered modules in
  dependencies-first order, including the selected module. It excludes
  optional dynamic imports. Recipe and workflow roots are declared
  dependencies. Module records also list direct users.
- `contract` returns the versioned protocol, input rules, limits, module
  provenance and examples. Use `example terrain|drive|compare` to emit
  raw request JSON. A verification request requires a real receipt.
- Tool results use `qsol.vanillajs.agent.tool.v1` with `ok`, qualified
  runtime identity and either a result or an error. Requests and reports
  have separate formats. Each CLI invocation writes one JSON value to
  stdout. Errors give a nonzero exit status.

## Run one request

```js
import {describeAgent,runAgent,AGENT_REQUEST} from './api/agent/index.js';

const {examples}=describeAgent();
const report=await runAgent(JSON.stringify(examples.drive));
if (!report.ok) throw Error(report.error.code);
const verify=await runAgent(JSON.stringify({
  format:AGENT_REQUEST,operation:'verify',input:{receipt:report.result}
}));
if (!verify.ok || !verify.result.match) throw Error('Replay mismatch');
```

`describeAgent()` returns detached data. `runAgent(text)` accepts one
UTF-8 JSON document up to 393,216 bytes and 32 nested containers.
Use exactly `{format,operation,input}` with
`format: "qsol.vanillajs.agent.request.v1"`. Duplicate members including
escaped aliases, unknown fields and implicit numeric conversions fail.
Numbers use JavaScript binary64. Send integer fields as exact integers.
Use Web Crypto SHA-256 on localhost or HTTPS. No device or DOM is needed.

| Operation | Required input | Result |
| --- | --- | --- |
| `terrain` | Unsigned 32-bit seed, 1–128 distinct integer XZ tile pairs in `coordinates`, metre coordinates `x` and `z`, integer `radius` | Canonical region, full-resolution ground or null for a hole, visible tile IDs and detail |
| `drive` | `profile` of arcade or simulation, `friction` from 0 to 2, `segments` | Complete REPLAY-AUDIT-001 racing receipt |
| `compare` | `left` and `right`, each a drive input | First differing command and authoritative state digest over common ticks, first missing tick, final digests and equality flags |
| `verify` | `receipt` from a racing run on the pinned engine build | Fresh verification result, or failure on divergence |

Terrain tiles are 32 m, indexed −256 through 255 on each axis. Points
must be at least −8192 and strictly below 8192 m. Radius 0–8 changes
only visibility. At seed 876, tile [0,0] has height 0.14453125 m at
the origin. Use SI units, right-handed axes, +Y up, −Z forward.

Each drive segment requires `ticks` (positive integer), `throttle`
and `brake` (0–1), and `steer` (−1 to 1). The sum is 1–128 at 120 Hz.
Automatic gears, default spawn and the trusted flat plane at height
zero are fixed. The separate terrain query cannot change this surface.
Verify admits only complete racing receipts under the existing replay
rules and the engine's own build pin. Its input description covers the
envelope. REPLAY-AUDIT-001 validates the nested receipt, including
its 256 KiB limit. A receipt declares provenance and cannot authenticate
its author. Floating-point replay is scoped to the same runtime.

## Interpret a report

`qsol.vanillajs.agent.report.v1` includes `ok`, operation, engine source,
execution status and result or error. A completed comparison may find a
difference. Inspect `sameSource`, `sameTrace`, `firstCommand`,
`firstState`, `firstMissingTick` and `commonTicks` before comparing final
digests. Tick numbers start at one. A failed verification never reports
success. Input failures are NOT RUN. A rejected execution or verification
is FAILED. EXECUTED means this bounded operation completed. No report is
a CI receipt, browser qualification or release approval.

The request digest covers exact input text including whitespace and any
final newline. The result digest covers UTF-8 JSON.stringify of the
result alone. The CLI adds runtime identity. Engine identity covers
the reviewed module revision and the digest of compact JSON pairs
`[entry,sha256]` ordered by module ID. The SDK manifest separately binds
the adapter and each other packaged file. Pin the manifest against a
trusted checkout before executing SDK code.

## Export a portable subset

From a trusted checkout, choose a new directory with an existing parent.

```sh
bun scripts/agent.mjs pack ../agent-sdk
bun scripts/agent.mjs verify ../agent-sdk
cd ../agent-sdk
bun scripts/agent-run.mjs < examples/terrain.json
```

The SDK includes the native API, its pure module dependencies, a reduced
MODULES.json, contract, examples, this guide, licence, notices and an
optional Bun stdin runner. No package installation is needed. Import
`api/agent/index.js` directly from the SDK root for browsers. The CLI
and catalogue discovery stay in the checkout. The authoring SDK and
the full offline site have separate inventories.

The verifier compares all bytes and directory membership with the trusted
checkout, including the manifest. Missing, extra or changed members and
symlinks inside the package fail. Check a stationary directory. The tool
does not protect against concurrent filesystem changes. It never imports
candidate SDK code. An interrupted export may leave a partial directory.
Choose a fresh path and verify before use.
