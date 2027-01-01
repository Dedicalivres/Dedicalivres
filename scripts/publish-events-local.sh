#!/usr/bin/env bash
set -euo pipefail

MODE="${1:---check}"

# Offline fixture only. Exit before any generator, export or configuration.
if [[ "$MODE" == "--test-dedi27" ]]; then
  cd "$(dirname "${BASH_SOURCE[0]}")/.."
  exec node scripts/test-dedi27-targeted.mjs "${@:2}"
fi

if [[ "$MODE" != "--check" && "$MODE" != "--apply" ]]; then
  echo "Usage:"
  echo "  scripts/publish-events-local.sh --check"
  echo "  scripts/publish-events-local.sh --apply"
  exit 2
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

AUTO_ROOT="${AUTO_MATTE_ROOT:-/Users/leguillyjean-christophe/Documents/Projects/Auto-Matte}"
DEFAULT_LOCAL_GEN="$AUTO_ROOT/source/generer_pages_seo.py"
BUNDLED_GEN="$ROOT/scripts/event-publisher/generate-events-cloud.py"

GEN="${EVENT_PUBLISHER_GENERATOR:-$DEFAULT_LOCAL_GEN}"
EXPORT="${EVENT_PUBLISHER_EXPORT_DIR:-$AUTO_ROOT/exports/site-seo}"

if [[ "${EVENT_PUBLISHER_USE_BUNDLED:-0}" == "1" ]]; then
  GEN="$BUNDLED_GEN"
  export DEDICALIVRES_ALLOW_EXTERNAL_EXPORT=1
fi

cd "$ROOT"

if [[ "${PUBLICATION_P0_TARGETED:-false}" == "true" || "${PUBLICATION_TARGETED:-false}" == "true" ]]; then
  if [[ -z "${PUBLICATION_REFERENCE_DATE:-}" ]]; then
    PUBLICATION_REFERENCE_DATE="$(node -e 'process.stdout.write(new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Paris"}).format(new Date()))')"
  fi
  export PUBLICATION_REFERENCE_DATE
fi

echo "================================================"
echo " DEDICALIVRES — PUBLICATION EVENEMENTS LOCALE"
echo "================================================"
echo "MODE=$MODE"
echo "ROOT=$ROOT"
echo "AUTO_MATTE=$AUTO_ROOT"
echo "GENERATOR=$GEN"
echo "EXPORT=$EXPORT"

if [[ ! -f "$GEN" ]]; then
  echo "STOP : générateur Auto-Matte introuvable."
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo
  echo "STOP : dépôt non propre."
  git status --short
  exit 1
fi

if [[ "$MODE" == "--apply" && "${PUBLICATION_P0_TARGETED:-false}" != "true" && "${PUBLICATION_TARGETED:-false}" != "true" ]]; then
  echo "STOP : copie globale désactivée ; autorisations de jobs requises."
  exit 1
fi

echo
echo "=== GIT ==="
git branch --show-current
git log -1 --oneline

echo
echo "=== GENERATEUR ==="
python3 -m py_compile "$GEN"
echo "PASS py_compile"

echo
echo "=== DRY RUN AUTO-MATTE ==="

python3 "$GEN" \
  --existing-event-pages "$ROOT/evenement" \
  --sortie "$EXPORT" \
  --dry-run

if [[ "$MODE" == "--check" ]]; then
  echo
  echo "=== TESTS ETAT COURANT ==="

  node scripts/test-territorial-pages.mjs
  node scripts/test-author-seo-pages.mjs
  node scripts/test-event-canonical-client.mjs
  node scripts/test-static-agenda-previews.mjs
  node scripts/test-public-event-canonical-links.mjs
  node scripts/test-event-legacy-compat.mjs

  echo
  echo "PASS CHECK : aucune publication effectuée."
  exit 0
fi

echo
echo "=== GENERATION REELLE AUTO-MATTE ==="

python3 "$GEN" \
  --existing-event-pages "$ROOT/evenement" \
  --sortie "$EXPORT"

if [[ ! -d "$EXPORT/evenement" ]]; then
  echo "STOP : export evenement/ absent."
  exit 1
fi

if [[ ! -f "$EXPORT/sitemap-evenements.xml" ]]; then
  echo "STOP : sitemap export absent."
  exit 1
fi

echo
echo "=== GARDE-FOU URL HISTORIQUES ==="

