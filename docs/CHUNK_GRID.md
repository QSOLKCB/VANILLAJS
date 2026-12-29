# Sparse 3D chunks

An experimental pure presentation query for editors such as Gmakyr. The design takes inspiration from the 3D chunks and distance detail described by PixelGuys/Cubyz at a65fb6cb1ca82196c65c2d5497cc1f50c746a6a9. Original implementation, no donor code or assets.

```js
import {chunkGrid} from './modules/chunk-grid/index.js';
const grid = chunkGrid([{min:[-1,0,-1], max:[1,3,1]}], 8);
grid.query([8,1,0], 1); // [{index:0,ring:1}]
```

Supply up to 8,192 static, positive-volume XYZ boxes in metres, +Y up. The index snapshots membership at construction. Cells are half-open, anchored at zero, with power-of-two sides from 1 to 1,024 m. Coordinates are finite within ±1,000,000 m. Rebuild on edits. Even the smallest finite negative coordinate belongs to the cell immediately below zero. Round down for minima and probes and up for exclusive maxima before dividing by the integer cell size to preserve that boundary. A 65,536 total box-to-cell reference cap bounds expansion. The query returns detached records in source order, deduplicated by minimum Chebyshev cell distance from the point's cell. Default radius 1, integer range 0–8. Ring zero means same chunk. A box can still be far away in that chunk. Use this for coarse level-of-detail selection only. Keep full simulation, collision and replay data.

## Editor distribution

The editor SDK is packaged separately from the playable labs. Its own MODULES.json and manifest describe the offline files. From a checkout, build into a new directory with `bun scripts/package-authoring.mjs ../editor-sdk`. Use the import above relative to that directory. For a direct source import use `./authoring/modules/chunk-grid/index.js`. The editor package preserves the module bytes and path used by Gmakyr. It has no dependency on the lab service worker or Pages package.

Run `bun test ./tests/chunk-grid.test.js` to check the index, the independent overlap oracle and the extracted SDK. The hosted authoring workflow loads this exact distribution at a nested path in pinned Chromium, disconnects the origin, and checks local queries. This new editor check is independent of all historical lab workloads.
