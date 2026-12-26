import os
import tempfile
from pathlib import Path
import json
import subprocess
import unittest
from verify_canonical_corpus import verify_corpus, BASE, INDEX

class GuardTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / "evenement").mkdir()
        (self.root / "docs/territoires").mkdir(parents=True)
        self.p = "evenement/a.html"
        self.archive = "evenement/archive.html"
        (self.root / self.p).write_text("a")
        (self.root / self.archive).write_text("old")
        (self.root / INDEX).write_text("index")
        (self.root / "docs/territoires/event-canonical-map.json").write_text(json.dumps({"id":self.p}))
        self.sitemap([INDEX, self.p])
        subprocess.run(["git","init","-q",str(self.root)],check=True)
        subprocess.run(["git","-C",str(self.root),"add","."],check=True)
        subprocess.run(["git","-C",str(self.root),"-c","user.name=Test","-c","user.email=test@example.invalid","commit","-qm","fixture"],check=True)
    def tearDown(self):
        self.temp.cleanup()
    def sitemap(self, names):
        (self.root/"sitemap-evenements.xml").write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join(f'<url><loc>{BASE+n}</loc></url>' for n in names)+'</urlset>')
    def check(self):
        return verify_corpus(self.root,self.root,{self.p})
    def test_existing_archive_retained(self):
        self.assertEqual(self.check(),(1,1,2))
    def test_archive_changed(self):
        (self.root/self.archive).write_text("changed")
        with self.assertRaises(SystemExit): self.check()
    def test_unindexed_new(self):
        (self.root/"evenement/new.html").write_text("new")
        with self.assertRaises(SystemExit): self.check()
    def test_archive_deleted(self):
        (self.root/self.archive).unlink()
        with self.assertRaises(SystemExit): self.check()
    def test_wrong_url_same_count(self):
        self.sitemap([INDEX,self.archive])
        with self.assertRaises(SystemExit): self.check()
    def test_duplicate(self):
        self.sitemap([INDEX,self.p,self.p])
        with self.assertRaises(SystemExit): self.check()
    def test_canonical_page_missing(self):
        (self.root/self.p).unlink()
        with self.assertRaises(SystemExit): self.check()

if __name__ == "__main__": unittest.main()
