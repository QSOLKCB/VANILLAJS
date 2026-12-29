// SPDX-License-Identifier: Apache-2.0
// Explicit owner admission of immutable historical observations. No browser or
// archived JavaScript is executed, and no new execution receipt is manufactured.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {hash,gitBlob,identity} from './browser-dependencies.mjs';
import {applyLiveProfile} from './browser-cache-profile.mjs';
import {unpackArtifact,OWNER_CONTROLLED_MODEL,mergedPRForRun} from './browser-receipt-authority.mjs';
import {dependencyClosure,manifestObservation,reportComplete,executionFingerprint,ENDURANCE_DOMAIN,EXECUTION_PINS,catalogueProjection} from './lab-endurance-identity.mjs';
import {projectBunHistoricalText,projectBunHistoricalRows,readBunHistoricalBridge,BUN_BRIDGE_DOMAIN} from './bun-historical-bridge.mjs';

export const ENDURANCE_ADMISSION_SCHEMA='qsol.vanillajs.owner-endurance-admission.v1';
const PRODUCER='3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff',TREE='9544dfaf1eb59508136a1fc1c553e65f99d034f2';
const REPOSITORY='QSOLKCB/VANILLAJS',WORKFLOW='.github/workflows/lab-endurance.yml';
const safe=path=>typeof path==='string'&&/^[a-zA-Z0-9._/-]+$/.test(path)&&!path.startsWith('/')&&!path.split('/').includes('..');
const PROVISIONING_SHA256='04d38298119a04800ecf352fe397ca53561d28bccab86966d9706b7ff68195e8';

export async function declaredEnduranceSourceTarget({root,target,environment}){
  const workflow=await readFile(join(root,WORKFLOW),'utf8');
  const sourceBridge=workflow.includes("bun-version: '1.4.5'")?await readBunHistoricalBridge({root,workflow:WORKFLOW,originalEnvironment:environment}):undefined;
  return enduranceDeclaredTarget(workflow,target,sourceBridge);
}

export function enduranceDeclaredTarget(workflow,target,sourceBridge){
  if(sourceBridge){
    const original=projectBunHistoricalText(sourceBridge,WORKFLOW,workflow);
    enduranceDeclaredTarget(original,target);
    return {kind:BUN_BRIDGE_DOMAIN,executionTarget:structuredClone(target),sourceBridge};
  }
  assert.deepEqual(target,{nodeMajor:22,playwright:'1.64.0',chromium:'156.0.8078.4',runnerOS:'ubuntu-24.04',arch:'x64',
    browserArgs:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],customExecutable:false},'declared historical target changed');
  const versions=[...workflow.matchAll(/^\s+node-version:\s*['"]?([^'"\s]+)['"]?\s*$/gm)].map(match=>match[1]);
  assert.ok(versions.length>0&&versions.every(version=>version==='22'),'Endurance harness runtime target changed');
  const runners=[...workflow.matchAll(/^\s+runs-on:\s*(.+)\s*$/gm)].map(match=>match[1]);
  assert.ok(runners.length>0&&runners.every(runner=>runner==='ubuntu-24.04'),'Endurance OS target changed');
  const start='      - name: Configure isolated pinned Chromium\n',end='      - name: Reuse exact main evidence or run 1000 browser cycles per lab\n';
  assert.equal(workflow.split(start).length,2,'explicit provisioning start required');
  const provisioning=workflow.split(start)[1];assert.equal(provisioning.split(end).length,2,'explicit provisioning end required');
  // Only the new admission guard may differ from the exact original provisioning
  // block. Runtime options, install commands, cache keys and preflight stay bound.
  const originalProvisioning=provisioning.split(end)[0]
    .replaceAll("        if: steps.historical.outputs.historical-reused != 'true'\n",'')
    .replaceAll("if: steps.historical.outputs.historical-reused != 'true' && ",'if: ');
  assert.equal(hash(originalProvisioning),PROVISIONING_SHA256,'Endurance browser provisioning target changed');
  const steps=workflow.split(/(?=^      - )/m),execution=steps.filter(step=>/^        id: endurance\s*$/m.test(step));
  assert.equal(execution.length,1,'explicit Endurance execution step required');
  const historical=steps.filter(step=>/^        id: historical\s*$/m.test(step));
  assert.equal(historical.length,1,'explicit Endurance historical step required');
  const env=(step,key)=>{
    const rows=[...step.matchAll(new RegExp('^          '+key+': (.+)$','gm'))];
    assert.equal(rows.length,1,'one declared '+key+' required');return rows[0][1];
  };
  const seed="${{ inputs.seed || '7337' }}";
  assert.equal(env(execution[0],'LAB_ENDURANCE_SEED'),seed,'Endurance execution seed target changed');
  assert.equal(env(historical[0],'LAB_ENDURANCE_SEED'),seed,'Endurance historical seed target changed');
  assert.equal(env(execution[0],'NODE_PATH'),'${{ runner.temp }}/flight-browser/node_modules','Endurance module-resolution target changed');
  assert.equal(env(execution[0],'LAB_ENDURANCE_FORCE_FULL'),'${{ inputs.full_run == true }}','Endurance manual override changed');
  assert.equal(env(historical[0],'LAB_ENDURANCE_FORCE_FULL'),"${{ github.event_name == 'workflow_dispatch' && inputs.full_run == true }}",'Endurance historical override changed');
  function invocation(step){
    const flat=step.replace(/\\\r?\n[ \t]*/g,' '),rows=[...flat.matchAll(/^          (node scripts\/lab-endurance-cache\.mjs[^\n]*)$/gm)];
    assert.equal(rows.length,1,'one native Endurance invocation required');return rows[0][1].replace(/[ \t]+/g,' ').trim();
  }
  const arguments_=' "--group=${{ matrix.group }}" --iterations=1000 "--seed=$LAB_ENDURANCE_SEED"';
  assert.equal(invocation(execution[0]),'node scripts/lab-endurance-cache.mjs'+arguments_,'Endurance execution arguments changed');
  assert.equal(invocation(historical[0]),'node scripts/lab-endurance-cache.mjs --historical-pinned'+arguments_,'Endurance historical arguments changed');
  const groups=[...workflow.matchAll(/^        group: \[([^\]]+)\]\s*$/gm)];
  assert.equal(groups.length,1,'one Endurance group matrix required');
  assert.deepEqual(groups[0][1].split(',').map(value=>value.trim()).sort(),['combat','creator','racing','visual'],'Endurance workload inventory changed');
  assert.doesNotMatch(workflow,/\b(?:NODE_OPTIONS|executablePath|PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)\b/,'unqualified Endurance runtime override');
  return {kind:'HISTORICAL_PINNED',executionTarget:structuredClone(target)};
}

