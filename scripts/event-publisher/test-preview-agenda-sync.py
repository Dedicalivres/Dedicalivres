import importlib.util
import unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('sync',Path(__file__).with_name('preview-agenda-sync.py'))
sync=importlib.util.module_from_spec(spec);spec.loader.exec_module(sync)
class Guard(unittest.TestCase):
    def test_new(self):
        self.assertEqual(sync.guard({'a':{}},{'a':{},'b':{}},{},{'a':'x','b':'y'}),{'b'})
    def test_remove_edit_block(self):
        for new in ({},{'a':{'changed':True}}):
            with self.assertRaises(ValueError):sync.guard({'a':{}},new,{}, {})
    def test_private_rejected(self):
        with self.assertRaises(ValueError):sync.rows_by_id([{'id':'a','validated':False,'rejected':False}])
    def test_duplicate_rejected(self):
        r={'id':'01234567-0123-0123-0123-012345678901','validated':True,'rejected':False}
        with self.assertRaises(ValueError):sync.rows_by_id([r,r])
    def test_source_edit_block(self):
        with self.assertRaises(ValueError):sync.guard({'a':{}},{'a':{}},{'a':'old'},{'a':'new'})
    def test_capture_changes_not_material(self):
        a='data-as-of="2026-12-25" "dateModified":"2026-12-25" Dernière actualisation de ce catalogue : <time datetime="2026-12-25">25 décembre 2026</time> (capture publique à 12:30 UTC).'
        b=a.replace('2026-12-25','2026-12-26').replace('25 décembre','26 décembre').replace('12:30','16:00')
        self.assertEqual(sync.material_markup(a),sync.material_markup(b))
if __name__=='__main__':unittest.main()
