# HOTTE-WIDGET-02 — candidat, pas de déploiement
- Reprise du widget de la PR #273, destination fixe /hotte-noel/, widget public sur l'accueil uniquement.
- Configuration sans données privées ; lecture publique ; écriture réservée à private.is_admin() via RLS. Aucune insertion/suppression client.
- Désactivé par défaut ; début au plus tôt le 1 décembre, dates inclusives Europe/Paris. Fin du 26 décembre proposée, modifiable. Aucun effet sur le concours.
- SQL proposé dans docs, non migration automatique. Valider sur PostgreSQL jetable avec fixture private.is_admin(), vérifier anon/non-admin/admin et conflit de révision, puis créer une migration selon procédure du dépôt. Staging NFC ne possède pas le même contrôle admin ; ne pas élargir les permissions.
- Vérifier le chargement/absence de widget si OFF, réseau bloqué, dates, clic, réduction, retour au logo, focus, mobile 390 et desktop, collisions mascotte/accessibilité/agenda. Tester le véritable ADMIN avec session personnelle, en environnement isolé.
- Déployer le schéma validé avec enabled=false, puis uniquement après accord fusionner la branche. Activer manuellement mardi 1 décembre. Pour désactiver : OFF et enregistrer, prend effet au rechargement de l'accueil. Aucun envoi réel.
- Retour arrière : désactiver le widget ; revert du commit de code si nécessaire ; préserver la table désactivée pour éviter une suppression de configuration.
- Ne pas modifier le concours, les widgets partenaires, HelloAsso ou le DESK.
