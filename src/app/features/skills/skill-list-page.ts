import { Component, computed, inject, input, signal } from '@angular/core';
import { WEAPON_TYPES } from '../../core/engine/combat-tables';
import { ScriptInfo, describeScript } from '../../core/engine/damage/script-docs';
import { ElementSource, elementSource, elementSourceLabel } from '../../core/engine/skill-element';
import {
  EMPTY_MONSTER_FILTER, ANY_EVENT, MonsterFilterState, eventNames, formGroup, isFilterActive, matchesEvent, matchesMonster,
} from '../../core/engine/monster-filter';
import { SkillEntry, SkillLevel } from '../../core/models/master-data.models';
import { CALC_STATUS, calcStatus, damageText, useText } from '../../core/engine/skill-summary';
import { Catalog, CatalogService } from '../../core/services/catalog.service';
import { LoadState } from '../../shared/components/load-state';
import { MonsterFilter } from '../../shared/components/monster-filter';
import { SkillDescription } from '../../shared/components/skill-description';
import { SkillEffects } from '../../shared/components/skill-effects';
import { Pager } from '../../shared/components/pager';
import { AttrList } from '../../shared/components/attr-list';
import { plainText } from '../../shared/components/skill-description';
import { GearBuff, GearBuffData, GearItem, GearKind, gearTriggeredBuffs } from '../../core/engine/gear-buffs';
import { MasterDataService } from '../../core/services/master-data.service';

export type SkillOwner = 'player' | 'monster';
type Origin = 'job' | 'card' | 'inscription' | 'event';
const PAGE = 50;
type SourceFilter = 'any' | 'weapon' | 'arrow' | 'fixed' | 'forced-neutral';
const SOURCE_FILTERS: { value: SourceFilter; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'weapon', label: 'Follows weapon element' },
  { value: 'arrow', label: 'Follows arrow element' },
  { value: 'fixed', label: 'Own fixed element' },
  { value: 'forced-neutral', label: 'Forced neutral' },
];
/** Skill types that list item effects adding a buff, and the item kind they list. */
const TRIGGER_KIND: Partial<Record<Origin, GearKind>> = { card: 'card', inscription: 'inscription' };
const GEAR_KIND: Record<GearKind, string> = { card: 'Card', equipment: 'Equipment', inscription: 'Inscription gem' };
const DAMAGE_TYPES: Record<number, string> = { 0: 'Normal attack', 1: 'Physical', 2: 'Magic', 3: 'Special' };

/**
 * Skill browser for one owner type (route data `owner`): player skills filter by job, monster skills by the
 * monsters that use them (name or id, rank, race, element, size, level).
 */
