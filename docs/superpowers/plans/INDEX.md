# Plans Index

> **2026-05-10 archive.** Plans older than 14 days were moved to [`docs/archive/superpowers/plans/`](../../archive/superpowers/plans/) per `docs/REVIEW.md` C6. The "kept in-tree because 28 references" reasoning was specific to the moment specs / plans were live work; once shipped, the artefact is decision history and broken links to archive paths are acceptable. Inbound references to archived plans will 404 — that's the trade-off; treat it as a signal to update the citing doc.

## Active

- [`2026-12-23-new-game-at-wild.md`](2026-12-23-new-game-at-wild.md) — In progress. Put the new game (`brae/`) at `/wild/` and move the Phaser game to `/wild-survivors/`.

## Archived

Browse [`docs/archive/superpowers/plans/`](../../archive/superpowers/plans/). 47 plans covering 2026-04-09 through 2026-05-22, each documenting a shipped, superseded, or stalled initiative.

## Convention going forward

- Active work gets a plan in this directory.
- Plans get a top-of-file STATUS marker:
  - `> **STATUS: ✅ SHIPPED (YYYY-MM-DD)** — <one-line provenance / commit ref>`
  - `> **STATUS:** <Draft | Open | In progress | Partial> — <one-line current state>`
- On ship, update the marker and move the plan to `docs/archive/superpowers/plans/` once it is older than the 14-day archival window.
- For tasks spanning sessions, prefer charters under whatever the active dispatch directory is rather than re-opening shipped plans.
