// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile, mkdtemp, mkdir, writeFile, symlink, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {THREE_VENDOR, verifyThreeSources, verifyThreeVendor} from '../scripts/verify-three-vendor.mjs';
const root = new URL('../', import.meta.url);
const files = Object.fromEntries(await Promise.all(THREE_VENDOR.files.map(async row => [row.path, await readFile(
  new URL('vendor/three/' + row.path, root))])));
test('INTEROP-001 exact MIT renderer closure matches official upstream Git and SHA-256 identities', async () => {
  const result = await verifyThreeVendor(new URL('../', import.meta.url).pathname);
  assert.equal(result.status, 'EXECUTED_STATIC_VERIFICATION');
  assert.equal(result.browserExecuted, false);
  assert.equal(result.files.length, 3);
  assert.equal(result.bytes, 2040689);
  assert.deepEqual(result.files.find(row => row.path === 'build/three.module.js').imports, [
    './three.core.js']);
  assert.deepEqual(result.files.find(row => row.path === 'build/three.core.js').imports, []);
});
test('INTEROP-001 altered bytes, rehashed source, missing license and new imports cannot qualify', () => {
  for (const mutate of [
      f => delete f.LICENSE, f => f['unknown.js'] = Buffer.from('export default 1;'),
      f => f.LICENSE = Buffer.from('relicensed'),
      f => f['build/three.core.js'] = Buffer.concat([f['build/three.core.js'], Buffer.from(
        "\nimport('./unknown.js');")]),
      f => f['build/three.core.js'] = Buffer.concat([f['build/three.core.js'], Buffer.from(
        '\nimport(globalThis.runtimePath);')]),
      f => {
        const changed = Buffer.from(f['build/three.module.js']);
        changed[changed.length - 2] ^= 1;
        f['build/three.module.js'] = changed;
      },
    ]) {
    const altered = {
      ...files
    };
    mutate(altered);
    assert.throws(() => verifyThreeSources({
      manifest: THREE_VENDOR,
      files: altered
    }));
  }
  for (const mutate of [p => p.commit = '0'.repeat(40), p => p.license = 'Apache-2.0', p => p.files[1].sha256 =
      '0'.repeat(64), p => p.files.push({
        ...p.files[0],
        path: 'extra.js'
      }), p => p.upstreamTagSignature = 'VERIFIED'
    ]) {
    const altered = structuredClone(THREE_VENDOR);
    mutate(altered);
    assert.throws(() => verifyThreeSources({
      manifest: altered,
      files
    }), /unadmitted/);
  }
});
test('INTEROP-001 filesystem verification rejects unlisted assets and symlinked vendor source', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'vanilla-three-vendor-'));
  try {
    const vendor = join(temp, 'vendor/three');
    await mkdir(join(vendor, 'build'), {
      recursive: true
    });
    await writeFile(join(vendor, 'PROVENANCE.json'), JSON.stringify(THREE_VENDOR));
    for (const [path, bytes] of Object.entries(files)) await writeFile(join(vendor, path), bytes);
    await verifyThreeVendor(temp);
    await writeFile(join(vendor, 'unexpected.png'), 'not admitted');
    await assert.rejects(verifyThreeVendor(temp), /unlisted/);
    await rm(join(vendor, 'unexpected.png'));
    await rm(join(vendor, 'LICENSE'));
    await symlink(new URL('../vendor/three/LICENSE', import.meta.url).pathname, join(vendor, 'LICENSE'));
    await assert.rejects(verifyThreeVendor(temp), /symlink/);
  } finally {
    await rm(temp, {
      recursive: true,
      force: true
    });
  }
});
