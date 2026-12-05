# SPDX-License-Identifier: Apache-2.0
import base64
import copy
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('browser_tooling',ROOT/'scripts/browser-tooling.py')
tool=importlib.util.module_from_spec(spec);spec.loader.exec_module(tool)

def archive(entries):
    output=io.BytesIO()
    with tarfile.open(fileobj=output,mode='w:gz') as result:
        for name,data,kind in entries:
            row=tarfile.TarInfo(name);row.mode=0o644
            if kind=='link':row.type=tarfile.SYMTYPE;row.linkname='/outside'
            elif kind=='hardlink':row.type=tarfile.LNKTYPE;row.linkname='package/package.json'
            elif kind=='device':row.type=tarfile.CHRTYPE
            else:row.size=len(data)
            result.addfile(row,io.BytesIO(data) if row.isfile() else None)
    return output.getvalue()

def bind(row,data):
    row.update(bytes=len(data),sha256=tool.sha256(data),integrity='sha512-'+base64.b64encode(hashlib.sha512(data).digest()).decode())
    return row

def fixture():
    pins=tool.read_json(tool.PINS.read_bytes());downloads={}
    for row in pins['packages']:
        meta={key:row[key] for key in ['name','version','license','dependencies','optionalDependencies']}
        raw=json.dumps(meta).encode();data=archive([('package/package.json',raw,'file')]);bind(row,data)
        row['files']=[{'path':'package.json','bytes':len(raw),'sha256':tool.sha256(raw),'executable':False}]
        downloads[row['name']]=data
    return pins,downloads

