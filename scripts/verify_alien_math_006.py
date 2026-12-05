#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Source-pinned Lean audit plus finite conformance. Never claims JS refinement."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT=Path(__file__).resolve().parents[1]
BASE='ce7e38eb3c7412407a3ba2bc472120b589e6eb9e'
FORMAL='formal/alien-math-006/'
MANIFEST=FORMAL+'manifest.json'
# Separately bound live tooling is a review candidate, never a rewritten proof witness.
LIVE_TOOLING='scripts/alien-math-live-tooling.json'
FROZEN_MANIFEST_SHA256='740f59c0c2b2a2e56ac4e0e514577a8dbfb48c556b9474a9dd6727302f8d081f'
LIVE_TOOLING_SCOPES={
    'qsol.alien-math-006.live-tooling.v1':frozenset(('.github/workflows/flight-lab.yml','scripts/verify_alien_math_006.py')),
    'qsol.alien-math-006.live-tooling.v2':frozenset(('.github/workflows/flight-lab.yml','scripts/verify_alien_math_006.py','AGENTS.md')),
}
RUNNER_TESTS=frozenset('tests/'+name+'.test.js' for name in
 ('exact-rational','rational-q16','exact-geometry','exact-d4','exact-graph','alien-math-006'))
LIVE_TOOLING_SCOPES['qsol.alien-math-006.live-tooling.v3']=LIVE_TOOLING_SCOPES['qsol.alien-math-006.live-tooling.v2']|RUNNER_TESTS|frozenset((
 '.github/workflows/alien-math-formal.yml','.github/workflows/q16-formal.yml','.github/actions/flight-tooling/action.yml',
 'tests/test_alien_math_006.py'))
LIVE_TOOLING_PATHS=LIVE_TOOLING_SCOPES['qsol.alien-math-006.live-tooling.v3']
LEAN_VERSION='4.35.0'
LEAN_COMMIT='eb6cafb7290e8bd5f2937522d8d804f58f02bafc'
QUALIFIED_BUN={'name':'Bun','version':'1.4.5','revision':'a7733435cf40429e3b35c36072769df2052b80f1',
 'engine':'JavaScriptCore','engineRevision':'d6375c72affe0f70222cdcb45012b10f0bf3a9d5'}
ALLOWED={'propext','Classical.choice','Quot.sound'}
THEOREMS=['rational_add_comm','rational_add_assoc','rational_mul_comm','rational_distributive',
 'normalization_certificate','q16_floor_certificate','q16_exact_magnitude','interval_reflection',
 'd4_left_identity','d4_right_identity','d4_associative','d4_inverse','d4_action_compose','d4_distance','d4_area',
 'relabel_symmetry','relabel_no_loops','relabel_compose','relabel_inverse','graph3_determinant','graph3_spectral_relabel']
BASELINE_FILES=['AGENTS.md','lean-toolchain','lakefile.toml','Q16Formal.lean','Q16Audit.lean','Q16ECMA.lean','Q16ECMAAudit.lean',
 *['modules/'+name+'/index.js' for name in ['exact-rational','rational-q16','exact-interval','exact-geometry','exact-d4','exact-graph','integer-math']],
 *[f'docs/ALIEN_MATH_00{i}.md' for i in range(1,6)],'docs/QFLOAT_001.md',
 *[f'scripts/alien_math_00{i}_oracle.py' for i in range(1,6)],
 *['tests/'+s+'.test.js' for s in ['exact-rational','rational-q16','exact-geometry','exact-d4','exact-graph']],
 '.github/workflows/q16-formal.yml','.github/workflows/flight-lab.yml','scripts/verify-q16-proof-boundary.py','scripts/verify-q16-axioms.py','formal/context/q16-project.json',
 'tests/fixtures/alien-math-001-vectors.json',
 *[f'tests/fixtures/alien-math-00{i}-oracle.json' for i in range(2,6)],
 *[f'tests/fixtures/alien-math-00{i}-input.json' for i in [4,5]],'scripts/install-q16-lean.sh']
NEW_FILES=[FORMAL+n+'.lean' for n in ['AlienMath006','Audit','Bridge']]+[
 'scripts/verify_alien_math_006.py','scripts/pin_alien_math_006.py','scripts/alien_math_006_oracle.py','scripts/alien-math-006-bridge.mjs',
 'tests/test_alien_math_006.py','tests/alien-math-006.test.js',
 'tests/fixtures/alien-math-006-input.json','tests/fixtures/alien-math-006-oracle.json',
 'docs/ALIEN_MATH_006.md','.github/workflows/alien-math-formal.yml','scripts/browser-reuse-policy.json',
 '.github/actions/flight-inputs/action.yml','.github/actions/flight-tooling/action.yml']
