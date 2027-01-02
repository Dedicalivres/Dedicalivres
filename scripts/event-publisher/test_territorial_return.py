import unittest,sys,json,hashlib,re
from pathlib import Path
from collections import Counter
import importlib.util
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"scripts/event-publisher"))
from territorial_return import targets,target_for,nav,patch_page,generator_nav,PROTECTED,MARKER,BLOCK
class ReturnLink(unittest.TestCase):
 def setUp(self):
  self.t=targets(ROOT)
 def test_01_registry(self):
  self.assertEqual(len(self.t),26)
  self.assertEqual(len([k for k in self.t if not k[1]]),5)
 def test_02_target(self):
  cases=[("FR","Bretagne","/evenements-litteraires-bretagne"),("FR","Provence-Alpes-Côte d'Azur","/evenements-litteraires-provence-alpes-cote-azur"),("FR","Provence-Alpes-Côte d’Azur","/evenements-litteraires-provence-alpes-cote-azur"),("BE","Brabant wallon","/evenements-litteraires-wallonie"),("BE","Bruxelles-Capitale","/evenements-litteraires-bruxelles"),("CH","Vaud","/evenements-litteraires-vaud"),("CH","Valais","/evenements-litteraires-suisse"),("LU","Esch-sur-Alzette","/evenements-litteraires-luxembourg"),("MC","","/evenements-litteraires-monaco"),("FR","Unknown","/evenements-litteraires-france")]
  for c,r,p in cases:
   with self.subTest(c=c,r=r):self.assertEqual(target_for(self.t,c,r)[1],p)
  self.assertIsNone(target_for(self.t,"XX","Bretagne"))
 def test_03_markup(self):
  b=nav(target_for(self.t,"FR","Bretagne"));self.assertIn('href="/evenements-litteraires-bretagne"',b);self.assertNotIn(".html",b);self.assertIn("aria-label",b)
 def test_04_patch(self):
  a='<html><article id="event-detail" data-event-id="123">Contenu</article></html>'
  b=nav(target_for(self.t,"BE","Wallonie"));out=patch_page(a,"123",b);self.assertEqual(BLOCK.sub("",out),a);self.assertEqual(patch_page(out,"123",b),out)
  with self.assertRaises(ValueError):patch_page(a,"456",b)
  with self.assertRaises(ValueError):patch_page(a,"123","")
  with self.assertRaises(ValueError):patch_page(a,next(iter(PROTECTED)),b)
 def test_05_generator(self):
  new={"id":"00000000-0000-4000-8000-000000000123","pays":"France","departement":"Bretagne"}
  self.assertIn("bretagne",generator_nav(new,ROOT))
  for id in PROTECTED:self.assertEqual(generator_nav({**new,"id":id},ROOT),"")
  # Scope: known archives without a backfilled link stay unchanged.
  data=json.loads((ROOT/"docs/territoires/catalogue-public.json").read_text())["events"]
  old=next(x for x in data if (x.get("end_date") or x.get("start_date") or "")<"2027-01-02" and x["country_code"]=="FR")
  self.assertEqual(generator_nav({**new,"id":old["id"]},ROOT),"")
  future=next(x for x in data if (x.get("end_date") or x.get("start_date") or "")>="2027-01-02" and x["country_code"]=="FR")
  self.assertIn("href=",generator_nav({"id":future["id"],"pays":future["country_code"],"departement":future["region"]},ROOT))
 def test_06_publisher(self):
  spec=importlib.util.spec_from_file_location("gen",ROOT/"scripts/event-publisher/generate-events.py");m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
  e={"id":"00000000-0000-4000-8000-000000000123","_slug":"fixture-test","titre":"Rencontre fictive","type":"Salon","date_debut":"2027-02-01","date_fin":"2027-02-01","ville":"Rennes","departement":"Bretagne","pays":"France","lieu":"Bibliothèque","adresse":"","code_postal":"","auteurs":"","description":"Description fictive.","affiche":"","site":"","source":"","derniere_maj":""}
  for progressive in [False,True]:
   s=m.page_event(e,"https://dedicalivres.fr",progressive=progressive);self.assertEqual(s.count(MARKER),1);self.assertIn('href="/evenements-litteraires-bretagne"',s);self.assertIn("data-radar-cta",s)
if __name__=="__main__":unittest.main(verbosity=2)
