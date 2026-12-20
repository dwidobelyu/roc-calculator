import { StatBonus } from '../models/master-data.models';
import { EffectScript, EquipBuff } from './item-effects';

/** gear-buffs.json row (calculator/tools/x_gear_buffs.js): a buff that gear adds, or that such a buff adds. */
export interface GearBuff {
  name: string;
  desc: string;
  debuff: boolean;
  /** Seconds. */
  duration?: number;
  maxLayer?: number;
  attrs: StatBonus[];
  /** Buffs this buff adds in turn. */
  adds?: number[];
}

export type GearBuffData = Readonly<Record<string, GearBuff>>;

export type GearKind = 'card' | 'equipment' | 'inscription';

/** A card, equipment piece or Inscription gem with its effect ids; cards and gems carry their own script lines. */
export interface GearItem {
  kind: GearKind;
  id: number;
  name: string;
  effects: readonly { effectId: number; desc?: string; script?: readonly EffectScript[] }[];
}

export interface GearBuffRow {
  id: number;
  /** 0 = added by the gear script, 1 = added by that buff, ... */
  depth: number;
  buff: GearBuff;
}

/** One gear effect that adds buffs, with its description (cards and gems only) and the script that adds them. */
export interface GearBuffSource {
  kind: GearKind;
  itemId: number;
  itemName: string;
  desc: string;
  /** The raw script line, for effects without a description. */
  param: string;
  buffs: GearBuffRow[];
}

/** Buff ids a script line adds: AddBuff (6) lines, and buff*= arguments of Lua trigger lines (11) except delete and level args. */
export function addedBuffIds(line: EffectScript): number[] {
  if (line.effectType === 6) return line.param.split(/\D+/).filter(Boolean).map(Number);
  if (line.effectType !== 11) return [];
  return line.param.split('|').slice(1).map((a) => a.split('='))
    .filter(([k, v]) => /buff/i.test(k) && !/del|lv/i.test(k) && +v > 0).map(([, v]) => +v);
}

/** The added buffs and the buffs they add, as a flat indented list; each buff once (chains can loop). */
function chain(ids: readonly number[], data: GearBuffData): GearBuffRow[] {
  const out: GearBuffRow[] = [];
  const seen = new Set<number>();
  const walk = (id: number, depth: number) => {
    const buff = data[id];
    if (!buff || seen.has(id)) return;
    seen.add(id);
    out.push({ id, depth, buff });
    for (const child of buff.adds ?? []) walk(child, depth + 1);
  };
  for (const id of ids) walk(id, 0);
  return out;
}

/**
 * Every gear effect whose script adds a buff listed in gear-buffs.json. Equipment effects take their script from
 * equip-buffs.json. Copies of an item (same name, description and buffs) are listed once.
 */
export function gearTriggeredBuffs(items: readonly GearItem[], equipBuffs: ReadonlyMap<number, EquipBuff>, data: GearBuffData): GearBuffSource[] {
  const out: GearBuffSource[] = [];
  const seen = new Set<string>();
  for (const item of items) for (const e of item.effects) {
    for (const line of e.script ?? equipBuffs.get(e.effectId)?.script ?? []) {
      const buffs = chain(addedBuffIds(line), data);
      if (!buffs.length) continue;
      const key = `${item.kind}|${item.name}|${e.desc ?? ''}|${buffs.map((b) => b.id).join(',')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: item.kind, itemId: item.id, itemName: item.name, desc: e.desc ?? '', param: line.param, buffs });
    }
  }
  return out;
}
