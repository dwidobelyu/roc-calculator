import { PlayerBuild } from '../../../models/build.models';
import { MasterDataService } from '../../../services/master-data.service';
import { DivineArmamentKind } from './divine-armament.kind';

const row = (id: number, season: number, typeId: number) =>
  ({ id, name: '', kind: 'seasonFurnaceAttr', season, typeId, attrIds: [27], maxValue: 80 });
const files: Record<string, unknown> = {
  'divine-armament.json': [row(1, 4, 1), row(2, 4, 2), row(3, 5, 1), row(4, 5, 2)],
  'attr_ids.json': { attrs: [] },
};
const data = { load: (f: string) => Promise.resolve(files[f]) } as unknown as MasterDataService;
const withSeason = (s?: number) =>
  ({ sources: { divineArmament: s ? [{ optionId: `season-${s}`, amount: 0 }] : [] } }) as unknown as PlayerBuild;

describe('DivineArmamentKind', () => {
  it('offers one Current season choice per season and counts only the picked season\'s Seasonal Stats', async () => {
    const kind = new DivineArmamentKind();
    const options = await kind.options(data);
    expect(options.filter((o) => o.choice).map((o) => o.id)).toEqual(['season-4', 'season-5']);
    const active = (s?: number) => options.filter((o) => !o.choice).filter(kind.availableFor(withSeason(s))).map((o) => o.id);
    expect(active(4)).toEqual(['furnace-1', 'furnace-3', 'furnace-2']);
    expect(active(5)).toEqual(['furnace-1', 'furnace-3', 'furnace-4']);
    expect(active()).toEqual(['furnace-1', 'furnace-3']);
  });
});
