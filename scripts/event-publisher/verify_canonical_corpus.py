"""Verify sitemap exactness while protecting unindexed historical files."""
from pathlib import Path
import json
import re
import subprocess
import xml.etree.ElementTree as ET

BASE = "https://dedicalivres.fr/"
INDEX = "evenement/index.html"
NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
CANONICAL = re.compile(r"evenement/[a-z0-9-]+\.html\Z")

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])

def verify_corpus(root, output, canonical):
    root, output = Path(root), Path(output)
    canonical = set(canonical)
    if not canonical or INDEX in canonical or not all(CANONICAL.fullmatch(k) for k in canonical):
        raise SystemExit("STOP : chemins canoniques invalides.")
    old_map = json.loads(git(root, "show", "HEAD:docs/territoires/event-canonical-map.json"))
    old_paths = {
        x for x in git(root, "ls-tree", "-r", "--name-only", "HEAD", "evenement").decode().splitlines()
        if CANONICAL.fullmatch(x) and x != INDEX
    }
    old_extras = old_paths - set(old_map.values())
    files = {f"evenement/{p.name}" for p in (output / "evenement").glob("*.html") if p.name != "index.html"}
    if files != canonical | old_extras or canonical & old_extras:
        raise SystemExit("STOP : corpus canonique ou archives physiques non alignés.")
    for name in old_extras:
        if (output / name).read_bytes() != git(root, "show", "HEAD:" + name):
            raise SystemExit("STOP : archive hors sitemap modifiée : " + name)
    entries = ET.parse(output / "sitemap-evenements.xml").findall(".//s:url/s:loc", NS)
    actual = [node.text for node in entries]
    expected = {BASE + x for x in canonical | {INDEX}}
    if len(actual) != len(set(actual)) or set(actual) != expected:
        raise SystemExit("STOP : sitemap et corpus canonique non alignés.")
    print(f"PASS corpus : {len(canonical)} canoniques ; {len(old_extras)} archives hors sitemap intactes ; {len(actual)} URL")
    return len(canonical), len(old_extras), len(actual)
