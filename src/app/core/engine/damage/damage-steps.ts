import { Attr, ELEMENT_SLOT, SIZE_ATTRS, pct } from '../../models/attr';
import { DamagePart, DamageRange, DamageResult, DamageStage, DamageStep } from '../../models/combat.models';
import { ELEMENTS, RACES, SIZES, WEAPON_TYPES } from '../combat-tables';
import { DamageModifiers, GlobalFactor, targetClassBonus } from './damage-modifiers';
import { CoreTrace, DamageFormula, FormulaContext, SkillInput } from './formula';
import { gearDamage } from './gear-damage';
import { skillRatioWhy } from './generic-formulas';
import { SCRIPT_DOCS } from './script-docs';

/*
 * Turns one damage calculation into a list of sums a player can redo by hand: every step has one operation and the
 * running total after it. The numbers are the ones the formula really used (CoreTrace), not a second calculation.
 */

export interface StepInput {
  formula: DamageFormula;
  ctx: FormulaContext;
  m: DamageModifiers;
  s: SkillInput;
  /** Table ratio of the skill level, before gear and script additions. */
  tableRatio: number;
  globalFactors: readonly GlobalFactor[];
  critMultiplier: number;
  /** The game never goes below 1 damage per hit. */
  hits: number;
  normal: DamageRange;
  critical: DamageRange | null;
}

const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const n = (v: number) => format.format(v);
const percent = (v: number) => `${n(v * 100)}%`;
const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Collects steps, keeps the running total, and sets aside the steps that change nothing. */
class Ledger {
  readonly stages: DamageStage[] = [];
  total: DamageRange = { min: 0, max: 0 };

  stage(title: string, about: string): void {
    this.stages.push({ title, about, steps: [], unused: [], total: this.total });
  }

  start(label: string, value: number, why: string): void {
    this.apply('start', label, value, why, () => value);
  }

  times(label: string, value: number, why: string, estimated = false): void {
    if (same(value, 1)) this.stages.at(-1)!.unused.push(label);
    else this.apply('times', label, value, why, (t) => t * value, estimated);
  }

  plus(label: string, value: number, why: string): void {
    if (!value) this.stages.at(-1)!.unused.push(label);
    else this.apply('plus', label, value, why, (t) => t + value);
  }

  /** A subtraction stops at 0, like the game. */
  minus(label: string, value: number, why: string): void {
    if (!value) this.stages.at(-1)!.unused.push(label);
    else this.apply('minus', label, value, why, (t) => Math.max(t - value, 0));
  }

  roll(min: number, max: number, why: string): void {
    this.push({ op: 'roll', label: 'Random roll', value: min, valueMax: max, why, estimated: true },
      { min: this.total.min * min, max: this.total.max * max });
  }

  least(min: number): void {
    if (this.total.min >= min) return;
    this.push({ op: 'least', label: 'Minimum damage', value: min, why: 'The game never goes below 1 damage per hit.', estimated: false },
      { min, max: Math.max(this.total.max, min) });
  }

  private apply(op: DamageStep['op'], label: string, value: number, why: string, f: (t: number) => number, estimated = false): void {
    this.push({ op, label, value, why, estimated }, { min: f(this.total.min), max: f(this.total.max) });
  }

  private push(step: Omit<DamageStep, 'total'>, total: DamageRange): void {
    this.total = total;
    const stage = this.stages.at(-1)!;
    stage.steps.push({ ...step, total });
    stage.total = total;
  }
}

