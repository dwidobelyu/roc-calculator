import { Attr } from '../../models/attr';
import { Combatant, DamagePart } from '../../models/combat.models';
import { SkillEntry } from '../../models/master-data.models';
import { AttrSheet } from '../attr-sheet';
import { calculateDamage } from './damage-calculator';
import { checkHit } from './hit-check';
import { SPECIAL_FORMULAS } from './special';

function unit(kind: 'player' | 'monster', set: Record<number, number>, extra: Partial<Combatant> = {}): Combatant {
  const attrs = new AttrSheet();
  for (const [k, v] of Object.entries(set)) attrs.set(+k, v);
  return { kind, name: kind, attrs, level: 90, job: 0, race: 2, size: 1, element: 9, weaponType: 5, weaponElement: 6, isBoss: true, ...extra };
}

const attacker = unit('player', {
  [Attr.BASE_ATK_FINAL]: 800, [Attr.WEAPON_ATK_FINAL]: 1500, [Attr.TOTAL_REFINE]: 120, [Attr.BASE_MATK_FINAL]: 700, [Attr.WEAPON_MATK_FINAL]: 1200,
  [Attr.TOTAL_MREFINE]: 90, [Attr.DAM_INCREASE_FINAL]: 1200, [Attr.MDAM_INCREASE_FINAL]: 900, [Attr.RACE_DAM + 2]: 1500, [Attr.BIG_DAM]: 800,
  [Attr.BOSS_DAM]: 700, [Attr.ELEMENT_SKILL_ATK + 5]: 600, [Attr.ADDITIONAL_ATK]: 40, [Attr.ADDITIONAL_MATK]: 30, [Attr.PVE_DAM]: 200,
  [Attr.VIT_FINAL]: 80, [Attr.STR_FINAL]: 90, [Attr.INT_FINAL]: 70, [Attr.MAX_SP_FINAL]: 2000, [Attr.CRI_DAM_PER]: 500, [Attr.IGNORE_DEF_PER]: 1000,
}, { fightTemp: { XJWW_EXDAMRATE_SNAPSHOT: 1500 } });
const monster = unit('monster', { [Attr.DEF_FINAL]: 300, [Attr.MDEF_FINAL]: 200, [Attr.BASE_DEF_FINAL]: 60, [Attr.BASE_MDEF_FINAL]: 50, [Attr.MAX_HP_FINAL]: 1e6 });
const opponent = unit('player', { [Attr.DEF_FINAL]: 300, [Attr.MDEF_FINAL]: 200, [Attr.BASE_DEF_FINAL]: 60, [Attr.PVP_RES]: 300 }, { race: 1, size: 0, element: 0 });

function hit(script: string, target = monster, ratio = [35000]) {
  const level = { level: 5, script, pveRatio: ratio, pvpRatio: ratio, pveFlat: [120], pvpFlat: [120], hits: [1], pvpHits: [1] };
  const skill = { id: 1, name: 's', damageType: /^Mag/.test(script) ? 2 : 1, element: 0, levels: [level] } as unknown as SkillEntry;
  return calculateDamage({ attacker, target, skill, level: skill.levels[0], segment: 'all', attackerCount: 1 })!;
}

/** Redoes the listed sums the way a player would: only from the operation and value of each step. */
function redo(part: DamagePart, end: 'min' | 'max'): number {
  let t = 0;
  for (const s of part.stages.flatMap((x) => x.steps)) {
    const v = end === 'max' ? s.valueMax ?? s.value : s.value;
    if (s.op === 'start') t = v;
    else if (s.op === 'plus') t += v;
    else if (s.op === 'minus') t = Math.max(t - v, 0);
    else if (s.op === 'least') t = Math.max(t, v);
    else t *= v;
  }
  return t;
}

