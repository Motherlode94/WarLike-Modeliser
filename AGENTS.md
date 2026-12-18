# Règles du dépôt — WarLike Modeliser

## Ce dépôt

Une application web autonome de création graphique 2D et 3D : dessin, génération de relief, édition de maillage, UV, peinture de texture, armatures, poids, animation et export (GLB, OBJ, STL). Site statique sans étape de build ; les fichiers sont traités dans le navigateur. `bridge/` est une CLI Python locale et optionnelle vers Blender. Le dépôt ne contient aucun éditeur de scripts et ne modifie pas WarLike Engine.

## Avant de proposer un changement

```sh
npm test
python -m unittest discover -s tests -p "test_blender_bridge.py"
python3 -m http.server 8765 --bind 127.0.0.1 &   # puis les tests navigateur :
node tests/browser-smoke.mjs
```

Une nouvelle commande d'interface entre dans `tests/dom-contract.mjs` ; une opération de maillage a son test de non-régression.

## Interdit ici

- Envoyer une image, un modèle ou un projet vers un service externe : tout est traité localement (WL-LOCAL-001). La seule adresse autorisée est la boutique d'assets WarLike, en lecture, pour une variante gratuite.
- Donner au bridge Blender un accès réseau, un serveur HTTP ou une installation automatique ; committer un pack FBX privé, un asset sous licence ou le résultat de sa conversion (WL-REPO-004).
- Modifier un asset original de la boutique : une variante est une copie distincte, avec identité et provenance.
- Annoncer un format d'import ou d'export, ou une opération de maillage, qui n'est pas réellement produit et testé (WL-HONEST-001).
- Casser la relecture d'un `.modeliser.json` ou d'un manifeste `.warlike.json` existant sans migration (WL-DATA-001).
- Recharger three.js ou une autre bibliothèque depuis un CDN : elle se range dans `vendor/`, avec sa licence et une ligne dans `THIRD_PARTY_NOTICES.md`. Changer la carte d'import de `index.html` impose de mettre à jour son hash dans `_headers` (le test l'indique).
- Un script écrit dans une page, un `onclick="…"` ou une ressource d'un autre site : la politique est `script-src 'self'` (WL-WEB-004).
- Changer de mode ou perdre le travail en cours à la place de l'utilisateur : `work-protection.js` et `mesh-operation-guard.js` ne se contournent pas.

## Autorisations

- Travail sur branche dédiée ; cinq pull requests ouvertes au plus (WL-PR-005).
- Ouvrir une PR, fusionner, modifier `main`, déployer ou toucher à Cloudflare : autorisation explicite du propriétaire (WL-PR-006).

## Règles communes

Ce dépôt suit la bible de production WarLike (dépôt `WarLike-Bible-`). Quand les capacités changent, le README et la version changent dans la même PR (WL-WORK-004).
