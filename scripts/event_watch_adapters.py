"""Stricter source-specific identity checks. No generic cancellation keyword scan.
All parsing uses stdlib; no remote code or additional network calls.
"""
import datetime as dt,re,unicodedata
from collections import Counter
from html.parser import HTMLParser
from urllib.parse import urlsplit
MONTHS=("janvier","fevrier","mars","avril","mai","juin","juillet","aout","septembre","octobre","novembre","decembre")
WEEK=("lundi","mardi","mercredi","jeudi","vendredi","samedi","dimanche")
VOID={"area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"}
SKIP={"script","style","template","noscript","svg"}
HOSTS={"www.livre-provencealpescotedazur.fr","lafabrique.fr","nouvelequipage.fr","librest.com","maisondelapoesieparis.com"}
PREFIX=r"^(?:rencontre(?:\s+et\s+dedicace)?|lecture(?:\s+musicale)?|soiree(?:\s+de\s+lancement)?|dedicace|signature)\s+(?:avec|de|d)\s+"
def norm(s):return " ".join("".join(c for c in unicodedata.normalize("NFD",str(s or "")) if not unicodedata.combining(c)).lower().split())
def words(s):return " ".join(re.findall(r"[^\W_]+",norm(s)))
def contains(hay,needle):
    needle=words(needle);return bool(needle and re.search(r"(?<!\w)"+re.escape(needle)+r"(?!\w)",words(hay)))
def core(s):
    v=words(s); clean=re.sub(PREFIX,"",v)
    if clean==v:clean=re.sub(r"^(?:rencontre|lecture|dedicace|signature)\s+(?!(?:autour|sur|du|des|au|aux|en)\b)","",v)
    return clean
def edition(s):return re.sub(r"\b(\d+)\s+(e|eme)\s+edition\b",r"\1e edition",words(s))
def same_title(a,b,unordered=False):
    a=edition(a);b=edition(b)
    if len(a.split())<2 or len(b.split())<2:return False
    return Counter(a.split())==Counter(b.split()) if unordered else a==b
def identity_parts(title):
    parts=re.split(r"\s+[–—-]\s+",title,maxsplit=1)
    author=core(parts[0])
    if not 2<=len(author.split())<=9 or len(author)<7 or author==words(parts[0]):return None
    book=words(parts[1]) if len(parts)==2 else None
    return author,book
def parse_day(s):
    v=norm(s); hits=[]
    for a,b,c in re.findall(r"(?<!\d)(\d{1,2})/(\d{1,2})/(20\d{2})(?!\d)",v):
        try:hits.append(dt.date(int(c),int(b),int(a)))
        except ValueError:return None
    for a,b,c in re.findall(r"(?<!\d)(\d{1,2})(?:er)?\s+("+"|".join(MONTHS)+r")\s+(20\d{2})(?!\d)",v):
        try:hits.append(dt.date(int(c),MONTHS.index(b)+1,int(a)))
        except ValueError:return None
    return sorted(set(hits))
def date_exact(s,date):
    try:return bool(parse_day(s) and dt.date.fromisoformat(date) in parse_day(s))
    except ValueError:return False
def marker(s):
    # Explicit status only attached to the event heading or the exact list entry.
    # Return original unmodified text for proof, normalized title for identity.
    v=norm(s)
    for k in ("annule","annulee","reporte","reportee"):
        a=re.fullmatch(r"("+k+r")\s*[:–—-]\s*(.+)",v)
        b=re.fullmatch(r"(.+?)\s*\(\s*("+k+r")\s*\)",v)
        if a:return k,a[2]
        if b:return k,b[1]
    return None,v
class Node:
    def __init__(self,tag,attrs=()):
        self.tag=tag;self.attrs=dict(attrs);self.children=[]
    def has(self,*classes):return all(c in self.attrs.get("class","").split() for c in classes)
    def walk(self):
        for c in self.children:
            if isinstance(c,Node):
                yield c
                yield from c.walk()
    def text(self):
        return " ".join(" ".join(c.text() if isinstance(c,Node) else c for c in self.children).split())
    def find(self,tag=None,*classes):return [n for n in self.walk() if (tag is None or n.tag==tag) and n.has(*classes)]
