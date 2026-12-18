# WarLike Modeliser

Application web **autonome** de création graphique 2D et 3D. Elle ne contient **aucun éditeur de scripts** et ne modifie pas WarLike Engine.

## Ouvrir

Le site est statique et prêt à être hébergé sur GitHub Pages ou Cloudflare Pages. Pour un test local :

```bash
python -m http.server 8080
```

Puis ouvrir http://localhost:8080/ depuis le dossier du dépôt. Three.js (0.186.1) est rangé dans `vendor/three` : l'application s'ouvre sans connexion Internet.

## Interface et personnalisation

- Six thèmes enregistrés localement : Graphite, Obsidian, Midnight Blue, Cyber Violet, Light Studio et Military Tactical.
- Icônes vectorielles SVG intégrées aux commandes, sans téléchargement de police d'icônes.
- Raccourcis 2D : Ctrl+Z (annuler), Ctrl+Y ou Ctrl+Maj+Z (rétablir).

## Outils

- **2D** : importer PNG/JPEG/WebP, dessiner, gommer, restaurer l'image d'origine, pipette, lignes, rectangles, ellipses, annuler/rétablir, rogner les marges transparentes, miroirs horizontal/vertical, rotation 90°, vider le canvas, supprimer le fond par propagation depuis les coins, déplacer et zoomer, exporter PNG transparent.
- **3D** : créer une géométrie approximative à partir de la silhouette ou de la luminance, régler profondeur/résolution, orienter la vue avec la souris, changer la taille et l'orientation du modèle, basculer l'affichage filaire, choisir la vue face/profil, recentrer la caméra et exporter GLB.
- **Projet** : enregistrer un fichier `.modeliser.json` et le rouvrir pour poursuivre l'édition.
- **Métadonnées** : exporter un manifeste `.warlike.json` documentant les noms des fichiers et les réglages.
- Images traitées localement dans le navigateur, sans téléversement à un service externe.

## Utilisation dans WarLike Engine

Exporter le sprite PNG ou le modèle GLB, puis importer ce fichier **manuellement** dans la bibliothèque d'assets de WarLike Engine. Le manifeste est informatif, pas un mécanisme d'importation automatisé.

## Limitations

La reconstruction 3D ne déduit pas les surfaces invisibles d'une image. Elle produit un volume pixelisé approximatif ; ce n'est ni de la photogrammétrie ni de la génération 3D assistée par IA. La précision dépend du détourage et de la résolution choisie.

La syntaxe JavaScript peut être vérifiée sans navigateur ; le fonctionnement WebGL, l'export GLB et les interactions nécessitent une QA dans un navigateur compatible WebGL2.

## WAR Blender Bridge (MD.01)

Le site Web reste autonome. Le bridge est une CLI Python locale optionnelle, sans serveur HTTP, sans installation automatique ni accès réseau. Installer Blender séparément (version 4.5 minimum), puis depuis la racine du dépôt :

```powershell
python bridge/blender_bridge.py --blender "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" diagnose
```

Si Blender est dans PATH, `python bridge/blender_bridge.py diagnose` suffit. La variable WARLIKE_BLENDER permet aussi de définir le chemin. Le diagnostic JSON indique la version et les capacités effectivement disponibles. MD.01 ne convertit pas encore les fichiers et n'est pas relié à l'interface Web. Aucun code ni binaire Blender n'est distribué avec le bridge.

Tests : `python -m unittest discover -s tests -p "test_blender_bridge.py"`.

### MD.03 — Conversion privée des packs FBX

```powershell
python bridge/blender_bridge.py convert-packs --output "$HOME/WarLikePrivate/converted" --archive "Pro Rifle Pack.zip" --archive "Shooter Pack.zip" --archive "Pro Sword and Shield Pack.zip" --archive "Magic Locomotion Pack.zip"
```

Utiliser les chemins réels des archives et une destination nouvelle hors dépôt. Le convertisseur utilise Blender en arrière-plan avec conservation des actions, des armatures et des skins, puis vérifie la structure GLB et la présence de clips de durée positive. Les références Arissa doivent contenir un skin. Le rapport documente les fichiers convertis, les erreurs, les index de clips et les empreintes SHA-256. Aucune publication automatique. La commande ne certifie pas le retargeting ni l'import dans l'éditeur Web. Les tests de bridge simulent Blender ; les quatre packs réels restent à convertir sur une installation compatible.

### MD.04 — Inspection des armatures importées

