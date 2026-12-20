import { Component, input, signal } from '@angular/core';
import { WEAPON_TYPES } from '../../core/engine/combat-tables';
import { ScriptInfo, describeScript } from '../../core/engine/damage/script-docs';
import { ElementSource, elementSource, elementSourceLabel } from '../../core/engine/skill-element';
import { CALC_STATUS, calcStatus, damageText, useText } from '../../core/engine/skill-summary';
import { SkillEntry, SkillLevel } from '../../core/models/master-data.models';
import { Catalog } from '../../core/services/catalog.service';
import { SkillDescription } from '../../shared/components/skill-description';
import { SkillEffects } from '../../shared/components/skill-effects';

const DAMAGE_TYPES: Record<number, string> = { 0: 'Normal attack', 1: 'Physical', 2: 'Magic', 3: 'Special' };

/** Element source of a skill: weapon, arrow, own fixed element, forced or spell neutral. */
export function skillElementSource(s: SkillEntry): ElementSource {
  const kind = scriptOf(s).formula?.damageKind ?? (s.damageType === 2 ? 'magic' : 'physical');
  return elementSource(s, kind);
}

function scriptOf(s: SkillEntry): ScriptInfo {
  return describeScript(s.levels.at(-1)!.script, s.damageType);
}

/**
 * Skill table of the skill pages and the monster details: damage at max level, type and element, cast / cooldown /
 * SP, calculator status, and per skill its description, effects and how the calculator computes it. The owner
 * column shows only when ownerLabel is set.
 */
@Component({
  selector: 'app-skill-table',
  imports: [SkillDescription, SkillEffects],
  template: `
    <div class="table-wrap stack">
      <table class="skills">
        <thead>
          <tr>
            <th scope="col">Skill</th><th scope="col">Damage at max level</th><th scope="col">Type and element</th>
            <th scope="col">Cast, cooldown and SP</th><th scope="col">In the calculator</th>
            <th scope="col">{{ ownerLabel() }}</th>
          </tr>
        </thead>
        <tbody>
          @for (s of skills(); track s.id) {
            @let top = s.levels.at(-1)!;
            <tr>
              @let info = script(s);
              @let calc = status(s, info);
              <td><strong>{{ s.name }}</strong><br /><span class="muted small">#{{ s.id }}{{ s.passive ? ', passive' : '' }}</span></td>
              <td data-label="Damage at max level"><span class="muted small">Lv.{{ top.level }}</span><br />{{ damage(top, s, calc) }}</td>
              <td data-label="Type and element">{{ damageType(s) }}<br /><span class="muted small">{{ elementLabel(s) }}</span></td>
              <td data-label="Cast, cooldown and SP">{{ use(top) }}</td>
              <td data-label="In the calculator">{{ STATUS[calc] }}</td>
              @if (ownerLabel(); as label) {
                <td class="small" [attr.data-label]="label">{{ owners()?.(s) }}</td>
              }
            </tr>
            <tr class="desc-row">
              <td [attr.colspan]="ownerLabel() ? 6 : 5">
                <details>
                  <summary>Full description of {{ s.name }}, every level</summary>
                  <app-skill-description [skill]="s" />
                </details>
                <details #fx (toggle)="toggleEffects(s.id, fx.open)">
                  <summary>Effects of {{ s.name }}: target, range and buffs</summary>
                  @if (openEffects().has(s.id)) {
                    <app-skill-effects [skillId]="s.id" [names]="catalog().attrNames" />
                  }
                </details>
                <details>
                  <summary>How the calculator computes {{ s.name }}</summary>
                  <dl class="skill-facts">
                    <dt>Element</dt>
                    <dd>{{ elementLabel(s) }}. {{ elementNote(s) }}</dd>
                    @if (s.weaponTypes?.length) {
                      <dt>Needs weapon</dt>
                      <dd>{{ weapons(s) }}</dd>
                    }
                    <dt>Damage script</dt>
                    <dd>
                      <code>{{ info.script || 'none' }}</code>: {{ STATUS[calc] }}.
                      @if (info.status === 'approximated') {
                        No port of this script yet; computed with the generic <code>{{ info.formula!.script }}</code>.
                      }
                    </dd>
                    @if (info.doc; as doc) {
                      <dt>What it computes</dt>
                      <dd>{{ doc.summary }}</dd>
                      @if (doc.skipped) {
                        <dt>Not computed</dt>
                        <dd>{{ doc.skipped }}</dd>
                      }
                      <dt>Source</dt>
                      <dd>damage_calculator.lua line {{ doc.line }}</dd>
                    }
                  </dl>
                </details>
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class SkillTable {
  readonly skills = input.required<readonly SkillEntry[]>();
  readonly catalog = input.required<Catalog>();
  readonly ownerLabel = input<string | null>(null);
  readonly owners = input<((s: SkillEntry) => string) | null>(null);
  protected readonly STATUS = CALC_STATUS;
  /** Skills whose effect panel is open; the 690 KB effect file loads only when one opens. */
  protected readonly openEffects = signal(new Set<number>());

  protected toggleEffects(id: number, open: boolean): void {
    const next = new Set(this.openEffects());
    if (open) next.add(id); else next.delete(id);
    this.openEffects.set(next);
  }

  protected damageType(s: SkillEntry): string {
    return DAMAGE_TYPES[s.damageType] ?? 'None';
  }

  protected script(s: SkillEntry): ScriptInfo {
    return scriptOf(s);
  }

  protected elementLabel(s: SkillEntry): string {
    return elementSourceLabel(skillElementSource(s), (id) =>
      (this.catalog().enums.elements.find((e) => e.id === id)?.name ?? `#${id}`).replace(' Lv.1', ''));
  }

  protected elementNote(s: SkillEntry): string {
    const src = skillElementSource(s);
    switch (src.kind) {
      case 'fixed': return 'The weapon and arrow element do not change it.';
      case 'forced-neutral': return 'Always neutral, even with an elemental weapon, arrow or endow.';
      case 'spell-neutral': return 'A spell with no element of its own; the weapon element does not apply (inferred).';
      case 'weapon': return src.arrows > 0
        ? 'Takes the element of the loaded arrow; without an elemental arrow, the weapon element (inferred from the arrow use flag).'
        : 'Takes the weapon element (weapon, card or endow) (inferred: the skill has no element of its own).';
    }
  }

  protected weapons(s: SkillEntry): string {
    return (s.weaponTypes ?? []).map((w) => WEAPON_TYPES[w] ?? `#${w}`).join(', ');
  }

  protected status(s: SkillEntry, info: ScriptInfo) {
    return calcStatus(info.status, s.desc ?? '');
  }

  protected damage(level: SkillLevel, s: SkillEntry, status: ReturnType<typeof calcStatus>): string {
    return damageText(level, s.damageType, status);
  }

  protected use(level: SkillLevel): string {
    return useText(level);
  }
}
