// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, cpSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import * as THREE from '../vendor/three/build/three.module.js';
import {ThreePresentation, loadThreePresentation, probeThreeCapabilities, THREE_PRESENTATION_PROFILES} from '../modules/interop/three/index.js';
import {perspective, viewMatrix} from '../modules/math/index.js';
import {createSceneGraph, sceneNode, sampleSceneGraph} from '../modules/scene-graph/index.js';
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const TRI = {
  positions: [0, 0, 0, 1, 0, 0, 0, 1, 0]
};

function adapter(options = {}) {
  return new ThreePresentation({
    three: THREE,
    ...options
  });
}

function scene(a = adapter()) {
  a.defineGeometry('triangle', TRI);
  a.defineMaterial('steel', {
    color: [.2, .4, .6],
    metalness: .5
  });
  a.createObject({
    id: 'robot',
    geometry: 'triangle',
    material: 'steel'
  });
  return a;
}

function near(actual, expected, tolerance = 1e-6) {
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++) assert.ok(Math.abs(actual[i] - expected[i]) <= tolerance,
    `component ${i}: ${actual[i]} vs ${expected[i]}`);
}

function surface({
  available = true,
  throws = false
} = {}) {
  const listeners = new Map();
  const gl = {
    lost: false,
    isContextLost() {
      return this.lost;
    },
    getExtension() {
      return {
        loseContext() {}
      };
    }
  };
  return {
    gl,
    listeners,
    requests: [],
    width: 1,
    height: 1,
    getContext(type) {
      this.requests.push(type);
      if (throws) throw Error('denied');
      return available ? gl : null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type) {
      if (type === 'webglcontextlost') gl.lost = true;
      if (type === 'webglcontextrestored') gl.lost = false;
      let prevented = false;
      for (const fn of listeners.get(type) ?? []) fn({
        preventDefault() {
          prevented = true;
        }
      });
      return prevented;
    }
  };
}

function rendererFixture({
  failConstruct = false,
  failSize = false,
  failRender = false
} = {}) {
  const renderers = [];
  class Renderer {
    constructor(options) {
      if (failConstruct) throw Error('renderer construction refused');
      this.options = options;
      this.calls = 0;
      this.disposals = 0;
      this.info = {
        memory: {
          geometries: 0,
          textures: 0
        },
        programs: [],
        render: {
          calls: 0,
          triangles: 0
        }
      };
      renderers.push(this);
    }
    setClearColor() {}
    setPixelRatio(v) {
      assert.equal(v, 1);
    }
    setSize(w, h, style) {
      if (failSize) throw Error('resize refused');
      this.size = [w, h, style];
    }
    render(s, c) {
      if (failRender) throw Error('submission refused');
      this.calls++;
      this.scene = s;
      this.camera = c;
      s.updateMatrixWorld();
      this.info.render.calls = s.children.filter(n => n.isMesh && n.visible).length;
    }
    dispose() {
      this.disposals++;
    }
  }
  return {
    three: {
      ...THREE,
      WebGLRenderer: Renderer
    },
    renderers
  };
}

