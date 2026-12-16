# Sparse 3D chunks

An experimental pure presentation query for editors such as Gmakyr. The design takes inspiration from the 3D chunks and distance detail described by PixelGuys/Cubyz at a65fb6cb1ca82196c65c2d5497cc1f50c746a6a9. Original implementation, no donor code or assets.

```js
import {chunkGrid} from './modules/chunk-grid/index.js';
const grid = chunkGrid([{min:[-1,0,-1], max:[1,3,1]}], 8);
grid.query([8,1,0], 1); // [{index:0,ring:1}]
```

Supply up to 8,192 static, positive-volume XYZ boxes in metres, +Y up. The index snapshots membership at construction. Cells are half-open, anchored at zero, with power-of-two sides from 1 to 1,024 m. Coordinates are finite within ±1,000,000 m. Rebuild on edits. A 65,536 total box-to-cell reference cap bounds expansion. The query returns detached records in source order, deduplicated by minimum Chebyshev cell distance from the point's cell. Default radius 1, integer range 0–8. Ring zero means same chunk. A box can still be far away in that chunk. Use this for coarse level-of-detail selection only. Keep full simulation, collision and replay data.
