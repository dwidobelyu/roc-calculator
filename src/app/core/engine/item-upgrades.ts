import { Attr } from '../models/attr';
import { EquipmentEntry, StatBonus } from '../models/master-data.models';

/** card-levels.json: CardLevelTable.LevelUpAddAttr summed per (slot/quality) group (CardEvolutionMgr.GetCardAttr). */
export interface CardLevelData {
  maxLevel: number;
  /** Highest card level per star: index = star (0 -> 5, 1 -> 10, 2 -> 15); beyond the list, maxLevel. */
  starMaxLevel: number[];
  groups: Record<string, { level: number; attrs: StatBonus[] }[]>;
}

/** The level a card may reach at a star (CARD_STAR_MAX_LV[star + 1] or CARD_MAX_LV). */
export function cardMaxLevel(data: CardLevelData, star: number): number {
  return data.starMaxLevel[star] ?? data.maxLevel;
}

/** Lowest star that allows a level (CardEvolutionLevel 5|10|15: Lv.6 needs star 1, Lv.11 needs star 2). */
export function starForLevel(data: CardLevelData, level: number): number {
  const i = data.starMaxLevel.findIndex((max) => max >= level);
  return i < 0 ? data.starMaxLevel.length : i;
}

/**
 * Only awakened "+" cards level up and gain stars: CardEvolutionMgr.canLvUp / canStarUp require ItemTable
 * Subclass 403 (awakeCardSubclass); those are exactly the cards with star data. Base cards stay at level 0.
 */
export function canLevelCard(card: { levels?: readonly unknown[] } | undefined): boolean {
  return !!card?.levels?.length;
}

/** Bonus of a card at a level (totals up to that level; 0 = none), capped by what its star allows. */
export function cardLevelAttrs(data: CardLevelData, group: string | undefined, level: number, star: number): StatBonus[] {
  const lv = Math.min(level, cardMaxLevel(data, star));
  if (!group || lv <= 0) return [];
  return data.groups[group]?.findLast((l) => l.level <= lv)?.attrs ?? [];
}

/** What each star adds on its own, as the card tooltip's Bonus Stats list it (`levels` holds totals up to a star). */
export function starSteps<E extends { effectId: number }>(levels: readonly { level: number; attrs: StatBonus[]; effects?: E[] }[]) {
  return levels.map((l, i) => {
    const prev = levels[i - 1];
    const before = (attr: number) => prev?.attrs.find((p) => p.attr === attr)?.value ?? 0;
    return {
      star: l.level,
      attrs: l.attrs.map((a) => ({ attr: a.attr, value: a.value - before(a.attr) })).filter((a) => a.value),
      effects: (l.effects ?? []).filter((e) => !prev?.effects?.some((p) => p.effectId === e.effectId)),
    };
  });
}

/** The card fields socketedCard reads (CardEntry in catalog.service). */
export interface SocketableCard {
  attrs?: StatBonus[];
  effects?: { effectId: number; desc?: string }[];
  levels?: { level: number; attrs: StatBonus[]; effects?: { effectId: number; desc?: string }[] }[];
  levelGroup?: string;
}

/**
 * A socketed card as the game counts and shows it (CardEvolutionMgr.GetCardAttr): own attrs + star bonus (stars
 * 1..star) + level bonus, summed per attribute, and its effects plus those its star adds. Star and level count only
 * for awakened "+" cards.
 */
export function socketedCard(data: CardLevelData, card: SocketableCard, star: number, level: number) {
  const awakened = canLevelCard(card);
  const s = awakened ? star : 0;
  const starRow = s ? card.levels?.findLast((l) => l.level <= s) : undefined;
  const sum = new Map<number, number>();
  for (const a of [...(card.attrs ?? []), ...(starRow?.attrs ?? []), ...(awakened ? cardLevelAttrs(data, card.levelGroup, level, s) : [])]) {
    sum.set(a.attr, (sum.get(a.attr) ?? 0) + a.value);
  }
  return {
    attrs: [...sum].map(([attr, value]): StatBonus => ({ attr, value })),
    effects: [...(card.effects ?? []), ...(starRow?.effects ?? [])],
  };
}

