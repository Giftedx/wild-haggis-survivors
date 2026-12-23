# Put the new game at /wild/ and keep the old one playable

> **STATUS:** In progress — steps 2 and 3 and most of step 1 are built (2026-12-23). Nothing is deployed. The switch itself waits for the owner's word (step 5).

**Goal.** `ha.ggis.xyz/wild` opens the new game (`brae/`). The current Phaser game moves to its own address with every save intact. Returning players land in the new game by themselves, and the switch can be undone in minutes.

## Decisions for the owner

| Question | Recommendation |
|---|---|
| What is the new game called? | **Wild Haggis.** The old one keeps "Wild Haggis Survivors", so the two are easy to tell apart. |
| Where does the old game live? | **`/wild-survivors/`**, linked from the new title screen. |
| Do old unlocks carry over? | **No.** The games share no numbers. Old saves stay where they are and the old game keeps using them. |
| When do we switch? | After the owner has played the new game on a real phone and a real computer and is happy with it. |

## What could go wrong

1. **Returning players would never see the new game.** The old game installs a service worker that serves its own saved copy of the page. The hub answers any missing file under `/wild/` with the game's page, so without a new `/wild/sw.js` the browser's update check gets HTML, fails, and keeps the old worker. Tried here on 2026-12-23 in Chromium, with a small server copying the hub's rule: with no new worker, three visits out of three still opened the old game. With a new worker at the same address, the first visit changed over within six seconds and later visits opened the new game directly, offline too. **The new build must ship `/wild/sw.js`.**
2. **The old game must sit outside `/wild/`.** At `/wild/classic/` the new game's worker would answer for it. `/wild-survivors/` avoids that.
3. **Saves are safe if the site stays the same.** Browser storage belongs to `ha.ggis.xyz`, not to a path, so the old game at `/wild-survivors/` reads `whs_save`, `whs_meta_save` and `whs_game_settings` as before. The new game only uses `brae.*`. It must never clear storage.
4. **Shared run links break.** Links already sent look like `/wild/?run=…&v=…`. The new game has to pass those on to `/wild-survivors/` with the query intact.
5. **An open old tab reloads at the switch.** The old game already does this on every deploy, so someone mid-run loses that run.
6. **Installed copies change.** Anyone who installed the old game has an icon that opens `/wild/`, so it will open the new one.

## Steps

### 1. Make the new game ready (`brae/`)

Must have before the switch:

- [ ] Owner plays both moors on a real phone and a real computer. Fix what feels wrong. Measure frame rate there; so far it has only run on a software renderer.
- [x] Tune the hardest setting. The best stand-in player won 0 of 8 dreich days in the Cauld Corrie. After easing it, 1 of 24 there and 6 of 12 on the Home Moor. It is meant to be the hardest thing in the game; real players may still say it is too hard.
- [x] Slow the warning blink on enemies about to charge from about 4 a second to under 3.
- [x] Add a "Reduce flashing" setting, on by default as in the old game. `npm run flashes` measures it. This is not a PEAT audit.
- [x] Add key remapping, and larger text for the HUD and messages.
- [x] Offer the old game when WebGL is missing.
- [x] Scots. The whole new game can be played in it: Settings, Words. Anybody who had the old game in Scots starts in Scots. A Scots speaker should read it over before the switch.

Can follow later: assist mode, colour-blind filters, captions, more moors and haggis.

### 2. Make the new build fit for `/wild/`

- [x] Production base `/wild/`. Leave the one-file page build as it is.
- [x] Pick up new versions on the next visit, never in the middle of a run. The page always comes from the network when there is one.
- [x] Service worker at `/wild/sw.js`, manifest with id and scope `/wild/`, icons, description and share picture.
- [x] Pass on `?run=` links (risk 4).
- [x] "The old game" link: in Settings for everyone, and on the title screen for anyone with an old save.
- [x] Keep the changeover trial from risk 1 as a test: `npm run changeover` in `brae/`.
- [x] Add `brae/` checks to the root `npm run ci`. GitHub Actions is switched off for this repository, so these run by hand until the owner turns it back on.

### 3. Move the old game

- [x] Let its base path be set at build time: `WHS_BASE=/wild-survivors/ npm run build`. Without it the build is still for `/wild/`. A save made at one address reads back the same at the other on the same site.
- [x] Fix the freeze on a second run. A shared effects pool outlived its scene. `e2e/second-run.spec.ts` plays two runs in a row to keep it fixed.
- [x] Add a line on its menu pointing to the new game. It only shows in a build for `/wild-survivors/`.
- [ ] After that, fixes only. The code stays where it is in this repository.

### 4. Change the hub (`Giftedx/ha-ggis-hub`, a separate pull request there)

- [ ] `scripts/game-mounts.mjs`: `/wild/` builds from `../wild-haggis-survivors/brae`, and a new `/wild-survivors/` builds from `../wild-haggis-survivors` with `WHS_BASE=/wild-survivors/`. `build:all` has to build and copy both.
- [ ] `public/_redirects`: a `/wild-survivors/*` rule above the hub's catch-all.
- [ ] `public/_headers`: the same caching for `/wild-survivors/` assets, worker and manifest as `/wild/` has. Its worker must always revalidate.
- [ ] `scripts/check-production.mjs` looks for the words "Wild Haggis Survivors" at `/wild/` and will fail on the new name. Update it, and add the new route there, in `verify-dist.mjs`, `write-version-manifest.mjs` and the matching tests.
- [ ] `src/games/registry.ts` and the new 3D hub's door sign: new name.

### 5. Rehearse, then switch

- [ ] Deploy both games to a Cloudflare preview address. Check there: both games load under the hub's security rules, saves survive a reload, the bothy button works both ways, a `?run=` link lands in the old game, and both work offline.
- [ ] Repeat on an iPhone and an Android phone, with the old game installed first. Safari handles service workers its own way and has not been tried.
- [ ] Note the current production deployment's ID.
- [ ] **Owner says go.** Deploy, then run the hub's `pnpm run production:check`.
- [ ] Open the live site in a browser that last saw the old game.

**Undo.** Roll back to the noted deployment in Cloudflare Pages. The old build carries its own `/wild/sw.js`, so it takes over again. `npm run changeover` checks this too: the old game is back on the very next visit, save intact. New-game progress stays in the browser for next time.

### 6. Afterwards

- [ ] Update `README.md`, `docs/PRD.md` and `CLAUDE.md` to describe the new game first.
- [ ] Record the decision as an ADR.

## Not checked

- The live site. This session's network blocks `ha.ggis.xyz`, so the current setup is taken from the hub repository's `docs/DEPLOYMENT.md` and scripts at `de3221a`.
- How many people play the old game or have it installed.
- Whether the older `wild-haggis-survivors.pages.dev` address is still up. `scripts/live-site-check.mjs` still points at it. Saves made there belong to that address and do not appear on `ha.ggis.xyz`.
