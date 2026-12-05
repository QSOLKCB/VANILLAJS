#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Integrity/provenance only. This never admits history as current execution."""
import hashlib
import json
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / 'evidence/CI-INVARIANT-002'
COMMIT = '3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff'
TREE = '9544dfaf1eb59508136a1fc1c553e65f99d034f2'
GROUPS = {'14919748776': ('racing', ['horizon', 'racing']),
          '14918684281': ('combat', ['block-arena', 'weapon-feel']),
          '14918524755': ('creator', ['sprite-foundry', 'game-maker']),
          '14920186201': ('visual', ['narrative-foundry', 'demoscene'])}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)

def verify(root=EVIDENCE):
    metadata = json.loads((root / 'historical-artifact-metadata.json').read_bytes())
    require(metadata['total_count'] == len(metadata['artifacts']) == 8, 'complete archive inventory')
    require(git('rev-parse', COMMIT+'^{tree}').decode().strip() == TREE, 'producer tree')
    run = json.loads((root / 'endurance-run.json').read_bytes())
    require(run['id'] == 45392966405 and run['head_sha'] == COMMIT and
            run['head_branch'] == 'main' and run['event'] == 'push' and
            run['status'] == 'completed' and run['conclusion'] == 'success' and
            run['path'] == '.github/workflows/lab-endurance.yml' and
            run['repository']['full_name'] == 'QSOLKCB/VANILLAJS', 'original successful run')
    rows = []
    for artifact in metadata['artifacts']:
        ident = str(artifact['id'])
        require(ident.isdecimal(), 'artifact identity')
        raw = (root / (ident+'.zip')).read_bytes()
        require(len(raw) == artifact['size_in_bytes'] and
                'sha256:'+digest(raw) == artifact['digest'], 'original artifact digest '+ident)
        producer = artifact['workflow_run']
        require(producer['id'] == 45392966405 and producer['head_sha'] == COMMIT and
                producer['head_branch'] == 'main', 'artifact producer')
        if ident in GROUPS:
            group, labs = GROUPS[ident]
            with zipfile.ZipFile(root / (ident+'.zip')) as archive:
                require(archive.namelist() == ['execution.json'], 'receipt members')
                info = archive.getinfo('execution.json')
                require(info.file_size <= 524288 and not info.flag_bits & 1, 'receipt bounds')
                receipt = json.loads(archive.read(info))
            require(receipt['kind'] == 'qsol.vanillajs.lab-endurance-execution.v1' and
                    receipt['sha'] == COMMIT and receipt['run'] == '45392966405' and
                    receipt['attempt'] == '1' and receipt['executed'] is True and
                    receipt['repository'] == 'QSOLKCB/VANILLAJS' and
                    receipt['workflow'] == run['path'] and receipt['ref'] == 'refs/heads/main' and
                    receipt['event'] == 'push', 'original receipt identity')
            inputs, report = receipt['inputs'], receipt['report']
            canonical = json.dumps(inputs, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()
            require(digest(canonical) == receipt['fingerprint'], 'original workload identity')
            require(inputs['plan'] == dict(group=group, labs=labs, iterations=1000, seed=7337), 'original plan')
            require(report['status'] == 'PASS' and report['sourceSHA'] == COMMIT and
                    report['requiredCyclesPerLab'] == 1000 and report['group'] == group and
                    report['seed'] == 7337 and report['packageManifestSHA256'] == inputs['packageManifestSHA256'] and
                    report['chromium'] == inputs['environment']['chromium'], 'complete original report')
            require([lab['lab'] for lab in report['labs']] == labs, 'original lab inventory')
            for lab in report['labs']:
                require(lab['status'] == 'PASS' and lab['completed'] == lab['required'] == 1000 and
                        [p['at'] for p in lab['pixelProbes']] == [1, 1000], 'original observations')
            for source in inputs['harness']:
                require(source['path'].startswith(('scripts/', '.github/workflows/')) and
                        '..' not in source['path'].split('/'), 'source path')
                content = git('show', COMMIT+':'+source['path'])
                require(digest(content) == source['sha256'] and
                        git('rev-parse', COMMIT+':'+source['path']).decode().strip() == source['gitBlob'], 'producer harness')
        rows.append(dict(artifact=int(ident), sha256=digest(raw), status='ARCHIVAL'))
    return dict(policy='HISTORICAL-EVIDENCE-ADMISSION-001', integrity='EXECUTED',
                admission='NOT RUN', browserCycles=0, producerCommit=COMMIT, producerTree=TREE,
                limitations=['This archive-only policy grants no admission; separately versioned owner-controlled qualifiers evaluate exact preserved copies.',
                             'Execution predates current branch review policy.',
                             'Whole-package identity does not establish per-group dependency independence.',
                             'Historical environment identity is preserved; current environment equivalence is unqualified.'],
                artifacts=rows)

if __name__ == '__main__':
    print(json.dumps(verify(), indent=2))