export function explainPart(input: StepInput): DamagePart {
  const { formula, ctx, m, s, normal, critical } = input;
  const book = new Ledger();
  const doc = SCRIPT_DOCS[formula.script];
  const part: DamagePart = {
    index: ctx.segment, normal, critical, critMultiplier: input.critMultiplier, stages: book.stages,
    readsOnly: null, rule: doc?.summary ?? null, skipped: doc?.skipped ?? null,
  };

  const low = traced(input, m.floatMin), high = traced(input, m.floatMax);
  // no core call and no damage, e.g. an echo without its buff: nothing to add up
  if (!low.trace && low.raw === 0 && high.raw === 0) return part;

  const core = low.trace;
  if (core && high.trace && same(low.scale, high.scale)) {
    if (core.kind === 'magic') magicStages(book, core, input);
    else physicalStages(book, core, input);
    book.stage('Final adjustments', 'Flat bonuses, the random roll and the general bonuses of this kind of fight.');
    const magic = core.kind === 'magic';
    book.plus('Skill flat damage', core.s.skillNum, 'The fixed amount written in the skill description.');
    book.roll(m.floatMin, m.floatMax, 'Every hit rolls a random value in this range, so two equal hits rarely show the same number.');
    book.plus(magic ? 'MDMG Bonus' : 'PDMG Bonus', magic ? core.m.additionalMatk : core.m.additionalAtk,
      `The "${magic ? 'MDMG' : 'PDMG'} Bonus" line of the attacker's Details panel. Defense does not reduce it.`);
    if (!same(low.scale, 1)) book.times("This skill's own rule", low.scale, doc?.summary ?? 'A multiplier only this skill has.');
  } else {
    // the script does its own arithmetic: show its result and exactly which values it reads
    part.readsOnly = valuesRead(input);
    book.stage('Skill formula', 'This skill has its own formula in the game, so its steps do not follow the usual order.');
    book.stages[0].steps.push({ op: 'start', label: 'Result of the skill formula', value: low.raw, valueMax: high.raw,
      why: 'Lowest and highest random roll.', estimated: false, total: { min: low.raw, max: high.raw } });
    book.total = book.stages[0].total = { min: low.raw, max: high.raw };
    book.stage('Final adjustments', 'The general bonuses of this kind of fight.');
  }
  for (const f of input.globalFactors) book.times(f.label, f.value, f.why);
  book.least(input.hits);
  return part;
}

/** Lines of the in-game Details panel that feed this damage: the attacker's bonuses and the target's defenses. */
export function panelRows(magic: boolean, attackElement: number, { attacker: c, target: t }: FormulaContext): DamageResult['panelRows'] {
  const vsClass = t.kind === 'player' ? Attr.PLAYER_DAM : t.isBoss ? Attr.BOSS_DAM : Attr.MONSTER_DAM;
  const [sizeDam] = SIZE_ATTRS[t.size] ?? SIZE_ATTRS[0], [, sizeRes] = SIZE_ATTRS[c.size] ?? SIZE_ATTRS[0];
  const slot = ELEMENT_SLOT[attackElement] ?? ELEMENT_SLOT[0];
  return {
    attack: [
      ...(magic
        ? [Attr.BASE_MATK_FINAL, Attr.TOTAL_MREFINE, Attr.MDAM_INCREASE_FINAL, Attr.ADDITIONAL_MATK, Attr.IGNORE_MDEF, Attr.IGNORE_MDEF_PER, Attr.MDEEPEN]
        : [Attr.BASE_ATK_FINAL, Attr.TOTAL_REFINE, Attr.DAM_INCREASE_FINAL, Attr.ADDITIONAL_ATK, Attr.IGNORE_DEF, Attr.IGNORE_DEF_PER, Attr.DEEPEN]),
      Attr.CRI_DAM_PER, t.kind === 'player' ? Attr.PVP_DAM : Attr.PVE_DAM, vsClass, sizeDam, Attr.RACE_DAM + t.race,
      Attr.ELEMENT_SKILL_ATK + slot, Attr.ELEMENT_NPC_DAM + (ELEMENT_SLOT[t.element] ?? 0),
    ],
    defense: [
      ...(magic ? [Attr.BASE_MDEF_FINAL, Attr.MDAM_REDUC_FINAL, Attr.MRELIEF] : [Attr.BASE_DEF_FINAL, Attr.REFINE_REDUC, Attr.DAM_REDUC_FINAL, Attr.RELIEF]),
      Attr.CRI_DEF_PER, c.kind === 'player' ? Attr.PVP_RES : Attr.PVE_RES, c.isBoss ? Attr.BOSS_RES_FINAL : c.kind === 'player' ? Attr.PLAYER_RES : Attr.MONSTER_RES_FINAL,
      sizeRes, Attr.RACE_RES + c.race, Attr.ELEMENT_SKILL_DEF + slot,
    ],
  };
}

