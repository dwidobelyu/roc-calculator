import { Attr } from '../models/attr';
import { entryEffectAttrs } from './entry-effects';

const fx = (script: string, params: Record<string, number>) => ({ effectType: 1, effectId: 1, params, script });
const sheet = (values: Record<number, number>) => (attr: number) => values[attr] ?? 0;

describe('equipment entry effects', () => {
  it('Jinglian / Jinglian2 apply only from their refine level', () => {
    expect(entryEffectAttrs(fx('Jinglian', { jinglian: 10, attr1: 48, value1: 1000 }), 9, sheet({}))).toEqual([]);
    expect(entryEffectAttrs(fx('Jinglian', { jinglian: 10, attr1: 48, value1: 1000 }), 10, sheet({}))).toEqual([{ attr: 48, value: 1000 }]);
    // Doombringer +16: PATK% and MATK% both, not a higher-of pick
    expect(entryEffectAttrs(fx('Jinglian2', { jinglian: 16, attr1: 28, value1: 350, attr2: 37, value2: 350 }), 18, sheet({})))
      .toEqual([{ attr: 28, value: 350 }, { attr: 37, value: 350 }]);
  });

  it('MaxAttrPerAdd scales by the highest final stat and stops at the cap', () => {
    const e = fx('MaxAttrPerAdd', { jinglian: 0, attrper: 2, attr1: 459, value1: 1, attrlimit: 100 });
    expect(entryEffectAttrs(e, 0, sheet({ [Attr.DEX_FINAL]: 135, [Attr.INT_FINAL]: 148 }))).toEqual([{ attr: 459, value: 74 }]);
    expect(entryEffectAttrs(e, 0, sheet({ [Attr.DEX_FINAL]: 500 }))).toEqual([{ attr: 459, value: 100 }]);
  });

  it('JinglianAtkVsMatk gives the higher side only, both on a tie', () => {
    const e = fx('JinglianAtkVsMatk', { jinglian: 0, attra: Attr.BASE_ATK_FINAL, attrv: Attr.BASE_MATK_FINAL, value1: 300, value2: 0 });
    expect(entryEffectAttrs(e, 0, sheet({ [Attr.BASE_ATK_FINAL]: 900, [Attr.BASE_MATK_FINAL]: 500 }))).toEqual([{ attr: 28, value: 300 }]);
    expect(entryEffectAttrs(e, 0, sheet({}))).toEqual([{ attr: 28, value: 300 }, { attr: 37, value: 300 }]);
  });

  it('unported scripts (procs) grant nothing', () => {
    expect(entryEffectAttrs(fx('SkillRandom3', { value1: 5 }), 20, sheet({}))).toEqual([]);
  });
});
