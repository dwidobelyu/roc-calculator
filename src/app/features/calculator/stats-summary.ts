import { Component, computed, input } from '@angular/core';
import { AttrSheet } from '../../core/engine/attr-sheet';
import { Combatant } from '../../core/models/combat.models';
import { ADVANCED_STATS, BASE_STATS, BASIC_STATS, SPECIAL_STATS, StatRow } from '../../core/models/stat-panel';

/** RoleInfoMgr.GetAttrNum: 0 stays 0, FloorNum > 0 gives 2 decimals, otherwise round up. */
const num = (v: number, decimals: boolean): string => (v === 0 ? '0' : decimals ? v.toFixed(2) : String(Math.ceil(v)));

/** RoleInfoHandler.RefreshSecondLevelUI: value = own attr + children, formatted per row kind. */
export function statValue(a: AttrSheet, [id, , format, children = []]: StatRow): string {
  const v = children.reduce((sum, c) => sum + a.get(c), a.get(id));
  switch (format) {
    case 'pct': return num(v / 100, false) + '%';
    case 'pct2': return num(v / 100, true) + '%';
    case 'sec': return num(v / 10000, false);
    case 'sec2': return num(v / 10000, true);
    case 'mspd': {
      // the game divides by the job's move speed; the engine's 100% base is attr 73, or 10000 when unset
      const jobSpeed = (a.get(73) || 10000) / 100;
      return String(Math.floor(Math.floor((v / jobSpeed) * 100) / 100 + 0.5)) + '%';
    }
    default: return String(v);
  }
}

/** Final stats laid out like the in-game character panel (Base, Basic, Advanced, and non-zero Special stats). */
@Component({
  selector: 'app-stats-summary',
  template: `
    <h4 class="sub-head">Base Stats</h4>
    <dl class="stats">
      @for (r of base(); track r.label) {
        <div><dt>{{ r.label }}</dt><dd class="num">{{ r.points }} <span class="muted">+{{ r.bonus }}</span></dd></div>
      }
    </dl>
    @for (g of groups(); track g.title) {
      @if (g.rows.length) {
        <h4 class="sub-head">{{ g.title }}</h4>
        <dl class="stats" [class.stats-wide]="g.wide">
          @for (r of g.rows; track r.id) {
            <div><dt>{{ r.label }}</dt><dd class="num">{{ r.value }}</dd></div>
          }
        </dl>
      }
    }
  `,
})
export class StatsSummary {
  readonly combatant = input.required<Combatant>();

  protected readonly base = computed(() => {
    const a = this.combatant().attrs;
    return BASE_STATS.map(([id, label, , children]) => ({ label, points: a.get(id), bonus: a.get(children?.[0] ?? 0) }));
  });

  protected readonly groups = computed(() => {
    const a = this.combatant().attrs;
    const rows = (list: readonly StatRow[]) => list.map((r) => ({ id: r[0], label: r[1], value: statValue(a, r) }));
    return [
      { title: 'Basic Stats', wide: false, rows: rows(BASIC_STATS) },
      { title: 'Advanced Stats', wide: false, rows: rows(ADVANCED_STATS) },
      { title: 'Special Stats', wide: true, rows: rows(SPECIAL_STATS.filter(([id]) => a.get(id) !== 0)) },
    ];
  });
}
