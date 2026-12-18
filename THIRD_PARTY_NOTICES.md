# Composants tiers

| Composant | Version | Licence | Emplacement | Source |
| --- | --- | --- | --- | --- |
| three.js (cœur et modules `examples/jsm` importés) | 0.186.1 | MIT — `vendor/three/LICENSE` | `vendor/three/` | paquet npm `three@0.186.1` |
| fflate (embarqué par three.js, utilisé par `FBXLoader`) | celle du paquet three 0.186.1 | MIT — en-tête de `vendor/three/examples/jsm/libs/fflate.module.js` | idem | idem |

Les fichiers sont copiés tels quels. Pour changer de version : remplacer le dossier depuis le paquet npm, mettre ce tableau à jour, relancer les tests navigateur.
