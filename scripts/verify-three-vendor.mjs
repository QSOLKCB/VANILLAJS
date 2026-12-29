// SPDX-License-Identifier: Apache-2.0
// Explicit optional-engine exception. Neither generic analyzer limits nor
// native module imports are widened by this exact upstream source inventory.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, readdir, lstat} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkJavaScript} from './js-syntax.mjs';
import {assertQualifiedBun} from './js-runtime.mjs';

export const THREE_VENDOR = Object.freeze({
  schema: 'qsol.vanillajs.three-vendor.v1',
  repository: 'https://github.com/mrdoob/three.js',
  release: 'r182',
  version: '0.182.0',
  tagObject: '6baa3d075596157987526c0f7c9a28a0fbe230a0',
  commit: 'a58e9ecf225b50e4a28a934442e854878bc2a959',
  tree: 'fb20d31059b519ec4991d4503b29ca2d8eafbacb',
  gitObjectFormat: 'sha1',
  upstreamTagSignature: 'UNSIGNED',
  license: 'MIT',
  integrationLicense: 'Apache-2.0',
  qualification: 'EXACT_UPSTREAM_SOURCE; browser qualification recorded separately',
  files: [{
    path: 'LICENSE',
    bytes: 1081,
    sha256: 'bfe119ea4fd413f5f7ca3fcd63adb0c4a073ed39daa2fe7d3e6b769e21272601',
    gitBlob: 'cf781430404b0ae0ba7d8dea3457a3515dd7c9b9'
  }, {
    path: 'build/three.module.js',
    bytes: 631039,
    sha256: 'd835eab0b3bca3fdfd51e2ce7d06911f4a089b08db73cc3cd70fe5e3005a623f',
    gitBlob: '08dd84044224ad57e10b3edbe7dcaf3a99c89341'
  }, {
    path: 'build/three.core.js',
    bytes: 1408569,
    sha256: '283be43b2229e15f46dac84cd19354ede5f06cac7ffb185e765cfcfb2c1eec90',
    gitBlob: '7116812350e046ca1bdbcd4cfc1db831446980ca'
  }, ],
});
for (const file of THREE_VENDOR.files) Object.freeze(file);
Object.freeze(THREE_VENDOR.files);
const digest = (kind, bytes) => createHash(kind).update(bytes).digest('hex');
const moduleEdges = Object.freeze({
  'build/three.module.js': ['./three.core.js'],
  'build/three.core.js': []
});

/** CPU-only source verification. Parsing never executes vendor code. */
export function verifyThreeSources({
  manifest,
  files
}) {
  assertQualifiedBun();
  assert.deepEqual(manifest, THREE_VENDOR, 'unadmitted vendor identity or inventory');
  assert.deepEqual(Object.keys(files).sort(), THREE_VENDOR.files.map(row => row.path).sort(),
    'vendor source inventory');
  const observed = [];
  for (const row of THREE_VENDOR.files) {
    const bytes = files[row.path];
    assert.ok(Buffer.isBuffer(bytes), 'owned vendor bytes required');
    assert.equal(bytes.length, row.bytes, 'vendor byte length: ' + row.path);
    assert.equal(digest('sha256', bytes), row.sha256, 'upstream vendor SHA-256: ' + row.path);
    assert.equal(digest('sha1', Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes])), row.gitBlob,
      'upstream Git blob: ' + row.path);
    let imports = [];
    if (row.path.endsWith('.js')) {
      checkJavaScript(bytes.toString('utf8'), row.path);
      const parsed = new Bun.Transpiler({
        loader: 'js',
        target: 'browser',
        macro: false
      }).scanImports(bytes.toString('utf8'));
      assert.ok(parsed.every(edge => edge.kind === 'import-statement'), 'dynamic vendor import prohibited');
      imports = [...new Set(parsed.map(edge => edge.path))].sort();
      assert.deepEqual(imports, moduleEdges[row.path], 'vendor module closure');
      assert.match(bytes.toString('utf8', 0, 150), /SPDX-License-Identifier: MIT/, 'upstream license header');
    }
    observed.push({
      ...row,
      imports
    });
  }
  return {
    status: 'EXECUTED_STATIC_VERIFICATION',
    browserExecuted: false,
    files: observed,
    bytes: observed.reduce((n, row) => n + row.bytes, 0)
  };
}

export async function verifyThreeVendor(root) {
  const vendor = join(root, 'vendor/three'),
    paths = [];
  assert.ok((await lstat(join(root, 'vendor'))).isDirectory(), 'regular vendor parent required');
  async function walk(folder, prefix = '') {
    const entries = await readdir(folder, {
      withFileTypes: true
    });
    assert.ok(entries.length <= 8, 'vendor directory budget');
    for (const entry of entries) {
      assert.ok(!entry.isSymbolicLink(), 'vendor symlink prohibited');
      const name = prefix + entry.name;
      if (entry.isDirectory()) {
        assert.equal(name, 'build', 'unlisted vendor directory');
        await walk(join(folder, entry.name), name + '/');
      } else {
        assert.ok(entry.isFile(), 'nonregular vendor source');
        paths.push(name);
      }
    }
  }
  assert.ok((await lstat(vendor)).isDirectory(), 'regular vendor directory required');
  await walk(vendor);
  assert.deepEqual(paths.sort(), ['PROVENANCE.json', ...THREE_VENDOR.files.map(row => row.path)].sort(),
    'unlisted/missing vendor files');
  const provenance = join(vendor, 'PROVENANCE.json');
  assert.ok((await lstat(provenance)).size <= 8192, 'vendor manifest budget');
  const files = {};
  for (const row of THREE_VENDOR.files) {
    const path = join(vendor, row.path);
    assert.equal((await lstat(path)).size, row.bytes, 'vendor file budget');
    files[row.path] = await readFile(path);
  }
  return verifyThreeSources({
    manifest: JSON.parse(await readFile(provenance, 'utf8')),
    files
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) throw Error('usage: bun scripts/verify-three-vendor.mjs');
  console.log(JSON.stringify(await verifyThreeVendor(resolve(import.meta.dirname, '..')), null, 2));
}