/** Runs the formula once: its result, the shared-core call it made (null when it made none) and result / core. */
function traced({ formula, m, s, ctx }: StepInput, F: number): { raw: number; trace: CoreTrace | null; scale: number } {
  const trace: CoreTrace[] = [];
  const raw = formula.raw({ ...m, trace }, s, F, ctx);
  const one = trace.length === 1 && (trace[0].total !== 0 || raw === 0) ? trace[0] : null;
  return { raw, trace: one, scale: one?.total ? raw / one.total : 1 };
}

const attackerPanel = (ctx: FormulaContext) => (ctx.attacker.kind === 'player' ? "the attacker's Details panel" : "the attacker's stats");

/** Steps for the bonuses against the target's race, size and element, shared by physical and magic attacks. */
function targetBonuses(book: Ledger, m: DamageModifiers, base: DamageModifiers, t: FormulaContext['target']): void {
  book.times(`DMG vs ${RACES[t.race] ?? 'race'}`, Math.max(1 + m.race, 0.1),
    'All "DMG vs" bonuses for this race, minus the target\'s reduction. Cards and gear give it.', true);
  book.times(`DMG vs ${SIZES[t.size] ?? 'size'} enemies`, Math.max(1 + m.sizeInc, 0.1),
    'All "DMG vs" bonuses for this size, minus the target\'s reduction.', true);
  const attack = ELEMENTS[m.attackElement] ?? 'Neutral', body = ELEMENTS[t.element] ?? 'Neutral';
  book.times(`${attack} DMG bonus`, Math.max(m.elementBonus, 0.1),
    `${attack} skill DMG plus DMG vs ${body} enemies, minus the target's ${attack} reduction.`, true);
  book.times(`${attack} attack on ${/^[AEIOU]/.test(body) ? 'an' : 'a'} ${body} target`, m.element,
    `The element chart gives ${percent(m.element)} for this pair.${m.element === base.element ? '' : ' This skill changes the usual value.'} ` +
    'A wrong weapon or arrow element is a common reason for a different number in the game.');
}

function skillStage(book: Ledger, core: CoreTrace, { s, tableRatio, ctx, formula }: StepInput, extra: number): void {
  book.stage('Skill', 'How strong this attack is at the chosen level.');
  const ratio = core.s.skillPer;
  const parts = [`${percent(tableRatio)} at Lv.${ctx.level.level}.`];
  if (!same(s.skillPer, tableRatio)) parts.push(`Skill DMG and gear bonuses make it ${percent(s.skillPer)}.`);
  if (!same(ratio, s.skillPer)) parts.push(`This skill's own rule makes it ${percent(ratio)}. ${skillRatioWhy(ctx.skill.id) ?? SCRIPT_DOCS[formula.script]?.summary ?? ''}`);
  book.times(`Skill damage ${percent(ratio)}`, ratio, parts.join(' '));
  book.plus('Extra damage from gear effects', extra, 'Card, gear and buff effects that add a share of the attack power.');
}

