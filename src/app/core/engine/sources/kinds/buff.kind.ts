import { Attr } from '../../../models/attr';
import { StatBonus } from '../../../models/master-data.models';
import { MasterDataService } from '../../../services/master-data.service';
import { FightTempData } from '../../fight-temp';
import { StatOption, StatSourceKind } from '../stat-source';

interface BuffEntry {
  id: number;
  name: string;
  isDebuff: boolean;
  maxLayer?: number;
  attrs: StatBonus[];
}

/** script-buffs.json: buffs whose attr change runs through a Lua script (effect types 20/77), decoded to fixed attrs. */
interface ScriptBuff {
  buffId: number;
  name: string;
  attrs: StatBonus[];
}

/**
 * skill-buffs.json: buffs of player skills with every attribute they change and no other buff active. A row replaces the
 * rows of the same buff in the two files above, which lack a part of it.
 */
interface SkillBuff extends BuffEntry {
  /** Who casts or wears it, when that decides the value: two rows, the first keeps the plain id. */
  variant?: string;
  /** Attributes set by the wearer's total VIT: the value of the last [VIT, value] step reached. */
  vit?: { attr: number; steps: [number, number][] }[];
}

const vitBonuses = (vit: NonNullable<SkillBuff['vit']>, total: number): StatBonus[] =>
  vit.map(({ attr, steps }) => ({ attr, value: steps.findLast(([from]) => total >= from)?.[1] ?? 0 })).filter((b) => b.value);

/**
 * Buffs or debuffs that change attributes (BuffEffectTable effect types 2 and 21, plus scripted types 20/77).
 * Stacks multiply the attrs per layer; that rule is inferred because stacking is native code.
 * The game has one row per skill level and source; rows that differ only in duration are offered once, because the
 * calculator treats every picked buff as active.
 */
export class BuffKind implements StatSourceKind {
  constructor(
    readonly key: string,
    readonly label: string,
    readonly hint: string,
    private readonly debuff: boolean,
  ) {}

  async options(data: MasterDataService): Promise<StatOption[]> {
    const [rows, scripted, fightTemp, skillBuffs] = await Promise.all([
      data.load<BuffEntry[]>('buffs-all.json'),
      data.load<ScriptBuff[]>('script-buffs.json'),
      data.load<Pick<FightTempData, 'sources'>>('fight-temp.json'),
      data.load<SkillBuff[]>('skill-buffs.json'),
    ]);
    // scripted attrs join the plain ones of the same buff; scripted-only buffs count as buffs (no debuff flag in the data)
    const byId = new Map<number, SkillBuff>(rows.map((b) => [b.id, { ...b, attrs: [...b.attrs] }]));
    for (const s of scripted) {
      const b = byId.get(s.buffId);
      if (b) b.attrs.push(...s.attrs);
      else byId.set(s.buffId, { id: s.buffId, name: s.name, isDebuff: false, attrs: s.attrs });
    }
    const variants: SkillBuff[] = [];
    const replaced = new Set<number>();
    for (const b of skillBuffs) {
      if (replaced.has(b.id)) variants.push(b);
      else byId.set(b.id, b);
      replaced.add(b.id);
    }
    // buffs that only set fight-temp values (e.g. Parry block rate) are still pickable; their effect is applied in the
    // damage formulas through the buff id, not through attributes
    const combatOnly = new Set<number>();
    for (const f of fightTemp.sources) {
      if (f.kind === 'buff' && !byId.has(f.effectId)) {
        byId.set(f.effectId, { id: f.effectId, name: `${f.name} (combat effect)`, isDebuff: false, attrs: [] });
        combatOnly.add(f.effectId);
      }
    }
    const combat = new Map<number, unknown[]>();
    for (const f of fightTemp.sources) {
      combat.set(f.effectId, [...(combat.get(f.effectId) ?? []), [f.sets, f.copies, f.itemId, f.minRefine]]);
    }
    const seen = new Set<string>();
    return [...byId.values(), ...variants]
      .filter((b) => b.isDebuff === this.debuff && (b.attrs.length || b.vit || combatOnly.has(b.id)))
      .map((b) => {
        const layers = b.maxLayer && b.maxLayer > 1 ? b.maxLayer : 0;
        const name = b.variant ? `${b.name} (${b.variant})` : b.name;
        const vit = b.vit;
        const effect = JSON.stringify([name, layers, vit, b.attrs.map((a) => `${a.attr}:${a.value}`).sort(), combat.get(b.id)]);
        const duplicate = seen.has(effect);
        seen.add(effect);
        return {
          id: variants.includes(b) ? `${b.id}-2` : String(b.id),
          name,
          duplicate,
          amountLabel: layers ? 'Stacks' : '',
          min: layers ? 1 : 0,
          max: layers,
          resolve: (n: number) => b.attrs.map((a) => ({ attr: a.attr, value: a.value * Math.max(n, 1) })),
          ...(vit && {
            scaled: {
              text: 'Part of this buff depends on your total VIT. The calculator reads it from this build.',
              resolve: (stat: (attr: number) => number) => vitBonuses(vit, stat(Attr.VIT_FINAL)),
            },
          }),
        };
      });
  }
}