Dans Espace 3D, ouvrir Armature importée · Inspection et choisir un FBX ou GLB autonome (64 Mio maximum). L'import conserve le graphe original, les skins et les clips en mémoire, affiche le squelette et permet de consulter les os, leurs parents et positions locales. Les ressources externes sont refusées. Cette session est distincte du modèle éditable : ni sauvegarde du projet, ni export du modèle importé, ni édition des os, ne sont encore pris en charge. La lecture des clips est disponible depuis MD.05. Aucun fichier Mixamo n'est distribué.

### MD.05 — Timeline des animations importées

Dans Armature importée, ouvrir Animations importées · Timeline. Les clips de durée positive avec pistes sont sélectionnables par index, même si leurs noms sont identiques. Lire/Pause, Arrêter (retour au début), curseur temporel, vitesse 0,25× à 2× et boucle utilisent AnimationMixer sur le modèle original. Quitter la vue 3D met la lecture en pause ; fermer ou remplacer le modèle libère le mixer. La session ne modifie pas le projet éditable. Édition des clés, export des clips importés et retargeting restent à réaliser. Validation navigateur sur les packs réels requise.

### MD.06 — Retargeting humanoïde

Ouvrir le personnage cible dans Armature importée, puis choisir un second FBX/GLB dans Retargeting · Mixamo et sélectionner un clip source. Le transfert échantillonne les rotations à 30 Hz (60 secondes maximum), associe les noms Mixamo et quelques alias anatomiques, et corrige les orientations de repos. Les os indispensables manquants ou ambigus entraînent un refus. Le nouveau clip est ajouté à la Timeline de la cible, sans écrasement des clips existants. Translations, root motion, doigts, échelles et correspondances manuelles exclus. Les clips restent en mémoire ; export, tests de déformation sur personnages réels et validation des packs Mixamo restent à effectuer.

### MD.15 — Export des personnages importés

Dans Armature importée, utiliser Exporter armature et clips GLB. La lecture est arrêtée avant export ; le graphe original, les skins et les clips présents dans la session sont transmis à GLTFExporter. Le fichier autonome est vérifié (en-tête GLB v2, présence des meshes et skins, nombre de clips, absence de ressources externes). Importer ensuite le GLB manuellement dans WarLike Engine. Les modèles éditables conservent leur export existant. Les tests navigateur couvrent un modèle synthétique riggé, deux clips et les facteurs PBR. La compatibilité avec les packs Mixamo réels et le rendu dans Engine doivent encore être certifiés ; aucune publication automatique des assets.


### MD.16 — Variantes de modèles de la boutique

Dans Espace 3D, ouvrir **Asset Store · Variantes 3D**. Charger le catalogue WarLike Originals, rechercher un modèle, puis l'ouvrir ; une URL GLB directe de la boutique est aussi acceptée. Le fichier est lu en mémoire, sans sauvegarde manuelle sur disque. Le mode travaille sur une copie de la hiérarchie importée : matériaux existants, textures, armatures et clips ne sont pas volontairement aplatis. Modifier la couleur, la rugosité ou la métallisation d'un matériau ; ajouter une pièce géométrique à un parent (y compris un os), puis régler sa position, sa rotation et son échelle locales. Le matériau peut être partagé par plusieurs pièces. Les accessoires sont limités à 128.

Enregistrer une variante locale produit un GLB distinct dans IndexedDB, avec identité et provenance de la source. Rouvrir la variante depuis le même navigateur ou exporter facultativement un GLB. Les assets originaux de la boutique ne sont jamais réécrits. Ce mode est indépendant de l'éditeur de maillages natifs : les outils vertex/edge/face, le sculpt, les décals, l'édition de texture et la synchronisation directe vers Library/Engine restent à intégrer. La compatibilité de l'export riggé, les clips, les textures, le CORS de la boutique et la réouverture IndexedDB doivent être testés dans Chromium réel avant certification.


### MD.FIX.01 et MD.FIX.01b — Stabilité et protection du travail

**Sauvegarde automatique locale.** La scène 3D native et l'image 2D sont écrites dans ce navigateur (IndexedDB) pendant l'édition : 0,7 s après la dernière modification, et au plus tard 3 s après la première quand les modifications s'enchaînent sans pause. Rien ne quitte l'ordinateur. Les fichiers `.modeliser3d.json` et `.modeliser.json` gardent exactement leur format ; les anciens fichiers s'ouvrent comme avant.

