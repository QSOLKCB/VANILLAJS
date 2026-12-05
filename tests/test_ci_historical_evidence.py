# SPDX-License-Identifier: Apache-2.0
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('archive', ROOT/'scripts/verify-ci-historical-evidence.py')
archive = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive)

class HistoricalIntegrity(unittest.TestCase):
    def test_original_bytes_are_archival_never_new_execution_or_admission(self):
        result = archive.verify()
        self.assertEqual(result['admission'], 'NOT RUN')
        self.assertEqual(result['browserCycles'], 0)
        self.assertEqual(len(result['artifacts']), 8)
        self.assertTrue(all(row['status'] == 'ARCHIVAL' for row in result['artifacts']))

    def test_corrupt_archive_wrong_producer_missing_artifact_and_forged_digest_reject(self):
        for mutation in ['bytes', 'producer', 'missing', 'digest']:
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as temp:
                target = Path(temp)/'evidence'
                shutil.copytree(archive.EVIDENCE, target)
                if mutation == 'bytes':
                    path = target/'14919748776.zip'
                    path.write_bytes(path.read_bytes()+b'forged')
                elif mutation == 'missing':
                    (target/'14919748776.zip').unlink()
                else:
                    path = target/('endurance-run.json' if mutation == 'producer' else 'historical-artifact-metadata.json')
                    data = json.loads(path.read_bytes())
                    if mutation == 'producer':
                        data['head_sha'] = '0'*40
                    else:
                        data['artifacts'][0]['digest'] = 'sha256:'+'0'*64
                    path.write_text(json.dumps(data))
                with self.assertRaises((ValueError, FileNotFoundError)):
                    archive.verify(target)

if __name__ == '__main__':
    unittest.main()
