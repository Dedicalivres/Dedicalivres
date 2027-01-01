import argparse, base64, datetime as dt, hashlib, http.client, ipaddress, json, re, socket, ssl, unicodedata, time
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, urlencode
from zoneinfo import ZoneInfo
from event_watch_adapters import observe
UTC=dt.timezone.utc
VERSION="event-watch-hosted-3"
DB="pwyetrqyiaxpzjrafpvb.supabase.co"
MAX_BYTES=2_000_000
MAX_HTTP=20
UUID=re.compile(r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$",re.I)
def now(): return dt.datetime.now(UTC).isoformat()
def norm(s): return " ".join("".join(c for c in unicodedata.normalize("NFD",str(s or "")) if not unicodedata.combining(c)).lower().split())
def day(s):
    if not isinstance(s,str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?)?",s): return None
    try:
        if len(s)>10: dt.datetime.fromisoformat(s.replace("Z","+00:00"))
        return dt.date.fromisoformat(s[:10]).isoformat()
    except ValueError: return None
def public_source(s):
    if not isinstance(s,str) or len(s)>1000 or re.search(r"[\s\\]",s): return None
    try:
        u=urlsplit(s)
        if u.scheme!="https" or u.port is not None or u.username or u.password or u.query or u.fragment or not u.hostname or not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}",u.hostname,re.I) or re.search(r"(?:^|\.)(localhost|local|internal|test|invalid|example|onion|lan)$",u.hostname,re.I): return None
        # Reject encoded control and URL authority delimiters.
        if "%" in u.netloc or re.search(r"%(?:00|0a|0d|5c)",u.path,re.I): return None
        return s
    except ValueError: return None
def public_ips(host):
    addresses=sorted({x[4][0] for x in socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)})
    if not addresses or any(not ipaddress.ip_address(a).is_global or ipaddress.ip_address(a).is_multicast for a in addresses): raise ValueError("DNS non public")
    return addresses
def connection_candidates(addresses):
    """Prefer IPv4 on runners; use at most two validated numeric endpoints."""
    parsed=[ipaddress.ip_address(a) for a in addresses]
    if not parsed or any(not x.is_global or x.is_multicast for x in parsed):raise ValueError("DNS non public")
    v4=sorted({str(x) for x in parsed if x.version==4})
    v6=sorted({str(x) for x in parsed if x.version==6})
    if v4 and v6:return [v4[0],v6[0]]
    return (v4 or v6)[:2]
class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,**kwargs)
        self.tcp_attempts=0;self.tcp_failures=0;self.connected_family=None
    def connect(self):
        candidates=connection_candidates(public_ips(self.host))
        deadline=time.monotonic()+float(self.timeout)
        last=None
        for i,addr in enumerate(candidates):
            remaining=deadline-time.monotonic()
            if remaining<=0:break
            # Numeric IP from the *single* validated DNS snapshot. No HTTP request
            # has been sent yet; retry only failure to establish the TCP socket.
            self.tcp_attempts+=1
            try:
                sock=socket.create_connection((addr,443), min(remaining,4.0) if i+1<len(candidates) else remaining)
            except OSError as err:
                self.tcp_failures+=1; last=err;continue
            self.connected_family=ipaddress.ip_address(addr).version
            try:
                sock.settimeout(max(.1,deadline-time.monotonic()))
                self.sock=ssl.create_default_context().wrap_socket(sock,server_hostname=self.host)
                self.sock.settimeout(self.timeout)
                return
            except Exception:
                sock.close()
                # TLS/certificate errors are authoritative; do not retry an
                # alternate address, downgrade, or disable verification.
                raise
        if last is not None:raise last
        raise TimeoutError("budget connexion épuisé")
class Reader:
    def __init__(self): self.count=0;self.transport=Counter()
    def get(self,url,headers=None,kind="html",trusted_db=False):
        if self.count>=MAX_HTTP: raise ValueError("budget HTTP atteint")
        u=urlsplit(url)
        if trusted_db:
            if u.scheme!="https" or u.netloc!=DB or u.path!="/rest/v1/events": raise ValueError("API hors périmètre")
        elif not public_source(url): raise ValueError("source non admissible")
        self.count+=1
        conn=PinnedHTTPS(u.hostname,443,timeout=8)
        try:
            conn.request("GET",(u.path or "/")+("?" + u.query if u.query else ""),headers={"User-Agent":"Dedicalivres-EventWatch/1.0 (verification publique; dedicalivres.fr)","Accept-Encoding":"identity","Accept":"application/json" if kind=="json" else "text/html,application/xhtml+xml",**(headers or {})})
            r=conn.getresponse()
            if r.status!=200: raise ValueError("HTTP "+str(r.status)+" (aucune redirection)")
            mime=r.headers.get_content_type()
            if mime not in ({"application/json"} if kind=="json" else {"text/html","application/xhtml+xml"}): raise ValueError("format non admissible")
            b=r.read(MAX_BYTES+1)
            if len(b)>MAX_BYTES: raise ValueError("réponse trop volumineuse")
            return b.decode(r.headers.get_content_charset() or "utf-8",errors="replace")
        finally:
            self.transport['tcp_attempts']+=conn.tcp_attempts
            self.transport['tcp_failures']+=conn.tcp_failures
            if conn.connected_family:self.transport['connected_ipv'+str(conn.connected_family)]+=1
            conn.close()
