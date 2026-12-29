// SPDX-License-Identifier: Apache-2.0
// Optional presentation only. Metres, +Y up, -Z forward, xyzw; no simulation clock.
import {perspective, viewMatrix} from '../../math/index.js';
import {inverseSceneMatrix, sampleSceneGraph} from '../../scene-graph/index.js';

export const THREE_PRESENTATION_CONTRACT = 'qsol.vanillajs.interop-three.v1';
export const THREE_PRESENTATION_REVISION = '182';
export const THREE_PRESENTATION_PROFILES = Object.freeze({
  reduced: Object.freeze({
    maxObjects: 128,
    maxGeometries: 128,
    maxMaterials: 128,
    maxVertices: 120000,
    maxIndices: 360000,
    maxBytes: 8388608,
    maxPixels: 1048576,
    antialias: false
  }),
  balanced: Object.freeze({
    maxObjects: 128,
    maxGeometries: 128,
    maxMaterials: 128,
    maxVertices: 600000,
    maxIndices: 1800000,
    maxBytes: 33554432,
    maxPixels: 2073600,
    antialias: true
  })
});
const CANVAS_OWNERS = new WeakMap();
const IDENTITY = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const ARRAY_TYPES = new Set([Array.prototype, Float32Array.prototype, Float64Array.prototype, Uint16Array
  .prototype, Uint32Array.prototype
]);

function record(value, keys, label) {
  if (!value || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null))
    throw new TypeError(`${label}: plain record required`);
  for (const key of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || !keys.includes(key) || !d.enumerable || !('value' in d) || d.value === null) throw new TypeError(
      `${label}: unknown, null or accessor field`);
  }
  return value;
}

function scalar(v, lo, hi, label) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new RangeError(
    `${label}: finite bounded number required`);
  return v;
}

function bool(v, label) {
  if (typeof v !== 'boolean') throw new TypeError(`${label}: boolean required`);
  return v;
}

function identifier(v) {
  if (typeof v !== 'string' || v.length > 560 || !/^[a-z][a-z0-9-]{0,31}(\/[a-z][a-z0-9-]{0,31}){0,16}$/.test(v))
    throw new TypeError('invalid stable visual identity');
  return v;
}

function sequence(v, max, label) {
  const array = Array.isArray(v);
  if ((!array && !ArrayBuffer.isView(v)) || !ARRAY_TYPES.has(Object.getPrototypeOf(v)) ||
      (!array && (Object.hasOwn(v, 'length') || Object.hasOwn(v, 'buffer'))) || v.length > max)
    throw new TypeError(`${label}: bounded ordinary numeric array required`);
  if (!array && typeof SharedArrayBuffer !== 'undefined' && v.buffer instanceof SharedArrayBuffer)
    throw new TypeError(`${label}: shared buffers are not owned snapshots`);
  if (Reflect.ownKeys(v).length !== v.length + (array ? 1 : 0))
    throw new TypeError(`${label}: sparse or extended array`);
  // Typed array elements cannot have holes or accessors.
  if (array) for (let i = 0; i < v.length; i++) {
    const d = Object.getOwnPropertyDescriptor(v, String(i));
    if (!d || !('value' in d) || !d.enumerable) throw new TypeError(`${label}: dense data required`);
  }
  return v;
}

function vector(v, n, lo, hi, label) {
  sequence(v, n, label);
  if (v.length !== n) throw new RangeError(`${label}: wrong length`);
  return Array.from(v, x => scalar(x, lo, hi, label));
}

function matrix(v = IDENTITY) {
  const out = vector(v, 16, -1e7, 1e7, 'matrix');
  inverseSceneMatrix(out);
  return out;
}

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) freeze(v);
    Object.freeze(value);
  }
  return value;
}

function rows(value, max, label) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw new TypeError(
    `${label}: ordinary list required`);
  sequence(value, max, label);
  return value;
}

