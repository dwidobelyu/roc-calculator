import { Attr } from '../models/attr';
import { EquipmentEntry, StatBonus } from '../models/master-data.models';
import { EquipBuff, scriptParts } from './item-effects';

type EntryEffect = NonNullable<EquipmentEntry['entryEffects']>[number];
/** Reads a final attribute of the wearer (the first pass of the sheet). */
export type StatReader = (attr: number) => number;

/** Equip-stat id (14..24) -> final stat id (94..99), as EquipSuitYYLiuWei maps them. */
const FINAL_OF: Readonly<Record<number, number>> = {
  [Attr.STR_EQUIP]: Attr.STR_FINAL, [Attr.INT_EQUIP]: Attr.INT_FINAL, [Attr.AGI_EQUIP]: Attr.AGI_FINAL,
  [Attr.DEX_EQUIP]: Attr.DEX_FINAL, [Attr.VIT_EQUIP]: Attr.VIT_FINAL, [Attr.LUK_EQUIP]: Attr.LUK_FINAL,
};
const SIX_FINALS = Object.values(FINAL_OF);
const SIX_EQUIPS = Object.keys(FINAL_OF).map(Number);

/** The Lua attribute scripts (effect type 20) of a gear/card buff, in the shape entryEffectAttrs reads. */
export function buffEntryEffects(buff: EquipBuff | undefined): EntryEffect[] {
  return (buff?.script ?? []).filter((s) => s.effectType === 20).map((s) => {
    const { name, args } = scriptParts(s.param);
    const params = Object.fromEntries(args.map((a) => a.split('=')).map(([k, v]) => [k, Number(v)]));
    return { effectId: buff!.id, script: name, params };
  });
}

/** Higher side gets `value`, a tie gives both `tie`. */
function higherOf(a: number, b: number, incA: number, incB: number, value: number, tie: number): StatBonus[] {
  if (a > b) return [{ attr: incA, value }];
  if (b > a) return [{ attr: incB, value }];
  return [{ attr: incA, value: tie }, { attr: incB, value: tie }];
}

/** ATK-vs-MATK compare: 117/118 means total base + weapon + 339/340 ATK against the MATK side. */
function atkVsMatk(p: (k: string) => number, stat: StatReader, flatInc: boolean): StatBonus[] {
  const [a, v] = [p('attra'), p('attrv')];
  if (a === Attr.BASE_ATK_FINAL && v === Attr.BASE_MATK_FINAL) {
    const atk = stat(117) + stat(121) + stat(339), matk = stat(118) + stat(122) + stat(340);
    const tie = p('value2') || p('value1');
    const [incA, incB] = flatInc ? [Attr.WEAPON_ATK, Attr.WEAPON_MATK] : [Attr.WEAPON_ATK_PER, Attr.WEAPON_MATK_PER];
    return higherOf(atk, matk, incA, incB, p('value1'), tie);
  }
  return higherOf(stat(a), stat(v), a, v, p('value1'), p('value2') || p('value1'));
}

/**
 * Attributes one equipment entry effect grants, ported from BuffTriggerResultChangeAttr (buff_trigger_result_change_attr.lua).
 * Scripts not listed here (procs, JinglianAddBuff's cosmetic buffs) grant nothing.
 */
export function entryEffectAttrs(e: EntryEffect, refine: number, stat: StatReader): StatBonus[] {
  const p = (k: string) => Number(e.params?.[k] ?? 0);
  const refined = refine >= p('jinglian');
  switch (e.script) {
    case 'Jinglian': // :763
      return refined ? [{ attr: p('attr1'), value: p('value1') }] : [];
    case 'JingLianCard': // :925, refine of the item the card sits in; +0 never counts
      return refine > 0 && refined ? [{ attr: p('attr1'), value: p('value1') }] : [];
    case 'Jinglian2': // :12542
      return refined ? [{ attr: p('attr1'), value: p('value1') }, { attr: p('attr2'), value: p('value2') }] : [];
    case 'JinglianPer': { // :1029
      const per = p('jlper');
      return refine > 0 && refined && per > 0 ? [{ attr: p('attr1'), value: Math.floor(refine / per) * p('value1') }] : [];
    }
    case 'MaxAttrPerAdd': { // :1330, highest of the six final stats
      if (!refined || p('attrper') <= 0) return [];
      const add = Math.floor(Math.max(...SIX_FINALS.map(stat)) / p('attrper')) * p('value1');
      const cap = p('attrlimit');
      return [{ attr: p('attr1'), value: cap > 0 ? Math.min(add, cap) : add }];
    }
    case 'LiuWeiPer': { // :1102, value after a stat change (capped; sign of the cap decides the direction)
      if (p('attrper') <= 0) return [];
      const raw = Math.floor(Math.abs(stat(p('liuwei'))) / p('attrper')) * p('value1');
      const cap = p('attrlimit');
      const value = cap === 0 ? raw : Math.abs(cap) < Math.abs(raw) ? cap : raw;
      return [{ attr: p('attr1'), value }];
    }
    case 'EquipSuitYY': { // :5365
      const v = stat(p('attra'));
      if ((p('attrcmp') && v <= stat(p('attrcmp'))) || v < p('value1')) return [];
      return [[p('attrv'), p('value2')], [p('attrv2'), p('value3')], [p('attrv3'), p('value4')]]
        .filter(([a, val]) => a && val).map(([attr, value]) => ({ attr, value }));
    }
    case 'EquipSuitYYLiuWei': // :5407, compares final stats, adds to the equip stat
      return higherOf(stat(FINAL_OF[p('attra')]), stat(FINAL_OF[p('attrv')]), p('attra'), p('attrv'), p('value1'), p('value2'));
    case 'EquipSuitYYAtkVsMatk': // :5444
      return atkVsMatk(p, stat, true);
    case 'JinglianAtkVsMatk': // :5508
      return refined ? atkVsMatk(p, stat, false) : [];
    case 'AllState': // :5627
      return p('value1') ? SIX_EQUIPS.map((attr) => ({ attr, value: p('value1') })) : [];
    default:
      return [];
  }
}