class DOM(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.root=Node("root");self.stack=[self.root]
    def handle_starttag(self,tag,attrs):
        # Auto-close list items and paragraphs, bounded nesting; malformed input fails closed.
        if len(self.stack)>180:raise ValueError("HTML trop imbriqué")
        if tag in {"li","p"} and self.stack[-1].tag==tag:self.stack.pop()
        n=Node(tag,attrs);self.stack[-1].children.append(n)
        if tag not in VOID:self.stack.append(n)
    def handle_startendtag(self,tag,attrs):
        self.handle_starttag(tag,attrs)
        if tag not in VOID:self.handle_endtag(tag)
    def handle_endtag(self,tag):
        for i in range(len(self.stack)-1,0,-1):
            if self.stack[i].tag==tag:del self.stack[i:];break
    def handle_data(self,data):
        if not any(n.tag in SKIP for n in self.stack):self.stack[-1].children.append(data)
def single(root,tag=None,*cls):
    rows=root.find(tag,*cls);return rows[0] if len(rows)==1 else None
def result(flag,proof,source):
    if len(proof)>480:return None
    return {"flag":flag,"proof":proof,"method":"adaptateur "+source}
def tagged(root,tag,cls):
    return [n.text() for n in root.find(tag,cls)]
def paca(root,e):
    if not urlsplit(e["website"]).path.startswith("/la-vie-du-livre/agenda/"):return None
    head=single(root,"header","headings__header"); block=single(root,"div","mb-12","font-medium")
    if not head or not block:return None
    h=single(head,"h1")
    if not h:return None
    flag,title=marker(h.text())
    # Edition is sometimes separate sibling of H1, so only append an explicit numbered label.
    edition_label=re.search(r"\b(\d+)\s*(?:e|eme)\s+edition\b",norm(head.text()))
    if edition_label and not re.search(r"\b\d+\s*(?:e|eme)\s+edition\b",title):title+=" "+edition_label.group(0)
    if not same_title(title,e["title"],unordered=True):
        # If the catalogue has no edition, an explicit source edition may enrich identity; never ignore a catalogue edition.
        if re.search(r"\b\d+\s*(?:e|eme)\s+edition\b",norm(e["title"])) or not edition_label or not same_title(re.sub(r"\b\d+\s*(?:e|eme)\s+edition\b","",title),e["title"],unordered=True):return None
    ps=block.find("p")
    if len(ps)!=2 or not date_exact(ps[0].text(),e["start_date"]) or not contains(ps[1].text(),e["city"]):return None
    dates=parse_day(ps[0].text())
    if not dates or dates[0].isoformat()!=e["start_date"]:return None
    return result(flag,f"{head.text()} | {ps[0].text()} | {ps[1].text()}","Livre PACA")
def fabrique(root,e):
    if not urlsplit(e["website"]).path.startswith("/meet/"):return None
    blocks=[b for b in root.find("div","bloc-content","bloc-rencontre") if b.find("div","auteur") and b.find("div","titre") and b.find("div","text")]
    block=blocks[0] if len(blocks)==1 else None
    pair=identity_parts(e["title"])
    if not block or not pair:return None
    author,book=pair
    if not book:return None
    heading=single(block,"div","auteur"); body=single(block,"div","text"); datehead=single(block,"div","titre")
    if not heading or not body or not datehead:return None
    flag,h=marker(heading.text())
    if not words(h).startswith(author+" ") or not contains(h,e["city"]) or not contains(body.text(),book):return None
    if not date_exact(body.text(),e["start_date"]):return None
    d=dt.date.fromisoformat(e["start_date"])
    if not contains(datehead.text(),f"{d.day} {MONTHS[d.month-1]}"):return None
    # Match the year and place in the event-specific paragraph, not archives/nav.
    if not contains(body.text(),e["city"]):return None
    return result(flag,f"{heading.text()} | {body.text()[:320]}","La Fabrique")
def equipage(root,e):
    if e["city"]!="Paris" or not urlsplit(e["website"]).path.startswith("/evenement/"):return None
    a=single(root,"article","type-evenement")
    if not a:return None
    h=single(a,"h1"); listing=single(a,"ul","wp-block-list")
    if not h or not listing:return None
    d=dt.date.fromisoformat(e["start_date"])
    if words(h.text())!="les rencontres de "+MONTHS[d.month-1]+" "+str(d.year):return None
    # Known fixed bookshop address must be physically present on the same page.
    if not contains(root.text(),"104 rue Alexandre Dumas") or not contains(root.text(),"Paris"):return None
    found=[]
    for li in listing.find("li"):
        raw=li.text(); m=re.fullmatch(r"("+WEEK[d.weekday()]+r")\s+"+str(d.day)+r"(?:er)?\s+"+MONTHS[d.month-1]+r"\s+a\s+\d{1,2}h(?:\d{2})?\s*:\s*(.+)",norm(raw))
        if not m:continue
        flag,title=marker(m[2])
        # Exact title, or exact word multiset for reordered names in the same row.
        # Cycle label may precede the event but is never evidence by itself.
        title=re.sub(r'^cycle\s+[^:]+:\s*',"",title)
        if not (same_title(title,e["title"],unordered=True) or same_title(core(title),core(e["title"]))):continue
        found.append(result(flag,raw+" | "+h.text()+" | Librairie Nouvel Équipage, Paris","Nouvel Équipage"))
    return found[0] if len(found)==1 else None
def librest(root,e):
    if not re.fullmatch(r"/rencontres/\d+/?",urlsplit(e["website"]).path):return None
    scope=single(root,"section","single-event")
    if not scope:return None
    title=single(scope,"h2","single-event__title");sub=single(scope,"p","single-event__subtitle")
    if not title:return None
    flag,t=marker(title.text()); joined=t+" "+(sub.text() if sub else "")
    pair=identity_parts(e["title"])
    header_match=bool(pair and pair[1] and core(re.sub(r"\s*\[\s*ed\..*?\]\s*$","",t))==pair[0]+" pour "+pair[1])
    if not same_title(core(joined),core(e["title"])) and not header_match and not (pair and sub and contains(sub.text(),pair[0]) and (not pair[1] or contains(sub.text(),pair[1]))):return None
    # Identical mobile and desktop duplicates are legitimate; disagreement is not.
    blocks=scope.find(None,"single-event__aside")
    starts=[];places=[]
    for b in blocks:
        cards=b.find("div","card-shop")
        where=[c.text() for c in cards if words(c.text()).startswith("ou ")]
        times=[x.attrs.get("datetime","") for x in b.find("time")]
        if len(where)!=1 or not times or not words(where[0]).endswith(" "+words(e["city"])):return None
        starts.append(times[0][:10]);places.append(words(where[0]))
    if not starts or set(starts)!={e["start_date"]} or len(set(places))!=1:return None
    return result(flag,f"{title.text()} | {sub.text() if sub else ''} | {starts[0]} | {places[0]}","Librest")
def maison(root,e):
    if e["city"]!="Paris" or not urlsplit(e["website"]).path.startswith("/programme/"):return None
    a=single(root,"article","type-event")
    if not a:return None
    header=single(a,"header","entry-header")
    if not header:return None
    h=single(header,"h1"); date=single(header,None,"datetime-date")
    if not h or not date:return None
    flag,t=marker(h.text())
    pair=identity_parts(e["title"])
    subtitle=single(header,"div","subtitle"); reads=a.find("div","to-read")
    explicit_participant=bool(pair and pair[1] and subtitle and contains(subtitle.text(),"lecture par "+pair[0]) and any(words(x.text()).startswith("a lire ") and contains(x.text(),pair[0]) and contains(x.text(),pair[1]) for x in reads))
    if not (same_title(core(t),core(e["title"])) or explicit_participant) or not date_exact(date.text(),e["start_date"]):return None
    # Address is verified as the institution's Paris anchor, not a GPS proof.
    if not contains(root.text(),"157 rue Saint Martin") or not contains(root.text(),"Paris"):return None
    # Explicit off-site wording means location needs qualified human review.
    if re.search(r"\b(?:hors les murs|hors les-murs|en dehors de la maison)\b",norm(a.text())):return None
    proof=f"{h.text()} | {date.text()} | Maison de la Poésie, Paris"
    if explicit_participant:proof+=" | "+subtitle.text()+" | "+next(x.text() for x in reads if words(x.text()).startswith("a lire ") and contains(x.text(),pair[0]) and contains(x.text(),pair[1]))
    return result(flag,proof,"Maison de la Poésie")
ADAPTERS={"www.livre-provencealpescotedazur.fr":paca,"lafabrique.fr":fabrique,"nouvelequipage.fr":equipage,"librest.com":librest,"maisondelapoesieparis.com":maison}
def observe(e,html):
    host=urlsplit(e.get("website","")).hostname
    handler=ADAPTERS.get(host)
    if not handler:return None
    d=DOM();d.feed(html)
    return handler(d.root,e)