FILES=sorted(BASELINE_FILES+NEW_FILES)
# Reconstruct the three serial workflow witnesses from the frozen Git blob.
# Admit the reviewed sharded successor by exact bytes, alongside its pinned actions.
FLIGHT_WORKFLOW='.github/workflows/flight-lab.yml'
FLIGHT_BASE_SHA256='dee8b35061e6768a76aad700e30486f1d13a4cfcfcdaaef16f1dcf5ef7f0f4b9'
FLIGHT_OLD_BUDGET=b'    timeout-minutes: 20 # cold-cache and complete browser-suite margin; not permission to skip checks\n'
FLIGHT_PREVIOUS_SHA256='e6a1e69f4b44c06c23deeeb4126af32b18ff6e26efbef0a7dee89599ac80e9c7'
FLIGHT_SERIAL_SHA256='d7442f5ff493c67af4d61ab7a226439c5a6b4617c722cc061b248c1c31575411'
FLIGHT_SHARDED_SHA256='104b7bdc9956fa1c6ac93d99600a8a1e655bdeab69e5aa0c7a22785d98c9371f'
FLIGHT_PREVIOUS_BUDGET=(b'    # HORIZON extends the full software-rendered suite beyond the former 20-minute\n'
                        b'    # whole-job limit. Keep every gate and allow time for cold tooling and uploads.\n'
                        b'    timeout-minutes: 35\n')
FLIGHT_NEW_BUDGET=(b'    # Run 44190272172 reached the final SubHunt browser check but hit the 35-minute\n'
                   b'    # job limit. Keep every gate: allow full-suite, cold-tooling and upload headroom.\n'
                   b'    timeout-minutes: 45\n')
FLIGHT_CHECKOUT=b'      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4\n'
FLIGHT_BASELINE_PREPARATION=(b'      - name: Fetch exact ALIEN-MATH-006 historical baseline\n'
    b'        run: |\n'
    b'          git fetch --no-tags --depth=1 origin ce7e38eb3c7412407a3ba2bc472120b589e6eb9e\n'
    b'          python3 scripts/verify_alien_math_006.py --pins-only\n')
def sha(raw):return hashlib.sha256(raw).hexdigest()
def run(args,cwd=ROOT,env=None):
    p=subprocess.run(list(map(str,args)),cwd=cwd,env=env,capture_output=True,timeout=180)
    if p.returncode:raise ValueError('command failed: '+' '.join(map(str,args))+'\n'+p.stdout.decode(errors='replace')+p.stderr.decode(errors='replace'))
    return p.stdout

def load_manifest(root=ROOT):return json.loads((root/MANIFEST).read_bytes())

def bun_runtime(root=ROOT):
    observed=json.loads(run(['bun','scripts/js-runtime.mjs','--require-qualified'],cwd=root))
    if observed!=QUALIFIED_BUN:raise ValueError('qualified Bun/JavaScriptCore identity mismatch')
    executable=shutil.which('bun')
    if not executable:raise ValueError('qualified Bun executable unavailable')
    return {**observed,'executableSHA256':sha(Path(executable).resolve().read_bytes())}

def unchanged_test_body(name,raw,historical):
    """Only the native test-runner import / exact CLI vectors may differ."""
    if name in RUNNER_TESTS:
        before=b"import test from 'node:test';"
        after=b"import {test} from 'bun:test';"
        if raw.count(after)!=1:raise ValueError('native runner import inventory mismatch: '+name)
        raw=raw.replace(after,before,1)
    elif name=='tests/test_alien_math_006.py':
        for before,after in [(b"node_step=b'      - run: node --test tests/*.test.js\\n'",b"node_step=b'      - run: bun test --timeout 120000 ./tests/*.test.js\\n'"),
                             (b"b'run: node scripts/check.js'",b"b'run: bun scripts/check.js'")]:
            if raw.count(after)!=1:raise ValueError('active CLI negative-control inventory mismatch')
            raw=raw.replace(after,before,1)
    else:return
    if sha(raw)!=historical:raise ValueError('original test body or negative assertions changed: '+name)

