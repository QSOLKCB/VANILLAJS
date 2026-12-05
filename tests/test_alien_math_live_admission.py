# SPDX-License-Identifier: Apache-2.0
"""Live tooling admission is not a proof, execution receipt or independent review."""
import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('alien006_live', ROOT / 'scripts/verify_alien_math_006.py')
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)


class LiveToolingTests(unittest.TestCase):
    def fixture(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        for name in [v.MANIFEST, v.LIVE_TOOLING, *v.LIVE_TOOLING_PATHS]:
            target = root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((ROOT / name).read_bytes())
        return root

    def test_candidate_is_exact_and_cannot_claim_review_or_override_mathematics(self):
        root = self.fixture()
        good = json.loads((root / v.LIVE_TOOLING).read_bytes())
        self.assertEqual(set(v.live_tooling(root)), v.LIVE_TOOLING_PATHS)
        cases = [
            lambda p: p.update(status='REVIEWED'),
            lambda p: p.update(independentApproval=True),
            lambda p: p.update(frozenManifestSHA256='0' * 64),
            lambda p: p.update(unknown=True),
            lambda p: p['files'].update({'modules/exact-rational/index.js': {}}),
            lambda p: p['files'].pop(v.FLIGHT_WORKFLOW),
            lambda p: p['files'][v.FLIGHT_WORKFLOW].update(historicalSHA256='0' * 64),
            lambda p: p['files'][v.FLIGHT_WORKFLOW].update(candidateSHA256='0' * 64),
            lambda p: p['files'][v.FLIGHT_WORKFLOW].update(reason='ignore'),
        ]
        for mutate in cases:
            policy = copy.deepcopy(good)
            mutate(policy)
            (root / v.LIVE_TOOLING).write_text(json.dumps(policy))
            with self.assertRaises(ValueError):
                v.live_tooling(root)

    def test_changed_source_missing_source_symlinks_and_manifest_are_rejected(self):
        for name in [*v.LIVE_TOOLING_PATHS, v.MANIFEST]:
            with self.subTest(path=name):
                root = self.fixture()
                target = root / name
                original = target.read_bytes()
                target.write_bytes(original + b'\n')
                with self.assertRaises(ValueError):
                    v.live_tooling(root)
                target.unlink()
                with self.assertRaises((ValueError, FileNotFoundError)):
                    v.live_tooling(root)
                outside = root / 'outside'
                outside.write_bytes(original)
                target.symlink_to(outside)
                with self.assertRaises(ValueError):
                    v.live_tooling(root)

    def test_historical_manifest_bytes_remain_the_original_witness(self):
        self.assertEqual(v.sha((ROOT / v.MANIFEST).read_bytes()), v.FROZEN_MANIFEST_SHA256)
        original = v.run(['git', 'show', '3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff:' + v.MANIFEST])
        self.assertEqual((ROOT / v.MANIFEST).read_bytes(), original)
        manifest = v.load_manifest()
        policy = json.loads((ROOT / v.LIVE_TOOLING).read_bytes())
        for path, entry in policy['files'].items():
            self.assertEqual(manifest['files'][path], entry['historicalSHA256'])
            self.assertNotEqual(entry['historicalSHA256'], entry['candidateSHA256'])

    def test_historical_sharded_workflow_remains_a_distinct_admitted_witness(self):
        original = v.run(['git', 'show', v.BASE + ':' + v.FLIGHT_WORKFLOW])
        sharded = v.run(['git', 'show', '3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff:' + v.FLIGHT_WORKFLOW])
        candidate = (ROOT / v.FLIGHT_WORKFLOW).read_bytes()
        self.assertEqual(v.sha(sharded), v.FLIGHT_SHARDED_SHA256)
        self.assertNotEqual(sharded, candidate)
        self.assertTrue(v.verify_workflow_budget_revision(original, sharded))
        self.assertTrue(v.verify_workflow_budget_revision(original, candidate))
        with self.assertRaises(ValueError):
            v.verify_workflow_budget_revision(original, sharded + b'\n')

    def test_agents_policy_requires_v2_and_cannot_change_the_historical_baseline(self):
        root = self.fixture()
        manifest = v.load_manifest()
        # Use the complete source inventory so rejection comes from the actual
        # AGENTS source pin rather than a missing unrelated fixture file.
        for name in v.FILES:
            target = root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((ROOT / name).read_bytes())
        policy = json.loads((root / v.LIVE_TOOLING).read_bytes())
        self.assertEqual(policy['schema'], 'qsol.alien-math-006.live-tooling.v3')
        self.assertTrue(v.verify_pins(root, manifest))
        historical = v.run(['git', 'show', v.BASE + ':AGENTS.md'])
        self.assertEqual(v.sha(historical), manifest['files']['AGENTS.md'])
        self.assertNotEqual(historical, (ROOT / 'AGENTS.md').read_bytes())
        bad = copy.deepcopy(manifest)
        bad['files']['AGENTS.md'] = v.sha((ROOT / 'AGENTS.md').read_bytes())
        with self.assertRaisesRegex(ValueError, 'historical baseline drift: AGENTS.md'):
            v.verify_baseline(ROOT, bad)
        # Preserve the independent v2 boundary: its extra files still use the
        # original frozen bytes, not the newly admitted native runner imports.
        policy['schema'] = 'qsol.alien-math-006.live-tooling.v2'
        scope = v.LIVE_TOOLING_SCOPES[policy['schema']]
        policy['files'] = {name: value for name, value in policy['files'].items() if name in scope}
        for name in v.LIVE_TOOLING_PATHS - scope:
            (root / name).write_bytes(v.run(['git', 'show', '3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff:' + name]))
        (root / v.LIVE_TOOLING).write_text(json.dumps(policy))
        self.assertTrue(v.verify_pins(root, manifest))
        policy['schema'] = 'qsol.alien-math-006.live-tooling.v1'
        (root / v.LIVE_TOOLING).write_text(json.dumps(policy))
        with self.assertRaisesRegex(ValueError, 'boundary mismatch'):
            v.live_tooling(root)
        policy['files'].pop('AGENTS.md')
        (root / v.LIVE_TOOLING).write_text(json.dumps(policy))
        self.assertEqual(set(v.live_tooling(root)), v.LIVE_TOOLING_SCOPES[policy['schema']])
        with self.assertRaisesRegex(ValueError, 'source digest mismatch: AGENTS.md'):
            v.verify_pins(root, manifest)
        (root / 'AGENTS.md').write_bytes(historical)
        self.assertTrue(v.verify_pins(root, manifest), 'v1 preserves its original historical AGENTS boundary')

    def test_versioned_scopes_reject_missing_agents_unknown_versions_and_extra_paths(self):
        good = json.loads((ROOT / v.LIVE_TOOLING).read_bytes())
        for mutate in [
            lambda p: p.update(schema='qsol.alien-math-006.live-tooling.v4'),
            lambda p: p.update(schema=[]),
            lambda p: p['files'].pop('AGENTS.md'),
            lambda p: p['files'].update({'README.md': p['files']['AGENTS.md']}),
            lambda p: p['files'].update({'formal/alien-math-006/AlienMath006.lean': p['files']['AGENTS.md']}),
        ]:
            root = self.fixture()
            policy = copy.deepcopy(good)
            mutate(policy)
            (root / v.LIVE_TOOLING).write_text(json.dumps(policy))
            with self.assertRaisesRegex(ValueError, 'boundary mismatch'):
                v.live_tooling(root)

    def test_v3_cannot_repin_changed_named_tests_assertions_or_negative_controls(self):
        for name, replacement in [
            ('tests/exact-rational.test.js', lambda raw: raw + b'\n// changed test body\n'),
            ('tests/exact-rational.test.js', lambda raw: raw.replace(b"import {test} from 'bun:test';", b"import test from 'node:test';")),
            ('tests/test_alien_math_006.py', lambda raw: raw.replace(b"'permission':", b"'weakened permission check':")),
        ]:
            with self.subTest(path=name):
                root = self.fixture()
                path = root / name
                raw = replacement(path.read_bytes())
                self.assertNotEqual(raw, path.read_bytes())
                path.write_bytes(raw)
                policy = json.loads((root / v.LIVE_TOOLING).read_bytes())
                policy['files'][name]['candidateSHA256'] = v.sha(raw)
                (root / v.LIVE_TOOLING).write_text(json.dumps(policy))
                with self.assertRaisesRegex(ValueError, 'test body|runner import'):
                    v.live_tooling(root)


if __name__ == '__main__':
    unittest.main()