class LD(HTMLParser):
    def __init__(self): super().__init__(convert_charrefs=False); self.active=False; self.buf=[]; self.objects=[]
    def handle_starttag(self,tag,attrs):
        if tag=="script" and dict(attrs).get("type","").lower()=="application/ld+json": self.active=True; self.buf=[]
    def handle_data(self,data):
        if self.active: self.buf.append(data)
    def handle_endtag(self,tag):
        if tag=="script" and self.active:
            self.active=False
            try: self.objects.append(json.loads("".join(self.buf)))
            except (ValueError,RecursionError): pass
def nodes(obj,depth=0):
    if depth>16:return
    if isinstance(obj,dict):
        yield obj
        # Traverse only graph/list containers, not arbitrary event subobjects.
        for key in ("@graph","mainEntity","itemListElement","item"):
            if key in obj:yield from nodes(obj[key],depth+1)
    elif isinstance(obj,list):
        for v in obj[:200]:yield from nodes(v,depth+1)
def term(s): return s.rsplit("/",1)[-1] if isinstance(s,str) else ""
def event_obj(o):
    t=o.get("@type",[]); t=[t] if isinstance(t,str) else t
    return isinstance(t,list) and any(term(v) in ("Event","LiteraryEvent","EducationEvent","Festival","SocialEvent") for v in t)
def cities(o):
    loc=o.get("location",{}); loc=loc if isinstance(loc,list) else [loc]; result=set()
    for l in loc:
        if not isinstance(l,dict):continue
        a=l.get("address",{})
        if isinstance(a,dict) and isinstance(a.get("addressLocality"),str):result.add(norm(a["addressLocality"]))
    return result
class Visible(HTMLParser):
    def __init__(self): super().__init__(convert_charrefs=True); self.scope=0; self.skip=0; self.heading=0; self.headings=[]; self.text=[]
    def handle_starttag(self,tag,attrs):
        if tag in ("main","article"):self.scope+=1
        if tag in ("script","style","nav","footer","aside"):self.skip+=1
        if tag=="h1" and self.scope and not self.skip:self.heading+=1;self.headings.append([])
    def handle_endtag(self,tag):
        if tag=="h1" and self.heading:self.heading-=1
        if tag in ("script","style","nav","footer","aside") and self.skip:self.skip-=1
        if tag in ("main","article") and self.scope:self.scope-=1
    def handle_data(self,data):
        if self.scope and not self.skip:
            self.text.append(data)
            if self.heading:self.headings[-1].append(data)
def words(s):return " ".join(re.findall(r"[^\W_]+",norm(s)))
def visible_identity(e,html):
    p=Visible();p.feed(html)
    if len(p.headings)!=1:return None
    h=" ".join(" ".join(p.headings[0]).split()); body=words(" ".join(p.text))
    # Status must be in the actual event title, not a generic notice or another listing.
    low=norm(h); flag=None
    for status in ("annule","annulee","reporte","reportee"):
        a=re.fullmatch(r"("+status+r")\s*[:–—-]\s*(.+)",low)
        b=re.fullmatch(r"(.+?)\s*\(\s*("+status+r")\s*\)",low)
        if a: low=a[2];flag=status;break
        if b: low=b[1];flag=status;break
    if words(low)!=words(e["title"]):return None
    d=dt.date.fromisoformat(e["start_date"]); months=("janvier","fevrier","mars","avril","mai","juin","juillet","aout","septembre","octobre","novembre","decembre")
    dates=[d.strftime("%d %m %Y"),f"{d.day} {months[d.month-1]} {d.year}",f"{d.day:02d} {months[d.month-1]} {d.year}",f"{d.year} {d.month:02d} {d.day:02d}"]
    date=next((x for x in dates if re.search(r"(?<!\w)"+re.escape(x)+r"(?!\w)",body)),None)
    city=words(e["city"])
    if not date or not city or not re.search(r"(?<!\w)"+re.escape(city)+r"(?!\w)",body):return None
    return (flag,h,date)
