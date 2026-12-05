// SPDX-License-Identifier: Apache-2.0
// A replay of sealed API responses for input/admission regression only.
// It does not establish live workflow-token permissions or run any browser.
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {historicalWorkloadAdmission,archivalMeasurementAdmission} from '../../../scripts/ci-historical-workload.mjs';
import {OWNER_CONTROLLED_MODEL} from '../../../scripts/browser-receipt-authority.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const registry=JSON.parse(await readFile(root+'scripts/ci-owner-workload-admissions.json','utf8'));
const results=[];
for(const entry of registry.entries.filter(e=>['CONDITIONAL_OWNER_ADMISSION','CONDITIONAL_ARCHIVAL_ADMISSION'].includes(e.status))){
  const metadata=JSON.parse(await readFile(root+entry.metadata.path,'utf8'));
  const pr=entry.mergedPRMetadata?JSON.parse(await readFile(root+entry.mergedPRMetadata.path,'utf8')):null;
  const api=async path=>{
    if(path.endsWith('/actions/runs/'+entry.producer.run))return metadata.run;
    if(path.endsWith('/actions/jobs/'+entry.execution.jobId))return metadata.jobs.jobs.find(j=>j.id===entry.execution.jobId);
    if(path.endsWith('/actions/artifacts/'+entry.artifact.id))return metadata.artifacts.artifacts.find(a=>a.id===entry.artifact.id);
    if(path.endsWith('/pulls/'+entry.producer.mergedPR))return pr;
    throw Error('Unexpected retained metadata endpoint');
  };
  try{
    const result=entry.classification==='MEASUREMENT_PROGRAMME'
      ?await archivalMeasurementAdmission({root,entry,api})
      :await historicalWorkloadAdmission({root,entry,api,authority:{ok:true,governanceModel:OWNER_CONTROLLED_MODEL}});
    results.push({workflow:entry.workflow,result:'SOURCE_AND_RETAINED_EVIDENCE_CHECK_PASSED',simulatedDecision:result.status,cycles:result.cycles});
  }catch(error){results.push({workflow:entry.workflow,result:'FAILED',reason:error.message});process.exitCode=1;}
  console.log(JSON.stringify(results.at(-1)));
}
await writeFile(new URL('./retained-source-check.json',import.meta.url),JSON.stringify({
  scope:'Retained original metadata adapter regression. Authority is injected as a test fixture; live workflow-token authority is NOT tested. No browser execution.',
  results
},null,2)+'\n');
