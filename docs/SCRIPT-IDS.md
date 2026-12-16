# Script ids

Every `script` id the stage data emits (STG-3). The engine only emits a `script` event with the id; the client shows the scene. The line in the first column is the id, then when it fires and who is on the field at that moment. Each id fires **once** per battle. `npm run validate:data` fails if this table and the stage files disagree.

Naming: `<stage>-<what>`. Stage 1 = `s1-fennick-ford`, stage 2 = `s2-thornwood`, stage 3 = `s3-harrowmere`.

## Stage 1: The Toll at Fennick Ford
| Id | Fires when | On the field | Story beat |
|---|---|---|---|
| `s1-start` | start of turn 1, player phase | Rowan and his company on the west bank; Brack's levy east of the bridge; Mirelle not yet here | Brack demands the bridge, Rowan refuses. Coach marks begin. |
| `s1-mirelle-arrives` | start of turn 2, player phase (Mirelle and her squads appear on the west road in the same step) | Rowan, Mirelle, both companies; Brack's levy closing on the bridge | Mirelle arrives with news from the Wardens. |
| `s1-ford-sighted` | start of turn 3, player phase | As above; Sergeant's company wading toward the ford in the south | A lookout calls out the second column at the ford. |
| `s1-crossing` | the first time any player unit stands on the east bank (x 9-15) | Whoever crossed; Brack's levy close by | Rowan pushes over the river; Brack's men react. |
| `s1-dusk` | start of turn 12, player phase | Whoever is left; the Gloam thickens at the edge of the board | Mirelle warns the light is failing: finish this. |
| `s1-ford-held` | the Host Sergeant (`sergeant-1`) is defeated | Rowan's side; Brack, if still alive | The ford column breaks. |
| `s1-brack-defeated` | Captain Brack is defeated (battle won) | Rowan, Mirelle, survivors | Brack: "We came for your light. Ours is dying." Riders took the flame-core meanwhile. |

## Stage 2: Lanterns in the Thornwood
| Id | Fires when | On the field | Story beat |
|---|---|---|---|
| `s2-start` | start of turn 1, player phase | Rowan, Mirelle, Osk and their squads in the west clearing; every enemy hidden or far away | The chase into the Thornwood. Osk joins (introduce him here). |
| `s2-osk-advises` | start of turn 2, player phase | Same | Osk explains how Sable rides: hard on the road, never in the trees. |
| `s2-sable-rides` | start of turn 3, enemy phase, as Sable's riders start to advance | Player company has moved out; Sable and four rider squads in the east | Horns in the east; the riders come down the road. |
| `s2-ambush` | the first time any player unit stands in the central clearing (x 5-11, y 4-9) | The player unit, Sergeant 1's archers in the trees to the north, Sergeant 2's to the south | Arrows from the trees. |
| `s2-stream` | the first time any player unit reaches the stream (x 12-13) | The player unit at the bridge or ford | Mirelle: the Gloam is thick past the water. |
| `s2-lantern-post` | the first time any player unit enters the east arena (x 15-19, y 3-7) | Sable and her riders, or what is left of them | The ruined lantern-post, guttering. |
| `s2-archers-broken` | Sergeant 1 (`sergeant-1`, the northern archers) is defeated | Whoever is left | A short cheer or curse; archers in the trees scatter. |
| `s2-sable-defeated` | Dame Sable is defeated (battle won) | Rowan, Mirelle, Osk, survivors | Sable yields the core, already guttering. Morrow has taken Harrowmere. |

## Stage 3: The Gate of Harrowmere
| Id | Fires when | On the field | Story beat |
|---|---|---|---|
| `s3-start` | start of turn 1, player phase | All three heroes and their squads in the south-west; the castle in the north-east | Rowan briefs the assault; Mirelle on the Great Lantern. |
| `s3-breach-found` | the first time any player unit enters the open ground west of the castle (x 4-9, y 5-8) | The player unit near the rubble breach | Osk spots the breach in the west wall. |
| `s3-gate-reached` | the first time any player unit enters the ground before the gate (x 11-17, y 9-12) | Sergeant 1's pikes at the gate, Sergeant 2's archers behind the wall | The gate is held. |
| `s3-court-entered` | the first time any player unit enters the castle court (x 10-18, y 1-7) | Ysolt and her squads, Morrow's elite on the keep | Ysolt calls up an archer squad (a spawn happens in the same step). |
| `s3-morrow-descends` | same step as `s3-court-entered` (Morrow's stance becomes advance) | As above | Morrow: "Then come and take it back." The keep opens. |
| `s3-ysolt-taunts` | start of turn 6, enemy phase | Whoever is left; Ysolt in the court | "The dark is patient." |
| `s3-ysolt-withdraws` | Ysolt (`ysolt`) is defeated | Whoever is left; Morrow on the keep or coming down | She slips away at the last moment (the client may show her vanishing in smoke). |
| `s3-morrow-defeated` | Warden-General Morrow is defeated (battle won) | Rowan, Mirelle, Osk, survivors | Morrow falls to one knee; Rowan offers wick-bearers. Truce. |
