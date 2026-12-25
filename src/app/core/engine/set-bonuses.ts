import { FeatherPick, PlayerBuild } from '../models/build.models';
import { StatBonus } from '../models/master-data.models';
import type { Catalog } from '../services/catalog.service';
import { FEATHER_SLOTS, featherLevel } from './feathers';
import { countedEnchants } from './item-options';
import { slotItemId } from './item-upgrades';
import { MAX_BASE_LEVEL } from './stat-points';

/** One tier of a gear set: active when `pieces` items each reach `threshold` (refine/enhance/enchant level). */
export interface GearSetTier {
  id: number;
  name: string;
  pieces: number;
  threshold: number;
  attrs: StatBonus[];
  effects?: { effectId: number }[];
}

export interface FeatherSuit {
  id: number;
  name: string;
  hole: number;
  /** Required feather count per colour. */
  colors: Record<string, number>;
  levels: { level: number; attack: number[][]; defense: number[][]; mix: number[][] }[];
}

export interface FeatherSuitData {
  suits: FeatherSuit[];
  /** AttributeClassifyTable: class id -> attr ids a type-5 suit entry boosts. */
  classes: Record<string, number[]>;
}

/** A set of Divine Armament Builds (SuitTable, divine-sets.json): active when `count` of its build father ids are picked. */
export interface DivineSet {
  id: number;
  name: string;
  pieces: number[];
  count: number;
  attrs: StatBonus[];
}

export interface ActiveSet {
  label: string;
  attrs: StatBonus[];
}

/**
 * Highest tier whose piece count is met. Tier ids rise with strength (Echo I..XII, Syntony I..XV) and the game shows
 * the highest met one: Syntony XI (10 at +40) beats Syntony X (6 at +50) [observed in game; the check runs on the server].
 */
export function bestTier(tiers: readonly GearSetTier[], levels: readonly number[]): GearSetTier | undefined {
  return [...tiers]
    .filter((t) => levels.filter((lv) => lv >= t.threshold).length >= t.pieces)
    .sort((a, b) => b.id - a.id)[0];
}

/** EquipTable positions the refine set counts (SuitPart 0-10 and 15); Trolley (12) and Battle Bird (14) do not count. */
const REFINE_SET_SLOTS = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15]);
/** The off-hand's enchant level does not count towards the enchant set (Syntony tooltip note). */
const OFFHAND_SLOT = 2;

/** Refine, enhance and enchant set bonuses of the equipped gear. */
export function gearSetBonuses(build: PlayerBuild, cat: Catalog): ActiveSet[] {
  const worn = build.equipment.filter((s) => slotItemId(s.slot, s.equipId) != null);
  const enchantLevel = (s: (typeof worn)[number]) => s.enchantLevel ?? Math.max(0, ...countedEnchants(s.enchants).map((e) => e.amount));
  const sets: [string, readonly GearSetTier[], number[]][] = [
    ['Refine set', cat.refineSets, worn.filter((s) => REFINE_SET_SLOTS.has(s.slot)).map((s) => s.refine)],
    ['Enhance set', cat.enhanceSets, worn.map((s) => s.enhance)],
    ['Enchant set', cat.enchantSets, worn.filter((s) => s.slot !== OFFHAND_SLOT).map(enchantLevel)],
  ];
  return sets.flatMap(([label, tiers, levels]) => {
    const t = bestTier(tiers, levels);
    if (!t) return [];
    const buffAttrs = (t.effects ?? []).flatMap((e) => cat.equipBuffAttrs.get(e.effectId) ?? []);
    const met = levels.filter((lv) => lv >= t.threshold).length;
    return [{ label: `${label}: ${t.name} (${met}/${t.pieces} at +${t.threshold})`, attrs: [...t.attrs, ...buffAttrs] }];
  });
}

/** Divine Build sets (e.g. Silver Glory: the Silver Glory build on armor, cloak and boots) of the equipped gear. */
export function divineSetBonuses(build: PlayerBuild, cat: Catalog): ActiveSet[] {
  const picked = new Set(build.equipment.filter((s) => s.build != null && slotItemId(s.slot, s.equipId) != null).map((s) => s.build));
  if (!picked.size) return [];
  return cat.divineSets.flatMap((set) => {
    const met = set.pieces.filter((p) => picked.has(p)).length;
    return met >= set.count ? [{ label: `Build set: ${set.name} (${met}/${set.count})`, attrs: set.attrs }] : [];
  });
}

/**
 * Feather sets per statue group (StatueMgr.GetJewelSuitTableData): colour counts and the lowest feather level pick
 * the set; the group type (attack/defense) picks its attribute list. Type-5 entries scale the group's own feather
 * attrs in that attribute class by value/10000.
 */
export function featherSetBonuses(build: PlayerBuild, cat: Catalog): ActiveSet[] {
  const baseLevel = Math.min(build.baseLevel, MAX_BASE_LEVEL);
  return [...new Set(FEATHER_SLOTS.map((s) => s.statue))]
    .flatMap((statue) => featherStatueSet(statue, build.feathers ?? [], baseLevel, cat) ?? []);
}

/**
 * One statue's feather set: the set level is the LOWEST counted feather level of the statue, so evenly levelled
 * feathers beat one high feather among low ones. `flat` is the game's "Set Stat" part; the rest boosts the feathers
 * (the game's "Feather Bonuses Overview" is feathers + boost). Undefined when no set is met.
 */
export function featherStatueSet(statue: string, feathers: readonly (FeatherPick | null)[], baseLevel: number, cat: Catalog): (ActiveSet & { flat: StatBonus[] }) | undefined {
  const group = FEATHER_SLOTS.find((s) => s.statue === statue)!.group;
  const placed = FEATHER_SLOTS.flatMap((slot, i) => {
    const pick = feathers[i];
    const kind = pick ? cat.featherById.get(pick.kindId) : undefined;
    return slot.statue === statue && pick && kind && slot.accepts.includes(kind.type) ? [{ kind, level: pick.level }] : [];
  });
  if (!placed.length) return undefined;
  const counts: Record<string, number> = {};
  for (const p of placed) counts[p.kind.color] = (counts[p.kind.color] ?? 0) + 1;
  const level = Math.min(...placed.map((p) => featherLevel(p.level, p.kind, baseLevel)));
  const suit = cat.featherSuits.suits
    .filter((s) => Object.entries(s.colors).every(([c, n]) => (counts[c] ?? 0) >= n))
    .sort((a, b) => b.hole - a.hole)[0];
  const row = suit?.levels.find((l) => l.level === level);
  if (!suit || !row) return undefined;
  // the statue's feather attrs summed per attr: the game floors each class boost once on these sums
  const summed = new Map<number, number>();
  for (const p of placed) {
    for (const a of p.kind.levels.find((l) => l.level === featherLevel(p.level, p.kind, baseLevel))?.attrs ?? []) {
      summed.set(a.attr, (summed.get(a.attr) ?? 0) + a.value);
    }
  }
  const flat: StatBonus[] = [];
  const boost: StatBonus[] = [];
  for (const [type, id, value] of group === 'attack' ? row.attack : row.defense) {
    if (type === 0) flat.push({ attr: id, value });
    if (type === 5) {
      const inClass = new Set(cat.featherSuits.classes[id] ?? []);
      for (const [attr, sum] of summed) if (inClass.has(attr)) boost.push({ attr, value: Math.floor((sum * value) / 10000) });
    }
  }
  return { label: `${statue} feather set: ${suit.name} Lv.${level}`, attrs: [...flat, ...boost], flat };
}

