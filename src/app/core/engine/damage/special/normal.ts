import { physicalTotal } from '../formula';
import { SpecialFormula, learned } from './common';

const DOUBLE_ATTACK = 500010;

const normal = (script: string, label: string, raw: SpecialFormula['raw']) =>
  new SpecialFormula({ script, label, kind: 'normal', flee: 'normal', canCrit: true, raw });

export const NORMAL_FORMULAS: readonly SpecialFormula[] = [
  /** DC:7897 Thief-line attack: half the weapon ATK (refine part whole); skipped the Double Attack chance of daggers. */
  normal('ErDaoLianJi', 'Normal attack (Thief line)', (m, s, F, ctx) => {
    const weaponAtk = m.weaponAtk - m.wuqiAtk / 2;
    // the second katar hit deals 2% of the first per Double Attack level (DC:8063)
    const rate = ctx.segment > 0 && ctx.attacker.weaponType === 16 ? 0.02 * learned(ctx, DOUBLE_ATTACK) : 1;
    return rate && physicalTotal({ ...m, weaponAtk }, s, F) * rate;
  }),
  /** DC:17901 Novice-line attack; skipped skill 1000014 double attack roll. */
  normal('CCErDaoLianJi', 'Normal attack (Novice line)', (m, s, F) => physicalTotal(m, s, F)),
  /** DC:11727 Crusader attack; skipped Sacrifice (buff 225) and buff 220327 ratio. */
  normal('CrusaderCommonSkillCritCalcHMT', 'Normal attack (Crusader)', (m, s, F) => physicalTotal(m, s, F)),
];