function materialInput(value = {}) {
  record(value, ['color', 'roughness', 'metalness', 'opacity', 'emissive', 'doubleSided'], 'material');
  return {
    color: vector(value.color ?? [1, 1, 1], 3, 0, 1, 'color'),
    roughness: scalar(value.roughness ?? .7, .04, 1, 'roughness'),
    metalness: scalar(value.metalness ?? 0, 0, 1, 'metalness'),
    opacity: scalar(value.opacity ?? 1, 0, 1, 'opacity'),
    emissive: vector(value.emissive ?? [0, 0, 0], 3, 0, 4, 'emissive'),
    doubleSided: bool(value.doubleSided ?? false, 'doubleSided')
  };
}

function geometryInput(value, limits) {
  record(value, ['positions', 'normals', 'colors', 'indices'], 'geometry');
  sequence(value.positions, limits.maxVertices * 3, 'positions');
  if (!value.positions.length || value.positions.length % 3) throw new RangeError(
    'whole nonempty XYZ vertices required');
  const positions = Float32Array.from(value.positions, v => scalar(v, -10000, 10000, 'position')),
    vertices = positions.length / 3;
  let normals = null,
    colors = null,
    indices = null;
  if (value.normals !== undefined) {
    sequence(value.normals, positions.length, 'normals');
    if (value.normals.length !== positions.length) throw new RangeError('normal count mismatch');
    normals = Float32Array.from(value.normals, v => scalar(v, -1, 1, 'normal'));
    for (let i = 0; i < normals.length; i += 3) {
      const n = Math.hypot(normals[i], normals[i+1], normals[i+2]);
      if (n < .5 || n > 1.5) throw new RangeError('normal magnitude out of bounds');
    }
  }
  if (value.colors !== undefined) {
    sequence(value.colors, positions.length, 'colors');
    if (value.colors.length !== positions.length) throw new RangeError('color count mismatch');
    colors = Float32Array.from(value.colors, v => scalar(v, 0, 1, 'vertex color'));
  }
  if (!colors) colors = new Float32Array(positions.length).fill(1);
  if (value.indices !== undefined) {
    sequence(value.indices, limits.maxIndices, 'indices');
    if (!value.indices.length || value.indices.length % 3) throw new RangeError(
      'whole nonempty triangle indices required');
    indices = Uint32Array.from(value.indices, v => {
      if (!Number.isSafeInteger(v) || v < 0 || v >= vertices) throw new RangeError(
        'index outside vertex buffer');
      return v;
    });
  } else if (vertices % 3) throw new RangeError('unindexed vertices must form whole triangles');
  const count = indices ? indices.length : vertices;
  for (let i = 0; i < count; i += 3) {
    const a = (indices ? indices[i] : i) * 3,
      b = (indices ? indices[i + 1] : i + 1) * 3,
      c = (indices ? indices[i + 2] : i + 2) * 3;
    const u = [0, 1, 2].map(j => positions[b + j] - positions[a + j]),
      v = [0, 1, 2].map(j => positions[c + j] - positions[a + j]);
    if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) <= 1e-12)
      throw new RangeError('degenerate admitted triangle');
  }
  // Generated normals and default white colors are retained attributes, included in the budget.
  return {
    positions,
    normals,
    colors,
    indices,
    vertices,
    indexCount: indices?.length ?? 0,
    bytes: positions.byteLength + (normals?.byteLength ?? positions.byteLength) + colors.byteLength + (
      indices?.byteLength ?? 0)
  };
}

function cameraInput(value) {
  record(value, ['position', 'orientation', 'fov', 'near', 'far'], 'camera');
  const position = vector(value.position, 3, -10000, 10000, 'camera position'),
    orientation = vector(value.orientation, 4, -1, 1, 'camera orientation');
  if (Math.abs(Math.hypot(...orientation) - 1) > 1e-6) throw new RangeError(
    'unit xyzw camera orientation required');
  const fov = scalar(value.fov ?? 1, .2, 2.5, 'vertical fov'),
    near = scalar(value.near ?? .1, .001, 100, 'near'),
    far = scalar(value.far ?? 1200, .01, 10000, 'far');
  if (far <= near) throw new RangeError('far must exceed near');
  return {
    position,
    orientation,
    fov,
    near,
    far
  };
}