@Component({
  selector: 'app-skill-list-page',
  imports: [AttrList, LoadState, MonsterFilter, Pager, SkillDescription, SkillEffects],
  template: `
    <h2>{{ owner() === 'player' ? 'Player skills' : 'Monster skills' }}</h2>
    <p class="muted">
      Damage, cast time, cooldown and SP are the skill's own values at its highest level, before your stats, gear and
      buffs. Open a skill for every level, its effects and how the calculator computes it.
    </p>
    @if (catalogService.current(); as cat) {
      <form class="filters" role="search" (submit)="$event.preventDefault()">
        <label class="field grow">
          <span class="field-label">Skill name or id</span>
          <input type="search" [value]="query()" (input)="reset(query, $any($event.target).value)" />
        </label>
        @if (owner() === 'player') {
          <label class="field">
            <span class="field-label">Skill type</span>
            <select [value]="origin()" (change)="pickOrigin($any($event.target).value)">
              <option value="job">Job skills</option>
              <option value="card">Card skills</option>
              <option value="inscription">Inscription gems</option>
              <option value="event">Event skills (used while transformed)</option>
            </select>
          </label>
        }
        @if (owner() === 'player' && origin() === 'event') {
          <label class="field">
            <span class="field-label">Event</span>
            <select [value]="event()" (change)="pickEvent($any($event.target).value)">
              <option value="">Any event</option>
              @for (e of events(); track e) {
                <option [value]="e">{{ e }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span class="field-label">Transformed into</span>
            <select [value]="form()" (change)="reset(form, $any($event.target).value)">
              <option value="">Any form</option>
              @for (f of formOptions(); track f) {
                <option [value]="f">{{ f }}</option>
              }
            </select>
          </label>
        }
        @if (owner() === 'monster') {
          <label class="field">
            <span class="field-label">Skill type</span>
            <select [value]="monsterOrigin()" (change)="pickMonsterOrigin($any($event.target).value)">
              <option value="regular">Regular monster skills</option>
              <option value="event">Event monster skills</option>
            </select>
          </label>
          @if (monsterOrigin() === 'event') {
            <label class="field">
              <span class="field-label">Event</span>
              <select [value]="event()" (change)="pickEvent($any($event.target).value)">
                <option value="">Any event</option>
                @for (e of events(); track e) {
                  <option [value]="e">{{ e }}</option>
                }
              </select>
            </label>
            <label class="field">
              <span class="field-label">Monster</span>
              <select [value]="form()" (change)="reset(form, $any($event.target).value)">
                <option value="">Any</option>
                @for (f of formOptions(); track f) {
                  <option [value]="f">{{ f }}</option>
                }
              </select>
            </label>
          }
        }
        @if (owner() === 'player' && origin() === 'job') {
          <label class="field">
            <span class="field-label">Job</span>
            <select [value]="jobId()" (change)="reset(jobId, +$any($event.target).value)">
              <option value="0">Any job</option>
              @for (j of cat.jobs; track j.id) {
                <option [value]="j.id">{{ j.name }}</option>
              }
            </select>
          </label>
        }
        @if (!triggerOnly()) {
        <label class="field">
          <span class="field-label">Element source</span>
          <select [value]="sourceFilter()" (change)="reset(sourceFilter, $any($event.target).value)">
            @for (o of SOURCE_FILTERS; track o.value) {
              <option [value]="o.value">{{ o.label }}</option>
            }
          </select>
        </label>
        }
      </form>
      @if (owner() === 'monster') {
        <app-monster-filter [enums]="cat.enums" [filter]="monsterFilter()" (filterChange)="reset(monsterFilter, $event)"
          legend="Show skills used by these monsters" />
      }
      @if (!triggerOnly()) {
      <p #listTop class="small muted" role="status">{{ filtered().length }} skills match.</p>
      <app-pager [total]="filtered().length" [pageSize]="PAGE" [scrollTo]="listTop" [(page)]="page" label="Pages of skills, top" />
      @if (filtered().length) {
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
              @for (s of visible(); track s.id) {
                @let top = s.levels.at(-1)!;
                <tr>
                  @let info = script(s);
                  @let calc = status(s, info);
                  <td><strong>{{ s.name }}</strong><br /><span class="muted small">#{{ s.id }}{{ s.passive ? ', passive' : '' }}</span></td>
                  <td data-label="Damage at max level"><span class="muted small">Lv.{{ top.level }}</span><br />{{ damage(top, s, calc) }}</td>
                  <td data-label="Type and element">{{ damageType(s) }}<br /><span class="muted small">{{ elementLabel(cat, s) }}</span></td>
                  <td data-label="Cast, cooldown and SP">{{ use(top) }}</td>
                  <td data-label="In the calculator">{{ STATUS[calc] }}</td>
                  <td class="small" [attr.data-label]="ownerLabel()">{{ owners(cat, s) }}</td>
                </tr>
                <tr class="desc-row">
                  <td colspan="6">
                    <details>
                      <summary>Full description of {{ s.name }}, every level</summary>
                      <app-skill-description [skill]="s" />
                    </details>
                    <details #fx (toggle)="toggleEffects(s.id, fx.open)">
                      <summary>Effects of {{ s.name }}: target, range and buffs</summary>
                      @if (openEffects().has(s.id)) {
                        <app-skill-effects [skillId]="s.id" [names]="cat.attrNames" />
                      }
                    </details>
                    <details>
                      <summary>How the calculator computes {{ s.name }}</summary>
                      <dl class="skill-facts">
                        <dt>Element</dt>
                        <dd>{{ elementLabel(cat, s) }}. {{ elementNote(s) }}</dd>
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
        <app-pager [total]="filtered().length" [pageSize]="PAGE" [scrollTo]="listTop" [(page)]="page" label="Pages of skills, bottom" />
      } @else {
        <p class="empty">No skill matches these filters.</p>
      }
      }
      @if (triggerKind()) {
        @if (origin() === 'card') {
          <h3>Card effects that add a buff</h3>
        }
        @if (gearRows(); as rows) {
          <p #gearTop class="small muted" role="status">{{ rows.length }} {{ rows.length === 1 ? 'effect matches' : 'effects match' }}.</p>
          <app-pager [total]="rows.length" [pageSize]="PAGE" [scrollTo]="gearTop" [(page)]="triggerPage" label="Pages of gear effects, top" />
          @if (rows.length) {
            <div class="table-wrap stack">
              <table class="skills">
                <thead>
                  <tr><th scope="col">Item</th><th scope="col">Trigger</th><th scope="col">Buffs it gives</th></tr>
                </thead>
                <tbody>
                  @for (r of rows.slice(triggerPage() * PAGE, (triggerPage() + 1) * PAGE); track $index) {
                    <tr>
                      <td><strong>{{ r.itemName }}</strong><br /><span class="muted small">{{ GEAR_KIND[r.kind] }} #{{ r.itemId }}</span></td>
                      <td data-label="Trigger">
                        @if (r.desc) {
                          {{ plain(r.desc) }}
                        } @else {
                          <span class="muted">No description in the client data. Script line:</span> <code>{{ r.param }}</code>
                        }
                      </td>
                      <td data-label="Buffs it gives">
                        @for (row of r.buffs; track row.id) {
                          <div class="effect" [style.margin-left.rem]="row.depth">
                            <p><strong>{{ row.depth ? 'Adds: ' : '' }}{{ row.buff.name || 'Unnamed buff' }}</strong> <span class="small">#{{ row.id }}, {{ buffFacts(row.buff) }}</span></p>
                            @if (row.buff.desc) {
                              <p class="small">{{ plain(row.buff.desc) }}</p>
                            }
                            @if (row.buff.attrs.length) {
                              <app-attr-list [attrs]="row.buff.attrs" [names]="cat.attrNames" />
                            }
                          </div>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <app-pager [total]="rows.length" [pageSize]="PAGE" [scrollTo]="gearTop" [(page)]="triggerPage" label="Pages of gear effects, bottom" />
          } @else {
            <p class="empty">No effect matches this name.</p>
          }
        } @else if (gearError()) {
          <p class="small">Could not load the buff data. Reload the page to try again.</p>
        } @else {
          <p class="small muted">Loading buff data...</p>
        }
      }
    } @else {
      <app-load-state />
    }
  `,
})
export class SkillListPage {
  /** Bound from route data. */
  readonly owner = input<SkillOwner>('player');
  protected readonly catalogService = inject(CatalogService);
  protected readonly query = signal('');
  /** Player skills: learned by a job, usable while a card that grants it is worn, Inscription gem effects, or event skills. */
  protected readonly origin = signal<Origin>('job');
  /** Monster skills: of regular monsters, or of event monsters (then filtered like player event skills). */
  protected readonly monsterOrigin = signal<'regular' | 'event'>('regular');
  /** Event of the event skills or monsters; '' = any event. */
  protected readonly event = signal('');
  /** The monsters' event value for matchesEvent: '' = regular monsters. */
  private readonly monsterEvent = computed(() => (this.monsterOrigin() === 'regular' ? '' : this.event() || ANY_EVENT));
  protected readonly events = computed(() => eventNames(this.catalogService.current()?.monsters ?? []));
  /** Events only: one form or unit by name ('' = any); copies such as "AFV (Seat 1)".."AFV (Seat 5)" count as one. */
  protected readonly form = signal('');
  protected readonly formOptions = computed(() => {
    const cat = this.catalogService.current();
    if (!cat) return [];
    const names = this.owner() === 'player'
      ? cat.skills.flatMap((s) => (s.transfigureBy ?? []).filter((t) => this.inEvent(t.event)).map((t) => formGroup(t.form)))
      : cat.monsters.filter((m) => m.event && matchesEvent(m, this.monsterEvent())).map((m) => formGroup(m.name));
    return [...new Set(names)].sort((a, b) => a.localeCompare(b));
  });

