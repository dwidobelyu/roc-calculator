import { AttrSheet } from '../engine/attr-sheet';
import { SkillEntry, SkillLevel } from './master-data.models';

/** A unit with final attributes, ready for the damage engine. */
export interface Combatant {
  /** 'pet' attacks for its owner: monster-like stats, but PvP rules against a player. */
  kind: 'player' | 'monster' | 'pet';
  name: string;
  attrs: AttrSheet;
  level: number;
  job: number;
  race: number;
  size: number;
  /** Defense (body) element id 0..9. */
  element: number;
  weaponType: number;
  /** Element of normal attacks and of physical skills without a fixed element. */
  weaponElement: number;
  isBoss: boolean;
  /** Loaded arrow: its element replaces the weapon element for arrow-consuming skills [inferred]. */
  ammo?: { element: number; skillIds: ReadonlySet<number> };
  /** Fight-temp attributes by key (EQUIP_*_SNAPSHOT etc.) from gear, cards and buffs; read by damage formulas. */
  fightTemp?: Readonly<Record<string, number>>;
  /** Learned skill levels by skill id (caster:GetSkillInfo(id):Level() in the Lua); players only. */
  skillLevels?: Readonly<Record<string, number>>;
}

export interface DamageRequest {
  attacker: Combatant;
  target: Combatant;
  skill: SkillEntry;
  level: SkillLevel;
  /** Damage part of a multi-part skill (index into the per-part arrays), or 'all' to add every part together. */
  segment: number | 'all';
  /** Number of units attacking the target (each one past 2 cuts target FLEE by 30%). */
  attackerCount: number;
  /** Combat-state values keyed by the formula's StateInput.key (active buffs, stacks, current SP). */
  state?: Readonly<Record<string, number>>;
}

export interface DamageRange {
  min: number;
  max: number;
}

/** One sum of the damage explanation: an operation, its value and the running total after it. */
export interface DamageStep {
  op: 'start' | 'times' | 'plus' | 'minus' | 'roll' | 'least';
  label: string;
  value: number;
  /** Set when the value is a range (the random roll). */
  valueMax?: number;
  /** Plain words: what the value is and where a player finds it. */
  why: string;
  /** True where the game computes the value on its server and this app rebuilds it (inferred). */
  estimated: boolean;
  total: DamageRange;
}

export interface DamageStage {
  title: string;
  about: string;
  steps: DamageStep[];
  /** Labels of the steps that change nothing in this fight (x 1 or + 0). */
  unused: string[];
  total: DamageRange;
}

/** The explained damage of one skill part (or of the only one). */
export interface DamagePart {
  index: number;
  normal: DamageRange;
  critical: DamageRange | null;
  critMultiplier: number;
  /** Empty when the part deals no damage in this state. */
  stages: DamageStage[];
  /** For a skill with its own formula: the values it reads. Null when the stages show every step. */
  readsOnly: { label: string; value: number }[] | null;
  /** Plain-words rule of the skill's script and what the port leaves out. */
  rule: string | null;
  skipped: string | null;
}

export interface DamageResult {
  formulaName: string;
  /** True when the skill's own script was replaced by the generic formula of its damage type. */
  approximated: boolean;
  hits: number;
  normal: DamageRange;
  critical: DamageRange | null;
  /** Probabilities 0..1 */
  perfectHitChance: number;
  hitChance: number;
  critChance: number;
  /** How each damage part was built, in the order the parts hit. */
  parts: DamagePart[];
  /** Attr ids of the in-game Details panel lines that decide this damage, per side. */
  panelRows: { attack: readonly number[]; defense: readonly number[] };
  notes: string[];
}
