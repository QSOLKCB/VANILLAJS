// SPDX-License-Identifier: Apache-2.0
// Public help is explicit; adding a local qualification journal cannot ship it.
import assert from 'node:assert/strict';
export function publicDocuments(record){
  assert.equal(record?.schema,'qsol.vanillajs.public-documents.v1','public documentation schema');
  assert.ok(Array.isArray(record.files)&&record.files.length>0&&record.files.length<=1024,'public documentation bound');
  assert.equal(new Set(record.files).size,record.files.length,'duplicate public document');
  for(const path of record.files)assert.match(path,/^docs\/[A-Za-z0-9_-]+\.md$/,'unsafe public document');
  assert.deepEqual([...record.files].sort(),record.files,'canonical public document inventory');
  return [...record.files];
}
