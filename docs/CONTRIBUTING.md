# Contributing

## Architecture

- **Single responsibility:** loading (`MasterDataService`), indexing (`CatalogService`), stat derivation
  (`attribute-calculator`), damage (`damage-calculator`) and each UI piece are separate units.
- **Open/closed:** a new game system is one new `StatSourceKind` class added to `STAT_SOURCE_KINDS`
  (`core/engine/sources/kinds/index.ts`). A new damage script is one new `DamageFormula` class added to
  `SPECIAL_FORMULAS` (`core/engine/damage/special/index.ts`), or to `GENERIC_FORMULAS`
  (`core/engine/damage/generic-formulas.ts`) for a generic one; `core/engine/damage/damage-formulas.ts` merges both.
  Nothing else changes: the build editor renders every registered kind with the same `SourceListEditor`, and
  aggregation goes through the same `resolve()`.
- **Liskov:** every kind returns `StatOption`s with the same contract (`resolve(amount) -> StatBonus[]`),
  whether the data is flat, per level, or a rolled value range.
- **Interface segregation:** components take only what they render (`AttrNames`, an option list, a pick list).
- **Dependency inversion:** engine functions take a plain `Catalog` object; they never fetch or touch Angular.

Per-item rules live in `core/engine/item-options.ts` (enchant lines) and `core/engine/item-upgrades.ts` (card level,
Inscription, the fixed Face/Mouth/Back/Fashion items). The equipment editor and the stat aggregation call the same
functions, so a pick that no longer fits the item or the job stops counting. An account system can do the same
with `availableFor`.

### Add an account system

```ts
// core/engine/sources/kinds/costume.kind.ts
export class CostumeKind implements StatSourceKind {
  readonly key = 'costume';
  readonly label = 'Costume';
  readonly hint = 'Costume set bonuses.';
  async options(data: MasterDataService) {
    const rows = await data.load<MasterEntry[]>('costumes.json');
    return rows.map((e) => fixedOption(e));
  }
}
// then add `new CostumeKind()` to STAT_SOURCE_KINDS and put costumes.json in public/data
```

`fixedOption`, `leveledOption` and `rangedOption` in `core/engine/sources/stat-source.ts` cover flat bonuses,
per-level bonuses and rolled values.

### Add a damage script

Implement `DamageFormula` (`core/engine/damage/formula.ts`) with the script name the skill data uses, then add the
class to the matching group in `core/engine/damage/special/` (physical, physical-crit, magic, normal, pet,
monster). A skill whose script has no class falls back to a generic formula, and the skill pages say so.

## Release

The public page deploys only on a release. Create a branch named `rc-<major>.<minor>.<patch>`
([semver](https://semver.org), for example `rc-1.4.0`), open a pull request into `main` and merge it.
`.github/workflows/pages.yml` then runs the tests, builds with that version, publishes it to GitHub Pages, and
creates the tag and GitHub release `v1.4.0`. The version shows in the page footer. Last, it creates the next
release branch, `rc-1.4.1` (patch + 1), from that `main` commit, with a first commit that sets `package.json`
to `1.4.1`. Work goes into it through pull requests.

The version in `package.json` must match the branch: `.github/workflows/release-check.yml` fails a pull request
from `rc-1.4.1` into `main` otherwise. Because of that check, `main` always holds the version it last released.
For a minor or major release, create `rc-1.5.0` or `rc-2.0.0` yourself, run
`npm version 1.5.0 --no-git-tag-version` on it and commit the change.

Other merges and pushes to `main` deploy nothing. A merge from a branch like `rc-1.4` or `rc-1.4.0-beta`, or a
version that already has a tag, fails the workflow.

One-time setup on GitHub:

- **Settings > Pages > Source:** GitHub Actions.
- **Settings > Rules > Rulesets > New ruleset > Import a ruleset:** pick `.github/rulesets/rc-branches.json`.
  Every `rc-*` branch then accepts changes only through pull requests and cannot be deleted or force-pushed.
  It has no rule against creating branches, so the workflow can create each next `rc-*` branch with its
  version commit.
