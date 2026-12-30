import { DecimalPipe, PercentPipe } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { checkHit } from '../../core/engine/damage/hit-check';
import { Combatant, DamageResult } from '../../core/models/combat.models';
import { ADVANCED_STATS, BASIC_STATS, SPECIAL_STATS } from '../../core/models/stat-panel';
import { NumberField } from '../../shared/components/number-field';
import { statValue } from './stats-summary';

const ROWS = [...BASIC_STATS, ...ADVANCED_STATS, ...SPECIAL_STATS];

/** Helps a player reproduce the result in the game: what must match first, then whether a seen number fits. */
@Component({
  selector: 'app-game-check-panel',
  imports: [DecimalPipe, NumberField, PercentPipe],
  template: `
    @let r = result();
    <details class="panel">
      <summary><span class="panel-title">Check it in the game</span></summary>
      <p class="small">The damage only matches when the fight in the game is the same as the one set here.</p>
      <ol class="check-list">
        @for (side of sides(); track side.role) {
          <li>
            <strong>Compare {{ side.name }} with Character &gt; Details.</strong>
            These lines decide this damage and should show the same values:
            <dl class="stats stats-single">
              @for (row of side.rows; track row.id) {
                <div><dt>{{ row.label }}</dt><dd class="num">{{ row.value }}</dd></div>
              }
            </dl>
            <span class="small muted">A bonus that is not listed counts as 0 here. If the game shows it, add its source to the build.</span>
          </li>
        }
        <li><strong>Use {{ skill() }} on {{ targetName() }}.</strong> The skill level must be the same too.</li>
        <li><strong>Use the same buffs, food and pets as in the build.</strong> End any other buff before you test.</li>
        @if (procs()) {
          <li>
            <strong>Turn off "Add card and gear procs" for this test.</strong>
            It spreads chance effects over time, and no single hit in the game shows that average.
          </li>
        } @else {
          <li><strong>Skip hits where a card or gear effect triggered by chance.</strong> They are not in this number.</li>
        }
        <li>
          <strong>Attack at least 10 times and note the lowest and highest number.</strong>
          Normal hits should stay between {{ r.normal.min | number }} and {{ r.normal.max | number }}.
          @if (r.critical; as c) { Critical hits should stay between {{ c.min | number }} and {{ c.max | number }}. }
          @if (r.hits > 1) { This is the sum of {{ r.hits }} hits, so add them up if the game shows them one by one. }
        </li>
      </ol>
      <app-number-field label="Damage you saw in the game" [min]="0" [(value)]="seen" />
      <div role="status">
        @if (check(); as c) {
          <p class="note">
            @switch (c.verdict) {
              @case ('normal') { <strong>It fits.</strong> {{ seen() | number }} is inside the normal range. }
              @case ('critical') { <strong>It fits a critical hit.</strong> {{ seen() | number }} is inside the critical range. }
              @case ('one-hit') { <strong>It fits one of the {{ r.hits }} hits.</strong> The number at the top is all hits together. }
              @case ('between') {
                <strong>It is between the normal and the critical range.</strong>
                Check CRIT DMG first, then the values in the list above.
              }
              @case ('low') {
                <strong>It is {{ c.off | percent: '1.0-1' }} below the lowest hit.</strong>
                Check the weapon or arrow element, the skill level, and buffs or gear that are set here but not active in the game.
                @if (r.hits > 1) { If you typed only one of the {{ r.hits }} hits, type their sum. }
              }
              @case ('high') {
                <strong>It is {{ c.off | percent: '1.0-1' }} above the highest hit.</strong>
                Check for buffs, food, cards or gear effects that are active in the game but missing here.
              }
            }
          </p>
        }
      </div>
    </details>
  `,
})
export class GameCheckPanel {
  readonly result = input.required<DamageResult>();
  readonly attacker = input.required<Combatant>();
  readonly target = input.required<Combatant>();
  readonly attackerName = input.required<string>();
  readonly targetName = input.required<string>();
  readonly skill = input.required<string>();
  readonly procs = input(false);
  protected readonly seen = signal(0);

  protected readonly check = computed(() => (this.seen() > 0 ? checkHit(this.seen(), this.result()) : null));

  /** Players only: monsters and pets have no Details panel to compare with. */
  protected readonly sides = computed(() => {
    const { attack, defense } = this.result().panelRows;
    return [
      { role: 'attacker', name: this.attackerName(), unit: this.attacker(), ids: attack },
      { role: 'target', name: this.targetName(), unit: this.target(), ids: defense },
    ].filter((s) => s.unit.kind === 'player').map((s) => ({ ...s, rows: this.rows(s.unit, s.ids) })).filter((s) => s.rows.length);
  });

  private rows({ attrs }: Combatant, ids: readonly number[]) {
    return ROWS.filter(([id, , , children = []]) => ids.includes(id) && [id, ...children].some((a) => attrs.get(a) !== 0))
      .map((row) => ({ id: row[0], label: row[1], value: statValue(attrs, row) }));
  }
}
