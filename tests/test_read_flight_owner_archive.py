# SPDX-License-Identifier: Apache-2.0
import importlib.util, io, json, pathlib, stat, subprocess, sys, tarfile, tempfile, unittest, zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('flight_archive',ROOT/'scripts/read-flight-owner-archive.py')
reader=importlib.util.module_from_spec(spec);spec.loader.exec_module(reader)
class ArchiveReaderTests(unittest.TestCase):
    def zip(self,path,rows):
        with zipfile.ZipFile(path,'w') as archive:
            for name,data in rows:archive.writestr(name,data)
    def test_actual_original_package_is_read_as_data(self):
        data=reader.load(ROOT/'evidence/CI-INVARIANT-002/14919427452.zip')
        self.assertEqual(len(data['packageFiles']),1107)
        self.assertEqual(data['plan']['source']['sha'],'3a825cfb1b4eb674e299a6ae4f0fbecb47dbdfff')
        self.assertNotIn('packageSources',data)
    def test_selected_json_duplicate_keys_and_nonfinite_values_reject(self):
        with tempfile.TemporaryDirectory() as folder:
            path=pathlib.Path(folder)/'data.zip'
            for data in ['{"x":1,"x":2}','{"x":NaN}','{"x":Infinity}']:
                self.zip(path,[('report.json',data)])
                with self.assertRaises(ValueError):reader.members(path,['report.json'])
            self.zip(path,[('report.json','{"status":"ARCHIVAL"}')])
            self.assertEqual(reader.members(path,['report.json'])['members']['report.json']['json']['status'],'ARCHIVAL')
            with self.assertRaises(ValueError):reader.members(path,['missing.json'])
    def test_zip_path_traversal_symlink_duplicate_and_size_bounds_reject(self):
        with tempfile.TemporaryDirectory() as folder:
            path=pathlib.Path(folder)/'data.zip'
            for name in ['../escape','/absolute','a/../escape','a\\b']:
                self.zip(path,[(name,'{}')])
                with self.assertRaises(ValueError):reader.members(path,['report.json'])
            info=zipfile.ZipInfo('report.json');info.create_system=3;info.external_attr=(stat.S_IFLNK|0o777)<<16
            self.zip(path,[(info,'target')])
            with self.assertRaises(ValueError):reader.members(path,['report.json'])
            self.zip(path,[('report.json','{}'),('report.json','{}')])
            with self.assertRaises(ValueError):reader.members(path,['report.json'])
            limit=reader.MAX_MEMBER
            try:
                reader.MAX_MEMBER=1;self.zip(path,[('report.json','{}')])
                with self.assertRaises(ValueError):reader.members(path,['report.json'])
            finally:reader.MAX_MEMBER=limit
    def test_tar_links_and_traversal_are_never_extracted(self):
        with tempfile.TemporaryDirectory() as folder:
            path=pathlib.Path(folder)/'input.zip'
            for kind,name in [(tarfile.SYMTYPE,'dist/link'),(tarfile.REGTYPE,'../escape')]:
                packed=io.BytesIO()
                with tarfile.open(fileobj=packed,mode='w:gz') as tar:
                    item=tarfile.TarInfo(name);item.type=kind;item.linkname='/external';item.size=0;tar.addfile(item,io.BytesIO())
                self.zip(path,[('flight-inputs.tgz',packed.getvalue())])
                with self.assertRaises(ValueError):reader.load(path)
                self.assertEqual(sorted(p.name for p in pathlib.Path(folder).iterdir()),['input.zip'])
    def test_standalone_selected_inventory_and_aggregate_limits_reject(self):
        with tempfile.TemporaryDirectory() as folder:
            path=pathlib.Path(folder)/'data.zip'
            self.zip(path,[('report.json','{}'),('unselected.bin','abc')])
            for selected in [[],['report.json','report.json'],['../report.json'],[str(i)+'.json' for i in range(33)]]:
                with self.assertRaises(ValueError):reader.members(path,selected)
            # Unselected members are still included in the expanded-byte budget.
            total=reader.MAX_TOTAL
            try:
                reader.MAX_TOTAL=4
                with self.assertRaises(ValueError):reader.members(path,['report.json'])
            finally:reader.MAX_TOTAL=total
            archive=reader.MAX_ARCHIVE
            try:
                reader.MAX_ARCHIVE=1
                with self.assertRaises(ValueError):reader.members(path,['report.json'])
            finally:reader.MAX_ARCHIVE=archive
            with self.assertRaises(ValueError):reader.zip_members(path.read_bytes(),maximum=1)
    def test_standalone_cli_returns_only_selected_json_and_rejects_malformed_data(self):
        with tempfile.TemporaryDirectory() as folder:
            path=pathlib.Path(folder)/'data.zip'
            self.zip(path,[('report.json','{"status":"ARCHIVAL"}'),('unselected.bin','not JSON')])
            args=[sys.executable,str(ROOT/'scripts/read-flight-owner-archive.py'),'--archive',str(path),'--member','report.json']
            process=subprocess.run(args,capture_output=True,text=True,timeout=10)
            self.assertEqual(process.returncode,0,process.stderr)
            data=json.loads(process.stdout)
            self.assertEqual(set(data['members']),{'report.json'})
            self.assertEqual(len(data['inventory']),2)
            self.assertEqual(data['archiveSHA256'],reader.sha(path.read_bytes()))
            self.zip(path,[('report.json','{"nested":{"value":1,"value":2}}')])
            process=subprocess.run(args,capture_output=True,text=True,timeout=10)
            self.assertNotEqual(process.returncode,0)
            self.assertEqual(process.stdout,'')
            self.assertEqual(sorted(p.name for p in pathlib.Path(folder).iterdir()),['data.zip'])
if __name__=='__main__':unittest.main()
