// SPDX-License-Identifier: Apache-2.0
import {test} from 'bun:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {publicDocuments} from '../scripts/public-documents.mjs';
test('public documentation inventory excludes tooling evidence and recovery journals',async()=>{
  const policy=JSON.parse(await readFile(new URL('../scripts/public-documents.json',import.meta.url),'utf8'));
  const files=publicDocuments(policy);assert.ok(files.includes('docs/API.md'));
  assert.ok(!files.some(p=>/THIRD-DIMENSION|CI_INVARIANT_002/.test(p)));
  for(const file of files)assert.ok((await readFile(new URL('../'+file,import.meta.url))).length>0);
  files.push('docs/CI_INVARIANT_002.md');assert.ok(!policy.files.includes('docs/CI_INVARIANT_002.md'),'caller does not mutate policy');
});
test('public documentation rejects traversal, non-Markdown payloads and ambiguous inventories',()=>{
  for(const files of [[],['docs/../secret.md'],['docs/script.js'],['docs/A.md','docs/A.md'],['docs/Z.md','docs/A.md'],['evidence/report.md'],Array(1025).fill('docs/A.md')])
    assert.throws(()=>publicDocuments({schema:'qsol.vanillajs.public-documents.v1',files}));
});
