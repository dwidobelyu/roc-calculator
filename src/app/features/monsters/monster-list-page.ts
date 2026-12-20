import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MONSTER_RANKS } from '../../core/engine/combat-tables';
import { monsterCombatant } from '../../core/engine/combatant-factory';
import {
  EMPTY_MONSTER_FILTER, ALL_MONSTERS, ANY_EVENT, MonsterFilterState, eventNames, matchesEvent, matchesMonster,
} from '../../core/engine/monster-filter';
import { MonsterEntry, SkillEntry } from '../../core/models/master-data.models';
import { Catalog, CatalogService } from '../../core/services/catalog.service';
import { LoadState } from '../../shared/components/load-state';
import { MonsterFilter } from '../../shared/components/monster-filter';
import { Pager } from '../../shared/components/pager';
import { SectionPanel } from '../../shared/components/section-panel';
import { SkillTable } from '../skills/skill-table';
import { StatsSummary } from '../calculator/stats-summary';

const PAGE = 50;
/** EntityTable ids of the guild-siege Emperium (born buff 50995 "Solid Crystal"). */
const EMPERIUM = new Set([40501, 40502, 40503]);
/** Vigrid Avenge bosses: Fallen Valkyrie, Undead Spirit, Fenrir, Nidhogg (create_monster_attr CreatMonsterXiuluocheng). */
const VIGRID_BOSSES = new Set([90501, 90502, 90503, 90504]);

/**
 * Monster browser: filter by name, rank, race, element, size and level; open a monster for the final stats the
 * calculator uses and its skills, or send it to the calculator as the target.
 */
