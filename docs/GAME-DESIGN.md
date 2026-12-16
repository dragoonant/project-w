# Project W: game design

Working title **Project W** (owner, 2026-12-16: "call it project w for now"). Credited to **evilgouki**. All proper names are placeholders until the owner says otherwise.

## 1. What it is
An original fantasy turn-based strategy game for the browser. A handful of **commanders** (heroes) each lead hired **troop squads** across a square-grid battlefield. Commanders are far stronger than any squad, troops fight best inside their commander's command range, and a squad's ten soldiers are all visible on the board and fall one by one.

**Inspiration, said out loud (rules 3, 18, 29):** the owner asked on 2026-12-15 for "a spiritual successor to warsong/langrisser", loving "how the heroes would fight armies by themselves" and the charming hero graphics of the 16-bit era. We own the genre, not the franchise: commander-plus-troops tactics, a class triangle and hiring before battle are genre mechanics; **no names, characters, story beats, maps, music, art or UI layouts from that series are used.** Must-avoid story beats: a fallen royal castle in the opening, a fleeing prince, a holy sword and its dark twin.

## 2. Presentation concept (rule 21)
**"A lamplit war-game on a cartographer's table."** The battlefield is a painted diorama board sitting on a wooden table, lit by a warm lantern; units are rounded hand-painted game pieces. UI skin: parchment panels, brass edges, lantern amber on deep indigo, a storybook serif for titles. Approved look: style D (`docs/art/style-reference-D.png`), picked by the owner on 2026-12-15.

Must not look like: project-x ("Precinct dispatch": dark, neon, hard-edged), Three Kingdoms Tactics ("war-council sand table": muted ink and sand), the starter template. Ours is bright, saturated, warm and rounded, with the lantern as the recurring motif.

## 3. Figure style (rule 7; written once, see `docs/figures.md` when the asset pass adds measurements)
Style D: stylized 3D game pieces with hand-painted textures and smooth rounded forms, about **2.5 head-heights** tall with the head about **40% of total height**, large simple eyes, oversized weapon, clean readable silhouette, matte paint. Static fused meshes with procedural motion (hop, lunge, tilt, fall); no skeletal animation (rule 15). Image prompts describe measurements and materials only (rule 23).

## 4. World and story
**The Tessel Reach** is river country. Its roads and fields are kept safe by great **lanterns** whose flames hold back the **Gloam**, a creeping dusk-fog that sours crops and loses travellers. The river kingdom of **Aldermere** keeps its lanterns through the **Lantern Wardens**. Across the river, the forest marches of the **Thornwood Compact** have watched their own lanterns go dark one by one. Their army, the **Verdant Host**, marches to take Aldermere's flames by force.

### Cast
| Id | Name | Role | Look |
|---|---|---|---|
| rowan | **Rowan Hale** | Newly sworn banner-captain of Fennick Ford. Earnest, stubborn, too quick to charge. Player lead; losing Rowan loses the battle. | Blue plate armour, red cape, short brown hair, broad sword |
| mirelle | **Mirelle Sunvane** | Lamplighter-scholar of the Wardens. Dry wit, knows more than she says. Mage. | White robes with amber trim, long red hair, lantern-headed staff |
| osk | **Osk Brandel** | Old road-marshal of horse, once rode beside Sable. Gruff, kind. Cavalry commander. | Grey beard, weathered blue-and-brass armour, lance, dappled grey horse |
| brack | **Captain Dolf Brack** | Verdant Host levy captain. Tired, decent, following orders. Stage 1 boss. | Green surcoat over mail, kettle helm, axe |
| sergeant | **Host Sergeant** | Generic enemy sub-commander. | Green brigandine, bronze cap, sword and shield |
| sable | **Dame Sable Ulric** | Commander of the Host's dark riders. Proud, honourable. Stage 2 boss. | Black-and-green armour, black horse, sabre |
| ysolt | **Thornseer Ysolt** | The General's adviser. Calm, unsettling. Mage. Escapes at the end. | Moss-green hooded robe, antler-and-briar staff |
| morrow | **Warden-General Hesk Morrow** | Leader of the Host. Not a villain: a man out of time. Stage 3 boss. | Heavy bronze-and-green plate, fur mantle, great halberd |

