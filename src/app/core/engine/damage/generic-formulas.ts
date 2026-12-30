import { Attr } from '../../models/attr';
import { DamageModifiers } from './damage-modifiers';
import { DamageFormula, FormulaContext, SkillInput, StateInput, magicTotal, physicalTotal } from './formula';
import { ca, copiedSpell, learned, st, ta } from './special/common';

const CART_REVOLUTION = 600005, CART_RAM = 610205, RAGING_PALM = 320207;
const ENLARGE_WEIGHT_LIMIT = 600014;

const CART_WEIGHT: StateInput = {
  key: 'cartWeight', label: 'Weight in your cart', kind: 'number', min: 0, max: 12950, default: 0,
  note: 'A heavier cart hits harder; 0 = empty cart', skills: [CART_REVOLUTION, CART_RAM],
};
/** car_weight (DC:1818): capped at 12000 + 10 x base level. */
const cartWeight = (ctx: FormulaContext) => Math.min(st(ctx, CART_WEIGHT), 12000 + 10 * ctx.attacker.level);

/** Ratio changes the shared scripts make for one skill, by skill id. Add a new exception here. */
const SKILL_RATIO: Readonly<Record<number, { why: string; ratio: (ratio: number, ctx: FormulaContext) => number }>> = {
  // Concentrate Pierce: + max HP / 50000, at most 6 (DC:2127)
  220213: { why: 'More max HP raises it.', ratio: (r, ctx) => r + Math.min(ca(ctx, Attr.MAX_HP_FINAL) / 500 / 100, 6) },
  // Napalm Vulcan: + VIT / 100, at most 2 (DC:2300)
  410210: { why: 'More VIT raises it, up to 200 VIT.', ratio: (r, ctx) => r + Math.min(Math.max(ca(ctx, Attr.VIT_FINAL), 0), 200) / 100 },
  // R.I.P. against a player: up to x2 when the attacker has more DEX (DC:2141)
  900119: {
    why: 'Against a player, having more DEX than the target raises it, up to twice the damage.',
    ratio: (r, ctx) => r * (ctx.pvp ? Math.min(2, 1 + (Math.max(0, ca(ctx, Attr.DEX_FINAL) - ta(ctx, Attr.DEX_FINAL)) / 150) ** 2) : 1),
  },
  // cart skills (DC:1864, 1895); Enlarge Weight Limit adds 5% per level to Cart Revolution
  [CART_REVOLUTION]: {
    why: 'Weight in the cart and the Enlarge Weight Limit level raise it.',
    ratio: (r, ctx) => r * (1 + cartWeight(ctx) / 8000 + 0.05 * learned(ctx, ENLARGE_WEIGHT_LIMIT)),
  },
  [CART_RAM]: {
    why: 'Weight in the cart and STR raise it.',
    ratio: (r, ctx) => r * Math.min(1 + ca(ctx, Attr.STR_FINAL) / 1000, 1.3) * (1 + cartWeight(ctx) / 25000),
  },
};
/** Player-facing reason a shared script changes this skill's ratio. */
export const skillRatioWhy = (skillId: number): string | undefined => SKILL_RATIO[skillId]?.why;
const withSkillRule = (s: SkillInput, ctx: FormulaContext): SkillInput => {
  const rule = SKILL_RATIO[ctx.skill.id];
  return rule ? { ...s, skillPer: rule.ratio(s.skillPer, ctx) } : s;
};

/** CommonSkillCritCalc (DC:1709-1799): normal attack, can crit. */
class NormalAttackFormula implements DamageFormula {
  readonly script = 'CommonSkillCritCalc';
  readonly label = 'Normal attack';
  readonly damageKind = 'normal';
  readonly canCrit = true;
  readonly fleeRoll = 'normal';
  readonly usesGlobalMultiplier = true;
  raw(m: DamageModifiers, s: SkillInput, F: number): number {
    return physicalTotal(m, s, F);
  }
}

/** PhysicalSkillCalc (DC:1806-2070): never crits. */
class PhysicalSkillFormula implements DamageFormula {
  readonly script: string = 'PhysicalSkillCalc';
  readonly label: string = 'Physical skill';
  readonly damageKind = 'physical';
  readonly canCrit: boolean = false;
  readonly fleeRoll = 'skill';
  readonly usesGlobalMultiplier: boolean = true;
  readonly stateInputs: readonly StateInput[] = [CART_WEIGHT];
  raw(m: DamageModifiers, s: SkillInput, F: number, ctx: FormulaContext): number {
    // only the second part of Raging Palm Strike hits; skipped: buff 60089 moves the hit to part 3 (DC:1933)
    if (ctx.skill.id === RAGING_PALM && ctx.segment !== 1) return 0;
    return physicalTotal(m, withSkillRule(s, ctx), F);
  }
}

/** PhysicalSkillCalcCanCri (DC:2072-2196): physical skill that can crit (no suppress factor). */
class PhysicalCritSkillFormula extends PhysicalSkillFormula {
  override readonly script = 'PhysicalSkillCalcCanCri';
  override readonly label = 'Physical skill (can crit)';
  override readonly canCrit = true;
}

/** PhysicalSkillCalcReal (DC:2246-2271): ignores DEF and the global multiplier. */
class PhysicalTrueSkillFormula extends PhysicalSkillFormula {
  override readonly script = 'PhysicalSkillCalcReal';
  override readonly label = 'Physical skill (true damage)';
  override readonly usesGlobalMultiplier = false;
  override raw(m: DamageModifiers, s: SkillInput, F: number): number {
    return physicalTotal(m, s, F, false);
  }
}

/** MagicSkillCalc (DC:2273-2461): no weapon-size table, no crit, no flee roll. */
class MagicSkillFormula implements DamageFormula {
  readonly script = 'MagicSkillCalc';
  readonly label = 'Magic skill';
  readonly damageKind = 'magic';
  readonly canCrit = false;
  readonly fleeRoll = 'none';
  readonly usesGlobalMultiplier = true;
  raw(m: DamageModifiers, s: SkillInput, F: number, ctx: FormulaContext): number {
    return magicTotal(copiedSpell(m, ctx), withSkillRule(s, ctx), F);
  }
}

export const GENERIC_FORMULAS: readonly DamageFormula[] = [
  new NormalAttackFormula(),
  new PhysicalSkillFormula(),
  new PhysicalCritSkillFormula(),
  new PhysicalTrueSkillFormula(),
  new MagicSkillFormula(),
];