def make_alert(e,field,label,old,new,excerpt,method,detected):
    key=hashlib.sha256(json.dumps([e["id"],field,old,new,e["website"].rstrip("/")],ensure_ascii=False,separators=(",",":")).encode()).hexdigest()[:20]
    return dict(id=key,dedicalivres_event_id=e["id"],dedicalivres_status="validated_remote",event_title=e["title"],event_city=e["city"],event_date=e["start_date"],field=field,field_label=label,old_value=old,new_value=new,source=e["website"],proof=dict(url=e["website"],excerpt=excerpt,method=method,source_type="public source",engine_version=VERSION),detected_at=detected,confidence=.95,review_state="pending",silent_overwrite=False)
def analyze_base(e,html,detected):
    p=LD();p.feed(html)
    all_events=[o for root in p.objects for o in nodes(root) if event_obj(o)]
    candidates=[o for o in all_events if isinstance(o.get("name"),str) and norm(o["name"])==norm(e["title"]) and cities(o)=={norm(e["city"])}]
    same=[o for o in candidates if day(o.get("startDate"))==e["start_date"] or day(o.get("previousStartDate"))==e["start_date"]]
    if len(same)!=1:
        if all_events:return [],"preuve structurée exacte absente ou ambiguë"
        v=visible_identity(e,html)
        if not v:return [],"aucune identité exacte visible ou structurée"
        flag,h,date=v
        if not flag:return [],"titre, date et commune visibles ; statut non explicite"
        excerpt=f"Titre affiché : {h} ; date affichée : {date} ; commune affichée : {e['city']}"
        if len(excerpt)>500:return [],"preuve trop longue"
        field,label=("cancelled","Annulation") if flag.startswith("annul") else ("postponed","Report")
        return [make_alert(e,field,label,False,True,excerpt,"titre H1 explicite + date et commune visibles",detected)],"signal visible à vérifier"
    o=same[0]; status=term(o.get("eventStatus")) if isinstance(o.get("eventStatus"),str) and re.fullmatch(r"https?://schema\.org/Event(?:Cancelled|Postponed|Rescheduled|Scheduled)",o["eventStatus"]) else ""; start=day(o.get("startDate")); previous=day(o.get("previousStartDate"))
    fields=[]
    if status=="EventCancelled" and start==e["start_date"]:fields=[("cancelled","Annulation",False,True)]
    elif status=="EventPostponed" and start==e["start_date"]:fields=[("postponed","Report",False,True)]
    elif status=="EventRescheduled" and previous==e["start_date"] and start and start!=previous:fields=[("date","Nouvelle date",previous,start)]
    elif status=="EventScheduled" and start==e["start_date"]:return [],"date confirmée ; statut annoncé"
    else:return [],"identité confirmée ; pas de changement structuré exploitable"
    result=[]
    for field,label,old,new in fields:
        proof={k:o[k] for k in ("name","startDate","previousStartDate","eventStatus") if k in o and isinstance(o[k],str)}
        proof["addressLocality"]=e["city"]
        excerpt=json.dumps(proof,ensure_ascii=False,separators=(",",":"))
        if len(excerpt)>500:return [],"preuve trop longue"
        result.append(make_alert(e,field,label,old,new,excerpt,"json-ld Event identity + locality + date",detected))
    return result,"signal structuré à vérifier"
def analyze(e,html,detected):
    signals,status=analyze_base(e,html,detected)
    if signals or status in ("date confirmée ; statut annoncé","identité confirmée ; pas de changement structuré exploitable","titre, date et commune visibles ; statut non explicite"):return signals,status
    a=observe(e,html)
    if not a:return signals,status
    # Never let an adapter hide an explicit conflicting structured status.
    p=LD();p.feed(html)
    explicit={term(o.get("eventStatus")) for root in p.objects for o in nodes(root) if event_obj(o) and isinstance(o.get("eventStatus"),str) and re.fullmatch(r"https?://schema\.org/Event(?:Cancelled|Postponed|Rescheduled|Scheduled)",o["eventStatus"])}
    flag=a["flag"]; wanted="EventCancelled" if flag and flag.startswith("annul") else "EventPostponed" if flag else None
    if explicit and (wanted and explicit!={wanted} or not wanted and explicit-{"EventScheduled"}):
        return [],"preuve contradictoire à relire : statut structuré et adaptateur"
    if not flag:return [],("identité/date recoupées par adaptateur : "+a["method"].removeprefix("adaptateur ")+" | "+a["proof"])[:296]
    field,label=("cancelled","Annulation") if wanted=="EventCancelled" else ("postponed","Report")
    return [make_alert(e,field,label,False,True,a["proof"],a["method"]+" ; statut explicite rattaché",detected)],"signal adapté à vérifier"