### Beats
- **Prologue.** Lanterns dim along the border. Rowan, sworn a week ago, holds the toll bridge at Fennick Ford with one company.
- **Stage 1, "The Toll at Fennick Ford".** Brack's levy demands the bridge. Rowan refuses. Mirelle arrives on turn 2 by the west road carrying news from the Wardens. After: Brack, beaten, says they did not come for the bridge: "We came for your light. Ours is dying." While they fought, riders took the flame-core from the Ford's lantern.
- **Stage 2, "Lanterns in the Thornwood".** Rowan and Mirelle chase Dame Sable's riders through the Thornwood. Osk Brandel joins; he knows how Sable rides. Archers wait in the trees. After: Sable yields the core, already guttering. The Gloam is deep in Thornwood. Morrow has seized Castle Harrowmere, an Aldermere border keep, for the Great Lantern in its tower. Ysolt has told him the flame can be carried home. Mirelle: a great flame moved is a flame killed, for both lands.
- **Stage 3, "The Gate of Harrowmere".** The assault. Ysolt holds the inner court, Morrow the keep. After: Morrow falls to one knee; Rowan offers what the Wardens should have offered years ago: wick-bearers to rekindle Thornwood's lanterns the slow, right way. Truce.
- **Epilogue and hook.** Ysolt is gone, and so is a page of the Wardens' lantern ledger. Mirelle: lanterns do not simply go out. Someone has been snuffing them. To be continued.

Tone: warm storybook adventure with real stakes; humour from Mirelle and Osk; nobody is evil for the sake of it.

### Narration (fixed text; voiced by the narrator)
- `nar-prologue`: "In the Tessel Reach, the lanterns keep the roads. Where their light falls, the fields are sweet and travellers come home. Where it fails, the Gloam comes in. This autumn, across the river, the lanterns of the Thornwood began to go dark."
- `nar-s1`: "Fennick Ford. One bridge, one toll house, one lantern, and a captain sworn in only a week ago. At dawn, green banners came down to the water."
- `nar-s2`: "The riders took the heart of the Ford's lantern and fled into the Thornwood, where the old trees swallow the road and the light alike."
- `nar-s3`: "Castle Harrowmere. In its tower burns the Great Lantern, mother of every flame in the Reach. Tonight the Verdant Host holds its gate."
- `nar-epilogue`: "So the wick-bearers went east, and one by one the lanterns of the Thornwood were lit again. But a lantern does not simply go out. Someone had been snuffing them."

### Barks (voiced, short)
`rowan-1` "Hold the line! For the Ford!" · `rowan-2` "With me!" · `rowan-3` "Not one step back." · `mirelle-1` "Mind your eyebrows." · `mirelle-2` "Let there be light." · `mirelle-3` "Stand still, this only stings a little." · `osk-1` "Ride them down!" · `osk-2` "Old bones, same lance." · `brack-1` "Take the bridge!" · `sable-1` "You ride well. Not well enough." · `ysolt-1` "The dark is patient." · `morrow-1` "My people are out of time!" · `morrow-2` "Then come and take it back."

## 5. Game flow
Title (New game / Continue, rule 22) → prologue story scene → for each of the three stages: story scene (before) → **Muster** (hire troops with gold) → **Battle** → result (gold, levels) → story scene (after) → ... → epilogue → credits ("To be continued"). The campaign and the battle in progress are both saved (key `pw-save`).

## 6. Stages
| # | Id | Map | Player | Enemy | Win | Lose |
|---|---|---|---|---|---|---|
| 1 | `s1-fennick-ford` | 16x12. River runs north-south through the middle with one stone bridge and one shallow ford to the south; toll house and camp on the west bank; a small wood on each bank. | Rowan (west bank, by the bridge). Mirelle arrives turn 2 on the west road. | Brack with 4 squads (blades, pikes) east of the bridge; a Sergeant with 3 squads (blades, bows) who makes for the ford. | Defeat Brack | Rowan defeated, or turn 16 ends |
| 2 | `s2-thornwood` | 20x14. Dense forest cut by a winding road west to east; a hill clearing in the middle; a stream with two crossings; ruined lantern-post in the east. | Rowan, Mirelle, Osk start in the west. | Two Sergeants with bow-heavy squads hidden beside the road (hold until approached); Sable with 4 rider squads in the east who advances from turn 3. | Defeat Sable | Rowan defeated, or turn 20 ends |
| 3 | `s3-harrowmere` | 20x16. Castle in the north-east: outer wall with one gate facing south and a breach in the west wall; inner court; keep tile in the far corner. Open ground with a road, a wood and a low hill to the south-west. | All three heroes in the south-west. | Sergeant with pikes at the gate; Sergeant with bows on the court side of the wall; Ysolt with 3 squads in the court; Morrow with 4 elite squads on the keep (holds). | Defeat Morrow | Rowan defeated, or turn 24 ends |

The first stage teaches (a short coach-mark tutorial: select, move, attack preview, command range, end phase).