/** inscriptions.json: Legendary Ornament accessories that take one Inscription gem, and the gems. */
export interface InscriptionGem {
  id: number;
  name: string;
  stat: string;
  quality: number | null;
  rare: boolean;
  season: number | null;
  attrs: StatBonus[];
  effects: { effectId: number; desc: string; script?: { effectType: number; param: string }[] }[];
}

export interface InscriptionData {
  ornamentIds: number[];
  gems: InscriptionGem[];
}

/** Calculator slots RefineTotalSideAttr sums (EquipPos 0 and 5-9): weapon, armor, cape, boots, both accessories. */
export const REFINE_TOTAL_SLOTS: ReadonlySet<number> = new Set([1, 3, 4, 5, 6]);

/**
 * A gem's attrs plus its RefineTotalSideAttr script (Refined Tempered, buff_trigger_result_change_attr.lua:16010):
 * one stack per 3 levels of `totalRefine`, each adding FixPhys Ignore PDEF, FixMagic Ignore MDEF and PerAtk PATK/MATK %.
 */
export function inscriptionAttrs(gem: InscriptionGem, totalRefine: number): StatBonus[] {
  const stacks = Math.floor(totalRefine / 3);
  const scripted = gem.effects.flatMap((e) => e.script ?? []).flatMap((line) => {
    const [name, ...args] = line.param.split('|');
    if (name !== 'RefineTotalSideAttr' || stacks <= 0) return [];
    const p = Object.fromEntries(args.map((a) => a.split('=')));
    return ([[Attr.IGNORE_DEF, p['FixPhys']], [Attr.IGNORE_MDEF, p['FixMagic']], [Attr.WEAPON_ATK_PER, p['PerAtk']], [Attr.WEAPON_MATK_PER, p['PerAtk']]] as const)
      .map(([attr, v]) => ({ attr, value: Number(v) * stacks }));
  });
  return [...gem.attrs, ...scripted];
}

/**
 * Slots whose items all share one stat line in ROC (every Face, Mouth, Back and Fashion item has the same stats,
 * card slots and refine): the calculator offers one fixed item per slot instead of the item list.
 */
export const SHARED_LOOK_SLOTS: readonly number[] = [8, 9, 10, 15];
export const SHARED_LOOK_NAME = 'Face/Mouth/Back/Fashion';

/** The item a slot wears: the fixed shared-look item for Face/Mouth/Back/Fashion, otherwise the picked one. */
export function slotItemId(slot: number, equipId: number | null): number | null {
  return SHARED_LOOK_SLOTS.includes(slot) ? -slot : equipId;
}

const mode = <T>(xs: T[]): T => {
  const n = new Map<string, { v: T; c: number }>();
  for (const x of xs) { const k = JSON.stringify(x); const e = n.get(k) ?? n.set(k, { v: x, c: 0 }).get(k)!; e.c++; }
  return [...n.values()].sort((a, b) => b.c - a.c)[0].v;
};

/** Replace every item of a shared-look slot by one entry with the most common stats, card slots and refine. */
export function collapseSharedLookSlots(items: readonly EquipmentEntry[]): EquipmentEntry[] {
  const out = items.filter((e) => !SHARED_LOOK_SLOTS.includes(e.slot));
  for (const slot of SHARED_LOOK_SLOTS) {
    const own = items.filter((e) => e.slot === slot);
    if (!own.length) continue;
    // values below 0 are invalid table cells (e.g. -2146826246) and never the common case
    const valid = (k: 'holeNum' | 'refineMax' | 'refineGroup') => own.map((e) => e[k] ?? 0).filter((v) => v >= 0);
    out.push({
      id: -slot, name: SHARED_LOOK_NAME, slot, slotName: own[0].slotName,
      attrs: mode(own.map((e) => e.attrs ?? [])), holeNum: mode(valid('holeNum')),
      refineMax: mode(valid('refineMax')), refineGroup: mode(valid('refineGroup').filter((v) => v > 0)),
    });
  }
  return out;
}