def live_tooling(root=ROOT,manifest=None):
    """Admit exact candidate tooling bytes while retaining immutable historical pins.

    This is source admission for tests, not independent review or permission to
    reuse execution evidence. V1 retains its original two-path boundary; V2 adds
    only owner engineering instructions in AGENTS.md. V3 admits named Bun
    workflow/tooling changes and mechanically reversible test-runner/CLI edits.
    Mathematical, oracle, proof and test-body changes remain prohibited. Historical AGENTS bytes remain
    separately verified by verify_baseline. The owner controls promotion.
    """
    path=root/LIVE_TOOLING
    if not path.exists():return {}
    if path.is_symlink() or not path.is_file():raise ValueError('nonregular live tooling policy')
    if (root/MANIFEST).is_symlink() or not (root/MANIFEST).is_file():raise ValueError('nonregular frozen manifest')
    frozen_raw=(root/MANIFEST).read_bytes()
    if sha(frozen_raw)!=FROZEN_MANIFEST_SHA256:raise ValueError('frozen manifest changed')
    frozen=json.loads(frozen_raw)
    policy=json.loads(path.read_bytes())
    if not isinstance(policy,dict) or set(policy)!={'schema','status','independentApproval','frozenManifestSHA256','files'}:
        raise ValueError('live tooling policy fields mismatch')
    scope=LIVE_TOOLING_SCOPES.get(policy['schema']) if isinstance(policy['schema'],str) else None
    if (scope is None
        or policy['status']!='REVIEW_CANDIDATE' or policy['independentApproval'] is not False
        or policy['frozenManifestSHA256']!=FROZEN_MANIFEST_SHA256 or not isinstance(policy['files'],dict)
        or set(policy['files'])!=scope):raise ValueError('live tooling policy boundary mismatch')
    admitted={}
    for name,entry in policy['files'].items():
        if not isinstance(entry,dict) or set(entry)!={'historicalSHA256','candidateSHA256'}:raise ValueError('live tooling entry fields mismatch')
        if (entry['historicalSHA256']!=frozen['files'][name]
            or manifest is not None and manifest['files'].get(name)!=entry['historicalSHA256']):
            raise ValueError('live tooling historical identity mismatch: '+name)
        digest=entry['candidateSHA256']
        if not isinstance(digest,str) or not re.fullmatch('[0-9a-f]{64}',digest):raise ValueError('invalid live tooling digest')
        target=root/name
        if target.is_symlink() or not target.is_file() or sha(target.read_bytes())!=digest:
            raise ValueError('live tooling candidate mismatch: '+name)
        if policy['schema']=='qsol.alien-math-006.live-tooling.v3':
            unchanged_test_body(name,target.read_bytes(),entry['historicalSHA256'])
        admitted[name]=digest
    return admitted

def verify_pins(root,manifest):
    if set(manifest)!={'schema','baseline','leanVersion','leanCommit','allowedAxioms','theorems','files'}:raise ValueError('manifest schema fields mismatch')
    if manifest['schema']!='qsol.alien-math-006.sources.v1' or manifest['baseline']!=BASE:raise ValueError('manifest identity mismatch')
    if manifest['leanVersion']!=LEAN_VERSION or manifest['leanCommit']!=LEAN_COMMIT:raise ValueError('toolchain identity mismatch')
    if manifest['allowedAxioms']!=sorted(ALLOWED) or manifest['theorems']!=THEOREMS:raise ValueError('proof policy mismatch')
    if sorted(manifest['files'])!=FILES:raise ValueError('source inventory mismatch')
    tooling=live_tooling(root,manifest)
    for path in FILES:
        target=root/path
        if target.is_symlink() or not target.is_file():raise ValueError('missing/nonregular input: '+path)
        if sha(target.read_bytes())!=tooling.get(path,manifest['files'][path]):raise ValueError('source digest mismatch: '+path)
    proof=(root/(FORMAL+'AlienMath006.lean')).read_text()
    clean=re.sub(r'/\-.*?\-/|--[^\n]*','',proof,flags=re.S)
    if re.search(r'\b(sorry|admit|axiom|unsafe|native_decide|run_elab|initialize)\b|#',clean):raise ValueError('unchecked proof escape')
    if re.findall(r'\btheorem\s+(\w+)',clean)!=THEOREMS:raise ValueError('theorem inventory drift')
    if re.findall(r'^import (.+)$',clean,re.M)!=['Lean','Init.Data.Rat.Lemmas']:raise ValueError('unapproved model import')
    return True

