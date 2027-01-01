import importlib.util,json,unittest,datetime as dt
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("watch",Path(__file__).with_name("event-watch-hosted.py"))
w=importlib.util.module_from_spec(spec);spec.loader.exec_module(w)
E={"id":"00000000-0000-4000-8000-000000000001","title":"Salon des livres","city":"Berné","start_date":"2027-01-09","end_date":None,"website":"https://festival.fr/annonce","validated":True,"rejected":False}
def obj(**changes):
    return {"@type":"Event","name":E["title"],"startDate":E["start_date"],"location":{"address":{"addressLocality":"Berné"}},"eventStatus":"https://schema.org/EventCancelled",**changes}
def html(*objects):return '<html><script type="application/ld+json">'+json.dumps({"@graph":objects})+'</script></html>'
def signals(*objects):return w.analyze(E,html(*objects),w.now())[0]
class Tests(unittest.TestCase):
    def test_exact_cancel(self):
        a=signals(obj());self.assertEqual(len(a),1);self.assertEqual(a[0]["field"],"cancelled");self.assertFalse(a[0]["silent_overwrite"]);self.assertEqual(len(a[0]["id"]),20);self.assertEqual(a[0]["id"],signals(obj())[0]["id"])
    def test_postponed(self):self.assertEqual(signals(obj(eventStatus="https://schema.org/EventPostponed"))[0]["field"],"postponed")
    def test_rescheduled(self):self.assertEqual(signals(obj(eventStatus="https://schema.org/EventRescheduled",startDate="2027-02-01",previousStartDate="2027-01-09"))[0]["new_value"],"2027-02-01")
    def test_other_date(self):self.assertFalse(signals(obj(startDate="2027-01-10")))
    def test_other_title(self):self.assertFalse(signals(obj(name="Autre salon")))
    def test_other_city(self):self.assertFalse(signals(obj(location={"address":{"addressLocality":"Paris"}})))
    def test_missing_city(self):self.assertFalse(signals(obj(location={"name":"Salle"})))
    def test_ambiguous(self):self.assertFalse(signals(obj(),obj(eventStatus="EventScheduled")))
    def test_unknown_status(self):self.assertFalse(signals(obj(eventStatus="EventMoved")))
    def test_no_explicit_status(self):self.assertFalse(signals(obj(eventStatus=None,startDate="2027-02-01",previousStartDate="2027-01-09")))
    def test_text_only(self):self.assertFalse(w.analyze(E,"<h1>Salon des livres annulé</h1>",w.now())[0])
    def test_date_strict(self):self.assertIsNone(w.day("2027-02-30"));self.assertIsNone(w.day("2027-01-09 bogus"))
    def test_url(self):
        for url in ["http://festival.fr/","https://127.0.0.1/x","https://a.internal/x","https://u:p@festival.fr/x","https://festival.fr:443/x","https://festival.fr/x?q=1","https://festival.fr/x#y","https://festival.fr/%0a","https://festival.fr\\x"]:self.assertIsNone(w.public_source(url),url)
        self.assertEqual(w.public_source(E["website"]),E["website"])
    def test_dns_private(self):
        for ip in ["127.0.0.1","169.254.169.254","10.0.0.1","::1","fc00::1","224.0.0.1"]:
            with patch.object(w.socket,"getaddrinfo",return_value=[(0,0,0,"",(ip,443))]):
                with self.assertRaises(ValueError):w.public_ips("festival.fr")
    def test_dns_mixed(self):
        with patch.object(w.socket,"getaddrinfo",return_value=[(0,0,0,"",("8.8.8.8",443)),(0,0,0,"",("127.0.0.1",443))]):
            with self.assertRaises(ValueError):w.public_ips("festival.fr")
    def test_only_public_catalogue(self):
        rows=[E,{**E,"id":"00000000-0000-4000-8000-000000000002","validated":False},{**E,"id":"00000000-0000-4000-8000-000000000003","start_date":"2026-01-09"}]
        a,_=w.qualified(rows,"2027-01-01",{E["id"]});self.assertEqual(a,[E])
    def test_budget(self):
        r=w.Reader();r.count=20
        with self.assertRaises(ValueError):r.get(E["website"])
    def test_scan_limit_and_no_changes(self):
        class R:
            count=1
            def get(self,url):self.count+=1;return html(obj(eventStatus="EventScheduled"))
        rows=[{**E,"id":f"00000000-0000-4000-8000-{i:012d}","website":f"https://festival{i}.fr/annonce"} for i in range(1,11)]
        r=w.scan(R(),rows,{e["id"] for e in rows},"2027-01-01",3,1,w.now())
        self.assertEqual(r["summary"]["monitored"],3);self.assertEqual(r["network_http"],4);self.assertFalse(r["publication"]);self.assertFalse(r["sqlite_write"]);self.assertEqual(r["changes"],[])
    def test_read_fail_is_not_cancel(self):
        class R:
            count=1
            def get(self,url):self.count+=1;raise ValueError("HTTP 404")
        r=w.scan(R(),[E],{E["id"]},"2027-01-01",1,0,w.now())
        self.assertFalse(r["changes"]);self.assertIn("404",r["coverage"][0]["result"])
    def test_explicit_heading(self):
        h="<main><h1>Salon des livres (annulé)</h1><p>Berné, 9 janvier 2027</p></main>"
        a=w.analyze(E,h,w.now())[0];self.assertEqual(a[0]["field"],"cancelled");self.assertIn("titre H1",a[0]["proof"]["method"])
    def test_unrelated_cancellation(self):
        h="<main><h1>Salon des livres</h1><p>Berné, 9 janvier 2027. Autre salon annulé.</p></main>"
        self.assertFalse(w.analyze(E,h,w.now())[0])
    def test_heading_wrong_date_or_city(self):
        for text in ["Berné 10 janvier 2027","Paris 9 janvier 2027","Berné 9 janvier 2026"]:
            self.assertFalse(w.analyze(E,"<main><h1>Salon des livres (annulé)</h1>"+text+"</main>",w.now())[0])
    def test_heading_conflicting_structured(self):
        h=html(obj(name="Autre salon"))+"<main><h1>Salon des livres (annulé)</h1>Berné 9 janvier 2027</main>"
        self.assertFalse(w.analyze(E,h,w.now())[0])
if __name__=="__main__":unittest.main()