function physicalStages(book: Ledger, core: CoreTrace, input: StepInput): void {
  const { ctx, m: base } = input;
  const { m, withDef } = core;
  const { attacker: c, target: t } = ctx;
  const weapon = c.attrs.get(Attr.WEAPON_ATK_FINAL), refine = c.attrs.get(Attr.TOTAL_REFINE), status = c.attrs.get(Attr.BASE_ATK_FINAL);

  book.stage('Attack power', "The attacker's weapon after its bonuses against this target, plus the attack from stats.");
  book.start('Weapon and refine PATK', m.weaponAtk,
    `Weapon and gear ${n(weapon)}, refine ${n(refine)}.` +
    (ctx.pvp ? ' Against players the game counts only part of the weapon value.' : '') +
    (same(m.weaponAtk, base.weaponAtk) ? '' : ' This skill counts only part of it or adds to it.'));
  book.times(`${WEAPON_TYPES[c.weaponType] ?? 'Weapon'} against a ${SIZES[t.size] ?? 'Medium'} target`, m.size,
    `Each weapon type is better or worse against a size: ${percent(m.size)} here.`);
  targetBonuses(book, m, base, t);
  book.plus('Status PATK, counted twice', 2 * m.atk,
    `2 x ${n(m.atk)}, from stats, level and buffs. The bonuses above do not raise it. ` +
    `PATK in ${attackerPanel(ctx)} reads ${n(status + weapon)}: ${n(status)} from status and ${n(weapon)} from weapon and gear.` +
    (ctx.pvp ? ' Against players the status part counts for two thirds.' : ''));
  skillStage(book, core, input, gearDamage(m));

  book.stage('Bonuses and defense', 'What the damage bonuses add and what the target blocks.');
  book.times('PDMG and target-type bonus', m.npc,
    damageBonusWhy('PDMG', Attr.DAM_INCREASE_FINAL, Attr.DAM_REDUC_FINAL, ctx), true);
  if (!withDef) return void book.stages.at(-1)!.unused.push('DEF (this skill ignores it)');
  const def = t.attrs.get(Attr.DEF_FINAL), left = afterIgnore(def, c.attrs.get(Attr.IGNORE_DEF_PER), c.attrs.get(Attr.IGNORE_DEF));
  if (!left && same(m.def, 1)) book.stages.at(-1)!.unused.push(def ? 'Target PDEF (ignored completely)' : 'Target PDEF (it has none)');
  else book.times('Damage that gets past PDEF', m.def,
    `Target PDEF without the status part ${n(def)}${same(def, left) ? '' : `, ${n(left)} after Ignore PDEF`}` +
    `${t.attrs.get(Attr.REFINE_REDUC) ? `, Refine PDEF ${n(t.attrs.get(Attr.REFINE_REDUC))}` : ''}: ${percent(1 - m.def)} is blocked.`, true);
  book.minus('Status PDEF', m.defFlat, 'The part of PDEF that comes from stats. It is taken off as a flat amount, after the percentages.');
}

function magicStages(book: Ledger, core: CoreTrace, input: StepInput): void {
  const { ctx, m: base } = input;
  const { m, withDef } = core;
  const { attacker: c, target: t } = ctx;
  const weapon = c.attrs.get(Attr.WEAPON_MATK_FINAL), refine = c.attrs.get(Attr.TOTAL_MREFINE), status = c.attrs.get(Attr.BASE_MATK_FINAL);
  const changed = !same(m.matk, base.matk) || !same(m.weaponMatk, base.weaponMatk);

  book.stage('Attack power', "The attacker's magic attack after its bonuses against this target.");
  book.start('Status MATK', m.matk,
    changed ? 'This skill also uses physical attack here, so the value is not the plain MATK.'
      : `From stats, level and buffs. MATK in ${attackerPanel(ctx)} reads ${n(status + weapon)}: ${n(status)} from status and ${n(weapon)} from weapon and gear.` +
        (ctx.pvp ? ' Against players the status part counts for two thirds.' : ''));
  book.plus('Weapon and refine MATK', m.weaponMatk,
    changed ? 'This skill also uses physical attack here.'
      : `Weapon and gear ${n(weapon)}, refine ${n(refine)}.` + (ctx.pvp ? ' Against players the game counts only part of the weapon value.' : ''));
  targetBonuses(book, m, base, t);
  skillStage(book, core, input, gearDamage(m));

  book.stage('Bonuses and defense', 'What the damage bonuses add and what the target blocks.');
  book.times('MDMG and target-type bonus', m.npcMagic,
    damageBonusWhy('MDMG', Attr.MDAM_INCREASE_FINAL, Attr.MDAM_REDUC_FINAL, ctx), true);
  if (!withDef) return void book.stages.at(-1)!.unused.push('MDEF (this skill ignores it)');
  const def = t.attrs.get(Attr.MDEF_FINAL), left = afterIgnore(def, c.attrs.get(Attr.IGNORE_MDEF_PER), c.attrs.get(Attr.IGNORE_MDEF));
  if (!left) book.stages.at(-1)!.unused.push(def ? 'Target MDEF (ignored completely)' : 'Target MDEF (it has none)');
  else book.times('Damage that gets past MDEF', m.mdef,
    `Target MDEF without the status part ${n(def)}${same(def, left) ? '' : `, ${n(left)} after Ignore MDEF`}: ${percent(1 - m.mdef)} is blocked.`, true);
  book.minus('Status MDEF', m.mdefFlat, 'The part of MDEF that comes from stats. It is taken off as a flat amount, after the percentages.');
}

