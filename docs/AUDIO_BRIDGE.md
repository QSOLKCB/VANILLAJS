# Audio Bridge

**VJS-R010 · experimental · native ES modules.** Prepare short effects once,
then schedule their playback by stereo frame. A game owns its tick counter,
events and asset choices. The mixer reads only those decisions and the
prepared bank. Device timing cannot change the saved run.

## Try it

Open the [CHIP-AUDIO lab](../demos/chip-audio-lab/index.html#bridge-title)
on localhost or HTTPS. Press **Replay**. The rotor moves across the stereo
field and an impact ends the sequence. Set tick 60, pick **impact**, pan
left and press **+ Queue**. The new effect starts at frame 48,000.
Save the log and run WAV. Clear, reopen the log under **Exchange logs and
Demolab banks**, then export the WAV again. The PCM should match.
The original CHIP-AUDIO phrase, clock and filter have separate controls.

## Schedule from simulation

Run this example as a module at the project root with Web Crypto available.

```js
import {createSound2D} from './modules/audio2d/index.js';
import {audioFrame,createAudioBank} from './modules/audio-bridge/index.js';

const score=createSound2D({frames:4800,events:[
  {id:1,sample:0,duration:4800,channel:0,wave:'noise',frequency:30,seed:10}
]});
const bank=await createAudioBank([{id:'hit',looped:false,score}]);
const run=bank.open(96000);
run.append([{frame:audioFrame(60,60),command:{op:'play',slot:2,asset:'hit'}}]);
const firstBlock=run.pull(128); // silence, frames 0–127
const saved=JSON.stringify(run.snapshot());
const wav=bank.open(JSON.parse(saved)).wav(); // full two-second capture
```

- `audioFrame(tick,ticksPerSecond)` floors the absolute product
  `tick * 48000 / ticksPerSecond`. Rates are integers 1–48,000, ticks
  are integers 0 through 30 seconds inclusive. The last boundary can
  specify a duration. Events must be strictly inside it. At 59 Hz the
  first tick is frame 813 and tick 59 is exactly frame 48,000. Never
  repeatedly add a rounded interval. Advance only for accepted ticks.
- `createAudioBank(assets)` accepts 1–32 distinct entries like the one
  above. Use a branded `createSound2D` or [`createChipAudio`](CHIP_AUDIO_API.md)
  score from this module graph. Each entry renders once during preparation.
  Mono duplicates to both sides. CHIP stereo keeps its channels. The
  Boolean loop flag repeats the complete clip without crossfade. Listen
  for discontinuities before using a loop.
- IDs contain 1–40 ASCII letters, digits, underscores or hyphens. Total
  length is at most 2,880,000 stereo frames including repeats of assets
  under other IDs. The frozen bank exposes `sha256`, event `format`,
  `assets` (ID, loop flag, frame count and WAV SHA-256) and `open`.
  Keep the recipes with the game. Native identity is SHA-256 of compact
  UTF-8 JSON `["qsol.vanillajs.audio-bank.v1",rows]`, with one
  `[id,looped,wav_sha256]` per ID in ascending ASCII order.
- Both preparation calls are asynchronous. Asset IDs, flags and input
  bytes are captured before awaiting hashes. Provide plain data records,
  dense arrays and explicit numeric integers. Unknown fields, holes,
  accessor fields and coercions are rejected. Use ordinary data in the
  same realm. The API is for data interchange, with no isolation of
  executable JavaScript from the host.

## Replay contract

`bank.open(frames)` starts an empty capture of 1–1,440,000 frames.
`bank.open(log)` validates a complete recording and starts at zero.
Both return independent cursors with a fixed `frames` duration.
The log has exactly `{format,bank_sha256,frames,events}`. Native runs use
`qsol.vanillajs.audio-events.v1`. Prepared Demolab runs use
`demolab.events.v1`. The format and bank digest must match.

`append([{frame,command}, ...])` adds a whole valid batch or changes
nothing. A capture holds at most 1,024 commands, including those already
played. Frame numbers are absolute, nondecreasing, at least the next
unmixed frame and less than the duration. Ties run in submission order
**before** the sample. This lets a stop and a new play share a frame.

| Command object | Effect |
| --- | --- |
| `{op:'play',slot,asset,gain,pan}` | Start at offset zero, replacing an occupied slot. Gain defaults to 100, pan to 0. |
| `{op:'set',slot,gain,pan}` | Change both values without rewinding. Empty slots stay empty. |
| `{op:'stop',slot}` | Release one slot. |
| `{op:'stop_all'}` | Release all slots. Later commands remain scheduled. |

Slots are 0–15, gain 0–100 and pan −100 to +100. Multiply each signed
sample by gain and by `100 - max(0,pan)` on the left or
`100 + min(0,pan)` on the right. Divide by 10,000 and truncate toward
zero **per voice**. Sum in the wider integer range and saturate once
per channel to [−32768, 32767]. Products stay below 328 million.
One-shots release immediately after their last frame.

- `pull(count)` advances by 1–4,096 frames up to the remaining duration.
  It returns a new interleaved stereo Int16Array, left first. Shorten
  the final request yourself. Further pulls fail at the end.
- `stats()` returns detached `frame` (next frame), `queued`, `active`,
  `maxActive` after individual commands, `replacements`, `peak` (absolute
  output sample) and `clipped` (saturated channel samples).
- `snapshot()` returns a detached normalized log with play defaults.
  `reset()` rewinds the cursor and statistics while keeping the commands.
  `renderAll()` and `wav()` render the entire log on a private cursor.
  The latter returns a Uint8Array with a 44-byte PCM16LE stereo WAV header.
- A full capture can allocate 5,760,000 bytes of PCM plus another WAV
  copy and block temporaries. Pull in blocks to limit output memory.
  This API allocates and makes no real-time callback guarantee. The lab
  uses a click-started Web Audio buffer. Device resampling, latency and
  audible output are separate from the 48 kHz reference.

## Demolab exchange

Use [Demolab 2.0.1](https://github.com/QSOLKCB/Demolab/blob/c7db817bc27b9d4e8434c5ff74847778ab21e912/docs/CARTRIDGE.md)
to pack and verify a v1 cartridge. Supply one prepared WAV per asset.
For each ID take its frame count and the bank hash from `demolab bank`.
Make a single-play log at frame zero with that ID, default gain and pan,
slot zero and exactly the reported duration. Run
`demolab replay bank.dmlb single.json --out ID.wav`. The complete WAV
digest must match the one reported for the asset.

```js
import {loadDemolabBank} from './modules/audio-bridge/index.js';
// Caller supplies Uint8Array values for the cartridge and every WAV.
const prepared=await loadDemolabBank(cartridge,{impact,relay});
const replay=prepared.open(log);
const samples=replay.pull(Math.min(317,replay.frames));
```

Select all these files together in the lab. Opening a bank starts a new
two-second run. An imported log sets its own duration and can contain
sub-tick events. Only the editor uses a 60 Hz grid for new entries.
The file picker limits logs to 192 KiB. For CLI exchange keep the
serialized log within Demolab's 65,536-byte input budget.

The bridge checks the DMLB header, exact length (up to 65,536 bytes),
48 kHz rate, payload digest, compact UTF-8 JSON, sorted unique IDs,
loop flags and the per-asset WAV hash table. WAVs must be canonical
stereo 48 kHz PCM16LE with 1–1,440,000 frames each. The log digest
identifies the whole cartridge. Select a trusted bank independently.
Checksums detect changes and cannot establish publisher identity.

**Prepared subset.** Only compact manifests that round-trip through
JSON stringify are accepted. Rust owns recipe validation, stem selection
and synthesis. JavaScript treats the recipe body as inert data and
checks prepared clips against the embedded digests. It cannot prove
that a recipe produced those clips. The compact file alone is insufficient.
No Rust, Wasm, remote assets or device are required at playback.
For the independent example see the [source fixtures](https://github.com/QSOLKCB/VANILLAJS/tree/main/tests/fixtures/audio-bridge).