  /** Another event has other units and forms, so the chosen one is cleared. */
  protected pickEvent(event: string): void {
    this.form.set('');
    this.reset(this.event, event);
  }

  protected pickMonsterOrigin(value: 'regular' | 'event'): void {
    this.form.set('');
    this.event.set('');
    this.reset(this.monsterOrigin, value);
  }

  /** Player event skills: '' means any event. */
  private inEvent(event: string): boolean {
    return !this.event() || event === this.event();
  }
  /** Effects that add a buff (a proc, a dice roll, ...) and those buffs, of the chosen item kind; gear-buffs.json loads
   * on first use. Card skills show them under the card skills; equipment and inscription views show only them. */
  protected readonly triggerKind = computed<GearKind | null>(() =>
    this.owner() !== 'player' ? null : TRIGGER_KIND[this.origin()] ?? null);
  protected readonly triggerOnly = computed(() => !!this.triggerKind() && this.origin() !== 'card');
  protected readonly triggerPage = signal(0);
  private readonly data = inject(MasterDataService);
  private readonly buffs = signal<GearBuffData | null>(null);
  protected readonly gearError = signal(false);
  protected readonly GEAR_KIND = GEAR_KIND;
  protected readonly plain = plainText;
  private readonly gearAll = computed(() => {
    const cat = this.catalogService.current();
    const buffs = this.buffs();
    if (!cat || !buffs) return null;
    const items: GearItem[] = [
      ...cat.inscriptionGems.map((g) => ({ kind: 'inscription' as const, id: g.id, name: g.name, effects: g.effects })),
      ...cat.cards.map((c) => ({ kind: 'card' as const, id: c.id, name: c.name, effects: c.effects ?? [] })),
    ];
    return gearTriggeredBuffs(items, cat.equipBuffById, buffs);
  });
  protected readonly gearRows = computed(() => {
    const kind = this.triggerKind();
    const all = this.gearAll()?.filter((r) => r.kind === kind);
    const q = this.query().trim().toLowerCase();
    return all && (q ? all.filter((r) => r.itemName.toLowerCase().includes(q) || String(r.itemId) === q ||
      r.buffs.some((b) => b.buff.name.toLowerCase().includes(q))) : all);
  });

