// SPDX-License-Identifier: Apache-2.0
// Right-handed world: +Y up, -Z forward. Quaternions are [x,y,z,w].
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const length = v => Math.hypot(...v);
export const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
export const add = (a, b) => a.map((x, i) => x + b[i]);
export const subtract = (a, b) => a.map((x, i) => x - b[i]);
export const scale = (v, s) => v.map(x => x * s);
export const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
function unit(v, n) {
  if (Number.isFinite(n)) return scale(v, 1/n);
  // A finite direction can have a norm above Number.MAX_VALUE.
  const peak = Math.max(...v.map(Math.abs));
  if (!Number.isFinite(peak)) throw new TypeError('nonfinite direction');
  const reduced = v.map(x => x/peak);
  return scale(reduced, 1/length(reduced));
}
export function normalize(v) {
  const n = length(v);
  return n <= 1e-12 ? v.map(() => 0) : unit(v, n);
}
export function mix(a, b, t) {
  if (t === 0) return a.map(x => x);
  if (t === 1) return a.map((_, i) => b[i]);
  return a.map((x, i) => {
    const y = b[i], delta = y-x;
    return Number.isFinite(delta) ? x + delta*t : x*(1-t) + y*t;
  });
}
export function finiteVector(value, size, name = 'vector') {
  if (!Number.isSafeInteger(size) || size < 0 || value?.length !== size) {
    throw new TypeError(`${name} must contain ${size} finite numbers`);
  }
  const copy = [];
  for (let i=0; i<size; i++) {
    const x = value[i];
    if (!Number.isFinite(x)) throw new TypeError(`${name} must contain ${size} finite numbers`);
    copy.push(x);
  }
  return copy;
}
export function quatNormalize(q) {
  if (q.length !== 4) throw new TypeError('expected xyzw quaternion');
  const n = length(q);
  if (n < 1e-12) throw new RangeError('zero quaternion');
  return unit(q, n);
}
export const quatConjugate = q => [-q[0], -q[1], -q[2], q[3]];
export function quatMultiply(a, b) {
  const [x,y,z,w] = a, [X,Y,Z,W] = b;
  return [w*X+x*W+y*Z-z*Y, w*Y-x*Z+y*W+z*X, w*Z+x*Y-y*X+z*W, w*W-x*X-y*Y-z*Z];
}
export function rotate(q, v) {
  // cross reads only xyz. Leave headroom for both cross products at the
  // top of the binary64 range, with exact power-of-two rescaling.
  const large = Math.max(Math.abs(v[0]),Math.abs(v[1]),Math.abs(v[2])) > Number.MAX_VALUE/16;
  const p = large ? scale(v, 1/16) : v;
  const t = scale(cross(q, p), 2);
  const out = add(p, add(scale(t, q[3]), cross(q, t)));
  return large ? scale(out, 16) : out;
}
export function integrateOrientation(q, angularVelocity, dt) {
  const speed = length(angularVelocity), half = speed * dt / 2;
  // Body rates postmultiply. The small-angle limit depends on radians.
  const s = Math.abs(half) < 1e-8 ? dt / 2 : Math.sin(half) / speed;
  return quatNormalize(quatMultiply(q, [...scale(angularVelocity, s), Math.cos(half)]));
}
function requireUnitQuaternion(q) {
  if (q.length !== 4 || !(Math.abs(length(q)-1) <= 1e-5))
    throw new RangeError('expected unit xyzw quaternion');
}
export function quatInterpolate(a, b, t) {
  // Shortest-arc normalized interpolation; sufficient between adjacent physics ticks.
  requireUnitQuaternion(a);
  requireUnitQuaternion(b);
  return quatNormalize(mix(a, dot(a,b) < 0 ? scale(b,-1) : b, t));
}
export function perspective(fov, aspect, near = 0.1, far = 1200) {
  if (![fov,aspect,near,far].every(Number.isFinite) ||
      !(fov > 0 && fov < Math.PI && aspect > 0 && near > 0 && near < far))
    throw new RangeError('invalid perspective parameters');
  const f = 1 / Math.tan(fov / 2), depth = near / (far-near);
  const out = new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,-1-2*depth,-1, 0,0,-2*near*(1+depth),0]);
  if (!out.every(Number.isFinite) || !out[0] || !out[5] || !out[14])
    throw new RangeError('perspective outside Float32 range');
  return out;
}
export function viewMatrix(position, orientation) {
  if (position.length !== 3) throw new TypeError('expected camera position');
  requireUnitQuaternion(orientation);
  const right = rotate(orientation,[1,0,0]), up = rotate(orientation,[0,1,0]), back = rotate(orientation,[0,0,1]);
  const out = new Float32Array([right[0],up[0],back[0],0, right[1],up[1],back[1],0, right[2],up[2],back[2],0,
    -dot(right,position),-dot(up,position),-dot(back,position),1]);
  if (!out.every(Number.isFinite)) throw new RangeError('view outside Float32 range');
  return out;
}
export function multiplyMatrices(a, b) {
  if (a.length !== 16 || b.length !== 16) throw new TypeError('expected two 4x4 matrices');
  for (let i=0; i<16; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) throw new TypeError('expected finite matrix entries');
  }
  const out = new Float32Array(16);
  for (let c=0;c<4;c++) for (let r=0;r<4;r++) {
    out[c*4+r] = a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
    if (!Number.isFinite(out[c*4+r])) throw new RangeError('matrix product outside Float32 range');
  }
  return out;
}
/** Inverse transpose of an affine transform's linear block, column-major. */
export function normalMatrix3(matrix) {
  const m = finiteVector(matrix, 16, 'matrix');
  if (m[3] || m[7] || m[11] || m[15] !== 1 || m.some(x => Math.abs(x) > 1e7))
    throw new RangeError('bounded affine matrix required');
  const [a,b,c,,d,e,f,,g,h,i] = m;
  const ei=e*i, fh=f*h, bi=b*i, ch=c*h, bf=b*f, ce=c*e;
  const x=ei-fh, y=ch-bi, z=bf-ce;
  const det = a*x + d*y + g*z;
  // Bound roundoff from all six triple products before cancellation.
  const magnitude = Math.abs(a)*(Math.abs(ei)+Math.abs(fh)) +
    Math.abs(d)*(Math.abs(bi)+Math.abs(ch)) + Math.abs(g)*(Math.abs(bf)+Math.abs(ce));
  if (Math.abs(det) < 1e-10 || Math.abs(det) <= 8*Number.EPSILON*magnitude)
    throw new RangeError('singular or ill-conditioned affine transform');
  return [x/det,(f*g-d*i)/det,(d*h-e*g)/det,
    y/det,(a*i-c*g)/det,(b*g-a*h)/det,
    z/det,(c*d-a*f)/det,(a*e-b*d)/det];
}
export function seededRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ state >>> 15, state | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