test('INTEROP imports without a vendor tree and loads Three only on explicit request', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vanillajs-interop-import-'));
  try {
    mkdirSync(join(dir, 'modules/interop/three'), {
      recursive: true
    });
    for (const path of ['modules/interop/three/index.js', 'modules/math/index.js',
        'modules/scene-graph/index.js'
      ]) {
      mkdirSync(join(dir, path, '..'), {
        recursive: true
      });
      cpSync(new URL(`../${path}`, import.meta.url), join(dir, path));
    }
    const script =
      `const m=await import(${JSON.stringify(join(dir,'modules/interop/three/index.js'))});if(typeof m.ThreePresentation!=='function')throw Error('missing');let rejected=false;try{await m.loadThreePresentation()}catch{rejected=true}if(!rejected)throw Error('vendor unexpectedly present');`;
    const result = spawnSync(process.execPath, ['--eval', script], {
      encoding: 'utf8',
      timeout: 15000
    });
    assert.equal(result.status, 0, result.stderr);
  } finally {
    rmSync(dir, {
      recursive: true,
      force: true
    });
  }
});
test('INTEROP explicit local factory loads the exact pinned Three namespace', async () => {
  const a = await loadThreePresentation({
    profile: 'reduced'
  });
  assert.equal(a.capabilities().revision, '182');
  assert.equal(a.capabilities().state, 'CPU_ONLY');
  a.dispose();
});
test('INTEROP rejects wrong namespace, unknown options, getters and inherited settings', () => {
  assert.throws(() => adapter({
    three: {
      ...THREE,
      REVISION: '181'
    }
  }));
  assert.throws(() => adapter({
    profile: 'unbounded'
  }));
  assert.throws(() => new ThreePresentation({
    three: THREE,
    clock: () => 0
  }));
  assert.throws(() => new ThreePresentation({
    get three() {
      throw Error('getter executed');
    }
  }), /accessor/);
  assert.throws(() => new ThreePresentation(Object.create({
    three: THREE
  })));
});
test('INTEROP original triangle owns copied attributes and releases explicit resources', () => {
  const a = adapter(),
    positions = [...TRI.positions];
  a.defineGeometry('triangle', {
    positions
  });
  positions.fill(NaN);
  a.defineMaterial('steel');
  a.createObject({
    id: 'robot',
    geometry: 'triangle',
    material: 'steel'
  });
  assert.equal(a.stats().vertices, 3);
  assert.equal(a.stats().bytes, 108);
  assert.throws(() => a.deleteGeometry('triangle'), /in use/);
  assert.throws(() => a.deleteMaterial('steel'), /in use/);
  a.removeObject('robot');
  a.deleteGeometry('triangle');
  a.deleteMaterial('steel');
  assert.equal(a.stats().geometryDisposals, 1);
  assert.equal(a.stats().materialDisposals, 1);
  a.dispose();
});
test('INTEROP shared geometry and materials stay owned until every reference is removed', () => {
  const a = scene();
  a.createObject({
    id: 'robot-two',
    geometry: 'triangle',
    material: 'steel'
  });
  a.removeObject('robot');
  assert.throws(() => a.deleteGeometry('triangle'));
  a.defineMaterial('paint', {
    color: [1, .2, 0]
  });
  a.assignMaterial('robot-two', 'paint');
  a.deleteMaterial('steel');
  assert.equal(a.inspectObject('robot-two').material, 'paint');
  assert.equal(a.stats().geometries, 1);
  a.removeObject('robot-two');
  a.deleteGeometry('triangle');
  a.deleteMaterial('paint');
  a.dispose();
});
test('INTEROP owned IDs reject duplicates, missing references and external Three handles atomically', () => {
  const a = scene(),
    before = a.stats();
  for (const v of [{
      id: 'robot',
      geometry: 'triangle',
      material: 'steel'
    }, {
      id: 'x',
      geometry: 'missing',
      material: 'steel'
    }, {
      id: 'x',
      geometry: 'triangle',
      material: new THREE.MeshStandardMaterial()
    }, {
      id: '../x',
      geometry: 'triangle',
      material: 'steel'
    }]) assert.throws(() => a.createObject(v));
  assert.deepEqual(a.stats(), before);
  assert.throws(() => a.defineGeometry('triangle', TRI));
  assert.throws(() => a.defineMaterial('steel'));
  assert.throws(() => a.removeObject('missing'));
  a.dispose();
});
test('INTEROP geometry admission rejects nonfinite, sparse, accessor, extended and degenerate data', () => {
  const a = adapter(),
    sparse = Array(9),
    extra = [...TRI.positions];
  extra.secret = 1;
  const getter = [...TRI.positions];
  Object.defineProperty(getter, '0', {
    get() {
      throw Error('unsafe getter');
    }
  });
  for (const positions of [
      [NaN, 0, 0, 1, 0, 0, 0, 1, 0],
      [Infinity, 0, 0, 1, 0, 0, 0, 1, 0],
      [0, 0, 0, 1, 0, 0, 2, 0, 0], sparse, extra, getter, [],
      [0, 0, 0]
    ]) assert.throws(() => a.defineGeometry('bad', {
    positions
  }));
  assert.equal(a.stats().geometries, 0);
  a.dispose();
});
test('INTEROP geometry validates indices after float32 admission and bounded normal/color lengths', () => {
  const a = adapter();
  for (const patch of [{
      indices: [0, 1, 3]
    }, {
      indices: [0, .5, 2]
    }, {
      indices: [0, 1, 2, 0]
    }, {
      normals: [0, 0, 0, 0, 0, 1, 0, 0, 1]
    }, {
      normals: [0, 0, 1]
    }, {
      colors: Array(9).fill(2)
    }, {
      colors: [1, 0, 0]
    }, {
      url: 'https://example.invalid/model'
    }]) assert.throws(() => a.defineGeometry('bad', {
    ...TRI,
    ...patch
  }));
  assert.throws(() => a.defineGeometry('rounded', {
    positions: [9999, 9999, 0, 9999.00001, 9999, 0, 9999, 9999.00001, 0]
  }), /degenerate/);
  a.defineGeometry('quad', {
    positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
    indices: new Uint16Array([0, 1, 2, 0, 2, 3])
  });
  assert.equal(a.stats().vertices, 4);
  assert.equal(a.stats().indices, 6);
  a.dispose();
});
test('INTEROP material admission rejects executable/remote fields and unbounded appearance', () => {
  const a = adapter();
  for (const value of [{
      roughness: 0
    }, {
      metalness: 2
    }, {
      opacity: -1
    }, {
      emissive: [0, Infinity, 0]
    }, {
      color: [1, 2, 3]
    }, {
      doubleSided: 1
    }, {
      map: 'https://example.invalid/a.png'
    }, {
      onBeforeCompile() {}
    }]) assert.throws(() => a.defineMaterial('bad', value));
  assert.equal(a.stats().materials, 0);
  a.defineMaterial('glass', {
    opacity: .3,
    color: [.3, .5, .8]
  });
  a.dispose();
});
test('INTEROP resource quotas reject before construction and preserve accepted state', () => {
  const a = adapter({
    profile: 'reduced'
  });
  for (let i = 0; i < 128; i++) a.defineMaterial(`m-${i}`);
  assert.throws(() => a.defineMaterial('overflow'), /budget/);
  a.defineGeometry('triangle', TRI);
  for (let i = 0; i < 128; i++) a.createObject({
    id: `o-${i}`,
    geometry: 'triangle',
    material: 'm-0'
  });
  assert.throws(() => a.createObject({
    id: 'overflow',
    geometry: 'triangle',
    material: 'm-0'
  }), /budget/);
  assert.equal(a.stats().objects, 128);
  const large = new Float32Array(120003 * 3);
  assert.throws(() => a.defineGeometry('large', {
    positions: large
  }));
  a.dispose();
});
test('INTEROP aggregate geometry budgets count retained normal attributes and all indices', () => {
  const a = adapter({
      profile: 'reduced'
    }),
    positions = [];
  for (let i = 0; i < 60000; i += 3) positions.push(0, 0, 0, 1, 0, 0, 0, 1, 0);
  a.defineGeometry('first', {
    positions
  });
  a.defineGeometry('second', {
    positions
  });
  assert.throws(() => a.defineGeometry('overflow', TRI), /vertices resource budget/);
  assert.equal(a.stats().vertices, 120000);
  a.dispose();
});
test('INTEROP pose batches reject atomically when any later identity or matrix is invalid', () => {
  const a = scene();
  a.createObject({
    id: 'door',
    geometry: 'triangle',
    material: 'steel'
  });
  const before = a.inspectObject('robot'),
    m = [...I];
  m[12] = 5;
  for (const second of [{
      id: 'missing',
      matrix: I
    }, {
      id: 'door',
      matrix: I.map((v, i) => i === 0 ? NaN : v)
    }, {
      id: 'robot',
      matrix: I
    }, {
      id: 'door'
    }, {
      id: 'door',
      matrix: I,
      visible: 1
    }]) {
    assert.throws(() => a.applyPoses([{
      id: 'robot',
      matrix: m
    }, second]));
    assert.deepEqual(a.inspectObject('robot'), before);
  }
  a.applyPoses([{
    id: 'robot',
    matrix: m,
    visible: false
  }]);
  m[12] = 999;
  assert.equal(a.inspectObject('robot').matrix[12], 5);
  assert.equal(a.inspectObject('robot').visible, false);
  a.dispose();
});
test('INTEROP pose rejects singular/perspective transforms and preserves a full affine shear', () => {
  const a = scene();
  const shear = [1, 0, 0, 0, .75, 1, 0, 0, 0, 0, 1, 0, 2, 3, -4, 1];
  a.applyPoses([{
    id: 'robot',
    matrix: shear
  }]);
  assert.deepEqual(a.inspectObject('robot').matrix, shear);
  for (const m of [I.map((v, i) => i === 0 ? 0 : v), I.map((v, i) => i === 3 ? .1 : v), I.map((v, i) => i ===
      15 ? 0 : v)]) assert.throws(() => a.applyPoses([{
    id: 'robot',
    matrix: m
  }]));
  assert.deepEqual(a.inspectObject('robot').matrix, shear);
  a.dispose();
});
test('INTEROP native hierarchy samples preserve world shear, expanded identities and inherited visibility', () => {
  const a = scene();
  const graph = createSceneGraph();
  graph.nodes = [sceneNode('root', {
    scale: [2, 1, 1],
    visible: false,
    mesh: false
  }), sceneNode('robot', {
    parent: 'root',
    rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2]
  })];
  a.applySceneGraph(graph, 0);
  const sampled = sampleSceneGraph(graph, 0).find(n => n.id === 'robot');
  assert.deepEqual(a.inspectObject('robot').matrix, sampled.matrix);
  near(sampled.matrix, [0, 1, 0, 0, -2, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  assert.equal(a.inspectObject('robot').visible, false);
  const before = a.inspectObject('robot');
  graph.nodes = [];
  assert.throws(() => a.applySceneGraph(graph, 0), /missing visual identity/);
  assert.deepEqual(a.inspectObject('robot'), before);
  a.dispose();
});
test('INTEROP camera consumes native projection/view matrices with explicit radians and xyzw', () => {
  const a = adapter(),
    p = [3, 2, 7],
    q = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
  a.resize(800, 400, 1);
  a.setCamera({
    position: p,
    orientation: q,
    fov: Math.PI / 2,
    near: .25,
    far: 100
  });
  const c = a.inspectCamera();
  assert.deepEqual(c.projection, [...perspective(Math.PI / 2, 2, .25, 100)]);
  assert.deepEqual(c.view, [...viewMatrix(p, q)]);
  near(c.world, [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 3, 2, 7, 1]);
  near(c.view, [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 7, -2, -3, 1]);
  near(c.projection, [.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, -100.25 / 99.75, -1, 0, 0, -50 / 99.75, 0]);
  p[0] = 999;
  assert.equal(a.inspectCamera().position[0], 3);
  a.dispose();
});
test('INTEROP camera and viewport rejection preserve their last admitted values', () => {
  const a = adapter(),
    before = a.inspectCamera();
  for (const patch of [{
      orientation: [0, 0, 0, 2]
    }, {
      orientation: [0, 0, 0, 0]
    }, {
      position: [Infinity, 0, 0]
    }, {
      near: 5,
      far: 1
    }, {
      fov: 0
    }, {
      clock: 1
    }]) assert.throws(() => a.setCamera({
    position: [0, 0, 5],
    orientation: [0, 0, 0, 1],
    ...patch
  }));
  assert.deepEqual(a.inspectCamera(), before);
  for (const args of [
      [0, 1, 1],
      [1, .5, 1],
      [8193, 1, 1],
      [1, 1, NaN],
      [1, 1, 4]
    ]) assert.throws(() => a.resize(...args));
  assert.equal(a.stats().viewport.width, 1);
  a.dispose();
});
test('INTEROP DPR and viewport obey declared pixel budgets without touching caller CSS', () => {
  const f = rendererFixture(),
    a = scene(adapter({
      three: f.three,
      profile: 'reduced'
    })),
    canvas = surface();
  canvas.style = {
    width: '100%'
  };
  a.initialize(canvas);
  const v = a.resize(3840, 2160, 3);
  assert.ok(v.pixelWidth * v.pixelHeight <= THREE_PRESENTATION_PROFILES.reduced.maxPixels);
  assert.deepEqual(f.renderers[0].size, [v.pixelWidth, v.pixelHeight, false]);
  assert.deepEqual(canvas.style, {
    width: '100%'
  });
  near(a.inspectCamera().projection, [...perspective(1, v.pixelWidth / v.pixelHeight, .1, 1200)]);
  a.dispose();
});
test('INTEROP capability probes separate WebGL1, WebGL2, absence and creation errors', () => {
  let n = 0,
    released = 0;
  const result = probeThreeCapabilities(() => ({
    getContext(type) {
      n++;
      return type === 'webgl' ? {
        getExtension() {
          return {
            loseContext() {
              released++;
            }
          };
        }
      } : null;
    }
  }));
  assert.deepEqual(result, {
    webgl1: true,
    webgl2: false,
    errors: []
  });
  assert.equal(n, 2);
  assert.equal(released, 1);
  const failed = probeThreeCapabilities(() => surface({
    throws: true
  }));
  assert.equal(failed.webgl1, null);
  assert.equal(failed.webgl2, null);
  assert.equal(failed.errors.length, 2);
  assert.throws(() => probeThreeCapabilities(null));
});
test('INTEROP probes refuse sharing a canvas or consuming the presentation canvas', () => {
  const same = surface(),
    result = probeThreeCapabilities(() => same);
  assert.equal(result.webgl2, true);
  assert.equal(result.webgl1, null);
  assert.equal(same.requests.length, 1);
  const f = rendererFixture(),
    a = adapter({
      three: f.three
    }),
    target = surface();
  a.initialize(target, {
    createProbeCanvas: () => target
  });
  assert.deepEqual(target.requests, ['webgl2']);
  a.dispose();
});
test('INTEROP unsupported WebGL2 preserves CPU scene and reports native fallback reason', () => {
  const a = scene(),
    canvas = surface({
      available: false
    });
  const result = a.initialize(canvas, {
    createProbeCanvas: () => ({
      getContext: type => type === 'webgl' ? {} : null
    })
  });
  assert.equal(result.state, 'UNAVAILABLE');
  assert.equal(result.webgl1, true);
  assert.match(result.reason, /WebGL1/);
  assert.equal(a.render().rendered, false);
  assert.equal(a.stats().objects, 1);
  a.dispose();
});
test('INTEROP context creation and renderer initialization failures release canvas ownership', () => {
  const a = adapter();
  assert.equal(a.initialize(surface({
    throws: true
  })).state, 'CONTEXT_CREATION_FAILED');
  a.dispose();
  const bad = rendererFixture({
      failConstruct: true
    }),
    canvas = surface(),
    b = adapter({
      three: bad.three
    });
  assert.equal(b.initialize(canvas).state, 'CONTEXT_CREATION_FAILED');
  assert.equal([...canvas.listeners.values()].reduce((n, s) => n + s.size, 0), 0);
  const good = rendererFixture(),
    c = adapter({
      three: good.three
    });
  assert.equal(c.initialize(canvas).state, 'READY');
  b.dispose();
  c.dispose();
});
test('INTEROP active canvas cannot be shared between adapters', () => {
  const f = rendererFixture(),
    a = adapter({
      three: f.three
    }),
    b = adapter({
      three: f.three
    }),
    canvas = surface();
  a.initialize(canvas);
  assert.throws(() => b.initialize(canvas), /already owned/);
  assert.throws(() => a.initialize(surface()), /already initialized/);
  a.dispose();
  assert.equal(b.initialize(canvas).state, 'READY');
  b.dispose();
});
test('INTEROP context loss and explicit restoration retain state and dispose the previous renderer', () => {
  const f = rendererFixture(),
    a = scene(adapter({
      three: f.three
    })),
    canvas = surface();
  a.initialize(canvas);
  a.resize(320, 200, 2);
  a.render();
  const before = a.inspectObject('robot');
  assert.equal(canvas.emit('webglcontextlost'), true);
  assert.equal(a.capabilities().state, 'CONTEXT_LOST');
  assert.equal(a.render().rendered, false);
  assert.throws(() => a.recover(), /restored/);
  canvas.emit('webglcontextrestored');
  assert.equal(a.capabilities().state, 'RECOVERY_REQUIRED');
  assert.equal(a.render().rendered, false);
  assert.equal(a.recover().state, 'READY');
  assert.equal(f.renderers[0].disposals, 1);
  assert.equal(a.stats().recoveries, 1);
  assert.deepEqual(a.inspectObject('robot'), before);
  assert.equal(a.render().rendered, true);
  assert.equal(a.stats().frames, 2);
  a.dispose();
  assert.equal(f.renderers[1].disposals, 1);
  assert.equal([...canvas.listeners.values()].reduce((n, s) => n + s.size, 0), 0);
});
test('INTEROP matrixAutoUpdate stays disabled through actual Three scene world updates', () => {
  const f = rendererFixture(),
    a = scene(adapter({
      three: f.three
    })),
    canvas = surface();
  a.initialize(canvas);
  const shear = [...I];
  shear[4] = .75;
  shear[12] = 9;
  a.applyPoses([{
    id: 'robot',
    matrix: shear
  }]);
  a.render();
  const mesh = f.renderers[0].scene.getObjectByName('robot');
  assert.equal(mesh.matrixAutoUpdate, false);
  assert.deepEqual(mesh.matrixWorld.elements, shear);
  assert.deepEqual(f.renderers[0].camera.matrixWorldInverse.elements, a.inspectCamera().view);
  a.dispose();
});
test('INTEROP failed render submission is surfaced and is not counted as a rendered frame', () => {
  const f = rendererFixture({
      failRender: true
    }),
    a = scene(adapter({
      three: f.three
    }));
  a.initialize(surface());
  assert.throws(() => a.render(), /submission refused/);
  assert.equal(a.stats().frames, 0);
  a.dispose();
});
test('INTEROP disposal is idempotent, snapshots are inert and methods reject use after disposal', () => {
  const a = scene(),
    snapshot = a.inspectObject('robot');
  assert.ok(Object.isFrozen(snapshot.matrix));
  assert.throws(() => {
    snapshot.matrix[12] = 12;
  });
  a.dispose();
  a.dispose();
  assert.equal(a.stats().geometryDisposals, 1);
  assert.equal(a.stats().materialDisposals, 1);
  assert.equal(a.stats().vertices, 0);
  assert.equal(a.capabilities().state, 'DISPOSED');
  for (const call of [() => a.render(), () => a.defineMaterial('x'), () => a.resize(1, 1), () => a
      .setVisibility('robot', true), () => a.inspectObject('robot'), () => a.recover()
    ]) assert.throws(call, /disposed/);
});
test('INTEROP presentation cadence and profiles cannot mutate caller authoritative replay', () => {
  function run(profile, cadence) {
    const f = rendererFixture(),
      a = scene(adapter({
        three: f.three,
        profile
      })),
      state = {
        tick: 0,
        position: [0, 0, 0],
        velocity: [.125, 0, -.25]
      },
      trace = [];
    a.initialize(surface());
    for (let tick = 1; tick <= 120; tick++) {
      state.tick = tick;
      for (let k = 0; k < 3; k++) state.position[k] += state.velocity[k];
      const frozen = Object.freeze({
        tick: state.tick,
        position: Object.freeze([...state.position])
      });
      for (let frame = 0; frame < cadence; frame++) {
        const m = [...I];
        m.splice(12, 3, ...frozen.position);
        a.applyPoses([{
          id: 'robot',
          matrix: m
        }]);
        a.render();
      }
      trace.push(JSON.stringify(state));
    }
    a.dispose();
    return trace;
  }
  const one = run('reduced', 1);
  assert.deepEqual(run('balanced', 0), one);
  assert.deepEqual(run('balanced', 3), one);
});
test('INTEROP executes 1000 actual Three CPU scene/geometry/material lifecycle cycles with no GPU claim', () => {
  let scenes = 0,
    geometries = 0,
    materials = 0,
    geometryDisposals = 0,
    materialDisposals = 0;
  class Scene extends THREE.Scene {
    constructor() {
      super();
      scenes++;
    }
  }
  class Geometry extends THREE.BufferGeometry {
    constructor() {
      super();
      geometries++;
      this.addEventListener('dispose', () => geometryDisposals++);
    }
  }
  class Material extends THREE.MeshStandardMaterial {
    constructor(value) {
      super(value);
      materials++;
      this.addEventListener('dispose', () => materialDisposals++);
    }
  }
  const three = {
    ...THREE,
    Scene,
    BufferGeometry: Geometry,
    MeshStandardMaterial: Material
  };
  for (let i = 0; i < 1000; i++) {
    const a = scene(adapter({
      three,
      profile: i % 2 ? 'balanced' : 'reduced'
    }));
    const pose = [...I];
    pose[12] = (i % 100) / 10;
    a.applyPoses([{
      id: 'robot',
      matrix: pose
    }]);
    a.setCamera({
      position: [0, 2, 6],
      orientation: [0, 0, 0, 1]
    });
    a.resize(640, 360, 1);
    assert.equal(a.stats().objects, 1);
    assert.equal(a.render().rendered, false);
    a.dispose();
    a.dispose();
    assert.equal(a.stats().geometries, 0);
  }
  assert.deepEqual({
    scenes,
    geometries,
    materials,
    geometryDisposals,
    materialDisposals
  }, {
    scenes: 1000,
    geometries: 1000,
    materials: 1000,
    geometryDisposals: 1000,
    materialDisposals: 1000
  });
  console.log('INTEROP lifecycle observation ' + JSON.stringify({
    domain: 'Bun CPU with real Three r182 classes; no renderer/GPU',
    cycles: 1000,
    scenes,
    geometries,
    materials,
    geometryDisposals,
    materialDisposals,
    gpuCycles: 0
  }));
});

test('INTEROP camera accepts its full native-renderer domain without scene-authoring bounds leaking in', () => {
  const a = adapter();
  a.setCamera({
    position: [10000, -10000, 9000],
    orientation: [0, 0, 0, 1],
    near: 100,
    far: 10000
  });
  assert.deepEqual(a.inspectCamera().world, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10000, -10000, 9000, 1]);
  const before = a.inspectCamera();
  assert.throws(() => a.setCamera({
    position: [10000.1, 0, 0],
    orientation: [0, 0, 0, 1]
  }));
  assert.deepEqual(a.inspectCamera(), before);
  a.dispose();
});
test('INTEROP failed actual geometry setup disposes staged allocation and does not register it', () => {
  let disposed = 0;
  class Geometry extends THREE.BufferGeometry {
    computeBoundingSphere() {
      throw Error('staged geometry failure');
    }
    dispose() {
      disposed++;
      super.dispose();
    }
  }
  const a = adapter({
    three: {
      ...THREE,
      BufferGeometry: Geometry
    }
  });
  assert.throws(() => a.defineGeometry('triangle', TRI), /staged geometry failure/);
  assert.equal(disposed, 1);
  assert.equal(a.stats().geometries, 0);
  assert.equal(a.stats().bytes, 0);
  a.dispose();
});
test('INTEROP partial renderer initialization disposal preserves CPU resources and permits retry', () => {
  const bad = rendererFixture({
      failSize: true
    }),
    a = scene(adapter({
      three: bad.three
    })),
    canvas = surface();
  const before = a.inspectObject('robot');
  assert.equal(a.initialize(canvas).state, 'CONTEXT_CREATION_FAILED');
  assert.equal(bad.renderers[0].disposals, 1);
  assert.deepEqual(a.inspectObject('robot'), before);
  assert.equal([...canvas.listeners.values()].reduce((n, s) => n + s.size, 0), 0);
  a.dispose();
});
test('INTEROP indexed real Three normals and copied color/position data are retained correctly', () => {
  const f = rendererFixture(),
    a = adapter({
      three: f.three
    }),
    positions = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
    colors = Array(12).fill(.5);
  a.defineGeometry('quad', {
    positions,
    colors,
    indices: [0, 1, 2, 0, 2, 3]
  });
  a.defineMaterial('paint');
  a.createObject({
    id: 'quad',
    geometry: 'quad',
    material: 'paint'
  });
  positions.fill(NaN);
  colors.fill(NaN);
  a.initialize(surface());
  a.render();
  const g = f.renderers[0].scene.getObjectByName('quad').geometry;
  assert.deepEqual([...g.attributes.normal.array], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  assert.deepEqual([...g.attributes.color.array], Array(12).fill(.5));
  assert.ok([...g.attributes.position.array].every(Number.isFinite));
  a.dispose();
});
test('INTEROP failed context recovery retains owned state and reports failure until a successful retry', () => {
  const f = rendererFixture();
  let constructions = 0;
  class Renderer extends f.three.WebGLRenderer {
    constructor(options) {
      if (++constructions === 2) throw Error('restore allocation failure');
      super(options);
    }
  }
  const a = scene(adapter({
      three: {
        ...f.three,
        WebGLRenderer: Renderer
      }
    })),
    canvas = surface();
  a.initialize(canvas);
  const before = a.inspectObject('robot');
  canvas.emit('webglcontextlost');
  canvas.emit('webglcontextrestored');
  assert.equal(a.recover().state, 'CONTEXT_CREATION_FAILED');
  assert.equal(a.render().rendered, false);
  assert.deepEqual(a.inspectObject('robot'), before);
  assert.equal(a.stats().recoveries, 0);
  assert.equal(a.recover().state, 'READY');
  assert.equal(a.stats().recoveries, 1);
  a.dispose();
});
test('INTEROP known WebGL2 support distinguishes a failed target canvas from unavailable graphics', () => {
  const a = adapter();
  const result = a.initialize(surface({
    available: false
  }), {
    createProbeCanvas: () => surface()
  });
  assert.equal(result.webgl2, true);
  assert.equal(result.state, 'CONTEXT_CREATION_FAILED');
  a.dispose();
  const b = adapter(),
    absent = b.initialize(surface({
      available: false
    }), {
      createProbeCanvas: () => surface({
        available: false
      })
    });
  assert.equal(absent.webgl1, false);
  assert.equal(absent.webgl2, false);
  assert.equal(absent.state, 'UNAVAILABLE');
  b.dispose();
});

test('INTEROP uncolored geometry has explicit white vertex colors rather than implicit black WebGL attributes',
() => {
    const f = rendererFixture(),
      a = scene(adapter({
        three: f.three
      }));
    a.initialize(surface());
    a.render();
    const mesh = f.renderers[0].scene.getObjectByName('robot');
    assert.equal(mesh.material.vertexColors, true);
    assert.deepEqual([...mesh.geometry.attributes.color.array], Array(9).fill(1));
    assert.equal(a.stats().bytes, 108);
    a.dispose();
  });

test('INTEROP fractional backing dimensions preserve native camera aspect', () => {
  const a = adapter();
  const v = a.resize(3, 2, .5);
  assert.deepEqual([v.pixelWidth, v.pixelHeight], [1, 1]);
  near(a.inspectCamera().projection, [...perspective(1, 1, .1, 1200)]);
  a.dispose();
});
test('INTEROP rejects shared geometry storage before ownership admission', () => {
  const a = adapter();
  const shared = new Float32Array(new SharedArrayBuffer(36));
  assert.throws(() => a.defineGeometry('shared', {
    positions: shared
  }), /shared buffers/);
  assert.equal(a.stats().geometries, 0);
  a.dispose();
});

test('INTEROP rejects shadowed typed array properties, coercion hooks and null overrides without invoking code',()=>{
  const a=adapter();
  let calls=0;
  const hook=()=>{calls++;return 'reduced';};
  assert.throws(()=>adapter({profile:{toString:hook}}));
  for(const key of ['length','buffer']){
    const positions=Float32Array.from(TRI.positions);
    Object.defineProperty(positions,key,{get:hook});
    assert.throws(()=>a.defineGeometry('bad',{positions}));
  }
  assert.throws(()=>a.defineMaterial('bad',{opacity:null}));
  assert.equal(calls,0);
  a.dispose();
});
