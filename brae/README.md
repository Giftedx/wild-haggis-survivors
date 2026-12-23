# Wild Haggis: the brae slice

One hill moor, one haggis, five weapons, five kinds of trouble and one tour bus. A run takes about five minutes. It is a new game core beside the original, which it does not touch or import.

You have short legs on the right and long legs on the left. Run round a hill with the hill on your right and you pick up stride until folk bounce off you. Go the other way and you tumble to the bottom. Once round lights the hill's cairn. The bus comes at four minutes, and it gets stuck on steep ground.

## Commands

Run these from this folder.

- `npm install`, then `npm run dev` to play on port 3001
- `npm test` for the rules
- `npm run balance -- 24` to play 24 runs with each stand-in player and see who wins (about a minute)
- `npm run build`, then `npm run playtest` to play the built game in a real browser, desktop and phone
- `npm run build:page` for the whole game as one HTML file in `dist-page/`

## Layout

- `src/sim/` is the game: hills, legs, crowd, weapons, bus. It has no graphics in it and runs under plain Node. The same seed and the same input always give the same run.
- `src/sim/data.ts` holds every number worth tuning, and the card text.
- `src/render/` draws it with Three.js. It reads the rules' state and never changes it. All models and textures are made in code.
- `src/audio/` makes the jig and every sound with Web Audio.
- `src/ui/` is the HUD, the menus and the controls.
- `src/main.ts` ties them together at a fixed 60 steps a second.

The root CI does not cover this folder yet.
