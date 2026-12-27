# Crédits

Tout ce qui n'est pas listé ici (code, modèles, animations, musiques) a été créé pour ORIS.
Sauf mention contraire (soldats), les éléments ci-dessous sont dans le domaine public (**CC0 1.0**) : leur usage et leur redistribution sont libres.
Ils ont été recoupés, égalisés et mélangés pour le jeu.

## Armes, impacts et explosions : `public/snd/near.mp3`, `tail.mp3`, `far.mp3`, `boom.mp3`, `imp.mp3`, `mech.mp3`
**The Free Firearm Sound Library**, Ben Jaszczak et Still North Media, CC0.
https://opengameart.org/content/the-free-firearm-sound-library
(copie utilisée : https://github.com/buddingmonkey/FreeFirearmsSFXLibrary)
Tirs remontés en couches (claquement, souffle, coup grave, écho) par `tools/armes_son.py`. Impacts et douilles : chocs tirés des bruits de pas ci-dessous.

## Pas : `public/snd/steps.mp3`
Publiés en CC0 sur OpenGameArt :
- Fantozzi's Footsteps (Grass/Sand & Stone) : https://opengameart.org/content/fantozzis-footsteps-grasssand-stone
- Different steps on wood, stone, leaves, gravel and mud : https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud
- Sound effects pack (Owlish Media) : https://opengameart.org/content/sound-effects-pack
- Steps in wood floor : https://opengameart.org/content/steps-in-wood-floor
- Metal footsteps on concrete : https://opengameart.org/content/metal-footsteps-on-concrete
- Snow and gravel footsteps (Corsica_S, Iwan Gabovitch) : https://opengameart.org/content/42-snow-and-gravel-footsteps
- Wet snow steps (qubodup) : https://opengameart.org/content/9-wet-snow-steps

## Images et objets : `public/tex`, `public/sky`, `public/mdl`
**Poly Haven** (https://polyhaven.com), CC0 : matières, ciels et objets photographiés ou scannés, puis simplifiés, recolorés et recompressés pour le jeu.
Page de chaque élément : `https://polyhaven.com/a/<nom>`. Copies utilisées : https://github.com/zuujis-cc0

- Matières : asphalt_02, clay_roof_tiles_02, coast_sand_01, concrete_floor_worn_001, concrete_wall_008, container_side, dirt_floor, farm_soil, forest_leaves_02, gravel_floor_02, green_metal_rust, leafy_grass, palm_tree_bark, pavement_02, pine_bark, raw_plank_wall, red_brick_03, rock_boulder_dry, rock_face_03, rough_linen, snow_02, weathered_planks, white_plaster_02.
- Ciels : kloofendal_48d_partly_cloudy, table_mountain_1, table_mountain_2, overcast_soil.
- Objets : Barrel_01, Barrel_02, barrel_03, wooden_crate_01, wooden_crate_02, wooden_military_crate, ammo_box, treasure_chest, cardboard_box_01, wine_barrel_01, concrete_road_barrier, concrete_road_barrier_02, covered_car, boulder_01, namaqualand_boulder_02, namaqualand_boulder_04, namaqualand_cliff_01, namaqualand_cliff_02, potted_plant_01, potted_plant_02, potted_plant_04, planter_pot_clay, street_lamp_01, street_lamp_02, steel_frame_shelves_03, metal_trash_can, trashbag, propane_tank, metal_jerrycan, cement_bag, exterior_aircon_unit, utility_box_02, portable_generator, wooden_picnic_table, old_tyre, tree_stump_01, hand_truck, fire_hydrant, wicker_basket_01, wooden_bucket_01, plastic_crate_01, lifebuoy, security_light, shrub_02, shrub_03, shrub_04, fern_02, grass_medium_02, weed_plant_02, pine_sapling_small, fir_sapling_medium, island_tree_02, tree_small_02, quiver_tree_01.
- Feuillages (`fir`, `foliage`, `frond`, `blade`) : composés avec les feuilles de fir_sapling_medium et island_tree_02.

## Zone 51 : `public/js/zone51.js`, `public/mdl/alien_*`

Soucoupe, cuves, écrans et aliens entièrement créés par le code du projet (`tools/aliens.mjs`, `tools/aliens_tex.py`), sans source extérieure.

## Soldats : `public/mdl/soldat.bin.gz`, `public/tex/soldat`
**Microsoft Rocketbox** (https://github.com/microsoft/Microsoft-Rocketbox), licence MIT ci-dessous : corps, têtes, casques, gilets, poches et accessoires, découpés en pièces, allégés et adaptés au squelette du jeu. Les motifs de camouflage, drapeaux, écussons et noms d'origine ont été retirés. Le chapeau de brousse, le foulard, le ceinturon et le couchage du sac sont faits ici.

- Personnages utilisés : Military_Male_01, 02, 03, 04 et 06, Police_Male_02 et 04, Fire_Male_04, Delivery_Male_01, Wood_Male_01.
- Tenues d'opérateur (`public/mdl/tenues.bin.gz`, `kef_*`, `divers_*`) : keffieh, chèche, lunettes et bandoulière créés par `tools/tenues.py` ; la casquette et le corps viennent des modèles ci-dessus.

> MIT License
>
> Copyright (c) 2020 Microsoft
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Les scripts de préparation sont dans `tools/`.