describe('damage steps', () => {
  const scripts = ['CommonSkillCritCalc', 'PhysicalSkillCalc', 'PhysicalSkillCalcCanCri', 'PhysicalSkillCalcReal', 'MagicSkillCalc',
    ...SPECIAL_FORMULAS.map((f) => f.script)];

  it('redoing the steps by hand gives the shown damage, for every script, against monsters and players', () => {
    for (const script of scripts) {
      for (const target of [monster, opponent]) {
        for (const part of hit(script, target).parts) {
          if (!part.stages.length) expect(part.normal.max, script).toBeLessThanOrEqual(10);
          else for (const end of ['min', 'max'] as const) expect(Math.abs(redo(part, end) - part.normal[end]), script).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('shows gear extra damage and the changed ratio of a skill with its own rule', () => {
    const steps = (script: string) => hit(script).parts[0].stages.flatMap((s) => s.steps);
    expect(steps('PhysicalSkillCalc').some((s) => s.label === 'Extra damage from gear effects')).toBe(true);
    // ShieldCommonHMT: 3.5 x (1 + 1.5 x 80 / 280) = 5
    expect(steps('ShieldCommonHMT').find((s) => s.label.startsWith('Skill damage'))!.value).toBeCloseTo(5);
  });

  it('explains the ratio rule of one skill in words, not with the whole formula', () => {
    const level = { level: 1, script: 'PhysicalSkillCalc', pveRatio: [10000], pveFlat: [0], hits: [1] };
    const skill = { id: 600005, damageType: 1, element: 0, levels: [level] } as unknown as SkillEntry;
    const r = calculateDamage({ attacker, target: monster, skill, level: skill.levels[0], segment: 0, attackerCount: 1, state: { cartWeight: 8000 } })!;
    const step = r.parts[0].stages.flatMap((s) => s.steps).find((s) => s.label.startsWith('Skill damage'))!;
    expect(step.why).toContain("This skill's own rule makes it");
    expect(step.why.endsWith('Weight in the cart and the Enlarge Weight Limit level raise it.')).toBe(true);
  });

  it('shows how defense takes a weak attack down to the minimum', () => {
    const weak = { ...attacker, attrs: new AttrSheet() };
    const level = { level: 1, script: 'PhysicalSkillCalc', pveRatio: [10000], pveFlat: [0], hits: [1] };
    const skill = { id: 1, damageType: 1, element: 0, levels: [level] } as unknown as SkillEntry;
    weak.attrs.set(Attr.BASE_ATK_FINAL, 10);
    const r = calculateDamage({ attacker: weak, target: monster, skill, level: skill.levels[0], segment: 0, attackerCount: 1 })!;
    const steps = r.parts[0].stages.flatMap((s) => s.steps);
    expect(steps.find((s) => s.label === 'Status PDEF')!.total.max).toBe(0);
    expect(steps.at(-1)).toMatchObject({ op: 'least', value: 1 });
    expect(r.normal).toEqual({ min: 1, max: 1 });
  });

  it('explains every part, and names the values a custom formula reads', () => {
    expect(hit('PhysicalSkillCalc', monster, [10000, 20000]).parts.map((p) => p.index)).toEqual([0, 1]);
    const smite = hit('ZhongJi').parts[0];
    expect(smite.readsOnly).not.toBeNull();
    expect(hit('PhysicalSkillCalc').parts[0].readsOnly).toBeNull();
  });
});

describe('checkHit', () => {
  const r = { normal: { min: 900, max: 1000 }, critical: { min: 1350, max: 1500 }, hits: 3, parts: [{} as DamagePart] };

  it('places a number seen in the game against the ranges', () => {
    const of = (n: number) => checkHit(n, r).verdict;
    expect([of(950), of(1400), of(320), of(1200), of(600), of(1600)]).toEqual(['normal', 'critical', 'one-hit', 'between', 'low', 'high']);
    expect(checkHit(810, r).off).toBeCloseTo(0.1);
    expect(checkHit(1100, { ...r, critical: null })).toEqual({ verdict: 'high', off: 0.1 });
  });
});
