// SPDX-License-Identifier: Apache-2.0
// A missing witness is an outstanding obligation, never permission to replay archives.
export function executionDisposition({reuse=false,fullRun=false,event,ref}={}){
  if(fullRun===true&&event==='workflow_dispatch'&&ref==='refs/heads/main')return 'EXECUTE';
  return reuse===true?'REUSED':'NOT RUN';
}
export function browserEnvironment(environment){
  return Object.fromEntries(Object.entries(environment).filter(([key])=>
    !/^(?:GITHUB_TOKEN|GH_TOKEN|ACTIONS_RUNTIME_TOKEN|ACTIONS_ID_TOKEN_REQUEST_TOKEN)$/.test(key)));
}
