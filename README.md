# ORIS

FPS multijoueur dans le navigateur. Serveur Python (aucune dépendance), client Three.js.
Lancer en local : `python server.py`.

Maps : Qasr el-Rih, Terminal 9, Zone 51, et L'Île pour le Battle Royale.

- Musiques des danses et du menu : `public/mus` (voir le mode d'emploi dans ce dossier).
- Images de chargement : `public/charge`.
- La progression (niveau, rang, pièces, skins, tenues) est gardée dans le navigateur de chaque joueur.
- Après un changement de forme ou de lumière d'une map : `node tools/bake.mjs <dossier avec node_modules/three> 256 <map>`.
