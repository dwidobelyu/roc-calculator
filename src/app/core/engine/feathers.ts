import { LeveledBonus, StatBonus } from '../models/master-data.models';

/** A feather (statue jewel) kind: StatueJewelTable rows grouped by JewelSourceID. */
export interface FeatherKind {
  id: number;
  name: string;
  type: 'ATK' | 'DEF' | 'MIX';
  quality: number;
  /** Feather colour (StatueJewelInfoTable.Color); feather sets count feathers per colour. */
  color: number;
  /** [baseLevel, max feather level] pairs (StatueJewelInfoTable.UpgradeMaxLevelByRoleLv). */
  levelCap: [number, number][];
  /** Totals at each level. */
  levels: LeveledBonus[];
}

export interface FeatherSlotDef {
  label: string;
  /** The Valkyrie statue holding this slot; each statue's feathers form their own set. */
  statue: string;
  group: 'attack' | 'defense';
  accepts: readonly FeatherKind['type'][];
}

/**
 * The Valkyrie statues the Feather window lists, in its order, 5 holes each. StatueType 1 takes ATK/MIX feathers
 * (JewelRequirement [1,3]), type 2 DEF/MIX. Every statue's feathers count (FightPointMgr sums JewelsID over all
 * statues). The first six have StatueIsOpen = 1; the server opens the last four too (seen in game 2026-12-26).
 * New statues go at the end so saved builds keep their slot indexes.
 */
const STATUES = [
  ['Valkyrie - Duel', 'attack'], ['Valkyrie - Wisdom', 'defense'], ['Valkyrie - Rune', 'attack'],
  ['Valkyrie - Fortitude', 'defense'], ['Valkyrie - Weapon', 'attack'], ['Valkyrie - Mist', 'defense'],
  ['Valkyrie - Intimidation', 'attack'], ['Valkyrie - Relic', 'defense'], ['Valkyrie - Omni', 'attack'],
  ['Valkyrie - Conqueror', 'defense'],
] as const;

export const FEATHER_SLOTS: readonly FeatherSlotDef[] = STATUES.flatMap(([statue, group]) =>
  [1, 2, 3, 4, 5].map((n) => ({
    label: `${statue} feather ${n}`, statue, group,
    accepts: group === 'attack' ? (['ATK', 'MIX'] as const) : (['DEF', 'MIX'] as const),
  })));

/** Highest feather level allowed at this base level, never above the kind's last row. */
export function featherMaxLevel(kind: FeatherKind, baseLevel: number): number {
  const byLevel = kind.levelCap.filter(([lv]) => lv <= baseLevel).at(-1)?.[1] ?? 0;
  const rows = kind.levels.at(-1)?.level ?? 0;
  return kind.levelCap.length ? Math.min(byLevel, rows) : rows;
}

/**
 * The level a placed feather counts at: its chosen level, capped by what the base level allows. Level 0 (picked
 * before the base level unlocked feathers) means "the highest level allowed".
 */
export function featherLevel(level: number, kind: FeatherKind, baseLevel: number): number {
  const max = featherMaxLevel(kind, baseLevel);
  return Math.min(level || max, max);
}

export function featherAttrs(kind: FeatherKind, level: number): StatBonus[] {
  return kind.levels.find((l) => l.level === level)?.attrs ?? [];
}
