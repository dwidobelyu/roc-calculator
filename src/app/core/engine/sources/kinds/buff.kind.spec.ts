import { MasterDataService } from '../../../services/master-data.service';
import { BuffKind } from './buff.kind';

const slow = (id: number, value: number, duration: number, extra = {}) =>
  ({ id, name: 'Slow', isDebuff: true, duration, attrs: [{ attr: 74, value }], ...extra });
const files: Record<string, unknown> = {
  'buffs-all.json': [slow(1, -3000, 3), slow(2, -3000, 10), slow(3, -5000, 3), slow(4, -3000, 3, { maxLayer: 5 }), slow(5, -3000, 3)],
  'script-buffs.json': [],
  'fight-temp.json': { sources: [{ effectId: 5, kind: 'buff', name: 'Slow', sets: { SOME_RATE: 100 } }] },
};
const skillBuffs = [
  { id: 6, name: 'Power Thrust', isDebuff: false, variant: 'own cast', attrs: [{ attr: 328, value: 2000 }] },
  { id: 6, name: 'Power Thrust', isDebuff: false, variant: 'cast by a party member', attrs: [{ attr: 328, value: 400 }] },
  { id: 7, name: 'Charge Mode', isDebuff: false, attrs: [{ attr: 74, value: 3000 }], vit: [{ attr: 67, steps: [[0, 1500], [125, 2250], [150, 3000]] }] },
];
files['skill-buffs.json'] = [];
const data = { load: async (f: string) => files[f] } as unknown as MasterDataService;

describe('BuffKind', () => {
  it('offers rows that differ only in duration once, and still resolves the others for saved builds', async () => {
    const options = await new BuffKind('debuff', 'Debuffs', '', true).options(data);
    // 3 has another value, 4 stacks, 5 also sets a combat value
    expect(options.filter((o) => !o.duplicate).map((o) => o.id)).toEqual(['1', '3', '4', '5']);
    expect(options[1].resolve(0)).toEqual([{ attr: 74, value: -3000 }]);
    expect(options[0].name).toBe('Slow');
  });

  it('uses the full skill buff instead of the partial row, with its variants and its VIT part', async () => {
    const partial = { id: 6, name: 'Power Thrust', isDebuff: false, attrs: [{ attr: 51, value: 10 }] };
    const all: Record<string, unknown> = { ...files, 'buffs-all.json': [partial], 'fight-temp.json': { sources: [] }, 'skill-buffs.json': skillBuffs };
    const loader = { load: async (f: string) => all[f] } as unknown as MasterDataService;
    const [own, charge, party] = await new BuffKind('buff', 'Buffs', '', false).options(loader);
    expect([own.id, own.name, own.resolve(0)]).toEqual(['6', 'Power Thrust (own cast)', [{ attr: 328, value: 2000 }]]);
    expect([party.id, party.resolve(0)]).toEqual(['6-2', [{ attr: 328, value: 400 }]]);
    expect([0, 124, 125, 400].map((vit) => charge.scaled!.resolve(() => vit)[0].value)).toEqual([1500, 1500, 2250, 3000]);
  });
});