python3 - \
  "$ROOT" \
  "$EXPORT" \
  "${PUBLICATION_DEPUBLISH_PATHS:-[]}" \
  "${PUBLICATION_DEPUBLISH_EVENT_IDS:-[]}" <<'PY'
from pathlib import Path
import json
import os
import sys
import xml.etree.ElementTree as ET

root = Path(sys.argv[1])
export = Path(sys.argv[2])

try:
    raw_authorized = json.loads(
        sys.argv[3] or "[]"
    )
except json.JSONDecodeError as exc:
    raise SystemExit(
        "STOP : PUBLICATION_DEPUBLISH_PATHS invalide."
    ) from exc

if not isinstance(raw_authorized, list):
    raise SystemExit(
        "STOP : PUBLICATION_DEPUBLISH_PATHS doit être un tableau JSON."
    )

authorized_names = set()

try:
    raw_event_ids = json.loads(
        sys.argv[4] or "[]"
    )
except json.JSONDecodeError as exc:
    raise SystemExit(
        "STOP : PUBLICATION_DEPUBLISH_EVENT_IDS invalide."
    ) from exc

if not isinstance(raw_event_ids, list):
    raise SystemExit(
        "STOP : PUBLICATION_DEPUBLISH_EVENT_IDS doit être un tableau JSON."
    )

if len(raw_event_ids) != len(raw_authorized):
    raise SystemExit(
        "STOP : événements et chemins de nettoyage non alignés."
    )

authorized_event_by_name = {}

for event_id, value in zip(raw_event_ids, raw_authorized):
    path = Path(
        str(value)
    )

    if (
        len(path.parts) != 2
        or path.parts[0] != "evenement"
        or path.suffix != ".html"
        or path.name == "index.html"
    ):
        raise SystemExit(
            "STOP : chemin de dépublication non autorisé : "
            + str(value)
        )

    authorized_names.add(
        path.name
    )

    authorized_event_by_name[path.name] = str(event_id)


def pages(directory):
    return {
        p.name
        for p in directory.glob("*.html")
        if p.name != "index.html"
    }


old = pages(
    root / "evenement"
)

new = pages(
    export / "evenement"
)

added = sorted(
    new - old
)

removed = sorted(
    old - new
)

unauthorized = [
    name
    for name in removed
    if name not in authorized_names
]

authorized_removed = [
    name
    for name in removed
    if name in authorized_names
]


print(
    "Pages actuelles :",
    len(old)
)

print(
    "Pages générées :",
    len(new)
)

print(
    "Ajouts :",
    len(added)
)

print(
    "Suppressions détectées :",
    len(removed)
)

print(
    "Suppressions autorisées :",
    len(authorized_removed)
)


if added:
    for name in added[:20]:
        print(
            "  +",
            name
        )


if unauthorized:
    for name in unauthorized[:20]:
        print(
            "  !",
            name
        )

    raise SystemExit(
        "STOP : suppression historique non autorisée."
    )


if authorized_removed:
    for name in authorized_removed:
        print(
            "  - autorisé :",
            name
        )


manifest_path = (
    export
    / "event-pages-manifest.json"
)

try:
    manifest_events = json.loads(
        manifest_path.read_text(encoding="utf-8")
    ).get("events", {})
except (OSError, json.JSONDecodeError, AttributeError) as exc:
    raise SystemExit(
        "STOP : manifeste événement généré invalide."
    ) from exc

for name in authorized_removed:
    event_id = authorized_event_by_name[name]
    replacement_slug = manifest_events.get(event_id)

    if replacement_slug is None:
        continue

    replacement_name = str(replacement_slug) + ".html"

    if replacement_name == name or replacement_name not in new:
        raise SystemExit(
            "STOP : ancienne fiche retirée sans remplacement canonique valide : "
            + name
        )


sitemap = (
    export
    / "sitemap-evenements.xml"
)

tree = ET.parse(
    sitemap
)

ns = {
    "s":
      "http://www.sitemaps.org/schemas/sitemap/0.9"
}

entries = tree.findall(
    ".//s:url",
    ns
)


print(
    "Sitemap :",
    len(entries)
)


# Canonical URLs and physical historical pages are intentionally distinct.
sys.path.insert(0, str(root / "scripts" / "event-publisher"))
from verify_canonical_corpus import verify_corpus
verify_corpus(root, export, {f"evenement/{slug}.html" for slug in manifest_events.values()})


