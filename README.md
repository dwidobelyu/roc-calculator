# ROC Damage Calculator

A damage calculator for Ragnarok Origin Classic, built from the game client's own formulas and data tables.

Set up a build, pick a target (a monster or another player build) and an attack or skill. The calculator shows the
damage per cast, the critical range, hit and crit chances, and the time it takes to bring the target to 0 HP.

**Data version:** game client 1.2.3.153 (hot update of 2026-12-18), extracted 2026-12-20.

## Features

- **Calculator:** a full build editor (job, stats, gear, cards, feathers, passives, pet, account systems), a monster
  or player target, the attack, and a result with a factor-by-factor breakdown.
- **Monsters:** every monster with its final stats and skills; send one to the calculator as the target.
- **Player and monster skills:** search and filter every skill, with its element source and damage script.
- **Stalker Copy:** which monster teaches which skill to a Stalker.
- **Cards and equipment:** every card and wearable item, with its effects and the rules the editor applies.

Each feature, its rule and the data it reads are described in [docs/FEATURES.md](docs/FEATURES.md).

## Tech stack

Angular 22, TypeScript, Vitest. The output is a static site served by nginx in Docker.

## Getting started

### Docker

No local Node needed:

```bash
docker compose up -d --build   # http://localhost:8080
docker compose down
```

### Local development

```bash
npm install
npm start
```

Then open http://localhost:4200.

### Scripts

| Command | Description |
|---|---|
| `npm start` | Dev server on port 4200 |
| `npm test` | Engine and rule tests (Vitest) |
| `npm run build` | Static build in `dist/roc-calculator/browser` |
| `npm run data:sync -- <folder>` | Replace `public/data` with a new set of master data |

The build uses hash URLs (`#/skills/player`), so it runs from any static host or folder, including GitHub Pages.

## Project structure

```
src/app/
  core/
    models/      attribute ids, master-data shapes, build and combat models
    engine/      pure TypeScript damage and stat engine, no Angular
    services/    data loading, indexing, saved builds
  shared/        reusable UI components
  features/      calculator, skills, items pages
public/data/     master data (JSON) from the game client
scripts/         data sync script
docs/            feature reference and contributor guide
```

## Data

`public/data` holds 46 JSON files (about 12 MB before compression): names, numbers and ids taken from the game
client's tables. To update it, put the new JSON files in one folder and run `npm run data:sync -- <folder>`. The
script copies every file the app uses and stops if one is missing.

## Scope

The ROC client shares code and tables with Ragnarok Origin, so its data also holds systems ROC does not run. The
calculator covers only what ROC uses:

- **Jobs:** official jobs up to 2nd trans. Novice and Doram Novice, the six classic lines (Swordsman, Acolyte,
  Mage, Thief, Merchant, Archer) up to their trans class, the Doram line up to Summoner and the Gunslinger line up
  to Rebellion. No 3rd jobs, no Super Novice line, no NPC professions.
- **Pets:** the 9 ROC pets.
- **Card levels:** up to 15.

Not included: honorary title level, Divine Armament legendary effects and dream affixes, Sacred Quenching, Feather
Recycle, Faith, Runes, Halo, Antique, Soul Force and Favorability.

## Accuracy

The engine ports the client's damage and attribute code line by line. About 25 inputs come from the game server,
which the client does not contain; those are rebuilt from final attributes. Every result row is labelled
"Game code" or "Inferred".

| Part | Status |
|---|---|
| Attribute derivation (PATK, MATK, DEF, HIT, FLEE, CRIT, HP, SP, ASPD) | Ported from the client |
| Normal attack, physical, physical can-crit, true-damage and magic formulas | Ported from the client |
| Element table, weapon vs size, PvP weapon compression, PvP/PvE multiplier chain | Copied from the client |
| Cast time with gear, DEX and INT | Ported from the client |
| Hard DEF/MDEF reduction curve, element damage %, target-class damage % | Inferred (server side) |
| Damage float 0.97 to 1.03 | Inferred from the remap constants in the client |
| Skill DMG % (attribute 283) on the skill ratio | Inferred |
| Cooldown reduction, action time of ASPD-bound skills | Inferred |
| Divine Armament season of each item | Inferred from the item id, matches the item level band for all 480 items |
| Current Divine Armament season | Inferred: the newest season in the data |
| Monster size ids (0 Medium, 1 Large, 2 Small) | Inferred from known monsters, matches the weapon-size table |
| Monster rank names and which ranks count as boss | Inferred from monster names |

No result has been compared with real in-game damage yet.

## Contributing

Architecture notes, how to add an account system or damage script, and the release process are in
[docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

## Disclaimer

This is a fan-made tool, not affiliated with the game's developer or publisher. It ships no game artwork: skills,
monsters and items are shown by name only. The favicon (`public/favicon.svg`) is the rune Raidho drawn for this
project.
