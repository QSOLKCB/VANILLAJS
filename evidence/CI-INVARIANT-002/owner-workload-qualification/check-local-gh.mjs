// SPDX-License-Identifier: Apache-2.0
// Reads public repository metadata through existing local GitHub credentials.
// This credential domain is distinct from the actual GitHub Actions token.
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {historicalWorkloadAdmission,archivalMeasurementAdmission} from '../../../scripts/ci-historical-workload.mjs';
import {auditAuthority,OWNER_CONTROLLED_MODEL} from '../../../scripts/browser-receipt-authority.mjs';
import {ghReadOnly} from '../../../scripts/ci-authority-probe.mjs';
import {hash,identity} from '../../../scripts/browser-dependencies.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const registries=['scripts/ci-owner-workload-admissions.json','scripts/ci-small-workload-admissions.json'];
const entries=[],registryHashes=[];
for(const path of registries){
  const bytes=await readFile(root+path);registryHashes.push({path,sha256:hash(bytes)});
  entries.push(...JSON.parse(bytes).entries.filter(e=>['CONDITIONAL_OWNER_ADMISSION','CONDITIONAL_ARCHIVAL_ADMISSION'].includes(e.status)));
}
const endpoints=[],cache=new Map();
const api=async path=>{
  if(cache.has(path))return cache.get(path);
  if(cache.size>=100)throw Error('local metadata request limit reached');
  const pending=(async()=>{
    try{const value=ghReadOnly(path);endpoints.push({path,status:'READABLE',contentIdentity:identity(value)});return value;}
    catch(error){endpoints.push({path,status:'INACCESSIBLE',reason:error.message});throw error;}
  })();cache.set(path,pending);return pending;
};
const authority=await auditAuthority(api,{model:OWNER_CONTROLLED_MODEL});
console.log(JSON.stringify({credentialDomain:'LOCAL_CREDENTIAL_DOMAIN',authorityOK:authority.ok,configuredApprovalCount:authority.configuredApprovalCount??null,policyDigest:authority.policyDigest??null}));
const results=[];
for(const entry of entries){
  try{
    const result=entry.classification==='MEASUREMENT_PROGRAMME'
      ?await archivalMeasurementAdmission({root,entry,api})
      :await historicalWorkloadAdmission({root,entry,api,authority});
    results.push({workflow:entry.workflow,job:entry.job,result});
    console.log(JSON.stringify({workflow:entry.workflow,status:result.status,cycles:result.cycles}));
  }catch(error){results.push({workflow:entry.workflow,job:entry.job,result:{status:'NOT RUN',ok:false,reason:error.message,cycles:0}});process.exitCode=1;console.log(JSON.stringify(results.at(-1)));}
}
await writeFile(new URL('./local-gh-qualification.json',import.meta.url),JSON.stringify({
  schema:'qsol.vanillajs.local-owner-workload-qualification.v1',observedAt:new Date().toISOString(),
  credentialDomain:'LOCAL_CREDENTIAL_DOMAIN',scope:'Live read-only local GitHub metadata and actual package/source admission; actual Actions-token permissions and hosted CI are NOT established. Zero browser executions.',
  registryHashes,authority,endpoints,results
},null,2)+'\n');