def verify_workflow_budget_revision(baseline,current,root=ROOT):
    if sha(baseline)!=FLIGHT_BASE_SHA256:raise ValueError('frozen workflow witness mismatch')
    if baseline.count(FLIGHT_OLD_BUDGET)!=1:raise ValueError('frozen workflow budget is ambiguous')
    if baseline.count(FLIGHT_CHECKOUT)!=1:raise ValueError('frozen workflow checkout is ambiguous')
    previous=baseline.replace(FLIGHT_OLD_BUDGET,FLIGHT_PREVIOUS_BUDGET,1)
    previous=previous.replace(FLIGHT_CHECKOUT,FLIGHT_CHECKOUT+FLIGHT_BASELINE_PREPARATION,1)
    if sha(previous)!=FLIGHT_PREVIOUS_SHA256:
        raise ValueError('previous approved workflow witness mismatch')
    if previous.count(FLIGHT_PREVIOUS_BUDGET)!=1:
        raise ValueError('previous approved workflow budget is ambiguous')
    expected=previous.replace(FLIGHT_PREVIOUS_BUDGET,FLIGHT_NEW_BUDGET,1)
    if sha(expected)!=FLIGHT_SERIAL_SHA256:
        raise ValueError('previous serial workflow witness mismatch')
    admitted=live_tooling(root).get(FLIGHT_WORKFLOW,FLIGHT_SHARDED_SHA256)
    if sha(current) not in {FLIGHT_SHARDED_SHA256,admitted}:
        raise ValueError('unreviewed sharded workflow revision')
    return True

def verify_baseline(root,manifest):
    for path in BASELINE_FILES:
        raw=run(['git','show',BASE+':'+path],cwd=root)
        if path==FLIGHT_WORKFLOW:
            current=(root/path).read_bytes()
            verify_workflow_budget_revision(raw,current,root)
            if sha(current)!=live_tooling(root,manifest).get(path,manifest['files'][path]):raise ValueError('live workflow pin mismatch')
            continue
        if sha(raw)!=manifest['files'][path]:raise ValueError('historical baseline drift: '+path)

def parse_audit(text):
    pattern=re.compile(r"^'AlienMath006\.(\w+)' (?:does not depend on any axioms|depends on axioms: \[([^\]]*)\])$")
    seen={}
    for line in text.splitlines():
        if not line.strip():continue
        m=pattern.fullmatch(line)
        if not m:raise ValueError('unexpected Lean audit output: '+line)
        name,raw=m.groups();axioms=set(raw.split(', ')) if raw else set()
        if name not in THEOREMS or name in seen or not axioms<=ALLOWED:raise ValueError('unapproved/duplicate axiom record: '+line)
        seen[name]=sorted(axioms)
    if list(seen)!=THEOREMS:raise ValueError('incomplete theorem audit')
    return seen

def lean_run(lean,model,audit,bridge):
    # A fresh build directory prevents stale local .olean reuse.
    with tempfile.TemporaryDirectory(prefix='alien006-lean-') as raw:
        temp=Path(raw)
        for name,text in [('AlienMath006',model),('Audit',audit),('Bridge',bridge)]:
            (temp/(name+'.lean')).write_text(text)
        env=dict(os.environ,LEAN_PATH=str(temp))
        run([lean,'-o','AlienMath006.olean','AlienMath006.lean'],cwd=temp,env=env)
        report=run([lean,'Audit.lean'],cwd=temp,env=env).decode()
        axioms=parse_audit(report)
        stream=run([lean,'--run','Bridge.lean'],cwd=temp,env=env)
        return axioms,stream

def verify_streams(expected,streams):
    if expected['schema']!='qsol.alien-math-006.finite.v1':raise ValueError('fixture schema mismatch')
    for name,raw in streams.items():
        if sha(raw)!=expected['sha256'] or len(raw.splitlines())!=expected['observations']:raise ValueError(name+' finite bridge mismatch')
    if len(set(streams.values()))!=1:raise ValueError('bridge byte mismatch')

