#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Install only pinned browser-tool archives; no resolver, scripts or browser launch."""
import argparse
import base64
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import re
import shutil
import stat
import sys
import tarfile
import tempfile
import urllib.request

ROOT=Path(__file__).resolve().parent.parent
PINS=ROOT/'scripts/browser-tooling-pins.json'
VERSIONS={'playwright':'1.64.0','playwright-core':'1.64.0','@napi-rs/canvas':'0.1.100','@napi-rs/canvas-linux-x64-gnu':'0.1.100'}
PROFILES={'browser':['playwright','playwright-core'],'film':list(VERSIONS)}
CANVAS_OPTIONAL={name:'0.1.100' for name in ('@napi-rs/canvas-'+suffix for suffix in [
    'linux-x64-gnu','darwin-x64','win32-x64-msvc','win32-arm64-msvc','linux-arm-gnueabihf',
    'linux-x64-musl','linux-arm64-gnu','linux-arm64-musl','darwin-arm64','android-arm64','linux-riscv64-gnu'])}
MAX_ARCHIVE=64*1024*1024
MAX_CONTENT=192*1024*1024
MAX_FILES=2048
MAX_TAR_BYTES=MAX_CONTENT+MAX_FILES*2048

def require(value,message):
    if not value: raise ValueError(message)

def sha256(data):return hashlib.sha256(data).hexdigest()

def safe_path(value):
    return isinstance(value,str) and bool(re.fullmatch(r'[A-Za-z0-9_./@+\-]+',value)) and not value.startswith('/') and all(p not in ('','.','..') for p in value.split('/'))

def read_json(data):
    def unique(pairs):
        result={}
        for key,value in pairs:
            require(key not in result,'duplicate JSON key');result[key]=value
        return result
    return json.loads(data,object_pairs_hook=unique,parse_constant=lambda _:(_ for _ in ()).throw(ValueError('nonfinite JSON')))

def validate_pins(pins):
    require(pins.get('schema')=='qsol.vanillajs.browser-tooling-pins.v1','unknown tool pin schema')
    require(pins.get('platform')=={'os':'linux','arch':'x64','libc':'glibc'},'unqualified tool platform')
    require(pins.get('profiles')==PROFILES,'unqualified dependency profiles')
    rows=pins.get('packages');require(isinstance(rows,list) and len(rows)==4,'exact four-package inventory required')
    require({r.get('name') for r in rows}==set(VERSIONS),'unknown or missing pinned package')
    for row in rows:
        name=row['name'];version=VERSIONS[name];base=name.rsplit('/',1)[-1]
        require(row.get('version')==version,'unqualified package version')
        require(row.get('dependencies')==({'playwright-core':'1.64.0'} if name=='playwright' else {}),'unqualified package dependency')
        require(row.get('optionalDependencies')==(CANVAS_OPTIONAL if name=='@napi-rs/canvas' else {}),'unqualified optional dependency')
        require(row.get('license')==('Apache-2.0' if name.startswith('playwright') else 'MIT'),'unqualified package license')
        require(row.get('url')==f'https://registry.npmjs.org/{name}/-/{base}-{version}.tgz','unqualified archive URL')
        require(safe_path(row.get('archiveName')) and '/' not in row['archiveName'],'unsafe local archive name')
        require(type(row.get('bytes')) is int and 0<row['bytes']<=MAX_ARCHIVE,'archive byte bound')
        require(bool(re.fullmatch('[a-f0-9]{64}',row.get('sha256',''))),'invalid archive hash')
        require(bool(re.fullmatch(r'sha512-[A-Za-z0-9+/]{86}==',row.get('integrity',''))),'invalid archive integrity')
        files=row.get('files');require(isinstance(files,list) and 0<len(files)<=MAX_FILES,'file inventory bound')
        require(len({r.get('path') for r in files})==len(files),'duplicate pinned file')
        total=0
        for item in files:
            require(safe_path(item.get('path')),'unsafe pinned file')
            require(type(item.get('bytes')) is int and 0<=item['bytes']<=MAX_ARCHIVE,'file byte bound')
            require(bool(re.fullmatch('[a-f0-9]{64}',item.get('sha256',''))) and type(item.get('executable')) is bool,'invalid pinned file identity')
            total+=item['bytes']
        require(total<=MAX_CONTENT and any(r['path']=='package.json' for r in files),'package content bound or missing metadata')
    return {row['name']:row for row in rows}

def admit_archive(data,row):
    require(len(data)==row['bytes'] and len(data)<=MAX_ARCHIVE,'archive length differs')
    require(sha256(data)==row['sha256'],'archive SHA-256 differs')
    require('sha512-'+base64.b64encode(hashlib.sha512(data).digest()).decode()==row['integrity'],'archive SHA-512 differs')
    # Bound decompression before tarfile parses even a PAX/long-name header.
    # File-size checks alone cannot bound attacker-controlled metadata headers.
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as stream:expanded=stream.read(MAX_TAR_BYTES+1)
    require(len(expanded)<=MAX_TAR_BYTES,'expanded tar stream exceeds bound')
    contents={};seen=set();total=0
    with tarfile.open(fileobj=io.BytesIO(expanded),mode='r:') as archive:
        for member in archive:
            require(len(seen)<MAX_FILES,'archive member count exceeds bound')
            name=member.name.rstrip('/') if member.isdir() else member.name
            require(safe_path(name) and (name=='package' or name.startswith('package/')),'unsafe archive member')
            require(name not in seen,'duplicate archive member');seen.add(name)
            require(member.isdir() or member.isfile(),'archive links and special files forbidden')
            if member.isdir():
                require(member.size==0,'nonempty directory archive header');continue
            path=name[len('package/'):];require(safe_path(path),'missing archive package prefix')
            require(0<=member.size<=MAX_ARCHIVE,'archive member exceeds bound');total+=member.size
            require(total<=MAX_CONTENT,'expanded package exceeds bound')
            with archive.extractfile(member) as stream:raw=stream.read(member.size+1)
            require(len(raw)==member.size,'truncated archive member')
            contents[path]=(raw,bool(member.mode&0o111))
    observed=[{'path':path,'bytes':len(raw),'sha256':sha256(raw),'executable':executable} for path,(raw,executable) in sorted(contents.items())]
    require(observed==row['files'],'complete archive member inventory differs')
    metadata=read_json(contents['package.json'][0])
    for key in ['name','version','license']:require(metadata.get(key)==row[key],'package '+key+' differs')
    require(metadata.get('dependencies',{})==row['dependencies'],'package dependency closure differs')
    require(metadata.get('optionalDependencies',{})==row['optionalDependencies'],'optional dependency inventory differs')
    return contents

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):raise ValueError('archive redirects are not admitted')