export function qualifyHistoricalEndurance({entry,record,receipt,archive,inputs,policy,sourceRows,requestedEnvironment,run,pr,artifact}){
  assert.equal(entry.schema,ENDURANCE_ADMISSION_SCHEMA);assert.equal(entry.status,'ADMITTED');
  assert.equal(entry.governanceModel,OWNER_CONTROLLED_MODEL);assert.equal(entry.environmentScope,'HISTORICAL_PINNED');
  assert.deepEqual(entry.producer,{repository:REPOSITORY,workflow:WORKFLOW,run:'45392966405',attempt:'1',sha:PRODUCER,tree:TREE,mergedPR:158});
  assert.equal(run.id,45392966405);assert.equal(run.run_attempt,1);assert.equal(run.head_sha,PRODUCER);
  assert.equal(run.repository?.full_name,REPOSITORY);assert.equal(run.path,WORKFLOW);assert.equal(run.head_branch,'main');
  assert.equal(run.status,'completed');assert.equal(run.conclusion,'success');assert.equal(run.event,'push');
  assert.equal(pr.number,158);assert.equal(pr.merged,true);assert.ok(mergedPRForRun(pr,run),'original merged PR provenance');
  assert.equal(artifact.id,record.artifactId);assert.equal(artifact.digest,'sha256:'+record.sha256);
  assert.equal(artifact.name,`lab-endurance-main-${inputs.plan.group}-45392966405-1`);
  assert.equal(artifact.workflow_run.id,run.id);assert.equal(artifact.workflow_run.head_sha,PRODUCER);assert.equal(artifact.workflow_run.head_branch,'main');
  assert.equal(receipt.kind,'qsol.vanillajs.lab-endurance-execution.v1');assert.equal(receipt.executed,true);
  for(const [key,value] of Object.entries({repository:REPOSITORY,workflow:WORKFLOW,run:'45392966405',attempt:'1',sha:PRODUCER,ref:'refs/heads/main',event:'push'}))assert.equal(receipt[key],value,'historical '+key);
  assert.equal(identity(receipt),record.receiptIdentity,'complete original receipt changed');
  assert.equal(identity(receipt.report),record.reportIdentity,'complete original report changed');
  assert.equal(identity(receipt.inputs),receipt.fingerprint,'original execution identity changed');
  assert.ok(reportComplete(receipt.report,receipt.inputs,PRODUCER),'incomplete original report');
  assert.deepEqual(receipt.inputs.plan,inputs.plan,'historical workload plan differs');
  assert.deepEqual(Object.fromEntries(inputs.harness.map(row=>[row.path,row.sha256])),EXECUTION_PINS,'historical execution harness domain changed');
  assert.deepEqual(requestedEnvironment,receipt.inputs.environment,'requested historical environment changed');
  assert.deepEqual(inputs.environment,requestedEnvironment,'candidate observation environment changed');
  assert.equal(archive.inputArchiveSHA256,entry.inputArchive.sha256,'original package artifact changed');
  assert.equal(archive.packageManifestSHA256,receipt.inputs.packageManifestSHA256,'original package/report mismatch');
  assert.equal(record.packageManifestSHA256,receipt.inputs.packageManifestSHA256);
  // Reject a changed group member before applying today's executable pins to
  // archived bytes. Matching paths alone never admit an incomplete closure.
  const prior=new Map(archive.packageFiles.map(file=>[file.path,file.sha256]));
  for(const file of inputs.runtime)
    assert.equal(prior.get(file.path),file.sha256,'historical runtime differs at '+file.path);
  const sources=Object.fromEntries(Object.entries(archive.packageSources).map(([path,value])=>[path,Buffer.from(value,'base64')]));
  const original=dependencyClosure({files:archive.packageFiles,sources,plan:inputs.plan,policy});
  assert.deepEqual(original.runtime,inputs.runtime,'historical runtime closure changed');
  assert.deepEqual(original.edges,inputs.dependencyEdges,'historical dependency edges changed');
  assert.deepEqual(original.audits,inputs.dependencyAudits,'historical executable qualification changed');
  const projected=manifestObservation(Buffer.from(JSON.stringify(archive.packageManifest)),sources['offline/register.js']);
  assert.deepEqual(projected,inputs.manifestObservation,'manifest functional observation changed');
  const sourceMap=new Map(sourceRows.map(row=>[row.path,row]));
  assert.ok(sources['MODULES.json'],'original module catalogue required');
  assert.deepEqual(sourceMap.get('MODULES.json'),{path:'MODULES.json',sha256:hash(sources['MODULES.json']),gitBlob:gitBlob(sources['MODULES.json'])},'original catalogue source identity changed');
  const originalCatalogue=catalogueProjection(JSON.parse(sources['MODULES.json']),original.runtime);
  assert.deepEqual(inputs.catalogue,originalCatalogue,'historical module catalogue contract changed');
  for(const row of [...receipt.inputs.harness,...inputs.harness,...inputs.sourceBindings,...inputs.requirements]){
    assert.ok(safe(row.path),'unsafe historical source path');
    assert.deepEqual(sourceMap.get(row.path),row,'producer source identity changed: '+row.path);
  }
  assert.ok(Array.isArray(entry.buildBindings)&&entry.buildBindings.length>0,'explicit original build provenance required');
  const buildBindings=entry.buildBindings.map(row=>{const original=sourceMap.get(row.path);assert.deepEqual(original,row,'missing/changed original builder source');return original;});
  const originalProjection={...inputs,catalogue:originalCatalogue,packageManifestSHA256:archive.packageManifestSHA256,buildBindings};
  assert.equal(executionFingerprint(originalProjection),executionFingerprint(inputs));
  return {status:'REUSED',executed:false,cycles:0,environmentScope:'HISTORICAL_PINNED',
    governanceModel:OWNER_CONTROLLED_MODEL,humanReview:false,domain:ENDURANCE_DOMAIN,
    projectionFingerprint:executionFingerprint(originalProjection),originalProjection,
    reason:'Explicit owner admission: unchanged source observations in the original pinned endurance environment',
    limitations:entry.limitations,performance:'ARCHIVAL; no current timing, screenshot or current-platform PASS claim',
    artifact:record.artifactId,artifactSHA256:record.sha256,inputArchiveSHA256:archive.inputArchiveSHA256,
    originalReceiptIdentity:record.receiptIdentity,originalReportIdentity:record.reportIdentity,
    producerTree:TREE,producerURL:`https://github.com/${REPOSITORY}/actions/runs/45392966405`,
    receipt};
}

