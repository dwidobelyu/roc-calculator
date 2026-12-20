import { GearBuff, GearItem, addedBuffIds, gearTriggeredBuffs } from './gear-buffs';
import { EquipBuff } from './item-effects';

const buff = (name: string, extra: Partial<GearBuff> = {}): GearBuff => ({ name, desc: '', debuff: false, duration: 7, attrs: [], ...extra });
const data = {
  121401: buff('Dice - Life Rhythm', { attrs: [{ attr: 71, value: 2500 }] }),
  121601: buff('Dice - Decay Domain', { adds: [121701] }),
  121701: buff('Dice - Decay', { debuff: true, adds: [121601] }),
  300301: buff('Poisoned', { debuff: true }),
};

describe('gear-triggered buffs', () => {
  it('reads AddBuff lines and buff arguments, not deletes or levels', () => {
    expect(addedBuffIds({ effectType: 6, param: '300301' })).toEqual([300301]);
    expect(addedBuffIds({ effectType: 11, param: 'BuffToOwner|addbuffid=510037001|delbuffid=7' })).toEqual([510037001]);
    expect(addedBuffIds({ effectType: 11, param: 'BarrowEquipCheck|buffC=5012|buffLvl=1' })).toEqual([5012]);
    expect(addedBuffIds({ effectType: 7, param: '4021' })).toEqual([]);
  });

  it('lists the Destiny dice buffs with the buffs they add, equipment through equip-buffs, and drops copies', () => {
    const dice = { effectId: 121305, desc: 'roll a die', script: [{ effectType: 11, param: 'LegendaryDiceBuff|rate=3000|buff1=121401|buff5=121601|buff6=999' }] };
    const items: GearItem[] = [
      { kind: 'inscription', id: 1, name: 'Destiny', effects: [dice] },
      { kind: 'inscription', id: 2, name: 'Destiny', effects: [dice] },
      { kind: 'equipment', id: 3, name: 'Poisonous Blade', effects: [{ effectId: 420162001 }] },
    ];
    const eq = new Map<number, EquipBuff>([[420162001, { id: 420162001, name: '', desc: '', attrs: [], script: [{ effectType: 6, param: '300301' }] }]]);
    const rows = gearTriggeredBuffs(items, eq, data);
    expect(rows.map((r) => [r.itemName, r.buffs.map((b) => `${b.id}@${b.depth}`)])).toEqual([
      ['Destiny', ['121401@0', '121601@0', '121701@1']],
      ['Poisonous Blade', ['300301@0']],
    ]);
  });
});