- **Récupération.** À l'ouverture suivante, une barre annonce le travail retrouvé (scène 3D, image 2D, heure) et propose **Restaurer** ou **Ignorer**. Rien n'est restauré sans réponse. Le travail retrouvé est mis à part : commencer autre chose avant de répondre ne l'écrase pas, et Restaurer demande confirmation s'il doit remplacer un travail en cours. Ignorer l'écarte définitivement.
- **Fermeture.** Un travail qui n'est pas enregistré dans un fichier fait demander confirmation avant de quitter. À la fermeture, le dernier état est en plus copié sur-le-champ dans le stockage de secours ; cette copie complète les écritures régulières, elle ne les remplace pas.
- **Enregistré dans un fichier.** Après « Enregistrer modèle 3D », « Sauver projet » ou l'ouverture d'un fichier, il n'y a plus rien à récupérer ni à confirmer.
- **IndexedDB absent ou en panne.** La sauvegarde bascule sur le stockage de secours (localStorage, 4,5 Mo au plus) et un message le dit. Si aucun stockage n'accepte l'écriture, un message demande d'enregistrer dans un fichier.
- Limites : une seule sauvegarde par navigateur (deux onglets ouverts s'écrasent) ; les sessions Armature importée et Variantes de la boutique ne sont pas concernées ; vider les données du site efface la sauvegarde.

**Primitives.** Extruder, Inset, Chanfreiner et Générer LOD fonctionnent sur le cube, la sphère, le cylindre, le cône et le plan. Un maillage réellement dessiné avec plusieurs matériaux reste refusé par les opérations de topologie. Le chanfrein trouve les deux faces d'une arête par position : il fonctionne sur les coutures (arêtes du cube, couture UV du cylindre, pointe du cône) et laisse la surface fermée.

**Raccourcis 3D.** G, R, S, Suppr (objet sélectionné, en mode Objet), Ctrl+Z, Ctrl+Y et Ctrl+Maj+Z répondent après un clic sur un bouton comme lorsque l'Outliner a le focus. Ils ne se déclenchent jamais pendant la saisie dans un champ ; dans une liste, les lettres restent celles de la liste, Ctrl+Z, Ctrl+Y et Suppr passent. Ctrl+Z agit sur l'espace affiché.

Test navigateur (serveur local sur le port 8765) : `node tests/browser-md-fix01b.mjs`. Hors ligne : `WARLIKE_THREE_DIR` (dossier du paquet `three`) et `WARLIKE_CHROMIUM`.


### MD.FIX.02 — Interface et ergonomie

- **Mises à jour** : l'annonce WarLike est une pastille dans la barre supérieure (ouvrable au clavier) ; elle ne flotte plus par-dessus l'Inspector. Seul Modeliser est concerné : `warlike-update-status.css`, commun aux logiciels WarLike, n'est pas modifié.
- **Outils et modes** : un outil qui ne peut pas servir dans le mode actif est grisé, reste atteignable au clavier, et son infobulle nomme le mode nécessaire. Cliquer dessus l'explique ; le mode n'est jamais changé à la place de l'utilisateur.
- **Sélection** : le mode Triangle annonce « 1 triangle sélectionné (3 sommets) », le mode Arête « 1 arête sélectionnée », le mode Sommet « 1 sommet sélectionné ». La sélection reste par triangle ; la vraie édition par face est le lot MD.FIX.03.
- **Outliner** : une ligne par objet ; le focus clavier reste dans la liste après un choix.
- **Messages** : affichés quelques secondes sur la vue puis effacés ; le dernier reste dans la barre de titre de la vue, sur une ligne. Export OBJ/STL et « Analyser » confirment leur résultat.
- **Panneaux** : la largeur choisie est conservée telle quelle ; une fenêtre étroite affiche des panneaux plus étroits sans réécrire ce choix. Mêmes clés de stockage qu'avant (`warlike.modeliser.panels.v1`, `warlike-modeliser.theme`).
- **Petites fenêtres** : aucun contrôle hors écran de 1024×640 à 360×640 ; sous 600 px de large, la page défile en 3D et la vue garde une hauteur utilisable.

Test : `node tests/browser-md-fix02.mjs` (10 vérifications, mêmes variables d'environnement que `browser-md-fix01b.mjs`).

## Sécurité et vérification — version 0.1.0

- Politique de sécurité dans `_headers` : seul le code de ce dépôt s'exécute. La seule adresse extérieure autorisée est la boutique d'assets WarLike, pour ouvrir une variante gratuite.
- Three.js n'est plus chargé depuis un CDN ; licences dans `THIRD_PARTY_NOTICES.md`.
- `npm test` lance les tests unitaires et le contrat DOM ; les tests navigateur (`tests/browser-*.mjs`) tournent en intégration continue.
- Les règles du dépôt sont dans `AGENTS.md`.