def negative_controls(lean,model,audit,bridge,expected):
    # Bypass the outer hash gate deliberately: exercise the compiler, typed audit
    # and transitive axiom check themselves, not only easy digest rejection.
    mutants={
      'removed theorem':model.replace('theorem d4_left_identity','theorem removed_identity',1),
      'weakened proposition':re.sub(r'theorem d4_left_identity[\s\S]*?(?=\ntheorem d4_right_identity)', 'theorem d4_left_identity : True := by trivial\n',model,count=1),
      'unapproved axiom':model.replace('theorem rational_add_comm','axiom alienEscape : False\n\ntheorem rational_add_comm',1).replace('  intros; grind','  exact False.elim alienEscape',1),
      'opaque proof hole':model.replace('  intros; grind','  sorry',1),
      'wrong graph coefficient':model.replace('-2*bit g.ab*bit g.ac*bit g.bc','-3*bit g.ab*bit g.ac*bit g.bc',1),
    }
    results=[]
    for name,mutant in mutants.items():
        if mutant==model:raise ValueError('mutation did not apply: '+name)
        try:lean_run(lean,mutant,audit,bridge)
        except ValueError:results.append(name)
        else:raise ValueError('negative control escaped: '+name)
    # Valid group representation with reversed r/r3 convention. Theorems survive;
    # finite source correspondence must still refuse it.
    start=model.index('def act ');end=model.index('\ndef determinant',start)
    action=model[start:end].replace('| .r =>','| .tmp =>').replace('| .r3 =>','| .r =>').replace('| .tmp =>','| .r3 =>')
    action=action.replace('| .rs =>','| .tmp =>').replace('| .r3s =>','| .rs =>').replace('| .tmp =>','| .r3s =>')
    _,wrong=lean_run(lean,model[:start]+action+model[end:],audit,bridge)
    try:verify_streams(expected,{'wrong-convention Lean':wrong})
    except ValueError:results.append('valid model, wrong source convention')
    else:raise ValueError('source-convention negative control escaped')
    return results

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--pins-only',action='store_true');parser.add_argument('--lean',default='lean');parser.add_argument('--negative-controls',action='store_true');parser.add_argument('--output');args=parser.parse_args()
    manifest_raw=(ROOT/MANIFEST).read_bytes();manifest=json.loads(manifest_raw)
    verify_pins(ROOT,manifest);verify_baseline(ROOT,manifest)
    if args.pins_only:
        qualification='; historical manifest preserved; live tooling REVIEW_CANDIDATE, owner acceptance outstanding; no independent approval claimed' if live_tooling() else ''
        print('SOURCE PINS ONLY verified'+qualification+'; Lean proof and conformance NOT RUN');return
    if sys.version_info<(3,10):raise ValueError('Python 3.10+ required')
    runtime=bun_runtime()
    launcher=shutil.which(args.lean)
    if not launcher:raise ValueError('pinned Lean unavailable; proof NOT RUN')
    # Resolve elan in the checkout, then use the real compiler in every temporary
    # directory. Otherwise a different default toolchain could be selected there.
    prefix=run([launcher,'--print-prefix']).decode().strip()
    lean=str((Path(prefix)/'bin/lean').resolve())
    version=run([lean,'--version']).decode().strip()
    if 'version '+LEAN_VERSION+',' not in version or LEAN_COMMIT not in version:raise ValueError('pinned Lean identity mismatch')
    texts=[(ROOT/(FORMAL+name+'.lean')).read_text() for name in ['AlienMath006','Audit','Bridge']]
    axioms,lean_stream=lean_run(lean,*texts)
    run([sys.executable,'scripts/alien_math_006_oracle.py','--check'])
    expected=json.loads((ROOT/'tests/fixtures/alien-math-006-oracle.json').read_bytes())
    if expected['inputSHA256']!=sha((ROOT/'tests/fixtures/alien-math-006-input.json').read_bytes()):raise ValueError('fixture domain mismatch')
    streams={'Lean':lean_stream,'JavaScript':run(['bun','scripts/alien-math-006-bridge.mjs']),'Python':run([sys.executable,'scripts/alien_math_006_oracle.py','--stream'])}
    verify_streams(expected,streams)
    negatives=negative_controls(lean,*texts,expected) if args.negative_controls else []
    # Detect source changes during the run. This is not protection against a hostile host.
    verify_pins(ROOT,manifest)
    if (ROOT/MANIFEST).read_bytes()!=manifest_raw:raise ValueError('manifest changed during verification')
    report={'schema':'qsol.alien-math-006.observation.v2','claims':['LEAN_MODEL_THEOREMS','FINITE_SOURCE_CONFORMANCE'],'javascriptRefinement':'OPEN',
      'gitCommit':run(['git','rev-parse','HEAD']).decode().strip(),'baseline':BASE,'manifestSHA256':sha(manifest_raw),
      'lean':version,'leanLauncherSHA256':sha(Path(launcher).resolve().read_bytes()),'leanCompilerSHA256':sha(Path(lean).read_bytes()),'runtime':runtime,'python':sys.version.split()[0],
      'theorems':axioms,'observations':expected['observations'],'streamSHA256':expected['sha256'],'negativeControls':negatives}
    if live_tooling():report['liveTooling']={'status':'REVIEW_CANDIDATE','independentApproval':False,
      'policySHA256':sha((ROOT/LIVE_TOOLING).read_bytes()),'files':live_tooling()}
    text=json.dumps(report,indent=2,sort_keys=True)+'\n'
    if args.output:Path(args.output).write_text(text)
    print(text,end='')

if __name__=='__main__':
    try:main()
    except (ValueError,OSError,subprocess.TimeoutExpired) as e:raise SystemExit('FAIL / NOT VERIFIED: '+str(e))
