import { PlayerBuild } from '../../../models/build.models';
import { AttrNames } from '../../../services/attr-names';
import { MasterDataService } from '../../../services/master-data.service';
import { StatOption, StatSourceKind, rangedOption } from '../stat-source';

interface FurnaceEntry {
  id: number;
  name: string;
  kind: string;
  season?: number;
  /** MysterySeasonAttrIncreaseTable.TypeID: 1 = Permanent Stat, 2 = Seasonal Stat (ESeasonAttrType). */
  typeId?: number;
  attrIds?: number[];
  maxValue?: number;
}

const SEASON_PICK = 'season-';

/**
 * Divine Armament seasonal stats (MysterySeasonAttrIncreaseTable), with the rules of the in-game help text:
 * Permanent Stats of every season always apply; Seasonal Stats apply everywhere only for the current season
 * (other seasons only inside their own Nightmare Temple, which the calculator does not model).
 * The client data already holds seasons the server has not opened yet (1.2.3.153 has season 5 while the game
 * runs season 4), so the user picks the current season and only that season's Seasonal Stats count.
 * Each value goes up to the stat's cap; the in-game cap also scales with the season level (cap x level / 20).
 */
export class DivineArmamentKind implements StatSourceKind {
  readonly key = 'divineArmament';
  readonly label = 'Divine Armament: Seasonal';
  readonly hint =
    'Pick the current season: Permanent Stats of every season always count, Seasonal Stats only for that season. ' +
    'Enter the value you reached; the cap rises with the season level.';
  private readonly seasonOf = new Map<string, number>();

  async options(data: MasterDataService): Promise<StatOption[]> {
    const [rows, names] = await Promise.all([data.load<FurnaceEntry[]>('divine-armament.json'), AttrNames.load(data)]);
    const furnace = rows.filter((e) => e.kind === 'seasonFurnaceAttr' && e.season != null && e.attrIds?.length);
    const option = (e: FurnaceEntry, group: string) =>
      rangedOption(`furnace-${e.id}`, `${names.of(e.attrIds![0])} (season ${e.season})`, e.attrIds![0], 0, e.maxValue ?? 0, group);
    const seasonal = furnace.filter((e) => e.typeId === 2);
    this.seasonOf.clear();
    seasonal.forEach((e) => this.seasonOf.set(`furnace-${e.id}`, e.season!));
    const seasons = [...new Set(furnace.map((e) => e.season!))].sort((a, b) => a - b);
    return [
      ...seasons.map((s): StatOption => ({
        id: `${SEASON_PICK}${s}`, name: `Season ${s}`, choice: 'Current season', amountLabel: '', min: 0, max: 0, resolve: () => [],
      })),
      ...furnace.filter((e) => e.typeId === 1).map((e) => option(e, `Permanent Stats, season ${e.season}`)),
      ...seasonal.map((e) => option(e, `Seasonal Stats, season ${e.season}`)),
    ];
  }

  /** Seasonal Stats count only for the season picked as current; with none picked, none count. */
  availableFor(build: PlayerBuild): (o: StatOption) => boolean {
    const pick = build.sources?.[this.key]?.find((p) => p.optionId.startsWith(SEASON_PICK));
    const current = pick ? Number(pick.optionId.slice(SEASON_PICK.length)) : null;
    return (o) => {
      const season = this.seasonOf.get(o.id);
      return season == null || season === current;
    };
  }
}