@Component({
  selector: 'app-monster-list-page',
  imports: [LoadState, MonsterFilter, Pager, RouterLink, SectionPanel, SkillTable, StatsSummary],
  styles: `
    .monster-dialog {
      width: min(64rem, calc(100vw - 2rem));
      max-height: calc(100vh - 2rem);
      padding: var(--gap);
      color: var(--ink);
      background: var(--surface);
      border: var(--hair) solid var(--line);
      border-radius: var(--radius);
    }
    .monster-dialog::backdrop { background: rgb(0 0 0 / 0.45); }
    /* sticks to the top of the scrolling dialog so Close stays in reach; the negative offsets cover the dialog padding */
    .dialog-head {
      position: sticky;
      top: calc(-1 * var(--gap));
      z-index: 1;
      display: flex;
      gap: var(--gap);
      align-items: center;
      justify-content: space-between;
      margin: calc(-1 * var(--gap)) calc(-1 * var(--gap)) var(--gap);
      padding: 0.75rem var(--gap);
      background: var(--surface);
      border-bottom: var(--hair) solid var(--line);
    }
    .dialog-head h3 { margin: 0; }
  `,
  template: `
    <h2>Monsters</h2>
    <p class="muted">
      Every monster in the game data with its level, rank, race, element and size, plus event monsters: the
      units of Guild League, Guild Siege and Ranked 5v5 modes and the forms a player turns into there. Open a monster for its final stats (the same numbers the calculator uses) and its
      skills, or use it as the target in the calculator.
    </p>
    @if (catalogService.current(); as cat) {
      <app-monster-filter [enums]="cat.enums" [filter]="filter()" (filterChange)="setFilter($event)" legend="Find a monster" />
      <label class="field">
        <span class="field-label">Monster type</span>
        <select [value]="type()" (change)="setType($any($event.target).value)">
          <option value="all">All monsters</option>
          <option value="regular">Regular monsters</option>
          <option value="event">Event monsters</option>
        </select>
      </label>
      @if (type() === 'event') {
        <label class="field">
          <span class="field-label">Event</span>
          <select [value]="event()" (change)="setEvent($any($event.target).value)">
            <option value="">Any event</option>
            @for (e of events(); track e) {
              <option [value]="e">{{ e }}</option>
            }
          </select>
        </label>
      }
      <label class="check">
        <input type="checkbox" [checked]="handbookOnly()" (change)="setHandbookOnly($any($event.target).checked)" />
        Only monsters listed in the in-game handbook
      </label>
      <p #listTop class="small muted" role="status">{{ filtered().length }} monsters match.</p>
      <app-pager [total]="filtered().length" [pageSize]="PAGE" [scrollTo]="listTop" [(page)]="page" label="Pages of monsters, top" />
      @if (filtered().length) {
        <div class="table-wrap stack">
          <table class="skills">
            <thead>
              <tr>
                <th scope="col">Monster</th><th scope="col">Level</th><th scope="col">Rank</th>
                <th scope="col">Race / element / size</th><th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              @for (m of visible(); track m.id) {
                <tr>
                  <td><strong>{{ m.name }}</strong><br /><span class="muted small">#{{ m.id }}</span></td>
                  <td class="num" data-label="Level">{{ m.level }}</td>
                  <td data-label="Rank">{{ rank(m) }}</td>
                  <td data-label="Race / element / size">{{ traits(cat, m) }}</td>
                  <td>
                    <button type="button" class="button ghost" (click)="show(m, dlg)" [attr.aria-label]="'Details of ' + m.name">Details</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-pager [total]="filtered().length" [pageSize]="PAGE" [scrollTo]="listTop" [(page)]="page" label="Pages of monsters, bottom" />
      } @else {
        <p class="empty">No monster matches these filters.</p>
      }
      <dialog #dlg class="monster-dialog" aria-labelledby="monster-dialog-title" (close)="selected.set(null)">
        @if (selected(); as m) {
          <div class="dialog-head">
            <h3 id="monster-dialog-title">{{ m.name }} <span class="muted small">#{{ m.id }}</span></h3>
            <button type="button" class="button ghost" (click)="dlg.close()">Close</button>
          </div>
          <dl class="facts">
            @for (f of facts(cat, m); track f[0]) {
              <div><dt>{{ f[0] }}</dt><dd>{{ f[1] }}</dd></div>
            }
          </dl>
          @if (note(m); as n) {
            <p class="small">{{ n }}</p>
          }
          <app-section-panel title="Monster stats" [open]="true">
            <app-stats-summary [combatant]="unit(cat, m)" />
          </app-section-panel>
          <h4 class="sub-head">Skills</h4>
          @if (m.skills.length) {
            <app-skill-table [skills]="selectedSkills().found" [catalog]="cat" />
            @if (selectedSkills().missing.length) {
              <p class="small muted">Not in the skill data: {{ selectedSkills().missing.join(', ') }}.</p>
            }
          } @else {
            <p class="small muted">No skill in the data; it uses normal attacks.</p>
          }
          <p><a class="button" routerLink="/" [queryParams]="{ monster: m.id }">Use as target in Calculator</a></p>
        }
      </dialog>
    } @else {
      <app-load-state />
    }
  `,
})
export class MonsterListPage {
  protected readonly catalogService = inject(CatalogService);
  protected readonly filter = signal<MonsterFilterState>(EMPTY_MONSTER_FILTER);
  protected readonly handbookOnly = signal(false);
  /** 'all' is the default, so a name search finds event monsters too. */
  protected readonly type = signal<'all' | 'regular' | 'event'>('all');
  /** Event monsters only: one event, '' = any event. */
  protected readonly event = signal('');
  /** The matchesEvent value for the chosen type and event. */
  private readonly eventFilter = computed(() =>
    this.type() === 'all' ? ALL_MONSTERS : this.type() === 'regular' ? '' : this.event() || ANY_EVENT);
  protected readonly events = computed(() => eventNames(this.catalogService.current()?.monsters ?? []));
  /** Current page, 0-based; every filter change goes back to page 1. */
  protected readonly page = signal(0);
  /** Monster shown in the details dialog; its stats are computed only then. */
  protected readonly selected = signal<MonsterEntry | null>(null);
  /** The selected monster's skills for the skill table (every monster skill has one level), and ids not in the data. */
  protected readonly selectedSkills = computed(() => {
    const cat = this.catalogService.current();
    const found: SkillEntry[] = [];
    const missing: string[] = [];
    for (const s of this.selected()?.skills ?? []) {
      const sk = cat?.skillById.get(s.id);
      if (sk) found.push(sk); else missing.push(`#${s.id} Lv.${s.level}`);
    }
    return { found, missing };
  });
  protected readonly PAGE = PAGE;

