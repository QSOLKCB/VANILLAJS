# SPDX-License-Identifier: Apache-2.0
"""Actual CPU conformance and bounded PATH checks; no browser or Lean claims."""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


v = module('bun_formal_runtime', 'scripts/verify_alien_math_006.py')
bundle = module('bun_capsule_runtime', 'scripts/alien_math_bundle.py')


class BunRuntimeTests(unittest.TestCase):
    def test_exact_bun_javascriptcore_and_finite_bridge_work_without_node_or_npm(self):
        bun = Path(shutil.which('bun')).resolve()
        with tempfile.TemporaryDirectory(prefix='bun-python-runtime-') as folder:
            (Path(folder) / 'bun').symlink_to(bun)
            isolated = dict(os.environ, PATH=folder)
            self.assertIsNone(shutil.which('node', path=folder))
            self.assertIsNone(shutil.which('npm', path=folder))
            with patch.dict(os.environ, isolated, clear=True):
                observed = v.bun_runtime()
                self.assertEqual({key: observed[key] for key in v.QUALIFIED_BUN}, v.QUALIFIED_BUN)
                self.assertEqual(observed['executableSHA256'], v.sha(bun.read_bytes()))
                self.assertNotIn('node', observed)
                self.assertNotIn('v8', observed)
                javascript = v.run(['bun', 'scripts/alien-math-006-bridge.mjs'])
                python = v.run([sys.executable, 'scripts/alien_math_006_oracle.py', '--stream'])
            expected = json.loads((ROOT / 'tests/fixtures/alien-math-006-oracle.json').read_bytes())
            v.verify_streams(expected, {'Bun/JavaScriptCore': javascript, 'Python': python})
            self.assertEqual(javascript, python)

    def test_fake_compatibility_or_changed_engine_identity_rejects(self):
        for observed in [
            {'name': 'Node.js', 'version': '26.3.0', 'engine': 'V8'},
            {**v.QUALIFIED_BUN, 'version': '1.4.6'},
            {**v.QUALIFIED_BUN, 'engineRevision': '0' * 40},
            {**v.QUALIFIED_BUN, 'extra': 'unadmitted'},
        ]:
            with self.subTest(observed=observed), patch.object(v, 'run', return_value=json.dumps(observed).encode()):
                with self.assertRaisesRegex(ValueError, 'identity mismatch'):
                    v.bun_runtime()

    def test_reproduction_keeps_exact_regressions_and_qualifies_runtime_first(self):
        calls = []
        with patch.object(bundle.subprocess, 'run', side_effect=lambda command, **kw: calls.append(command)):
            bundle.reproduce(ROOT, 'qualified-lean')
        self.assertEqual(calls[0], ['bun', 'scripts/js-runtime.mjs', '--require-qualified'])
        self.assertEqual(calls[1][:4], ['bun', 'test', '--timeout', '120000'])
        self.assertEqual(calls[1][4:], ['./tests/' + name + '.test.js' for name in (
            'exact-rational', 'rational-q16', 'exact-geometry', 'exact-d4', 'exact-graph',
            'alien-math-006', 'browser-suite-cache', 'browser-cache-profile',
            'browser-package-provenance', 'browser-receipt-codec', 'browser-shards')])
        self.assertEqual(sum('oracle.py' in ' '.join(command) for command in calls), 7)
        self.assertTrue(any('--negative-controls' in command for command in calls))
        self.assertFalse(any(command[0] in ('node', 'npm', 'npx') for command in calls))
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaisesRegex(ValueError, 'runtime reproduction NOT RUN'):
                bundle.reproduce(Path(folder), 'qualified-lean')

    def test_capsule_v3_independently_rejects_rehashed_changed_test_bodies(self):
        formal = json.loads((ROOT / bundle.FORMAL).read_bytes())
        policy = json.loads((ROOT / bundle.LIVE_TOOLING).read_bytes())
        members = {'source/' + name: (ROOT / name).read_bytes() for name in bundle.LIVE_TOOLING_PATHS}
        members['source/' + bundle.FORMAL] = (ROOT / bundle.FORMAL).read_bytes()
        members['source/' + bundle.LIVE_TOOLING] = bundle.canonical(policy)
        self.assertEqual(set(bundle.live_tooling_pins(members, formal)), bundle.LIVE_TOOLING_PATHS)
        for name in bundle.RUNNER_TESTS | {'tests/test_alien_math_006.py'}:
            changed = dict(members)
            changed['source/' + name] += b'\n# changed test body\n'
            mutated = json.loads(json.dumps(policy))
            mutated['files'][name]['candidateSHA256'] = bundle.sha(changed['source/' + name])
            changed['source/' + bundle.LIVE_TOOLING] = bundle.canonical(mutated)
            with self.subTest(path=name), self.assertRaisesRegex(ValueError, 'original test body'):
                bundle.live_tooling_pins(changed, formal)


if __name__ == '__main__':
    unittest.main()