function namespace(three) {
  if (!three || three.REVISION !== THREE_PRESENTATION_REVISION) throw new TypeError(
    'qualified Three r182 namespace required');
  for (const key of ['Scene', 'PerspectiveCamera', 'BufferGeometry', 'BufferAttribute', 'MeshStandardMaterial',
      'Mesh', 'Color', 'HemisphereLight', 'DirectionalLight', 'WebGLRenderer'
    ])
    if (typeof three[key] !== 'function') throw new TypeError(`missing Three constructor ${key}`);
  return three;
}

/** Opt-in local loading; importing this adapter alone does not load Three. */
export async function loadThreePresentation(options = {}) {
  record(options, ['profile'], 'options');
  const three = await import('../../../vendor/three/build/three.module.js');
  return new ThreePresentation({
    ...options,
    three
  });
}

/** Probe two independent disposable canvases; never borrow a native renderer's context. */
export function probeThreeCapabilities(createCanvas) {
  if (typeof createCanvas !== 'function') throw new TypeError('explicit canvas factory required');
  const result = {
      webgl1: false,
      webgl2: false,
      errors: []
    },
    seen = new Set();
  for (const [key, kind] of [
      ['webgl2', 'webgl2'],
      ['webgl1', 'webgl']
    ]) {
    let gl = null;
    try {
      const canvas = createCanvas();
      if (!canvas || typeof canvas.getContext !== 'function' || seen.has(canvas) || CANVAS_OWNERS.has(canvas))
        throw new TypeError('probe needs fresh independent canvases');
      seen.add(canvas);
      gl = canvas.getContext(kind);
      result[key] = Boolean(gl);
    } catch (error) {
      result[key] = null;
      result.errors.push(`${kind}: ${error instanceof Error?error.message:'context query failed'}`);
    } finally {
      try {
        gl?.getExtension?.('WEBGL_lose_context')?.loseContext();
      } catch {
        result.errors.push(`${kind}: probe context release failed`);
      }
    }
  }
  return freeze(result);
}