  protected readonly filtered = computed(() => {
    const all = this.catalogService.current()?.monsters ?? [];
    const f = this.filter();
    return all.filter((m) => matchesEvent(m, this.eventFilter()) && (!this.handbookOnly() || m.inHandbook) && matchesMonster(m, f));
  });

  protected setType(t: 'all' | 'regular' | 'event'): void {
    this.event.set('');
    this.type.set(t);
    this.page.set(0);
  }

  protected setEvent(e: string): void {
    this.event.set(e);
    this.page.set(0);
  }

  /** Game rules the stats below do not show; the calculator does not apply them. */
  protected note(m: MonsterEntry): string | null {
    if (EMPERIUM.has(m.id)) {
      return 'Emperium only takes damage from normal attacks and a few listed skills, at most 1,000 per hit ' +
        '(GVGOnlyCommonHitDam). The calculator does not apply this rule.';
    }
    if (m.transfigure === 'unit' && VIGRID_BOSSES.has(m.id)) {
      return 'Boss of Guild League Vigrid Avenge. The game scales its stats to the server level in that mode, so the ' +
        'numbers here are its table values, not what players meet.';
    }
    if (m.transfigure === 'unit') {
      return 'AI unit of Guild League AFV Riot. In that mode AFV skills hit AFVs and Crystals for a fixed amount and other damage ' +
        'is capped per second; the calculator does not apply these rules.';
    }
    if (m.transfigure === 'player') {
      return 'A player turns into this form and uses its skills. These are the form\'s own stats from the game ' +
        'table; whether they replace the player\'s stats is not known (decided in native code).';
    }
    return null;
  }
  protected readonly visible = computed(() => this.filtered().slice(this.page() * PAGE, (this.page() + 1) * PAGE));

  protected setFilter(f: MonsterFilterState): void {
    this.filter.set(f);
    this.page.set(0);
  }

  protected setHandbookOnly(on: boolean): void {
    this.handbookOnly.set(on);
    this.page.set(0);
  }

  protected show(m: MonsterEntry, dialog: HTMLDialogElement): void {
    this.selected.set(m);
    dialog.showModal();
  }

  protected rank(m: MonsterEntry): string {
    return MONSTER_RANKS[m.rank] ?? `Rank ${m.rank}`;
  }

  protected traits(cat: Catalog, m: MonsterEntry): string {
    const [race, element, size] = this.names(cat, m);
    return `${race} / ${element} / ${size}`;
  }

  /** Label and value pairs in the calculator's monster facts order (monster-target.ts), plus the event. */
  protected facts(cat: Catalog, m: MonsterEntry): [string, string][] {
    const [race, element, size] = this.names(cat, m);
    const list: [string, string][] = [['Level', String(m.level)], ['Rank', this.rank(m)], ['Race', race], ['Element', element], ['Size', size]];
    return m.event ? [...list, ['Event', m.event]] : list;
  }

  private names(cat: Catalog, m: MonsterEntry): [string, string, string] {
    const name = (list: { id: number; name: string }[], id: number) => list.find((x) => x.id === id)?.name ?? `#${id}`;
    return [name(cat.enums.races, m.race), name(cat.enums.elements, m.element).replace(' Lv.1', ''), name(cat.enums.sizes, m.size)];
  }

  protected unit(cat: Catalog, m: MonsterEntry) {
    return monsterCombatant(m, cat);
  }
}
