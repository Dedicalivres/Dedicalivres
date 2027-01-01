# DEDI27 — publication ciblée

**Raccordement local, hors ligne. Aucune autorisation de bascule.**

## Recette Terminal depuis la racine du clone

```bash
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
scripts/publish-events-local.sh --test-dedi27 --cli
node --test scripts/test-project-selected-author-events.mjs scripts/test-dedi27-catalogue-index.mjs scripts/test-publication-deployment.mjs scripts/test-publication-workflow-safety.mjs scripts/test-static-agenda-previews.mjs
git diff --check
git status --short
```

Sans option, le lanceur teste le plan pur. Avec `--isolation`, il vérifie aussi
la preuve Git. Avec `--cli`, il lance en plus des sous-processus sur une copie
temporaire de HEAD avec index et objets Git séparés. Le lecteur de test remplace
fetch uniquement dans ces sous-processus. Aucun commit ni serveur requis.
Les 1 541 tiers sont simulés en attente pour l’ajout. L’édition CLI part de
1 541 fiches dont une sélectionnée. Les tests ne déclenchent aucune rotation.

## Chaîne du lot ordinaire

- La comparaison PREVIEW/EXECUTE des jobs et événements complets reste intacte.
  Avant réservation manuelle, une empreinte distincte des champs publics approuvés
  est transmise par GITHUB_ENV. Le lecteur global FIELDS ne change pas.
- Après prepare, `dedi27-publication.mjs capture` exige une isolation valide,
  un lot réservé de validations ou éditions et le marqueur de diffusion dans
  Git et sur disque. Un GET public par UUID sélectionné ajoute lat, lng et les
  trois champs d’inscription. Le supplément est conservé sous forme d’empreinte
  liée à la preuve. Les fichiers dedi27-manifest.json.capture et
  dedi27-manifest.json sont créés en 0600 près de proof.json hors dépôt.
- Après les agrégats, `--apply` relit les mêmes champs, charge les blobs Git
  de la base scellée, le snapshot, les canoniques et les pages auteurs générées.
  Il refuse une modification DEDI27 préalable, écrit les chemins calculés,
  recalcule et compare tous les octets. L’audit de diffusion suit dans le lanceur.
  Une interruption en cours d’écriture impose de repartir du checkout propre.
- `verify` refait ces lectures et calculs sans écrire. La garde du diff utilise
  uniquement les chemins prouvés. Les deux accueils sont régénérés en mémoire
  à partir de Git avec le générateur commun. Grille courante, compteur et
  marqueurs home doivent être uniques. La comparaison porte sur le fichier
  entier, y compris les cartes. Aucune autorisation générique de l’alias.
- Le manifeste lie aussi le diff complet. Les modes staged et committed contrôlent
  les blobs et le périmètre avant push. La vérification Pages ajoute les chemins
  calculés et les aperçus par groupes de 250 au plus. Les relectures de source
  avant push et après déploiement conservent les contrôles de file et d’auteurs.
- Les nouvelles présences valent false. Les valeurs existantes sont conservées.
  Aucune modification de discovery.links. Une coordonnée DB brute ne remplace
  jamais une entrée communale ou un lieu vérifié exact. Aucun retrait, création
  de profil ou changement de jour implicite.

## Limites de preuve

Les fixtures fournissent les entrées déjà générées. La chaîne cloud, les données
REST réelles, un nouveau commit, la vérification sur HEAD parent, le push et la
réception Pages restent non éprouvés par cette recette. Les parcours spéciaux
Brive, Lorient et P0 gardent leurs propres gardes.

<details>
<summary>Plan initial conservé pour traçabilité, antérieur au raccordement</summary>

## Raccordement restant avant toute activation

1. Dans `publication-jobs.mjs`, conserver la comparaison PREVIEW/EXECUTE des
   jobs et événements complets. Relier la sélection approuvée à la capture
   après claim et stopper si les champs publics ont changé entre les deux.
   Préserver les parcours spéciaux Brive, Lorient et P0 hors de cette branche.
2. Dans `publish-events-cloud.sh`, après `targeted-source-isolation.mjs prepare`,
   uniquement pour le lot ciblé ordinaire et le marqueur HTML de la base Git,
   appeler `supplement(readIsolation(), readOne)`. Lire seulement les UUID
   sélectionnés, par égalité, validated=true et rejected=false. Demander FIELDS
   plus lat, lng, registration_enabled, registration_open_date et
   registration_deadline. Conserver cette preuve séparée en mode 0600 hors
   export, liée à l'isolation et transmise aux étapes suivantes. Ne jamais
   changer FIELDS ni les empreintes globales.
3. Dans `publish-events-local.sh --apply`, après les agrégats ciblés et avant
   les tests, charger la base immuable depuis proof.base, les pages auteurs
   générées, le snapshot et la carte courante. Vérifier le marqueur dans les
   deux versions, les pages canoniques et les empreintes sélectionnées.
   Appeler checkedPlan, appliquer sur copie propre et contrôler la copie avant
   transfert. Refuser toute modification DEDI27 préalable, tout lien symbolique
   ou changement de mode. Rejouer l'audit de diffusion et les tests existants.
4. Dans `check-publication-diff.mjs`, recalculer depuis la base scellée.
   Inventorier indépendamment les chemins suivis, indexés, supprimés et
   nouveaux, sans détection de renommage. Comparer les octets via verify,
   puis autoriser uniquement ces chemins exacts. Contrôler séparément
   agenda-classique.html par régénération des aperçus sur copie et comparaison
   intégrale. Le générateur actuel le produit et la garde actuelle le refuse.
5. Dans `verify-publication-source.mjs`, ajouter la relecture complémentaire
   aux contrôles de source, de file et d'auteurs. Dans publish-events.yml,
   revérifier aussi les blobs indexés après git add et l'arbre du commit
   avant push. Préserver les arrêts existants. Rejouer sur HEAD et HEAD^
   dans une recette distincte autorisée. Dans verify-publication-deployment.mjs,
   étendre la vérification des octets déployés aux chemins calculés et aux
   aperçus, par groupes respectant sa limite de 250 fichiers. Conserver le
   contrôle post-déploiement avant finalisation des jobs.

</details>