/** Owns presentation resources only. The caller owns canvas, time, scene identities and scheduling. */
export class ThreePresentation {
  #three;
  #profile;
  #limits;
  #scene;
  #camera;
  #geometries = new Map();
  #materials = new Map();
  #objects = new Map();
  #canvas = null;
  #context = null;
  #renderer = null;
  #disposed = false;
  #state = 'CPU_ONLY';
  #reason = 'WebGL2 initialization has not been requested';
  #webgl1 = null;
  #webgl2 = null;
  #frames = 0;
  #recoveries = 0;
  #geometryDisposals = 0;
  #materialDisposals = 0;
  #cameraInput;
  #viewport = {
    width: 1,
    height: 1,
    dpr: 1,
    pixelWidth: 1,
    pixelHeight: 1
  };
  #lostHandler;
  #restoredHandler;
  constructor(options) {
    record(options, ['three', 'profile'], 'options');
    this.#three = namespace(options.three);
    this.#profile = options.profile ?? 'balanced';
    if (typeof this.#profile !== 'string' || !Object.hasOwn(THREE_PRESENTATION_PROFILES, this.#profile)) throw new RangeError(
      'unknown presentation profile');
    this.#limits = THREE_PRESENTATION_PROFILES[this.#profile];
    this.#scene = new this.#three.Scene();
    this.#camera = new this.#three.PerspectiveCamera();
    this.#camera.matrixAutoUpdate = false;
    this.#camera.matrixWorldAutoUpdate = false;
    this.#scene.add(new this.#three.HemisphereLight(0xdcefff, 0x26343a, 2));
    const sun = new this.#three.DirectionalLight(0xffecd2, 3);
    sun.position.set(4, 8, 5);
    this.#scene.add(sun);
    this.setCamera({
      position: [0, 0, 5],
      orientation: [0, 0, 0, 1]
    });
    this.#lostHandler = event => {
      event.preventDefault();
      if (!this.#disposed) {
        this.#state = 'CONTEXT_LOST';
        this.#reason = 'WebGL2 context lost; native engine remains available';
      }
    };
    this.#restoredHandler = () => {
      if (!this.#disposed) {
        this.#state = 'RECOVERY_REQUIRED';
        this.#reason = 'Context restored; call recover() before enhanced rendering';
      }
    };
  }
  #live() {
    if (this.#disposed) throw new Error('presentation disposed');
  }
  #resource(map, id, label) {
    identifier(id);
    const item = map.get(id);
    if (!item) throw new RangeError(`unknown ${label}: ${id}`);
    return item;
  }
  #totals() {
    let vertices = 0,
      indices = 0,
      bytes = 0;
    for (const g of this.#geometries.values()) {
      vertices += g.vertices;
      indices += g.indexCount;
      bytes += g.bytes;
    }
    return {
      vertices,
      indices,
      bytes
    };
  }
  defineGeometry(id, value) {
    this.#live();
    identifier(id);
    if (this.#geometries.has(id)) throw new RangeError('geometry identity already exists');
    if (this.#geometries.size >= this.#limits.maxGeometries) throw new RangeError('geometry budget exceeded');
    const admitted = geometryInput(value, this.#limits),
      totals = this.#totals();
    for (const [k, limit] of [
        ['vertices', 'maxVertices'],
        ['indexCount', 'maxIndices'],
        ['bytes', 'maxBytes']
      ]) {
      const prior = k === 'indexCount' ? totals.indices : totals[k];
      if (prior + admitted[k] > this.#limits[limit]) throw new RangeError(`${k} resource budget exceeded`);
    }
    const g = new this.#three.BufferGeometry();
    try {
      g.setAttribute('position', new this.#three.BufferAttribute(admitted.positions, 3));
      if (admitted.normals) g.setAttribute('normal', new this.#three.BufferAttribute(admitted.normals, 3));
      g.setAttribute('color', new this.#three.BufferAttribute(admitted.colors, 3));
      if (admitted.indices) g.setIndex(new this.#three.BufferAttribute(admitted.indices, 1));
      // Indexed normals must be calculated after the index has been installed.
      if (!admitted.normals) g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();
    } catch (error) {
      g.dispose();
      throw error;
    }
    this.#geometries.set(id, {
      resource: g,
      vertices: admitted.vertices,
      indexCount: admitted.indexCount,
      bytes: admitted.bytes
    });
    return id;
  }
  defineMaterial(id, value = {}) {
    this.#live();
    identifier(id);
    if (this.#materials.has(id)) throw new RangeError('material identity already exists');
    if (this.#materials.size >= this.#limits.maxMaterials) throw new RangeError('material budget exceeded');
    const data = materialInput(value),
      T = this.#three;
    const material = new T.MeshStandardMaterial({
      color: new T.Color(...data.color),
      roughness: data.roughness,
      metalness: data.metalness,
      opacity: data.opacity,
      transparent: data.opacity < 1,
      depthWrite: data.opacity === 1,
      emissive: new T.Color(...data.emissive),
      side: data.doubleSided ? T.DoubleSide : T.FrontSide,
      vertexColors: true
    });
    this.#materials.set(id, {resource: material});
    return id;
  }
  #objectInput(value) {
    record(value, ['id', 'geometry', 'material', 'matrix', 'visible'], 'object');
    const id = identifier(value.id),
      geometry = identifier(value.geometry),
      material = identifier(value.material);
    this.#resource(this.#geometries, geometry, 'geometry');
    this.#resource(this.#materials, material, 'material');
    return {
      id,
      geometry,
      material,
      matrix: matrix(value.matrix),
      visible: bool(value.visible ?? true, 'visibility')
    };
  }
  createObject(value) {
    this.#live();
    const next = this.#objectInput(value);
    if (this.#objects.has(next.id)) throw new RangeError('visual identity already exists');
    if (this.#objects.size >= this.#limits.maxObjects) throw new RangeError('object budget exceeded');
    const object = new this.#three.Mesh(this.#geometries.get(next.geometry).resource, this.#materials.get(next
      .material).resource);
    object.name = next.id;
    object.matrixAutoUpdate = false;
    object.matrix.fromArray(next.matrix);
    object.visible = next.visible;
    this.#scene.add(object);
    this.#objects.set(next.id, {
      geometry: next.geometry,
      material: next.material,
      resource: object
    });
    return next.id;
  }
  /** Validate all updates before touching any retained object. Inputs are copied. */
  applyPoses(updates) {
    this.#live();
    rows(updates, this.#limits.maxObjects, 'poses');
    const seen = new Set(),
      next = updates.map(value => {
        record(value, ['id', 'matrix', 'visible'], 'pose');
        const id = identifier(value.id);
        if (value.matrix === undefined) throw new TypeError('pose matrix required');
        this.#resource(this.#objects, id, 'visual object');
        if (seen.has(id)) throw new RangeError('duplicate pose identity');
        seen.add(id);
        return {
          id,
          matrix: matrix(value.matrix),
          visible: value.visible === undefined ? undefined : bool(value.visible, 'visibility')
        };
      });
    for (const value of next) {
      const item = this.#objects.get(value.id);
      item.resource.matrix.fromArray(value.matrix);
      item.resource.matrixWorldNeedsUpdate = true;
      if (value.visible !== undefined) {
        item.resource.visible = value.visible;
      }
    }
  }
  applySceneGraph(graph, time = 0) {
    this.#live();
    const sampled = new Map(sampleSceneGraph(graph, time).map(n => [n.id, n]));
    const updates = [];
    for (const id of this.#objects.keys()) {
      const n = sampled.get(id);
      if (!n) throw new RangeError(`scene graph missing visual identity: ${id}`);
      updates.push({
        id,
        matrix: n.matrix,
        visible: n.visible && n.components.mesh.enabled
      });
    }
    this.applyPoses(updates);
  }
  setVisibility(id, visible) {
    this.#live();
    bool(visible, 'visibility');
    const item = this.#resource(this.#objects, id, 'visual object');
    item.resource.visible = visible;
  }
  assignMaterial(id, material) {
    this.#live();
    const item = this.#resource(this.#objects, id, 'visual object'),
      next = this.#resource(this.#materials, material, 'material');
    item.material = material;
    item.resource.material = next.resource;
  }
  removeObject(id) {
    this.#live();
    const item = this.#resource(this.#objects, id, 'visual object');
    this.#scene.remove(item.resource);
    this.#objects.delete(id);
  }
  deleteGeometry(id) {
    this.#live();
    const item = this.#resource(this.#geometries, id, 'geometry');
    if ([...this.#objects.values()].some(v => v.geometry === id)) throw new Error('geometry still in use');
    item.resource.dispose();
    this.#geometryDisposals++;
    this.#geometries.delete(id);
  }
  deleteMaterial(id) {
    this.#live();
    const item = this.#resource(this.#materials, id, 'material');
    if ([...this.#objects.values()].some(v => v.material === id)) throw new Error('material still in use');
    item.resource.dispose();
    this.#materialDisposals++;
    this.#materials.delete(id);
  }
  setCamera(value) {
    this.#live();
    const next = cameraInput(value);
    const prepared = this.#cameraMatrices(next);
    this.#cameraInput = next;
    this.#syncCamera(prepared);
  }
  #cameraMatrices(v = this.#cameraInput) {
    const view = Array.from(viewMatrix(v.position, v.orientation));
    return {
      view,
      world: inverseSceneMatrix(view),
      projection: perspective(v.fov, this.#viewport.pixelWidth / this.#viewport.pixelHeight, v.near, v.far)
    };
  }
  #syncCamera(prepared = this.#cameraMatrices()) {
    const v = this.#cameraInput,
      c = this.#camera;
    c.fov = v.fov * 180 / Math.PI;
    c.aspect = this.#viewport.pixelWidth / this.#viewport.pixelHeight;
    c.near = v.near;
    c.far = v.far;
    c.position.fromArray(v.position);
    c.quaternion.fromArray(v.orientation);
    c.matrix.fromArray(prepared.world);
    c.matrixWorld.copy(c.matrix);
    c.matrixWorldInverse.fromArray(prepared.view);
    c.projectionMatrix.fromArray(prepared.projection);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }
  resize(width, height, dpr = 1) {
    this.#live();
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)) throw new RangeError(
      'integer CSS viewport required');
    scalar(width, 1, 8192, 'width');
    scalar(height, 1, 8192, 'height');
    scalar(dpr, .5, 3, 'DPR');
    const factor = Math.min(dpr, Math.sqrt(this.#limits.maxPixels / (width * height))),
      pixelWidth = Math.max(1, Math.floor(width * factor)),
      pixelHeight = Math.max(1, Math.floor(height * factor));
    if (this.#renderer) {
      this.#renderer.setPixelRatio(1);
      this.#renderer.setSize(pixelWidth, pixelHeight, false);
    }
    this.#viewport = {
      width,
      height,
      dpr,
      pixelWidth,
      pixelHeight
    };
    this.#syncCamera();
    return freeze({
      ...this.#viewport
    });
  }
  #buildRenderer() {
    const renderer = new this.#three.WebGLRenderer({
      canvas: this.#canvas,
      context: this.#context,
      alpha: false,
      antialias: this.#limits.antialias,
      depth: true,
      stencil: false,
      preserveDrawingBuffer: false
    });
    try {
      renderer.outputColorSpace = this.#three.SRGBColorSpace;
      renderer.toneMapping = this.#three.NoToneMapping;
      renderer.setClearColor(0xaec5da, 1);
      renderer.setPixelRatio(1);
      renderer.setSize(this.#viewport.pixelWidth, this.#viewport.pixelHeight, false);
    } catch (error) {
      renderer.dispose();
      throw error;
    }
    return renderer;
  }
  initialize(canvas, options = {}) {
    this.#live();
    record(options, ['createProbeCanvas'], 'initialization');
    if (this.#canvas) throw new Error('presentation canvas already initialized');
    if (!canvas || typeof canvas.getContext !== 'function' || typeof canvas.addEventListener !== 'function' ||
      typeof canvas.removeEventListener !== 'function') throw new TypeError(
      'canvas event/context interface required');
    if (CANVAS_OWNERS.has(canvas)) throw new Error('canvas already owned by a Three presentation');
    const factory = options.createProbeCanvas;
    if (factory !== undefined && typeof factory !== 'function')
      throw new TypeError('explicit canvas factory required');
    if (factory !== undefined) {
      const probe = probeThreeCapabilities(() => {
        const candidate = factory();
        if (candidate === canvas) throw new TypeError('probe must not use the presentation canvas');
        return candidate;
      });
      this.#webgl1 = probe.webgl1;
      this.#webgl2 = probe.webgl2;
    }
    let context;
    try {
      context = canvas.getContext('webgl2', {
        alpha: false,
        antialias: this.#limits.antialias,
        depth: true,
        stencil: false,
        preserveDrawingBuffer: false
      });
    } catch (error) {
      this.#state = 'CONTEXT_CREATION_FAILED';
      this.#reason = `WebGL2 context creation failed: ${error instanceof Error?error.message:'unknown failure'}`;
      return this.capabilities();
    }
    if (!context) {
      this.#state = this.#webgl2 === true ? 'CONTEXT_CREATION_FAILED' : 'UNAVAILABLE';
      this.#reason = this.#webgl2 === true ?
        'WebGL2 is available but context creation failed on the supplied canvas' : this.#webgl1 ?
        'WebGL1 is available; enhanced presentation requires an independent WebGL2 context' :
        'WebGL2 unavailable on the supplied canvas';
      if (this.#webgl2 === null) this.#webgl2 = false;
      return this.capabilities();
    }
    this.#webgl2 = true;
    if (context.isContextLost?.()) {
      this.#state = 'CONTEXT_LOST';
      this.#reason = 'Supplied WebGL2 context is lost';
      return this.capabilities();
    }
    this.#canvas = canvas;
    this.#context = context;
    CANVAS_OWNERS.set(canvas, this);
    canvas.addEventListener('webglcontextlost', this.#lostHandler);
    canvas.addEventListener('webglcontextrestored', this.#restoredHandler);
    try {
      this.#renderer = this.#buildRenderer();
      this.#state = 'READY';
      this.#reason = 'Independent WebGL2 presentation initialized';
    } catch (error) {
      this.#releaseCanvas();
      this.#state = 'CONTEXT_CREATION_FAILED';
      this.#reason =
        `Three renderer initialization failed: ${error instanceof Error?error.message:'unknown failure'}`;
    }
    return this.capabilities();
  }
  recover() {
    this.#live();
    if (this.#state === 'READY') return this.capabilities();
    if (!this.#canvas || this.#context.isContextLost?.()) throw new Error('restored owned context required');
    if (this.#state !== 'RECOVERY_REQUIRED' && this.#state !== 'CONTEXT_CREATION_FAILED') throw new Error(
      'context restoration has not been observed');
    this.#renderer?.dispose();
    this.#renderer = null;
    try {
      this.#renderer = this.#buildRenderer();
      this.#state = 'READY';
      this.#reason = 'Presentation resources retained; renderer recreated after context restoration';
      this.#recoveries++;
    } catch (error) {
      this.#state = 'CONTEXT_CREATION_FAILED';
      this.#reason = `Recovery failed: ${error instanceof Error?error.message:'unknown failure'}`;
    }
    return this.capabilities();
  }
  render() {
    this.#live();
    if (this.#state !== 'READY') return freeze({
      rendered: false,
      reason: this.#reason,
      frame: this.#frames
    });
    this.#renderer.render(this.#scene, this.#camera);
    this.#frames++;
    return freeze({
      rendered: true,
      reason: 'submitted',
      frame: this.#frames
    });
  }
  inspectObject(id) {
    this.#live();
    const item = this.#resource(this.#objects, id, 'visual object');
    return freeze({
      id,
      geometry: item.geometry,
      material: item.material,
      matrix: [...item.resource.matrix.elements],
      visible: item.resource.visible
    });
  }
  inspectCamera() {
    this.#live();
    return freeze({
      position: [...this.#cameraInput.position],
      orientation: [...this.#cameraInput.orientation],
      fov: this.#cameraInput.fov,
      near: this.#cameraInput.near,
      far: this.#cameraInput.far,
      projection: [...this.#camera.projectionMatrix.elements],
      view: [...this.#camera.matrixWorldInverse.elements],
      world: [...this.#camera.matrixWorld.elements]
    });
  }
  capabilities() {
    return freeze({
      contract: THREE_PRESENTATION_CONTRACT,
      revision: THREE_PRESENTATION_REVISION,
      state: this.#state,
      webgl1: this.#webgl1,
      webgl2: this.#webgl2,
      reason: this.#reason,
      contextLost: this.#state === 'CONTEXT_LOST',
      recoveryRequired: this.#state === 'RECOVERY_REQUIRED',
      disposed: this.#disposed
    });
  }
  stats() {
    const info = this.#renderer?.info;
    return freeze({
      profile: this.#profile,
      ...this.#totals(),
      objects: this.#objects.size,
      geometries: this.#geometries.size,
      materials: this.#materials.size,
      frames: this.#frames,
      recoveries: this.#recoveries,
      geometryDisposals: this.#geometryDisposals,
      materialDisposals: this.#materialDisposals,
      viewport: {
        ...this.#viewport
      },
      gpu: info ? {
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs?.length ?? 0,
        drawCalls: info.render.calls,
        triangles: info.render.triangles
      } : null,
      state: this.#state,
      disposed: this.#disposed
    });
  }
  #releaseCanvas() {
    if (this.#canvas) {
      this.#canvas.removeEventListener('webglcontextlost', this.#lostHandler);
      this.#canvas.removeEventListener('webglcontextrestored', this.#restoredHandler);
      CANVAS_OWNERS.delete(this.#canvas);
    }
    this.#canvas = null;
    this.#context = null;
  }
  dispose() {
    if (this.#disposed) return;
    this.#renderer?.dispose();
    this.#renderer = null;
    this.#releaseCanvas();
    this.#scene.clear();
    this.#objects.clear();
    for (const item of this.#geometries.values()) {
      item.resource.dispose();
      this.#geometryDisposals++;
    }
    for (const item of this.#materials.values()) {
      item.resource.dispose();
      this.#materialDisposals++;
    }
    this.#geometries.clear();
    this.#materials.clear();
    this.#disposed = true;
    this.#state = 'DISPOSED';
    this.#reason = 'Owned resources released; caller canvas retained';
  }
}
