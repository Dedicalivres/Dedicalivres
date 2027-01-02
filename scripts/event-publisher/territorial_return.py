"""Build-time local discovery links. No network, cookies, or new tracking."""
from pathlib import Path
from functools import lru_cache
import html, json, re, unicodedata, xml.etree.ElementTree as ET

ORIGIN = "https://dedicalivres.fr"
PROTECTED = frozenset(("006b3ed2-a845-44d7-8c07-df47ff5e908d","87b344f6-f500-4b87-b19f-5b9e49e4b7f4","db6a095b-b493-4493-bbd8-4e389f48d09b","e4b829d4-5ba5-4082-b16f-5bfaffad5dbe"))
CODES = {"France":"FR","Belgique":"BE","Suisse":"CH","Luxembourg":"LU","Monaco":"MC","FR":"FR","BE":"BE","CH":"CH","LU":"LU","MC":"MC"}
MARKER = 'data-seo-territory-links="true"'
BLOCK = re.compile(r'<nav\b[^>]*data-seo-territory-links="true"[^>]*>[\s\S]*?</nav>\n?')
ARTICLE = re.compile(r'<article\b[^>]*id="event-detail"[^>]*>')
def normalize(s):
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in unicodedata.normalize("NFD", str(s or "")) if not unicodedata.combining(c)).lower())

@lru_cache(maxsize=8)
def targets(root):
    root = Path(root)
    source = (root/"scripts/territorial-directory.mjs").read_text(encoding="utf-8")
    start = "export const territories = "
    if source.count(start)!=1: raise ValueError("Référentiel ambigu")
    raw = source.split(start,1)[1].strip()
    if not raw.endswith(";"): raise ValueError("Référentiel incomplet")
    rows = json.loads(raw[:-1])
    if not isinstance(rows,list): raise ValueError("Référentiel invalide")
    sitemap = ET.parse(root/"sitemap.xml")
    locs = {el.text for el in sitemap.iter() if el.tag.rsplit("}",1)[-1]=="loc"}
    out = {}
    for item in rows:
        code,kind,label,path,canonical = (item[k] for k in ("code","kind","label","file","canonical"))
        if code not in CODES.values() or kind not in ("country","region") or not isinstance(label,str) or not label.strip(): raise ValueError("Territoire invalide")
        if not re.fullmatch(r"evenements-litteraires-[a-z-]+\.html",path) or canonical != ORIGIN+"/"+path[:-5]: raise ValueError("URL canonique incohérente")
        page = root/path
        if not page.is_file() or canonical not in locs: raise ValueError("Destination non publiée")
        if not re.search(r'<link\s+rel="canonical"\s+href="'+re.escape(canonical)+r'"\s*/?>',page.read_text(encoding="utf-8")): raise ValueError("Canonical cible invalide")
        key = (code,normalize(label) if kind=="region" else "")
        if key in out: raise ValueError("Collision territoire")
        out[key] = (label,"/"+path[:-5])
    if not all((code,"") in out for code in set(CODES.values())): raise ValueError("Pays incomplet")
    return out

def target_for(directory,code,region):
    # Already established exact province-to-region alias; no inferred city.
    code = CODES.get(code)
    if not code: return None
    r = normalize(region)
    if code=="BE" and r=="brabantwallon": r="wallonie"
    return directory.get((code,r)) or directory.get((code,""))

def nav(target):
    if not target:return ""
    label,path=target
    return '<nav class="crumb seo-territory-return" aria-label="Explorer le territoire" '+MARKER+'><span>Découvrez d’autres rencontres</span><a href="'+html.escape(path,quote=True)+'">Agenda littéraire · '+html.escape(label,quote=True)+' <span aria-hidden="true">→</span></a></nav>'

def patch_page(text, event_id, block):
    if event_id in PROTECTED: raise ValueError("Historique protégé")
    if not block: raise ValueError("Destination absente")
    found = list(ARTICLE.finditer(text))
    if len(found)!=1 or 'data-event-id="'+event_id+'"' not in found[0].group():raise ValueError("Identité fiche incohérente")
    if text.count(MARKER)>1:raise ValueError("Lien territorial dupliqué")
    if MARKER in text:
        if len(BLOCK.findall(text))!=1: raise ValueError("Bloc incomplet")
        return BLOCK.sub(lambda _:block+"\n",text,count=1)
    return text[:found[0].start()]+block+"\n"+text[found[0].start():]

@lru_cache(maxsize=8)
def canonical_map(root):
    return json.loads((Path(root)/"docs/territoires/event-canonical-map.json").read_text(encoding="utf-8"))

def generator_nav(ev, root):
    identifier=str(ev.get("id",""))
    if identifier in PROTECTED:return ""
    root=Path(root)
    try:
        # Keep older archives byte-compatible unless they already had a local link.
        known=canonical_map(root)
        path=known.get(identifier)
        if path is not None:
            if not re.fullmatch(r"evenement/[^/]+\.html",path):return ""
            page=root/path
            if not page.is_file() or MARKER not in page.read_text(encoding="utf-8"):return ""
        return nav(target_for(targets(root),ev.get("pays"),ev.get("departement")))
    except (OSError,ValueError,TypeError,KeyError,ET.ParseError):
        return "" # Optional navigation never authorizes or blocks a publication.
