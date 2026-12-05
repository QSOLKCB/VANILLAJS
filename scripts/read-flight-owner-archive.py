#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Read bounded archived Flight data without extraction or executing archive code."""
import argparse, base64, hashlib, io, json, pathlib, stat, tarfile, zipfile

MAX_ARCHIVE=80*1024*1024
MAX_MEMBER=16*1024*1024
MAX_TOTAL=128*1024*1024
def sha(data):return hashlib.sha256(data).hexdigest()
def blob(data):return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
def loads(raw):
    def pairs(rows):
        result={}
        for key,value in rows:
            if key in result:raise ValueError('duplicate JSON key')
            result[key]=value
        return result
    return json.loads(raw,object_pairs_hook=pairs,parse_constant=lambda value:(_ for _ in ()).throw(ValueError('nonfinite JSON')))
def safe(name):
    if not isinstance(name,str) or not name or '\\' in name or name.startswith('/') or any(p in ('','.', '..') for p in name.rstrip('/').split('/')):
        raise ValueError('unsafe archive member')
    return name.rstrip('/')
def regular(path):
    p=pathlib.Path(path)
    if p.is_symlink() or not p.is_file() or p.stat().st_size>MAX_ARCHIVE:raise ValueError('nonregular/oversized archive')
    return p.read_bytes()
def zip_members(raw,maximum=4096):
    z=zipfile.ZipFile(io.BytesIO(raw));infos=z.infolist()
    if len(infos)>maximum or sum(i.file_size for i in infos)>MAX_TOTAL:raise ValueError('ZIP resource bound')
    names=set()
    for info in infos:
        name=safe(info.filename)
        if name in names or info.flag_bits&1 or info.file_size>MAX_MEMBER:raise ValueError('duplicate/encrypted/oversized ZIP member')
        names.add(name)
        mode=info.external_attr>>16
        if stat.S_ISLNK(mode):raise ValueError('ZIP symlink')
    return z,infos
def load(input_path,evidence_path=None,contents=False):
    raw=regular(input_path);z,infos=zip_members(raw)
    if [i.filename for i in infos]!=['flight-inputs.tgz']:raise ValueError('unexpected Flight input ZIP inventory')
    packed=z.read('flight-inputs.tgz');files={};names=set();total=0
    with tarfile.open(fileobj=io.BytesIO(packed),mode='r:gz') as t:
        for i,member in enumerate(t):
            if i>=4096:raise ValueError('tar member bound')
            name=safe(member.name)
            if name in names:raise ValueError('duplicate tar member')
            names.add(name)
            if member.isdir():continue
            if not member.isfile() or member.size>MAX_MEMBER:raise ValueError('nonregular/oversized tar member')
            total+=member.size
            if total>MAX_TOTAL:raise ValueError('tar expanded-byte bound')
            data=t.extractfile(member).read(MAX_MEMBER+1)
            if len(data)!=member.size:raise ValueError('tar truncated member')
            files[name]=data
    manifest_raw=files['dist/manifest.json'];manifest=loads(manifest_raw);inventory=manifest['files']
    if not isinstance(inventory,list) or len(inventory)>4096:raise ValueError('manifest inventory bound')
    paths=[safe(row['path']) for row in inventory]
    if len(set(paths))!=len(paths) or set('dist/'+p for p in paths)!={p for p in files if p.startswith('dist/') and p!='dist/manifest.json'}:
        raise ValueError('archive package inventory differs from manifest')
    rows=[];sources={}
    for row in inventory:
        data=files['dist/'+row['path']]
        if len(data)!=row['bytes'] or sha(data)!=row['sha256']:raise ValueError('archive package digest mismatch')
        rows.append({'path':row['path'],'bytes':len(data),'sha256':sha(data),'gitBlob':blob(data)})
        if contents:sources[row['path']]=base64.b64encode(data).decode()
    plan_raw=files['plan.json'];plan=loads(plan_raw)
    environments={json.dumps(p['inputs']['environment'],sort_keys=True) for p in plan['profiles'].values()}
    if len(environments)!=1:raise ValueError('unequal archived profile environments')
    result={'inputArchiveSHA256':sha(raw),'inputTGZSHA256':sha(packed),'packageManifestSHA256':sha(manifest_raw),
      'packageManifest':manifest,'packageFiles':rows,'plan':{'sha256':sha(plan_raw),'source':plan['source'],
      'workflow':plan['workflow'],'authority':plan['authority'],'environment':loads(next(iter(environments))),
      'decisions':plan['plan'],'profiles':{key:{'fingerprint':value['fingerprint'],'issues':value['issues']} for key,value in plan['profiles'].items()}}}
    if contents:result['packageSources']=sources
    if evidence_path:
        evidence_raw=regular(evidence_path);evidence,entries=zip_members(evidence_raw)
        prefix='VANILLAJS/VANILLAJS/'
        if evidence.read(prefix+'plan.json')!=plan_raw:raise ValueError('input/evidence plan substitution')
        result['evidenceArchiveSHA256']=sha(evidence_raw);result['checks']=[];result['evidenceInventory']=[]
        for entry in entries:
            if entry.is_dir():continue
            data=evidence.read(entry)
            if len(data)!=entry.file_size:raise ValueError('truncated evidence member')
            result['evidenceInventory'].append({'path':entry.filename,'bytes':len(data),'sha256':sha(data)})
            if entry.filename.endswith('/checks.json'):result['checks'].append(loads(data))
    return result
def members(archive_path,selected):
    if not selected or len(selected)>32 or len(set(selected))!=len(selected):raise ValueError('invalid selected JSON inventory')
    for name in selected:safe(name)
    raw=regular(archive_path);z,infos=zip_members(raw);result={'archiveSHA256':sha(raw),'inventory':[],'members':{}}
    for info in infos:
        if info.is_dir():continue
        data=z.read(info)
        if len(data)!=info.file_size:raise ValueError('truncated ZIP member')
        row={'path':info.filename,'bytes':len(data),'sha256':sha(data)};result['inventory'].append(row)
        if info.filename in selected:result['members'][info.filename]={'bytes':len(data),'sha256':sha(data),'json':loads(data)}
    if set(result['members'])!=set(selected):raise ValueError('selected JSON member missing')
    return result
def main():
    parser=argparse.ArgumentParser(description=__doc__);source=parser.add_mutually_exclusive_group(required=True);source.add_argument('--input');source.add_argument('--archive')
    parser.add_argument('--evidence');parser.add_argument('--contents',action='store_true');parser.add_argument('--member',action='append',default=[])
    args=parser.parse_args()
    if args.archive and (args.evidence or args.contents) or args.input and args.member:parser.error('incompatible archive modes')
    result=members(args.archive,args.member) if args.archive else load(args.input,args.evidence,args.contents)
    print(json.dumps(result,separators=(',',':')))
if __name__=='__main__':main()
