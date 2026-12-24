# Wild Haggis: the new game

Three moors, six haggis, seven weapons, fourteen kinds of trouble and three bosses. A run takes about five minutes, longer if you stay out. It is a new game core beside the original, which it does not touch or import.

The common haggis has short legs on the right and long legs on the left. Run round a hill with the hill on your right and you pick up stride until folk bounce off you. Go the other way and you tumble to the bottom. Once round lights the hill's cairn.

Then go straight on to the next hill. That's a reel, and every hill in it goes up bigger than the last.

- **The Home Moor.** Tourists, midges and coos. The tour bus comes at four minutes, and it gets stuck on steep ground.
- **The Cauld Corrie.** Snow, gusts that shove you, a frozen loch that keeps your stride and won't let you stop. The Cailleach comes at four minutes and walks from cairn to cairn putting them out. Weapons barely mark her until the blast from a lap thaws her.
- **The Drookit Strand.** A beach with six hills on it. The tide comes in by itself and turns them into islands; going once round any hill sends it back out. The Stoor Worm comes at four minutes. In the water most blows slide off it. Turn the tide and it is left on the sand.
- **The big one.** At two and a half minutes something with a name turns up: Muckle Morag, the Abominable Shug or the Laird of the Rockpool. See it off and you get a card for nothing.
- **Staying out.** After a win you can carry on into another day. The next boss is a different one, everything is harder for each you have beaten, and it goes on till you’re done. Not in today's run.
- **The haggis.** Common, Moor Runner (fast, frail, keeps stride on the flat), Iron Belly (slow, tough, a wrecking ball when it tumbles), Widdershins (runs the other way round), Drookit (leaps twice, and water is no bother) and Ceilidh (its reels grow faster than anybody's).
- **Fires.** Every cairn burning makes him hit 7% harder. From a minute and a half in, Health and Safety send somebody to put one out. Stop them, or light it again.
- **Great weapons.** A full weapon and the right thing in the other pocket make it great: seven weapons, seven partners. The cards say which go together.
- **Places to go.** Gran leaves a pie on the step when you need mending. Go once round the standing stones and they offer one bargain a run, for a price.
- **The reel.** Go once round one hill, then get to another before the wee bar runs out. Each hill counts once. Every link makes the blast wider and harder, and all six in one reel set off every cairn on the moor, mend you a bit and give you a free card. The time left only runs down while you aren't running well round a new hill, and a tumble ends it.
- **Today's run.** One haggis, one moor and one odd rule, the same for everybody till midnight where they are. It turns up on the title once something is ticked off Gran's list.
- **Two of you.** Two haggis on one screen with their short legs on opposite sides, so they run opposite ways round the same hill. Meet round the back and that's once round, in half the time. Two at a keyboard, a gamepad each, or half a tablet each. Health, cards and fires are shared, more folk come, and they and their bosses take more shifting. No best times, ghosts or today's run for two.
- **Dare a pal.** Every result has a link in it. Whoever opens it gets the same moor, haggis and luck, with your ghost running beside them. The whole run is in the link itself, so nothing is stored anywhere. A second go at today's run is against your own best.
- **Your first go.** Till you have been once round a hill, or for the first 75 seconds, folk turn up slowly and the midges keep away. An arrow points to the nearest hill and a line at a time says what is what.
- **Comfort.** Works with keys, touch or a gamepad, menus included. Gentle going halves the hurt. Reduced flashing is on from the start. There are also larger text, keys you can change, shake and buzz off, and full screen.
- **Gran's list.** Thirteen things to do. They open the other moors, the other haggis, two weapons, a card swap, a piece in your pocket, a harder day, and things to wear. Progress is kept in the browser under `brae.*`.

## Commands

Run these from this folder. They need Node 22.18 or later.

- `npm install`, then `npm run dev` to play at `localhost:3001/wild/`
- `npm test` for the rules
- `npm run balance -- 24` to play 24 runs with each stand-in player and see who wins (about a minute). Add a moor and a haggis to try others: `-- 24 corrie widdershins` or `-- 24 strand drookit`, `dreich` for a hard day, and `pair` for two of them
- `npm run shake -- 60` to throw a minute of senseless play at the rules and stop at the first thing that makes no sense, with the seed to see it again
- `npm run build`, then `npm run playtest` to play the built game in a real browser, on a desktop, a phone and a phone on its side. It has seven parts, `home`, `away`, `detours`, `shore`, `dares`, `two` and `scots`: `node scripts/playtest.mjs phone '' detours` runs one of them
- `npm run flashes`, after a build, to watch the busiest parts for flashing (about a minute). It is our own check of the WCAG rule, not a certificate
- `npm run speed`, after a build, for how long it takes to open and what a busy frame costs (about a minute). Do it before and after touching anything in `src/render/`
- `npm run hands`, after a build, to try the awkward things people do with keys, a mouse and a gamepad, and the odd places it gets played in: storage blocked or full, damaged saves, no WebGL, the graphics card lost half way
- `npm run changeover`, after building this and the old game in the repo root, to see what returning players get when this one takes over `/wild/`, and when it is put back
- `npm run build:page` for the whole game as one HTML file in `dist-page/`

## English and Scots

Settings has a "Words" choice, and anybody who had the old game in Scots starts in Scots here. English stays in the code: write `say('{name} is lit. {n} to go.', { name, n })`, one whole sentence straight from quotes, and add its Scots to `src/ui/scots.ts`. Text in the data files stays as it is and goes through `say` where it is shown. `npm test` tells you about any line with no Scots, or Scots with no line. The Scots is a file of its own. The page fetches it once the game is running, so that it is there to change to even if a newer version has gone up since.

## Keeping it quick

- The colour of the ground is worked out once, when a moor is built, and drawn into a big picture (`src/render/bake.ts`). Every frame after that just looks it up.
- Roads, paths and burns are lists of points in `src/sim/terrain.ts`, drawn into that same picture by `src/render/tracks.ts`. They are only for looks.
- Grass isn't stored anywhere. Each tuft works out its own place from its number, and only the squares of moor in sight are drawn. It is lit at the corners of each blade.
- Glow and grading are our own short chain of passes (`src/render/post.ts`), not the Three.js composer.
- Every shader is built behind the title, the boss's too. If one is built during a run, the game stutters. `npm run speed` counts those.
- On "auto", `src/ui/pace.ts` steps the picture down when frames run long, and remembers where it settled. On a fixed 30 frames a second it leaves the picture alone.
- His fur is drawn from the outside in, and with half the layers while you play. From that far up it looks the same.
- Nothing is drawn while a card choice or the pause screen is up.

## Layout

- `src/sim/` is the game: hills, legs, crowd, weapons, bosses, Gran's list. It has no graphics in it and runs under plain Node. The same seed and the same input always give the same run.
- Two at once: every rule is written for one haggis. `Sim.pal` holds everything that belongs to the other one, and `sim.each()` and `sim.asPal()` swap them over so the same rules run for both. Anything new that belongs to one haggis has to go in `Runner` and `OWN` in `sim.ts`.
- `src/sim/tide.ts` is the sea. `src/sim/visits.ts` is Gran's door and the standing stones. `src/sim/daily.ts` works out today's run from the date.
- `src/sim/ghost.ts` packs a run into a link and unpacks it, trusting nothing it is given. `rough.ts` is the senseless play.
- `src/sim/data.ts` holds every number worth tuning, and the card text.
- `src/render/` draws it with Three.js. It reads the rules' state and never changes it. All models and textures are made in code.
- `src/audio/` makes the tunes and every sound with Web Audio.
- `src/ui/` is the HUD, the menus and the controls.
- `src/ui/words.ts` is what folk say. `speech.ts` puts it over their heads, and `postcard.ts` makes the card you get for winning.
- `src/ui/hub.ts` works out where "Back to the bothy" goes. The link is on the title, pause and result screens.
- `src/ui/keys.ts` is which key does what.
- `src/ui/say.ts` puts the words into English or Scots.
- `src/site/sw.js` keeps the game playable offline and takes over from the old game's worker. It has to stay at `/wild/sw.js`.
- `vite.config.ts` also gives the site its content security policy: only the game's own files may load.
- `public/` is the manifest, icons and share picture. The one-file page leaves these out.
- `src/main.ts` ties them together at a fixed 60 steps a second.

The root `npm run ci` runs the rules tests and the build. The browser checks above are run by hand.