if os.environ.get("PUBLICATION_P0_TARGETED") != "true" and os.environ.get("PUBLICATION_TARGETED") != "true":
    for name in authorized_removed:
        target = root / "evenement" / name
        if not target.exists():
            raise SystemExit(
                "STOP : page autorisée introuvable avant retrait : " + name
            )
        target.unlink()


print(
    "PASS garde-fou historique"
)
PY
echo
echo "=== COPIE VERS LE WORKTREE ==="

if [[ "${PUBLICATION_P0_TARGETED:-false}" == "true" ]]; then
  node scripts/project-p0-publication.mjs pages "$EXPORT"
elif [[ "${PUBLICATION_TARGETED:-false}" == "true" ]]; then
  node scripts/project-targeted-publication.mjs pages "$EXPORT"
else
  echo "STOP : mode de projection non reconnu."
  exit 1
fi

echo
echo "=== SNAPSHOT PUBLIC ==="
node scripts/capture-territorial-catalog.mjs

echo
echo "=== CANONICAL MAP ==="
node scripts/build-event-canonical-map.mjs

echo
echo "=== CLIENT CANONIQUE NAVIGATEUR ==="
node scripts/build-event-canonical-client.mjs

echo
echo "=== PAGES TERRITORIALES ==="
node scripts/build-territorial-pages.mjs

echo
echo "=== APERCUS STATIQUES AGENDA ==="
node scripts/build-static-agenda-previews.mjs

echo
echo "=== PAGES AUTEURS ==="
node scripts/build-author-pages.mjs

if [[ "${PUBLICATION_P0_TARGETED:-false}" == "true" ]]; then
  node scripts/project-p0-publication.mjs aggregates
elif [[ "${PUBLICATION_TARGETED:-false}" == "true" ]]; then
  node scripts/project-targeted-publication.mjs aggregates
  if [[ "$MODE" == "--apply" ]]; then
    node scripts/dedi27-publication.mjs --apply
    if grep -q 'data-dedi27-release="1"' index.html; then
      DEDI27_HISTORICAL_PUBLISHED_BASE="$(git rev-parse HEAD)" node scripts/audit-dedi27-release-preservation.mjs
    fi
  fi
fi

echo
echo "=== TESTS ==="

node scripts/test-territorial-pages.mjs
node scripts/test-author-seo-pages.mjs
node scripts/test-event-canonical-client.mjs
node scripts/test-static-agenda-previews.mjs
node scripts/test-public-event-canonical-links.mjs
  node scripts/test-event-legacy-compat.mjs
node --check event.js
node --check authors-presence.js

echo
echo "=== INVARIANTS FINAUX ==="

python3 - <<'PY'
from pathlib import Path
import json
import xml.etree.ElementTree as ET

pages = [
    p for p in Path("evenement").glob("*.html")
    if p.name != "index.html"
]

mapping = json.loads(
    Path(
        "docs/territoires/event-canonical-map.json"
    ).read_text(encoding="utf-8")
)

missing = json.loads(
    Path(
        "docs/territoires/event-canonical-missing.json"
    ).read_text(encoding="utf-8")
)

tree = ET.parse("sitemap-evenements.xml")
ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
entries = tree.findall(".//s:url", ns)

print("Fiches :", len(pages))
print("Canonical map :", len(mapping))
print("Missing :", len(missing))
print("Sitemap :", len(entries))

import sys
sys.path.insert(0, str(Path("scripts/event-publisher")))
from verify_canonical_corpus import verify_corpus
assert not missing
assert len(set(mapping.values())) == len(mapping)
verify_corpus(Path.cwd(), Path.cwd(), set(mapping.values()))

for p in [Path(name) for name in mapping.values()]:
    html = p.read_text(encoding="utf-8")

    assert 'rel="canonical"' in html, p
    assert 'data-event-id=' in html, p
    assert '/event.js' in html, p
    assert '/accessibilite.css' in html, p

print("PASS invariants")
PY

echo
echo "=== DIFF CHECK ==="
git diff --check

echo
echo "=== ETAT FINAL ==="
git status --short

echo
echo "=== DIFF STAT ==="
git diff --stat

echo
echo "================================================"
echo " PUBLICATION PREPAREE LOCALEMENT"
echo " Aucun git add / commit / push n'a été exécuté."
echo "================================================"
