import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import { DamageResult, DamageStep } from '../../core/models/combat.models';

const SIGN: Readonly<Record<DamageStep['op'], string>> = { start: '', times: '\u00d7 ', plus: '+ ', minus: '\u2212 ', roll: '\u00d7 ', least: '' };

/** The damage as sums a player can redo on a phone calculator: one operation per step, with the running total. */
@Component({
  selector: 'app-damage-steps-panel',
  imports: [DecimalPipe, NgTemplateOutlet],
  template: `
    @let r = result();
    <details class="panel">
      <summary><span class="panel-title">How this number was built</span></summary>
      <p class="small">
        Work from top to bottom. Each step changes the total of the step before it, and the last total is the damage shown above.
      </p>
      <p class="small muted">
        Values are rounded here, so a hand calculation can end a few points off.
        Steps marked <span class="tag">estimate</span> are worked out by the game outside its readable files, so we rebuilt them.
        If your damage in the game differs, suspect those first.
      </p>
      @if (r.parts.length === 1) {
        <ng-container *ngTemplateOutlet="partSteps; context: { $implicit: r.parts[0] }" />
      } @else {
        <p class="small">This skill deals damage in {{ r.parts.length }} parts. Open a part to see its steps.</p>
        @for (p of r.parts; track p.index) {
          <details class="stat-section part" [open]="$first">
            <summary>Part {{ p.index + 1 }}: <span class="num">{{ p.normal.min | number }} to {{ p.normal.max | number }}</span></summary>
            <ng-container *ngTemplateOutlet="partSteps; context: { $implicit: p }" />
          </details>
        }
        <p class="step-end">All parts together <strong class="num">{{ r.normal.min | number }} to {{ r.normal.max | number }}</strong></p>
      }
    </details>

    <ng-template #partSteps let-p>
      @if (!p.stages.length) {
        <p class="note">This part has no damage of its own in the current situation; only the minimum of 1 per hit is counted. {{ p.rule }}</p>
      }
      @if (p.readsOnly) {
        <p class="note">This skill has its own formula in the game, so it cannot be split into the usual steps. {{ p.rule }}</p>
        @if (p.readsOnly.length) {
          <p class="sub-head">Values this formula uses</p>
          <dl class="stats stats-single">
            @for (v of p.readsOnly; track v.label) {
              <div><dt>{{ v.label }}</dt><dd class="num">{{ v.value | number: '1.0-4' }}</dd></div>
            }
          </dl>
        }
      }
      @for (stage of p.stages; track stage.title) {
        <section class="stage">
          <h3 class="stage-title">{{ $index + 1 }}. {{ stage.title }}</h3>
          <p class="small muted">{{ stage.about }}</p>
          @if (stage.steps.length) {
            <ol class="steps">
              @for (s of stage.steps; track $index) {
                <li>
                  <span class="step-label">{{ s.label }} @if (s.estimated) { <span class="tag">estimate</span> }</span>
                  <span class="step-value num">{{ sign(s) }}{{ s.value | number: '1.0-4' }}@if (s.valueMax != null) { to {{ s.valueMax | number: '1.0-4' }} }</span>
                  <span class="step-why">{{ s.why }}</span>
                  @if (s.op !== 'start') {
                    <span class="step-total num">= {{ s.total.min | number: '1.0-2' }}@if (s.total.max !== s.total.min) { to {{ s.total.max | number: '1.0-2' }} }</span>
                  }
                </li>
              }
            </ol>
          }
          @if (stage.unused.length) {
            <p class="small muted">No effect in this fight: {{ stage.unused.join(', ') }}.</p>
          }
        </section>
      }
      @if (p.stages.length) {
        <p class="step-end">Drop the decimals <strong class="num">{{ p.normal.min | number }} to {{ p.normal.max | number }}</strong></p>
        @if (p.critical; as c) {
          <p class="step-end">
            On a critical hit, &times; {{ p.critMultiplier | number: '1.0-4' }}
            <strong class="num">{{ c.min | number }} to {{ c.max | number }}</strong>
          </p>
          <p class="small muted">Every critical hit starts at &times; 1.5. CRIT DMG raises it and the target's CRIT DMG RES lowers it.</p>
        }
      }
      @if (p.skipped) {
        <p class="note">Not included in this calculator: {{ p.skipped }}</p>
      }
    </ng-template>
  `,
})
export class DamageStepsPanel {
  readonly result = input.required<DamageResult>();
  protected readonly sign = (s: DamageStep) => SIGN[s.op];
}
