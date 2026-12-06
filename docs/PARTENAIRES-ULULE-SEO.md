# Pages partenaires et jauges Ulule

L'ADMIN existant décide quels projets sont visibles. Aucun nouveau champ : le lien Ulule, le texte, le visuel, les dates et l'autorisation restent la source de vérité. Les campagnes non Ulule restent dans le répertoire public sans page Ulule ni jauge.

- Les adresses de campagne utilisent l'identifiant local stable. Le titre, la description et l'image de partage sont générés en HTML, uniquement depuis les lignes lisibles par le rôle anonyme, actives et bénévoles. Le sitemap dédié est annoncé dans robots.txt.
- Un brouillon, une révision remplacée, une campagne désactivée ou expirée ne passe pas le contrôle anonyme de la page. La publication statique et le sitemap se réconcilient aux minutes 13 et 43 (horaire GitHub au mieux), avec verrou partagé, deux lectures concordantes et une liste fermée de fichiers. Le prochain passage retire les fichiers terminés. Les moteurs et leurs caches ont leur propre délai.
- La jauge consulte l'API en lecture seule via Supabase, sans requête directe du navigateur vers Ulule ni iframe obligatoire. Seules les références publiques et le pourcentage sont transmis au navigateur. Une consultation ouverte peut renouveler l'affichage à 30 min ; les chiffres sont masqués si la source ne répond plus, n'est pas valide ou si le projet est clôturé. Aucune soumission, paiement ou réservation.
- Une panne des partenaires ne bloque pas la navigation. La projection statique refuse un registre incohérent, tronqué ou trop grand au lieu de déclarer les pages retirées à tort.
- Pour rejouer : `node --test scripts/test-partner-ulule-seo.mjs`, puis `node scripts/refresh-partner-seo.mjs --verify-live` (lecture du registre public). N'effectuez pas de test de désactivation sur une campagne réelle.
