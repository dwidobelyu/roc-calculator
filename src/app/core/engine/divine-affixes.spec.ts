import { AttrNames } from '../services/attr-names';
import { divineAffixPools } from './divine-affixes';

describe('divine affix pools', () => {
  const names = { of: (a: number) => `attr ${a}` } as unknown as AttrNames;

  it('gives one option per attribute per pool, its range spanning every quality', () => {
    const pools = divineAffixPools([
      { kind: 'divineAffix', garage: 40001, attrs: [{ attr: 43, min: 1, max: 90 }] },
      { kind: 'divineAffix', garage: 40001, attrs: [{ attr: 43, min: 273, max: 360 }] },
      { kind: 'divineAffix', garage: 40002, attrs: [{ attr: 67, min: 433, max: 576 }] },
      { kind: 'divineSeason', garage: 40001, attrs: [{ attr: 14, min: 1, max: 2 }] },
    ], names);
    const whip = pools.get(40001)!;
    expect(whip.map((o) => [o.id, o.min, o.max])).toEqual([['40001-43', 1, 360]]);
    // the Ravage Whip roll read in game: Ignore PDEF 139
    expect(whip[0].resolve(139)).toEqual([{ attr: 43, value: 139 }]);
    expect(pools.get(40002)!.map((o) => o.id)).toEqual(['40002-67']);
  });
});
