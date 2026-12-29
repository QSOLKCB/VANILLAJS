# SPDX-License-Identifier: Apache-2.0
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from scripts import qualify_refinement as stage


class RefinementTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "reference"
        self.copy = self.root / "candidate"
        (self.source / "modules").mkdir(parents=True)
        for name in ["manifest.json", "LICENSE", "NOTICE", "modules/test.js"]:
            (self.source / name).write_bytes(name.encode())
        shutil.copytree(self.source, self.copy)

    def test_same_size_substitution_without_candidate_execution(self):
        stage.compare_tree(self.source, self.copy)
        (self.copy / "modules/test.js").write_bytes(b"x" * len("modules/test.js"))
        with self.assertRaisesRegex(ValueError, "file mismatch"):
            stage.compare_tree(self.source, self.copy)

    def test_missing_and_unexpected_members(self):
        (self.copy / "private").mkdir()
        with self.assertRaisesRegex(ValueError, "membership"):
            stage.compare_tree(self.source, self.copy)
        (self.copy / "private").rmdir()
        (self.copy / "LICENSE").unlink()
        with self.assertRaisesRegex(ValueError, "membership"):
            stage.compare_tree(self.source, self.copy)
        with self.assertRaisesRegex(ValueError, "metadata"):
            stage.archive(self.copy, self.root / "missing.zip")

    def test_link_to_expected_bytes_is_still_a_link(self):
        link = self.copy / "manifest.json"
        link.unlink()
        link.symlink_to(self.source / link.name)
        with self.assertRaisesRegex(ValueError, "file mismatch"):
            stage.compare_tree(self.source, self.copy)
        with self.assertRaisesRegex(ValueError, "regular file"):
            stage.archive(self.copy, self.root / "link.zip")
        link.unlink()
        shutil.copy(self.source / link.name, link)
        shutil.rmtree(self.copy / "modules")
        (self.copy / "modules").symlink_to(self.source / "modules")
        with self.assertRaisesRegex(ValueError, "directory required"):
            stage.compare_tree(self.source, self.copy)

    def test_archive_repeats_and_refuses_replacement(self):
        first, second = self.root / "first.zip", self.root / "second.zip"
        row = stage.archive(self.source, first)
        self.assertEqual(stage.archive(self.copy, second), row)
        self.assertEqual(first.read_bytes(), second.read_bytes())
        with zipfile.ZipFile(first) as bundle:
            self.assertEqual(bundle.namelist(), ["LICENSE", "NOTICE", "manifest.json", "modules/test.js"])
        with self.assertRaises(FileExistsError):
            stage.archive(self.source, first)
        with self.assertRaises(FileExistsError):
            stage.stage(self.copy)
        with self.assertRaisesRegex(ValueError, "outside dist"):
            stage.stage(stage.ROOT / "dist" / "out")

    def test_failed_build_never_writes_a_qualification_report(self):
        output = self.root / "out"
        with patch.object(stage, "rebuild", side_effect=ValueError("interrupted")):
            with self.assertRaisesRegex(ValueError, "interrupted"):
                stage.stage(output)
        self.assertFalse(output.exists())
