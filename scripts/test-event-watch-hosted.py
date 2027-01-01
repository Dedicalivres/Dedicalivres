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
    def test_adapter_paca_exact_edition(self):
        e={**E,"title":"Salon des livres – 2e édition","city":"Marseille","website":"https://www.livre-provencealpescotedazur.fr/la-vie-du-livre/agenda/salon-123"}
        h='<header class="headings__header"><h1>Salon des livres (annulé)</h1><p>2 e édition</p></header><div class="mb-12 font-medium"><p>09/01/2027</p><p>Salle des arts - Marseille</p></div>'
        a=w.analyze(e,h,w.now())[0];self.assertEqual(a[0]["field"],"cancelled");self.assertIn("2 e édition",a[0]["proof"]["excerpt"])
        self.assertFalse(w.analyze({**e,"title":"Salon des livres – 3e édition"},h,w.now())[0])
        self.assertFalse(w.analyze({**e,"city":"Aix"},h,w.now())[0])
        self.assertFalse(w.analyze({**e,"start_date":"2027-01-10"},h,w.now())[0])
    def test_adapter_fabrique_separate_share_block(self):
        e={**E,"title":"Rencontre avec Jean Martin – Le livre des saisons","city":"Berné","website":"https://lafabrique.fr/meet/jean-martin/"}
        h='<div class="bloc-content bloc-rencontre">Partager</div><div class="bloc-content bloc-rencontre"><div class="titre">samedi 9 janvier</div><div class="auteur">Jean Martin à Berné</div><div class="text">Jean Martin présente Le livre des saisons le 9 janvier 2027, à Berné.</div></div>'
        a,s=w.analyze(e,h,w.now());self.assertFalse(a);self.assertIn("identité/date",s)
        self.assertNotIn("identité/date",w.analyze({**e,"title":"Rencontre avec Jean Martin – Autre ouvrage"},h,w.now())[1])
        self.assertNotIn("identité/date",w.analyze(e,h+h,w.now())[1])
    def test_adapter_equipage_only_exact_row(self):
        e={**E,"title":"Rencontre avec Jean Martin","city":"Paris","website":"https://nouvelequipage.fr/evenement/janvier/"}
        h='<article class="type-evenement"><h1>Les rencontres de janvier 2027</h1><ul class="wp-block-list"><li>Samedi 9 janvier à 20h : Rencontre avec Jean Martin</li><li>Samedi 9 janvier à 19h : Rencontre avec Paul Durand (annulée)</li></ul></article><footer>104 rue Alexandre Dumas Paris</footer>'
        a,s=w.analyze(e,h,w.now());self.assertFalse(a);self.assertIn("identité/date",s)
        a,s=w.analyze(e,h.replace("Jean Martin</li>","Jean Martin (annulée)</li>"),w.now());self.assertEqual(a[0]["field"],"cancelled")
        self.assertFalse(w.analyze({**e,"start_date":"2027-01-10"},h,w.now())[0])
        self.assertNotIn("identité/date",w.analyze(e,h.replace("janvier 2027","janvier 2026"),w.now())[1])
        self.assertNotIn("identité/date",w.analyze(e,h.replace("104 rue Alexandre Dumas","99 rue inconnue"),w.now())[1])
    def test_adapter_librest_conflicting_mobile_desktop(self):
        e={**E,"title":"Rencontre avec Jean Martin – Le livre des saisons","city":"Paris","website":"https://librest.com/rencontres/123/"}
        aside='<aside class="single-event__aside"><div class="card-shop">Où ? Librairie Paris</div><div class="card-shop">Quand ? <time datetime="2027-01-09T20:00:00">9 janvier</time></div></aside>'
        h='<section class="single-event"><h2 class="single-event__title">Soirée de lancement (reportée)</h2><p class="single-event__subtitle">Le livre des saisons de Jean Martin</p>'+aside+aside+'</section>'
        self.assertEqual(w.analyze(e,h,w.now())[0][0]["field"],"postponed")
        self.assertFalse(w.analyze(e,h.replace(aside+aside,aside+aside.replace("2027-01-09","2027-01-10")),w.now())[0])
        self.assertFalse(w.analyze(e,h.replace("Jean Martin","Paul Durand"),w.now())[0])
    def test_adapter_maison_location_and_book(self):
        e={**E,"title":"Rencontre avec Jean Martin – Le livre des saisons","city":"Paris","website":"https://maisondelapoesieparis.com/programme/jean-martin/"}
        h='<article class="type-event"><header class="entry-header"><h1>Jean Martin, Le livre des saisons</h1><span class="datetime-date">samedi 9 janvier 2027</span></header></article><footer>157 rue Saint-Martin Paris</footer>'
        a,s=w.analyze(e,h,w.now());self.assertFalse(a);self.assertIn("identité/date",s)
        self.assertNotIn("identité/date",w.analyze(e,h.replace("</article>","<p>Hors les murs</p></article>"),w.now())[1])
        self.assertNotIn("identité/date",w.analyze({**e,"website":"https://other.fr/programme/jean-martin/"},h,w.now())[1])
        self.assertNotIn("identité/date",w.analyze({**e,"title":"Rencontre avec Jean Martin – Autre livre"},h,w.now())[1])
    def test_adapter_conflicts_do_not_alert(self):
        e={**E,"title":"Rencontre avec Jean Martin","city":"Paris","website":"https://nouvelequipage.fr/evenement/janvier/"}
        h='<article class="type-evenement"><h1>Les rencontres de janvier 2027</h1><ul class="wp-block-list"><li>Samedi 9 janvier à 20h : Rencontre avec Jean Martin (annulé)</li></ul></article><footer>104 rue Alexandre Dumas Paris</footer>'
        d=html(obj(name="Autre salon",eventStatus="https://schema.org/EventScheduled"))+h
        a,s=w.analyze(e,d,w.now());self.assertFalse(a);self.assertIn("contradictoire",s)
    def test_shared_url_one_read_even_on_failure(self):
        rows=[{**E,"id":f"00000000-0000-4000-8000-{i:012d}"} for i in range(1,6)]
        class R:
            count=1
            def __init__(self,fail):self.fail=fail
            def get(self,url):
                self.count+=1
                if self.fail:raise ValueError("HTTP 503")
                return html(obj(eventStatus="EventScheduled"))
        for fail in (True,False):
            r=w.scan(R(fail),rows,{e["id"] for e in rows},"2027-01-01",5,0,w.now())
            self.assertEqual(r["summary"]["monitored"],5);self.assertEqual(r["network_http"],2);self.assertFalse(r["changes"])
    def test_domain_limit_distinct_pages(self):
        rows=[{**E,"id":f"00000000-0000-4000-8000-{i:012d}","website":f"https://festival.fr/{i}"} for i in range(1,6)]
        class R:
            count=1
            def get(self,url):self.count+=1;return html(obj(eventStatus="EventScheduled"))
        r=w.scan(R(),rows,{e["id"] for e in rows},"2027-01-01",5,0,w.now())
        self.assertEqual(r["summary"]["monitored"],2);self.assertEqual(r["network_http"],3)
    def test_variant_source_edition_missing_catalogue(self):
        e={**E,"title":"Salon des livres","city":"Marseille","website":"https://www.livre-provencealpescotedazur.fr/la-vie-du-livre/agenda/salon"}
        h='<header class="headings__header"><h1>Salon des livres</h1><p>3 e édition</p></header><div class="mb-12 font-medium"><p>09/01/2027</p><p>Salle Marseille</p></div>'
        self.assertIn("identité/date",w.analyze(e,h,w.now())[1]);self.assertNotIn("identité/date",w.analyze({**e,"title":"Salon des livres – 2e édition"},h,w.now())[1])
    def test_librest_main_heading_with_book(self):
        e={**E,"title":"Rencontre avec Jean Martin – Le livre des saisons","city":"Paris","website":"https://librest.com/rencontres/123/"}
        h='<section class="single-event"><h2 class="single-event__title">Rencontre avec Jean Martin pour Le livre des saisons [éd. La Découverte]</h2><aside class="single-event__aside"><div class="card-shop">Où ? Librairie Paris</div><time datetime="2027-01-09T20:00:00">9 janvier</time></aside></section>'
        self.assertIn("identité/date",w.analyze(e,h,w.now())[1]);self.assertNotIn("identité/date",w.analyze(e,h.replace("saisons","saisons suivantes"),w.now())[1])
    def test_maison_reading_reference_not_enough(self):
        e={**E,"title":"Lecture avec Jean Martin – Le livre des saisons","city":"Paris","website":"https://maisondelapoesieparis.com/programme/lecture/"}
        h='<article class="type-event"><header class="entry-header"><h1>Sieste littéraire</h1><div class="subtitle">Lecture par Jean Martin</div><span class="datetime-date">samedi 9 janvier 2027</span></header><div class="to-read">À lire – Jean Martin, Le livre des saisons, éditeur</div></article><footer>157 rue Saint-Martin Paris</footer>'
        self.assertIn("identité/date",w.analyze(e,h,w.now())[1]);self.assertNotIn("identité/date",w.analyze(e,h.replace("Lecture par Jean Martin","Lecture par Paul Durand"),w.now())[1])
    def test_transport_prefers_ipv4_even_if_ipv6_sorts_first(self):
        self.assertEqual(w.connection_candidates(["2001:4860:4860::8888","34.120.0.1"]),["34.120.0.1","2001:4860:4860::8888"])
        self.assertEqual(len(w.connection_candidates(["8.8.8.8","8.8.4.4","1.1.1.1"])),2)
    def test_transport_second_guard_rejects_mixed_answers(self):
        for bad in ("127.0.0.1","::1","10.0.0.1","224.0.0.1","169.254.169.254"):
            with self.assertRaises(ValueError):w.connection_candidates(["8.8.8.8",bad])
    def test_transport_tcp_fallback_pins_host_and_counts(self):
        from unittest.mock import Mock
        raw=Mock();wrapped=Mock();ctx=Mock();ctx.wrap_socket.return_value=wrapped
        conn=w.PinnedHTTPS("festival.fr",443,timeout=8)
        with patch.object(w,"public_ips",return_value=["2001:4860:4860::8888","34.120.0.1"]) as dns,patch.object(w.socket,"create_connection",side_effect=[OSError(101,"Network is unreachable"),raw]) as sock,patch.object(w.ssl,"create_default_context",return_value=ctx) as tls:
            conn.connect()
            self.assertEqual([x.args[0] for x in sock.call_args_list],[("34.120.0.1",443),("2001:4860:4860::8888",443)])
            dns.assert_called_once_with("festival.fr");tls.assert_called_once();ctx.wrap_socket.assert_called_once_with(raw,server_hostname="festival.fr")
            self.assertEqual(conn.tcp_attempts,2);self.assertEqual(conn.tcp_failures,1);self.assertEqual(conn.connected_family,6)
            self.assertIs(conn.sock,wrapped)
    def test_transport_tls_failure_never_retries(self):
        from unittest.mock import Mock
        raw=Mock();ctx=Mock();ctx.wrap_socket.side_effect=w.ssl.SSLCertVerificationError("certificate failure")
        conn=w.PinnedHTTPS("festival.fr",443,timeout=8)
        with patch.object(w,"public_ips",return_value=["34.120.0.1","2001:4860:4860::8888"]),patch.object(w.socket,"create_connection",return_value=raw) as sock,patch.object(w.ssl,"create_default_context",return_value=ctx):
            with self.assertRaises(w.ssl.SSLCertVerificationError):conn.connect()
            self.assertEqual(sock.call_count,1);raw.close.assert_called_once();self.assertEqual(conn.tcp_attempts,1);self.assertEqual(conn.tcp_failures,0)
    def test_transport_two_tcp_failures_stop(self):
        conn=w.PinnedHTTPS("festival.fr",443,timeout=8)
        with patch.object(w,"public_ips",return_value=["8.8.8.8","8.8.4.4","1.1.1.1"]),patch.object(w.socket,"create_connection",side_effect=OSError(101,"Network is unreachable")) as sock:
            with self.assertRaises(OSError):conn.connect()
            self.assertEqual(sock.call_count,2);self.assertEqual(conn.tcp_failures,2)
    def test_http_refusal_not_retried(self):
        from unittest.mock import Mock
        for status in (301,302,403,429,503):
            conn=Mock(tcp_attempts=1,tcp_failures=0,connected_family=4);conn.getresponse.return_value.status=status
            r=w.Reader()
            with patch.object(w,"PinnedHTTPS",return_value=conn) as cls:
                with self.assertRaisesRegex(ValueError,"HTTP "+str(status)):r.get(E["website"])
                cls.assert_called_once();conn.request.assert_called_once();conn.close.assert_called_once()
                self.assertEqual(r.count,1);self.assertEqual(r.transport["tcp_attempts"],1)
    def test_transport_uses_one_dns_snapshot(self):
        from unittest.mock import Mock
        raw=Mock();ctx=Mock();ctx.wrap_socket.return_value=Mock()
        conn=w.PinnedHTTPS("festival.fr",443,timeout=8)
        with patch.object(w,"public_ips",return_value=["34.120.0.1","2001:4860:4860::8888"]) as dns,patch.object(w.socket,"create_connection",return_value=raw) as sock,patch.object(w.ssl,"create_default_context",return_value=ctx):
            conn.connect();dns.assert_called_once();sock.assert_called_once();self.assertEqual(conn.connected_family,4)
if __name__=="__main__":unittest.main()