/** These bonuses are added to each other first, so the sum is written out. */
function damageBonusWhy(name: string, inc: number, res: number, { attacker: c, target: t }: FormulaContext): string {
  const cls = targetClassBonus(c, t) - 1, reduction = pct(t.attrs.get(res));
  const type = t.kind === 'player' ? (c.kind === 'player' ? 'player' : 'monster') : t.isBoss ? 'boss' : 'non-boss';
  return `Added together: 100% + ${percent(pct(c.attrs.get(inc)))} ${name}` + (cls ? ` ${cls < 0 ? '-' : '+'} ${percent(Math.abs(cls))} ${type} bonus` : '') +
    (reduction ? ` - ${percent(reduction)} target ${name} reduction` : '') + '.';
}

const afterIgnore = (def: number, per: number, flat: number) => Math.max(def * (1 - Math.min(pct(per), 1)) - flat, 0);

const READABLE: readonly [keyof DamageModifiers, string][] = [
  ['atk', 'Status PATK'], ['weaponAtk', 'Weapon and refine PATK'], ['matk', 'Status MATK'], ['weaponMatk', 'Weapon and refine MATK'],
  ['size', 'Weapon against size'], ['element', 'Element chart'], ['elementBonus', 'Element DMG bonus'], ['race', 'DMG vs race bonus'],
  ['sizeInc', 'DMG vs size bonus'], ['npc', 'PDMG and target-type bonus'], ['npcMagic', 'MDMG and target-type bonus'],
  ['def', 'Damage that gets past PDEF'], ['mdef', 'Damage that gets past MDEF'], ['defFlat', 'Status PDEF'], ['mdefFlat', 'Status MDEF'],
  ['additionalAtk', 'PDMG Bonus'], ['additionalMatk', 'MDMG Bonus'],
];

/** The values a custom formula depends on, found by changing each one and checking whether the result moves. */
function valuesRead({ formula, m, s, ctx }: StepInput): { label: string; value: number }[] {
  const run = (mm: DamageModifiers, ss: SkillInput) => formula.raw(mm, ss, 1, ctx);
  const before = run(m, s);
  const out = READABLE.filter(([key]) => {
    const v = m[key] as number;
    return run({ ...m, [key]: v + Math.max(Math.abs(v) / 2, 0.5) }, s) !== before;
  }).map(([key, label]) => ({ label, value: (m[key] as number) + (key === 'race' || key === 'sizeInc' ? 1 : 0) }));
  if (run(m, { ...s, skillPer: s.skillPer + 1 }) !== before) out.push({ label: 'Skill damage ratio', value: s.skillPer });
  if (run(m, { ...s, skillNum: s.skillNum + 100 }) !== before) out.push({ label: 'Skill flat damage', value: s.skillNum });
  return out;
}
