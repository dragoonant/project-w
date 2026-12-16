# Project W (working title)

An original fantasy turn-based tactics game for the browser, an original game by **evilgouki**.

You lead a handful of commanders, each followed by hired troop squads, across a painted tabletop diorama in the river country of the Tessel Reach. The lanterns that keep the roads safe are going dark, and the Verdant Host is marching on Aldermere's flames. Three stages, a full story, and a muster where you spend your gold on pikes, blades, riders and archers before every battle.

Play it at https://dragoonant.github.io/project-w/

## How to play
- **Muster.** Hire troops for each commander's slots. Gold is only spent when you win the stage. "Recommended" fills a balanced company in one tap.
- **Battle.** Move a unit once, then attack, cast, rally or wait. A phase never ends by itself: press End phase. Troops fight best inside their commander's command range. Blades beat pikes, pikes beat riders, riders beat blades; archers hit from two tiles away.
- **Win** by defeating the enemy commander. **Lose** if Rowan falls or the turn limit runs out.
- The game saves on every step. **Continue** on the title screen reopens exactly where you left off, mid-battle included.
- Settings (music, sound effects, voices, animation speed) are on the title screen and in the battle menu.

## Run it
```
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (relative paths, works from any folder)
npm test           # rules engine and campaign tests
npm run typecheck
npm run e2e        # Playwright
```
Useful URL switches: `?anim=instant`, `?battle=s1-fennick-ford` (dev battle page), `?bot=sensible` (the bot plays your side), `?dialogue=skip`.

## About
Project W is a spiritual successor in genre only to 16-bit commander-and-troops strategy games. It uses no names, characters, story beats, maps, music, art or interface from any of them. The story, world, rules, art and audio are original; art and audio were generated locally for this game.

Stack: Vite, React, TypeScript (strict), three.js with React Three Fiber, zustand, Vitest, Playwright. The rules engine (`src/engine`) is pure and deterministic; the client only draws what it reports. See `docs/` for the design, the rules spec and the engine API.