  protected pickOrigin(value: Origin): void {
    this.form.set('');
    this.reset(this.origin, value);
    if (TRIGGER_KIND[value] && !this.buffs()) {
      this.gearError.set(false);
      this.data.load<GearBuffData>('gear-buffs.json').then((b) => this.buffs.set(b), () => this.gearError.set(true));
    }
  }

  protected buffFacts(b: GearBuff): string {
    return [b.debuff ? 'debuff' : 'buff', b.duration ? `lasts ${b.duration} s` : '', (b.maxLayer ?? 1) > 1 ? `up to ${b.maxLayer} stacks` : '']
      .filter(Boolean).join(', ');
  }
  protected readonly ownerLabel = computed(() =>
    this.owner() === 'monster' ? 'Monsters' : this.origin() === 'job' ? 'Jobs' : this.origin() === 'card' ? 'Granted by card'
      : 'Transformed into');
  /** Skills whose effect panel is open; the 690 KB effect file loads only when one opens. */
  protected readonly openEffects = signal(new Set<number>());

  protected toggleEffects(id: number, open: boolean): void {
    const next = new Set(this.openEffects());
    if (open) next.add(id); else next.delete(id);
    this.openEffects.set(next);
  }
  protected readonly jobId = signal(0);
  protected readonly monsterFilter = signal<MonsterFilterState>(EMPTY_MONSTER_FILTER);
  protected readonly sourceFilter = signal<SourceFilter>('any');
  /** Current page, 0-based; every filter change goes back to page 1. */
  protected readonly page = signal(0);
  protected readonly SOURCE_FILTERS = SOURCE_FILTERS;
  protected readonly STATUS = CALC_STATUS;
  protected readonly PAGE = PAGE;

