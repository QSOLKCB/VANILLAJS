# SPDX-License-Identifier: Apache-2.0
"""Integrity-check retained hosted evidence; never invokes a browser or GitHub."""
from pathlib import Path
from hashlib import sha256
import datetime,json,gzip,zipfile

root=Path(__file__).resolve().parent
candidate='30a435cfb66c30dc2dd1b160ce215c0a4294a998'
tree='4c594275a20729eddf6c11e01ad1b6d9f108d744'
checkout='5dbfdcaa55d386e5d111d70128a266f237f27983'
loads=lambda p:json.loads((root/p).read_text())
digest=lambda b:sha256(b).hexdigest()
configuration=[
 ('ALIEN','alien-math-freeze.yml',47493256563,145590543415,15920859983,'targeted-alien-math-freeze/execution.json'),
 ('Racing','racing-lab.yml',47493256509,145590545282,15920813519,'browser-artifacts/targeted-racing-lab/execution.json'),
 ('Dreamline','dreamline.yml',47493256432,145590543663,15921267595,'targeted-dreamline/execution.json')]
for prefix,commit in [('candidate',candidate),('checkout',checkout)]:
    proof=loads(prefix+'-'+commit+'.json')
    assert proof['sha']==commit and proof['tree']['sha']==tree
results=[]
for label,workflow,run_id,job_id,artifact_id,member in configuration:
    run=loads(str(run_id)+'-run-final.json')
    jobs=loads(str(run_id)+'-jobs-final.json')['jobs']
    job=next(row for row in jobs if row['id']==job_id)
    artifact=loads(str(artifact_id)+'-artifact-metadata.json')
    archive=(root/(str(artifact_id)+'.zip')).read_bytes()
    assert run['id']==run_id and run['run_attempt']==1 and run['head_sha']==candidate
    assert run['event']=='pull_request' and run['path']=='.github/workflows/'+workflow
    assert run['status']=='completed' and run['conclusion']=='success'
    assert job['run_id']==run_id and job['conclusion']=='success' and job['head_sha']==candidate
    assert artifact['id']==artifact_id and artifact['workflow_run']['id']==run_id
    assert artifact['workflow_run']['head_sha']==candidate and artifact['digest']=='sha256:'+digest(archive)
    inventory=loads(str(artifact_id)+'-inventory.json')
    with zipfile.ZipFile(root/(str(artifact_id)+'.zip')) as original:
        for row in inventory:
            raw=original.read(row['path'])
            assert len(raw)==row['bytes'] and digest(raw)==row['sha256']
            copy=root/'contents'/str(artifact_id)/row['path']
            if copy.exists():assert copy.read_bytes()==raw
        raw_report=original.read(member)
    report=json.loads(raw_report)
    assert report['status']=='EXECUTED' and report['passed'] is True and report['executed'] is True
    assert report['newWorkloadExecutions']==1 and report['exitCode']==0
    source=report['inputs']['source']
    assert source['candidateSHA']==candidate and source['candidateTree']==tree
    assert source['checkoutSHA'] in [candidate,checkout] and source['checkoutTree']==tree
    assert source['workflowSHA']==checkout and source['event']=='pull_request'
    assert source['ref']=='refs/pull/159/merge' and source['run']==str(run_id) and source['attempt']=='1'
    canonical=json.dumps(report['inputs'],sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
    assert digest(canonical)==report['inputIdentity'],'independent canonical input identity differs'
    environment=report['inputs']['environment']
    assert environment['runner']['environment']=='github-hosted'
    log=gzip.decompress((root/(str(job_id)+'.log.gz')).read_bytes())
    screenshots=[row for row in inventory if row['path'].endswith('.png')]
    results.append({'mission':label,'workflow':workflow,'run':run_id,'job':job_id,'artifact':artifact_id,
      'runURL':run['html_url'],'status':report['status'],'passed':report['passed'],
      'newWorkloadExecutions':report['newWorkloadExecutions'],'durationMs':report['durationMs'],
      'source':source,'inputIdentity':report['inputIdentity'],'reportSHA256':digest(raw_report),
      'archiveSHA256':digest(archive),'apiDigest':artifact['digest'],'rawJobLogSHA256':digest(log),
      'hostInputFiles':len(report['inputs']['hostInputs']['files']),
      'packageFiles':len(report['inputs']['package']['manifest']['files']),
      'environment':{key:environment.get(key) for key in ['node','platform','arch','kernel','runner','playwright','chromium','chromiumSHA256','browserManifestSHA256','browserRevision','locale','timezone','renderer']},
      'toolFiles':len(environment['toolFiles']),'screenshots':screenshots})
film=loads('contents/15921267595/dreamline-offline.json')
assert film['offline'] is True and film['terminalSample']==4320000 and len(film['captures'])==5
summary={'schema':'qsol.vanillajs.targeted-hosted-evidence-integrity.v1',
 'observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
 'qualification':'EXECUTED original owner-authorized hosted checks; independent local integrity checks only',
 'candidateSHA':candidate,'candidateTree':tree,'executions':results,'dreamlineOriginalReport':film,
 'totals':{'hostedWorkloadsExecuted':3,'hostedWorkloadsPassed':3,'localBrowsersExecuted':0,'screenshots':sum(len(r['screenshots']) for r in results)},
 'limitations':['These PR executions are not ordinary main-produced reuse receipts.',
  'Durations are original harness wall times, not frame-time distributions or a performance improvement claim.',
  'Hosted Linux execution does not establish native GPU qualification.',
  'Dreamline intentional encoder-failure diagnostics, including EPIPE, remain intact in the original job log.']}
(root/'qualification-summary.json').write_text(json.dumps(summary,indent=2)+'\n')
print(json.dumps(summary['totals']))
for row in results:print(json.dumps({key:row[key] for key in ['mission','status','passed','durationMs','archiveSHA256']}))