def query(reader,config,today):
    s=Path(config).read_text()
    u=re.search(r'supabaseUrl:\s*"([^"]+)"',s); k=re.search(r'supabaseAnonKey:\s*"([^"]+)"',s)
    if not u or u[1]!="https://"+DB or not k:raise ValueError("configuration publique inattendue")
    token=k[1]; part=token.split(".")
    if not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+",token):
        if len(part)!=3 or json.loads(base64.urlsafe_b64decode(part[1]+"="*(-len(part[1])%4))).get("role")!="anon":raise ValueError("clé publique anonyme attendue")
    q=urlencode(dict(select="id,title,city,start_date,end_date,website,validated,rejected",validated="eq.true",rejected="eq.false",**{"or":f"(start_date.gte.{today},end_date.gte.{today})"},order="start_date.asc,id.asc",limit="1000"))
    rows=json.loads(reader.get(u[1]+"/rest/v1/events?"+q,{"apikey":token},kind="json",trusted_db=True))
    if not isinstance(rows,list) or not rows or len(rows)>=1000 or len({e.get("id") for e in rows})!=len(rows): raise ValueError("catalogue incomplet ou ambigu")
    return rows
def qualified(rows,today,public_ids):
    result=[]; skipped=Counter()
    for e in rows:
        sd=day(e.get("start_date")); ed=day(e.get("end_date")) or sd
        if e.get("validated") is not True or e.get("rejected") is not False or not UUID.fullmatch(str(e.get("id",""))) or not sd or ed<today or e["id"] not in public_ids:skipped["hors catalogue public / date"]+=1;continue
        if not isinstance(e.get("title"),str) or not e["title"].strip() or len(e["title"])>500 or not isinstance(e.get("city"),str) or not e["city"].strip() or len(e["city"])>300 or not public_source(e.get("website")):skipped["identité ou source non admissible"]+=1;continue
        result.append(e)
    return sorted(result,key=lambda e:(e["start_date"],e["id"])),skipped
def scan(reader,rows,public_ids,today,limit,offset,started):
    eligible,excluded=qualified(rows,today,public_ids)
    selected=[];domains={}
    for e in eligible[offset:]:
        host=urlsplit(e["website"]).hostname
        known=domains.setdefault(host,set())
        if e["website"] not in known and len(known)>=2:continue
        known.add(e["website"]);selected.append(e)
        if len(selected)>=limit:break
    results=[];changes=[];cache={};failures={}
    for e in selected:
        url=e["website"]
        try:
            if url in failures:raise ValueError(failures[url])
            if url not in cache:
                try:cache[url]=reader.get(url)
                except (ValueError,OSError,http.client.HTTPException,ssl.SSLError,RecursionError,LookupError) as err:
                    failures[url]=str(err)[:160];raise
            signals,status=analyze(e,cache[url],now()); changes.extend(signals)
        except (ValueError,OSError,http.client.HTTPException,ssl.SSLError,RecursionError,LookupError) as err: status="lecture non concluante : "+str(err)[:160]
        results.append({"id":e["id"],"title":e["title"],"date":e["start_date"],"source":url,"result":status})
    return dict(ok=True,mode="controlled",started_at=started,finished_at=now(),publication=False,sqlite_write=False,network_http=reader.count,summary=dict(changes=len(changes),monitored=len(results),catalogue_public=len(public_ids),catalogue_db=len(rows),eligible=len(eligible),excluded=dict(excluded),offset=offset,transport=dict(getattr(reader,"transport",{})),outcomes=dict(Counter(x["result"].split(" : ")[0] for x in results)),strict_scope="Annulation, report, nouvelle date, JSON-LD exact, titre explicite avec date/commune, ou adaptateurs de sources identifiées"),changes=changes,coverage=results)
def main():
    p=argparse.ArgumentParser();p.add_argument("--config",default="config.js");p.add_argument("--catalogue",default="dedi27/catalogue-index.json");p.add_argument("--limit",type=int,default=10);p.add_argument("--offset",type=int,default=0);p.add_argument("--output",required=True);a=p.parse_args()
    if not 1<=a.limit<=19 or a.offset<0: p.error("limite 1..19 et offset positif")
    today=dt.datetime.now(ZoneInfo("Europe/Paris")).date().isoformat()
    cat=json.loads(Path(a.catalogue).read_text()); ids={e["id"] for e in cat["events"] if UUID.fullmatch(e["id"])}
    if not ids:raise ValueError("catalogue vide")
    r=Reader();started=now();rows=query(r,a.config,today)
    result=scan(r,rows,ids,today,a.limit,a.offset,started)
    Path(a.output).write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps(result["summary"],ensure_ascii=False));print("HTTP",result["network_http"])
if __name__=="__main__":main()