export async function historicalEnduranceAdmission({root,inputs,requestedEnvironment,registry}={}){
  assert.ok(root&&inputs&&requestedEnvironment,'explicit root, current inputs and requested environment required');
  registry??=JSON.parse(await readFile(join(root,'scripts/owner-evidence-admissions.json'),'utf8'));
  assert.equal(registry.schema,'qsol.vanillajs.owner-evidence-admissions.v1');
  const entry=registry.endurance,record=entry?.records?.[inputs.plan.group];
  const workflow=await readFile(join(root,WORKFLOW),'utf8');
  let sourceBridge;
  if(workflow.includes("bun-version: '1.4.5'")){
    sourceBridge=await readBunHistoricalBridge({root,workflow:WORKFLOW,originalEnvironment:requestedEnvironment});
    enduranceDeclaredTarget(workflow,registry.flight.executionTarget,sourceBridge);
  }
  assert.ok(record,'no explicit owner endurance admission for group');
  for(const path of [record.path,entry.inputArchive.path])assert.ok(safe(path),'unsafe admitted archive path');
  const bytes=await readFile(join(root,record.path));assert.equal(hash(bytes),record.sha256,'admitted original artifact digest');
  const receipt=unpackArtifact(bytes,'sha256:'+record.sha256);
  async function evidence(record){
    assert.ok(record&&safe(record.path),'unsafe/missing historical evidence binding');
    const bytes=await readFile(join(root,record.path));assert.equal(hash(bytes),record.sha256,'historical evidence digest');return JSON.parse(bytes);
  }
  const run=await evidence(entry.runRecord),discovery=await evidence(entry.producerRecord),metadata=await evidence(entry.artifactMetadata);
  const pr=discovery.responses?.['pulls/158'],artifact=metadata.artifacts?.find(row=>row.id===record.artifactId);
  assert.ok(pr&&artifact,'original artifact and merged PR metadata required');
  // Reject target mismatches before reading the larger original package.
  assert.deepEqual(requestedEnvironment,receipt.inputs.environment,'requested historical environment changed');
  assert.deepEqual(inputs.environment,requestedEnvironment,'candidate observation environment changed');
  const parsed=spawnSync('python3',['scripts/read-flight-owner-archive.py','--input',entry.inputArchive.path,'--contents'],
    {cwd:root,encoding:'utf8',maxBuffer:32*1024*1024,timeout:20000});
  assert.ifError(parsed.error);assert.equal(parsed.status,0,'original package archive rejected: '+parsed.stderr);
  const archive=JSON.parse(parsed.stdout);
  const command=args=>{
    const result=spawnSync('git',args,{cwd:root,maxBuffer:4*1024*1024,timeout:10000});
    assert.ifError(result.error);assert.equal(result.status,0,'original Git object unavailable');return result.stdout;
  };
  assert.equal(command(['rev-parse',PRODUCER+'^{tree}']).toString().trim(),TREE,'producer tree identity');
  const paths=[...new Set(['MODULES.json',...[...receipt.inputs.harness,...inputs.harness,...inputs.sourceBindings,...entry.buildBindings,...inputs.requirements].map(row=>row.path)])];
  const sourceRows=paths.map(path=>{
    assert.ok(safe(path),'unsafe historical source path');const bytes=command(['show',PRODUCER+':'+path]);
    return {path,sha256:hash(bytes),gitBlob:gitBlob(bytes)};
  });
  const base=await readFile(join(root,'scripts/browser-reuse-policy.json'),'utf8');
  const policy=applyLiveProfile(base,JSON.parse(await readFile(join(root,'scripts/browser-cache-profile.json'),'utf8')));
  const projectedInputs=sourceBridge?{...inputs,sourceBindings:projectBunHistoricalRows(sourceBridge,inputs.sourceBindings),requirements:projectBunHistoricalRows(sourceBridge,inputs.requirements)}:inputs;
  const result=qualifyHistoricalEndurance({entry,record,receipt,archive,inputs:projectedInputs,policy,sourceRows,requestedEnvironment,run,pr,artifact});
  return sourceBridge?{...result,sourceBridge,candidateInputIdentity:identity(inputs),environmentScope:BUN_BRIDGE_DOMAIN}:result;
}