  protected readonly filtered = computed(() => {
    const cat = this.catalogService.current();
    if (!cat) return [];
    const q = this.query().trim().toLowerCase();
    const src = this.sourceFilter();
    const byText = (s: SkillEntry) => (!q || s.name.toLowerCase().includes(q) || String(s.id) === q) && this.matchesSource(s, src);
    if (this.owner() === 'player') {
      const origin = this.origin();
      if (origin === 'job') return cat.skills.filter((s) => s.jobIds.length > 0 && byText(s) && (!this.jobId() || s.jobIds.includes(this.jobId())));
      if (origin === 'event') {
        const form = this.form();
        return cat.skills.filter((s) =>
          (s.transfigureBy ?? []).some((t) => this.inEvent(t.event) && (!form || formGroup(t.form) === form)) && byText(s));
      }
      // granted by a card (grantedBy holds item ids; only cards grant skills in the data)
      return cat.skills.filter((s) => (s.grantedBy ?? []).some((g) => cat.cardById.has(g.itemId)) && byText(s));
    }
    const f = this.monsterFilter();
    const active = isFilterActive(f);
    const event = this.monsterEvent();
    const form = event === '' ? '' : this.form();
    const matching = new Set(cat.monsters.filter((m) =>
      matchesEvent(m, event) && (!form || formGroup(m.name) === form) && (!active || matchesMonster(m, f))).map((m) => m.id));
    return cat.skills.filter((s) => byText(s) && s.monsterIds.some((id) => matching.has(id)));
  });
  protected readonly visible = computed(() => this.filtered().slice(this.page() * PAGE, (this.page() + 1) * PAGE));

  /** Set a filter and go back to the first page of results. */
  protected reset<T>(target: { set(v: T): void }, value: T): void {
    target.set(value);
    this.page.set(0);
    this.triggerPage.set(0);
  }

  protected damageType(s: SkillEntry): string {
    return DAMAGE_TYPES[s.damageType] ?? 'None';
  }

  protected script(s: SkillEntry): ScriptInfo {
    return describeScript(s.levels.at(-1)!.script, s.damageType);
  }

  private source(s: SkillEntry): ElementSource {
    const kind = this.script(s).formula?.damageKind ?? (s.damageType === 2 ? 'magic' : 'physical');
    return elementSource(s, kind);
  }

  private matchesSource(s: SkillEntry, f: SourceFilter): boolean {
    if (f === 'any') return true;
    const src = this.source(s);
    if (f === 'arrow') return src.kind === 'weapon' && src.arrows > 0;
    return src.kind === f;
  }

  protected elementLabel(cat: Catalog, s: SkillEntry): string {
    return elementSourceLabel(this.source(s), (id) =>
      (cat.enums.elements.find((e) => e.id === id)?.name ?? `#${id}`).replace(' Lv.1', ''));
  }

  protected elementNote(s: SkillEntry): string {
    const src = this.source(s);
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

  protected owners(cat: Catalog, s: SkillEntry): string {
    if (this.owner() === 'player') {
      if (this.origin() === 'job') return s.jobIds.map((id) => cat.jobs.find((j) => j.id === id)?.name ?? `#${id}`).join(', ');
      if (this.origin() === 'event') {
        const forms = [...new Set((s.transfigureBy ?? []).filter((t) => this.inEvent(t.event)).map((t) => t.form))];
        return forms.length > 4 ? `${forms.slice(0, 4).join(', ')} and ${forms.length - 4} more` : forms.join(', ');
      }
      // the granting items with the level they give, e.g. "Card: Smokie (Lv.1)"; card versions (Time-Space, +) too
      return [...new Set((s.grantedBy ?? []).filter((g) => cat.cardById.has(g.itemId)).map((g) => `${g.name} (Lv.${g.level})`))].join(', ');
    }
    // only the monsters of the chosen event, so a skill shared by an AFV seat and a field monster lists the right owner
    const event = this.monsterEvent();
    const names = [...new Set(s.monsterIds.flatMap((id) => {
      const m = cat.monsterById.get(id);
      return !m ? [`#${id}`] : matchesEvent(m, event) ? [`${m.name} #${m.id}`] : [];
    }))];
    return names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', ');
  }
}