def download(row):
    request=urllib.request.Request(row['url'],headers={'User-Agent':'VANILLAJS-bounded-browser-tooling/1'})
    with urllib.request.build_opener(NoRedirect).open(request,timeout=30) as response:
        require(response.status==200 and response.url==row['url'],'archive endpoint changed')
        declared=response.headers.get('Content-Length')
        require(declared is None or int(declared)==row['bytes'],'archive response length differs')
        data=response.read(row['bytes']+1)
    require(len(data)==row['bytes'],'archive download exceeds or misses bound')
    return data

def no_symlinks(path):
    for item in [*reversed(path.parents),path]:
        if item.exists() or item.is_symlink():require(not item.is_symlink(),'symlink in tooling path')

def external_root(root):
    root=Path(root);require(root.is_absolute(),'absolute external tooling root required')
    require('..' not in root.parts,'parent traversal in tooling root');no_symlinks(root)
    require(root!=ROOT and ROOT not in root.parents,'tool dependencies cannot enter the checkout')
    return root

def verify_installation(root,rows):
    modules=root/'node_modules';no_symlinks(modules)
    require(modules.is_dir(),'pinned node_modules absent')
    expected={f"{row['name']}/{item['path']}":item for row in rows for item in row['files']}
    observed=set();nodes=0
    def walk(directory):
        nonlocal nodes
        for item in directory.iterdir():
            nodes+=1;require(nodes<=MAX_FILES*2,'installed inventory exceeds bound')
            require(not item.is_symlink(),'installed symlink forbidden')
            if item.is_dir():walk(item);continue
            require(item.is_file(),'nonregular installed file')
            path=item.relative_to(modules).as_posix();require(path in expected,'unadmitted installed file')
            record=expected[path];info=item.stat()
            require(info.st_size==record['bytes'],'installed file length differs')
            require(bool(info.st_mode&0o111)==record['executable'],'installed executable mode differs')
            require(sha256(item.read_bytes())==record['sha256'],'installed file hash differs');observed.add(path)
    walk(modules);require(observed==set(expected),'installed file inventory incomplete')
    return len(observed)

def install(root,pins,profile='browser',fetch=download,verify_only=False):
    mapping=validate_pins(pins);require(profile in PROFILES,'unknown tooling profile')
    root=external_root(root);rows=[mapping[name] for name in PROFILES[profile]]
    if (root/'node_modules').exists() or (root/'node_modules').is_symlink():
        count=verify_installation(root,rows);return {'status':'VERIFIED','profile':profile,'packages':PROFILES[profile],'files':count,'browserLaunched':False}
    require(not verify_only,'pinned installation absent')
    root.mkdir(parents=True,exist_ok=True)
    stage=Path(tempfile.mkdtemp(prefix='.qsol-tooling-stage-',dir=root))
    try:
        for row in rows:
            for path,(raw,executable) in admit_archive(fetch(row),row).items():
                target=stage/'node_modules'/row['name']/path;target.parent.mkdir(parents=True,exist_ok=True)
                target.write_bytes(raw);target.chmod(0o755 if executable else 0o644)
        count=verify_installation(stage,rows)
        require(not (root/'node_modules').exists(),'tooling target appeared during admission')
        os.rename(stage/'node_modules',root/'node_modules')
        return {'status':'INSTALLED','profile':profile,'packages':PROFILES[profile],'files':count,'browserLaunched':False}
    finally:shutil.rmtree(stage)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',required=True);parser.add_argument('--with-canvas',action='store_true')
    parser.add_argument('--verify',action='store_true');parser.add_argument('--archives',type=Path)
    args=parser.parse_args()
    require(sys.platform=='linux' and platform.machine() in ('x86_64','AMD64') and platform.libc_ver()[0]=='glibc','only Linux x64 glibc tooling is qualified')
    raw=PINS.read_bytes();pins=read_json(raw)
    fetch=download
    if args.archives:
        def fetch(row):
            path=args.archives/row['archiveName'];no_symlinks(path)
            require(path.is_file() and path.stat().st_size==row['bytes'],'local archive absent or wrong size')
            return path.read_bytes()
    result=install(args.root,pins,'film' if args.with_canvas else 'browser',fetch,verify_only=args.verify)
    result.update({'pinManifestSHA256':sha256(raw),'nodeExecutableRequired':False,'npmRequired':False,'lifecycleScriptsExecuted':False})
    print(json.dumps(result,sort_keys=True))

if __name__=='__main__':
    try:main()
    except (ValueError,OSError,tarfile.TarError) as error:
        print('Pinned tooling admission FAILED: '+str(error),file=sys.stderr);sys.exit(1)