class BrowserToolingTests(unittest.TestCase):
    def test_exact_registry_manifest_and_transitive_profiles(self):
        pins=tool.read_json(tool.PINS.read_bytes());mapping=tool.validate_pins(pins)
        self.assertEqual(len(mapping),4)
        self.assertEqual(sum(len(row['files']) for row in mapping.values()),188)
        self.assertEqual(mapping['playwright']['dependencies'],{'playwright-core':'1.64.0'})

    def test_atomic_install_and_cache_validation_need_no_resolver_or_scripts(self):
        pins,downloads=fixture()
        with tempfile.TemporaryDirectory() as parent:
            root=Path(parent)/'tools';fetch=lambda row:downloads[row['name']]
            result=tool.install(root,pins,'film',fetch)
            self.assertEqual(result['status'],'INSTALLED');self.assertFalse(result['browserLaunched'])
            self.assertEqual(tool.install(root,pins,'film',lambda _:self.fail('cache downloaded'))['status'],'VERIFIED')
            self.assertEqual(list(root.glob('.qsol-tooling-stage-*')),[])

    def test_modified_extra_missing_and_executable_cache_members_reject(self):
        for mutation in ['changed','extra','missing','mode']:
            pins,downloads=fixture()
            with tempfile.TemporaryDirectory() as parent:
                root=Path(parent)/'tools';tool.install(root,pins,fetch=lambda row:downloads[row['name']])
                path=root/'node_modules/playwright/package.json'
                if mutation=='changed':path.write_bytes(path.read_bytes().replace(b'playwright',b'playwrighX',1))
                elif mutation=='extra':(path.parent/'unadmitted.js').write_text('unexpected')
                elif mutation=='missing':path.unlink()
                else:path.chmod(0o755)
                before=sorted(str(p) for p in root.rglob('*'))
                with self.assertRaises(ValueError):tool.install(root,pins,fetch=lambda _:self.fail('invalid cache downloaded'))
                self.assertEqual(before,sorted(str(p) for p in root.rglob('*')))

    def test_failed_second_archive_rolls_back_every_staged_file(self):
        pins,downloads=fixture();downloads['playwright-core']+=b'forged'
        with tempfile.TemporaryDirectory() as parent:
            root=Path(parent)/'tools'
            with self.assertRaisesRegex(ValueError,'length'):tool.install(root,pins,fetch=lambda row:downloads[row['name']])
            self.assertEqual(list(root.iterdir()),[])

    def test_archive_digest_and_inventory_rejection(self):
        pins,downloads=fixture();row=pins['packages'][0];data=downloads[row['name']]
        for mutation in ['sha256','integrity','files']:
            changed=copy.deepcopy(row)
            if mutation=='sha256':changed['sha256']='0'*64
            elif mutation=='integrity':changed['integrity']='sha512-'+'A'*86+'=='
            else:changed['files'][0]['sha256']='0'*64
            with self.assertRaises(ValueError):tool.admit_archive(data,changed)

    def test_unsafe_tar_paths_links_devices_and_duplicates_reject(self):
        pins,_=fixture();row=pins['packages'][0]
        for path,kind in [('../escape','file'),('/absolute','file'),('package/../escape','file'),
                          ('package/a\\b','file'),('package/link','link'),('package/link','hardlink'),('package/device','device')]:
            data=archive([(path,b'bad',kind)])
            with self.assertRaises(ValueError):tool.admit_archive(data,bind(copy.deepcopy(row),data))
        data=archive([('package/a',b'a','file'),('package/a',b'b','file')])
        with self.assertRaisesRegex(ValueError,'duplicate'):tool.admit_archive(data,bind(copy.deepcopy(row),data))

    def test_member_count_and_expanded_size_bounds(self):
        pins,_=fixture();row=pins['packages'][0]
        data=archive([('package/'+str(i),b'a','file') for i in range(tool.MAX_FILES+1)])
        with self.assertRaisesRegex(ValueError,'member count'):tool.admit_archive(data,bind(copy.deepcopy(row),data))
        previous=tool.MAX_CONTENT
        try:
            tool.MAX_CONTENT=1;data=archive([('package/a',b'ab','file')])
            with self.assertRaisesRegex(ValueError,'expanded'):tool.admit_archive(data,bind(copy.deepcopy(row),data))
        finally:tool.MAX_CONTENT=previous
        previous=tool.MAX_TAR_BYTES
        try:
            tool.MAX_TAR_BYTES=1;data=archive([('package/a',b'ab','file')])
            with self.assertRaisesRegex(ValueError,'tar stream'):tool.admit_archive(data,bind(copy.deepcopy(row),data))
        finally:tool.MAX_TAR_BYTES=previous

    def test_metadata_identity_and_dependency_mismatch_reject(self):
        pins,downloads=fixture();row=copy.deepcopy(pins['packages'][0]);row['dependencies']={}
        with self.assertRaisesRegex(ValueError,'dependency closure'):tool.admit_archive(downloads[row['name']],row)

    def test_manifest_cannot_expand_resolver_scope_or_remote_origins(self):
        for mutate in [lambda p:p['packages'][0].update(version='latest'),
                       lambda p:p['packages'][0].update(url='https://attacker.invalid/archive.tgz'),
                       lambda p:p['packages'][0].update(dependencies={'unreviewed':'1'}),
                       lambda p:p['packages'][2]['optionalDependencies'].update({'unreviewed':'1'}),
                       lambda p:p['profiles']['browser'].append('unreviewed'),
                       lambda p:p['packages'][0]['files'][0].update(path='../escape')]:
            pins,_=fixture();mutate(pins)
            with self.assertRaises(ValueError):tool.validate_pins(pins)

    def test_checkout_relative_root_and_symlink_substitution_reject(self):
        for root in [Path('relative'),ROOT/'tooling']:
            with self.assertRaises(ValueError):tool.external_root(root)
        pins,downloads=fixture()
        with tempfile.TemporaryDirectory() as parent:
            root=Path(parent)/'tools';root.mkdir();outside=Path(parent)/'outside';outside.mkdir()
            (root/'node_modules').symlink_to(outside,target_is_directory=True)
            with self.assertRaisesRegex(ValueError,'symlink'):tool.install(root,pins,fetch=lambda _:self.fail('symlink downloaded'))

    def test_verify_only_does_not_create_installation(self):
        pins,_=fixture()
        with tempfile.TemporaryDirectory() as parent:
            root=Path(parent)/'missing'
            with self.assertRaisesRegex(ValueError,'absent'):tool.install(root,pins,verify_only=True)
            self.assertFalse(root.exists())

    def test_duplicate_nonfinite_json_and_redirects_reject(self):
        for raw in ['{"same":1,"same":2}','{"value":NaN}']:
            with self.assertRaises(ValueError):tool.read_json(raw)
        with self.assertRaisesRegex(ValueError,'redirects'):tool.NoRedirect().redirect_request(None,None,None,None,None,None)

if __name__=='__main__':unittest.main()
