# Wild Haggis: the new game

Two hill moors, four haggis, seven weapons, ten kinds of trouble and two bosses. A run takes about five minutes. It is a new game core beside the original, which it does not touch or import.

The common haggis has short legs on the right and long legs on the left. Run round a hill with the hill on your right and you pick up stride until folk bounce off you. Go the other way and you tumble to the bottom. Once round lights the hill's cairn.

- **The Home Moor.** Tourists, midges and coos. The tour bus comes at four minutes, and it gets stuck on steep ground.
- **The Cauld Corrie.** Snow, gusts that shove you, a frozen loch that keeps your stride and won't let you stop. The Cailleach comes at four minutes and walks from cairn to cairn putting them out. Weapons barely mark her until the blast from a lap thaws her.
- **The haggis.** Common, Moor Runner (fast, frail, keeps stride on the flat), Iron Belly (slow, tough, a wrecking ball when it tumbles) and Widdershins (runs the other way round).
- **Gran's list.** Seven things to do. They open the other moor, the other haggis, two weapons and a harder day. Progress is kept in the browser under `brae.*`.

## Commands

Run these from this folder.

- `npm install`, then `npm run dev` to play on port 3001
- `npm test` for the rules
- `npm run balance -- 24` to play 24 runs with each stand-in player and see who wins (about a minute). Add a moor and a haggis to try others: `-- 24 corrie widdershins`
- `npm run build`, then `npm run playtest` to play the built game in a real browser, on a desktop, a phone and a phone on its side
- `npm run build:page` for the whole game as one HTML file in `dist-page/`

## Layout

- `src/sim/` is the game: hills, legs, crowd, weapons, bosses, Gran's list. It has no graphics in it and runs under plain Node. The same seed and the same input always give the same run.
- `src/sim/data.ts` holds every number worth tuning, and the card text.
- `src/render/` draws it with Three.js. It reads the rules' state and never changes it. All models and textures are made in code.
- `src/audio/` makes the tunes and every sound with Web Audio.
- `src/ui/` is the HUD, the menus and the controls.
- `src/ui/hub.ts` works out where "Back to the bothy" goes. The link is on the title, pause and result screens.
- `src/main.ts` ties them together at a fixed 60 steps a second.

The root CI does not cover this folder yet.
