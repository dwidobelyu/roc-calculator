import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { monsterCombatant, petCombatant, playerCombatant, wornEffects } from '../../core/engine/combatant-factory';
import { resolveFormula } from '../../core/engine/damage/damage-formulas';
import { expectedProcAttrs, expectedProcSkills, procRatesFor, procViews, procsFor } from '../../core/engine/procs';
import { calculateTiming } from '../../core/engine/combat-timing';
import { calculateDamage } from '../../core/engine/damage/damage-calculator';
import { PlayerBuild, emptyBuild } from '../../core/models/build.models';
import { Combatant } from '../../core/models/combat.models';
import { CatalogService } from '../../core/services/catalog.service';
import { LoadState } from '../../shared/components/load-state';
import { ActionPicker, ActionState, EMPTY_ACTION } from './action-picker';
import { BuildEditor } from './build-editor';
import { EMPTY_MONSTER, MonsterTarget, MonsterTargetState } from './monster-target';
import { ProcCastView, ProcPanel } from './proc-panel';
import { DamageStepsPanel } from './damage-steps-panel';
import { GameCheckPanel } from './game-check-panel';
import { ResultPanel } from './result-panel';
import { decodeFight, encodeFight } from './share-link';
import { TimingPanel } from './timing-panel';

type Opponent = 'monster' | 'player';
type AttackWith = 'build' | 'pet';

/** The four fights the calculator covers: who attacks whom. The opponent column holds the monster or the other player. */
interface Scenario {
  id: string;
  label: string;
  opponent: Opponent;
  youAttack: boolean;
}
const SCENARIOS: readonly Scenario[] = [
  { id: 'you-monster', label: 'You attack a monster', opponent: 'monster', youAttack: true },
  { id: 'monster-you', label: 'A monster attacks you', opponent: 'monster', youAttack: false },
  { id: 'you-player', label: 'You attack a player', opponent: 'player', youAttack: true },
  { id: 'player-you', label: 'A player attacks you', opponent: 'player', youAttack: false },
];

@Component({
  selector: 'app-calculator-page',
  imports: [ActionPicker, BuildEditor, DamageStepsPanel, DecimalPipe, GameCheckPanel, LoadState, MonsterTarget, ProcPanel, ResultPanel, TimingPanel],
  template: `
    @if (catalogService.current(); as cat) {
      <section class="scenario-bar" aria-labelledby="scenario-h">
        <h2 id="scenario-h" class="sub-head">Who attacks whom</h2>
        <div class="segmented" role="radiogroup" aria-labelledby="scenario-h">
          @for (s of scenarios; track s.id) {
            <label class="segment">
              <input type="radio" name="scenario" [value]="s.id" [checked]="scenario().id === s.id" (change)="setScenario(s)" />
              <span>{{ s.label }}</span>
            </label>
          }
        </div>
        @if (scenario().youAttack) {
          <span class="sub-head" id="attack-with-h">Attack with</span>
          <div class="segmented" role="radiogroup" aria-labelledby="attack-with-h">
            @for (w of attackWithModes; track w.value) {
              <label class="segment">
                <input type="radio" name="attack-with" [value]="w.value" [checked]="attackWith() === w.value" (change)="setAttackWith(w.value)" />
                <span>{{ w.label }}</span>
              </label>
            }
          </div>
        }
        <button type="button" class="button ghost" (click)="share()">Copy share link</button>
      </section>
      <p class="small muted status-line" role="status">{{ shareStatus() }}</p>
      @if (uncopiedLink(); as link) {
        <label class="field share-link">
          <span class="field-label">Share link</span>
          <input type="text" readonly [value]="link" (focus)="$any($event.target).select()" />
        </label>
      }

      <!-- "paired": two player builds share grid rows, so each section sits level with its counterpart -->
      <div class="columns" [class.paired]="scenario().opponent === 'player'">
        <section class="column build-column" aria-labelledby="you-h">
          <div class="column-head">
            <h2 id="you-h">You</h2>
            <span class="role">{{ scenario().youAttack ? (attackWith() === 'pet' ? 'attacks with your pet' : 'attacker') : 'defender' }}</span>
          </div>
          <app-build-editor [catalog]="cat" [combatant]="ownBuild()!" [(build)]="attackerBuild" />
        </section>

        <section class="column build-column" aria-labelledby="opponent-h">
          <div class="column-head">
            <h2 id="opponent-h">{{ scenario().opponent === 'monster' ? 'Monster' : 'Opponent player' }}</h2>
            <span class="role">{{ scenario().youAttack ? 'defender' : 'attacker' }}</span>
          </div>
          @if (scenario().opponent === 'monster') {
            <app-monster-target [catalog]="cat" [combatant]="opponentUnit()" [(state)]="monsterState" />
          } @else {
            <app-build-editor [catalog]="cat" [combatant]="opponentUnit()!" [(build)]="targetBuild" />
          }
        </section>

        <section class="column result-column" aria-labelledby="action-h">
          <div class="sticky">
            <div class="column-head"><h2 id="action-h">Damage</h2></div>
            <p class="matchup">
              <strong>{{ attackerName() }}</strong> attacks <strong>{{ targetName() }}</strong>
            </p>
            <app-action-picker [catalog]="cat" [jobId]="attackerJobId()" [skillIds]="attackerSkillIds()"
              [procsAvailable]="youAttackWithBuild()" [(state)]="action" />
            @if (result(); as r) {
              <app-result-panel [result]="r" />
              <app-damage-steps-panel [result]="r" />
              <app-game-check-panel [result]="r" [attacker]="attacker()!" [target]="target()!" [attackerName]="attackerName()"
                [targetName]="targetName()" [skill]="pickedName()" [procs]="!!procs()" />
              @if (timing(); as t) {
                <app-timing-panel [timing]="t" />
              }
              @if (procs(); as pr) {
                <app-proc-panel [procs]="pr.views" [casts]="procCasts().casts" [extraDps]="procCasts().extraDps"
                  [baseDps]="timing()?.dps ?? 0" [targetHp]="timing()?.targetHp ?? 0" />
              }
            } @else {
              <p class="empty">{{ emptyReason() }}</p>
            }
          </div>
        </section>
      </div>
      <!-- on one or two columns the result column scrolls away while editing; this bar keeps the number in view -->
      @if (result(); as r) {
        <div class="result-bar">
          <p class="result-bar-text">
            <span class="small muted">{{ attackerName() }} on {{ targetName() }}: {{ pickedName() }}</span>
            <strong class="num">{{ r.normal.min | number }} to {{ r.normal.max | number }}</strong>
            @if (timing(); as t) { <span class="small">{{ t.dps | number: '1.0-0' }} DPS</span> }
          </p>
          <button type="button" class="button ghost" (click)="showResult()">View result</button>
        </div>
      }
    } @else {
      <app-load-state />
    }
  `,
})
export class CalculatorPage {
  protected readonly catalogService = inject(CatalogService);
  private readonly catalog = this.catalogService.current;
  /** Query parameter "monster" (bound by the router): a monster id to use as the target. */
  readonly monster = input<string | undefined>();

  /** Query parameter "share" (bound by the router): a fight packed by the share button. */
  readonly shared = input<string | undefined>(undefined, { alias: 'share' });
  protected readonly shareStatus = signal('');
  /** The link when the browser did not allow copying it, shown so the user can copy it by hand. */
  protected readonly uncopiedLink = signal('');

  constructor() {
    effect(() => {
      const text = this.shared();
      if (text) void this.openShared(text);
    });
    effect(() => {
      const id = Number(this.monster());
      if (!id) return;
      // only the query parameter may re-run this; the setters read the scenario signals
      untracked(() => {
        this.monsterState.update((s) => ({ ...s, monsterId: id }));
        this.setScenario(SCENARIOS[0]);
        this.setAttackWith('build');
      });
    });
  }

  protected readonly scenarios = SCENARIOS;
  protected readonly attackWithModes: { value: AttackWith; label: string }[] = [
    { value: 'build', label: 'With your character' },
    { value: 'pet', label: 'With your pet' },
  ];
  protected readonly attackerBuild = signal<PlayerBuild>(emptyBuild('My build'));
  protected readonly targetBuild = signal<PlayerBuild>(emptyBuild('Opponent'));
  protected readonly scenario = signal<Scenario>(SCENARIOS[0]);
  protected readonly attackWith = signal<AttackWith>('build');
  /** The monster of the opponent column; the same monster whether it attacks or is attacked. */
  protected readonly monsterState = signal<MonsterTargetState>(EMPTY_MONSTER);
  protected readonly action = signal<ActionState>(EMPTY_ACTION);

  /** Your character attacks the opponent (not your pet, not the opponent attacking you); procs apply only then. */
  protected readonly youAttackWithBuild = computed(() => this.scenario().youAttack && this.attackWith() === 'build');

  /** Your build as a unit. */
  protected readonly ownBuild = computed(() => {
    const cat = this.catalog();
    return cat ? playerCombatant(this.attackerBuild(), cat).combatant : null;
  });

  /** The monster or the other player, whichever side it is on. */
  protected readonly opponentUnit = computed((): Combatant | null => {
    const cat = this.catalog();
    if (!cat) return null;
    return this.scenario().opponent === 'player' ? playerCombatant(this.targetBuild(), cat).combatant : this.monsterUnit(this.monsterState());
  });

  protected readonly attackerBase = computed((): Combatant | null => {
    const cat = this.catalog();
    if (!this.scenario().youAttack) return this.opponentUnit();
    if (this.attackWith() === 'pet') return cat ? petCombatant(this.attackerBuild(), cat) : null;
    return this.ownBuild();
  });

  protected readonly targetBase = computed(() => (this.scenario().youAttack ? this.opponentUnit() : this.ownBuild()));

  private readonly ownName = computed(() => this.attackerBuild().name.trim() || 'Your character');
  private readonly opponentName = computed(() => {
    if (this.scenario().opponent === 'player') return this.targetBuild().name.trim() || 'the opponent';
    return this.catalog()?.monsterById.get(this.monsterState().monsterId ?? -1)?.name ?? 'the monster';
  });
  protected readonly attackerName = computed(() => {
    if (!this.scenario().youAttack) return this.opponentName();
    if (this.attackWith() === 'build') return this.ownName();
    const petId = this.attackerBuild().pets?.deployed[0]?.petId;
    return this.catalog()?.pets.find((p) => p.id === petId)?.name ?? 'Your pet';
  });
  protected readonly targetName = computed(() => (this.scenario().youAttack ? this.opponentName() : this.ownName()));

  /** The job whose skills the attacker offers: the other player's when they attack you. */
  protected readonly attackerJobId = computed(() =>
    !this.scenario().youAttack && this.scenario().opponent === 'player' ? this.targetBuild().jobId : this.attackerBuild().jobId);

  /** Pets and monsters can only use their own skills; null = the job's skills. */
  protected readonly attackerSkillIds = computed(() => {
    if (this.scenario().youAttack && this.attackWith() === 'pet') {
      const petId = this.attackerBuild().pets?.deployed[0]?.petId;
      return petId == null ? [] : (this.catalog()?.skills ?? []).filter((s) => s.petIds?.includes(petId)).map((s) => s.id);
    }
    if (this.scenario().youAttack || this.scenario().opponent !== 'monster') return null;
    const m = this.catalog()?.monsterById.get(this.monsterState().monsterId ?? -1);
    return m ? m.skills.map((s) => s.id) : [];
  });

  protected async share(): Promise<void> {
    const vsPlayer = this.scenario().opponent === 'player';
    const text = await encodeFight({
      scenario: this.scenario().id,
      attackWith: this.attackWith(),
      you: this.attackerBuild(),
      player: vsPlayer ? this.targetBuild() : null,
      monster: vsPlayer ? null : this.monsterState(),
      action: this.action(),
    });
    const link = `${location.origin}${location.pathname}#/?share=${text}`;
    const holds = `your build, the ${vsPlayer ? 'opponent player' : 'monster'} and the chosen skill`;
    try {
      await navigator.clipboard.writeText(link); // missing on plain http addresses other than localhost
      this.uncopiedLink.set('');
      this.shareStatus.set(`Link copied. It holds ${holds} as they are now.`);
    } catch {
      this.uncopiedLink.set(link);
      this.shareStatus.set(`The browser did not allow copying. Copy the link below; it holds ${holds} as they are now.`);
    }
  }

  private async openShared(text: string): Promise<void> {
    const f = await decodeFight(text);
    if (!f) {
      this.shareStatus.set('This share link is incomplete or damaged. Ask for the whole link again.');
      return;
    }
    this.attackerBuild.set(f.you);
    if (f.player) this.targetBuild.set(f.player);
    if (f.monster) this.monsterState.set(f.monster);
    this.scenario.set(SCENARIOS.find((s) => s.id === f.scenario) ?? SCENARIOS[0]);
    this.attackWith.set(f.attackWith === 'pet' ? 'pet' : 'build');
    this.action.set(f.action);
    this.shareStatus.set(`Opened a shared fight: ${this.attackerName()} attacks ${this.targetName()}.`);
  }

  /** A new attacker has other skills, so the picked skill is cleared when the attacker changes. */
  protected setScenario(s: Scenario): void {
    const before = this.attackerKey();
    this.scenario.set(s);
    if (this.attackerKey() !== before) this.action.update((a) => ({ ...a, skillId: null }));
  }

  protected setAttackWith(w: AttackWith): void {
    const before = this.attackerKey();
    this.attackWith.set(w);
    if (this.attackerKey() !== before) this.action.update((a) => ({ ...a, skillId: null }));
  }

  private attackerKey(): string {
    const s = this.scenario();
    return s.youAttack ? `you-${this.attackWith()}` : s.opponent;
  }

  private monsterUnit(st: MonsterTargetState): Combatant | null {
    const cat = this.catalog();
    const m = cat?.monsterById.get(st.monsterId ?? -1);
    if (!cat || !m) return null;
    const picked = Object.entries(st.sources).flatMap(([kind, picks]) =>
      picks.flatMap((p) => cat.sourceOptionById.get(kind)?.get(p.optionId)?.resolve(p.amount) ?? []));
    return monsterCombatant(m, cat, [...picked, ...st.extraAttrs], st.scaling ?? undefined);
  }

  protected readonly pickedName = computed(() => {
    const p = this.picked();
    return p ? `${p.skill.name} Lv.${p.level.level}` : '';
  });

  protected showResult(): void {
    document.getElementById('action-h')?.scrollIntoView({ block: 'start' });
  }

  private readonly picked = computed(() => {
    const cat = this.catalog(), a = this.action();
    const skill = a.skillId == null ? undefined : cat?.skillById.get(a.skillId);
    const level = skill?.levels.find((l) => l.level === a.level) ?? skill?.levels[0];
    return skill && level ? { skill, level } : null;
  });

  private run(c: Combatant | null, t: Combatant | null) {
    const p = this.picked(), a = this.action();
    if (!c || !t || !p) return null;
    const result = calculateDamage({ attacker: c, target: t, ...p, segment: a.segment, attackerCount: a.attackerCount, state: a.state });
    return result ? { result, timing: calculateTiming(c, t, p.skill, p.level, result, a.targetHp) } : null;
  }

  /** Without procs: gives the action rate the procs are scaled by. */
  private readonly base = computed(() => this.run(this.attackerBase(), this.targetBase()));

  /** Expected proc effects of your build's cards and gear under the current action. */
  protected readonly procs = computed(() => {
    const cat = this.catalog(), base = this.base(), p = this.picked();
    if (!cat || !base || !p || !this.action().procs || !this.youAttackWithBuild()) return null;
    const worn = wornEffects(this.attackerBuild(), cat);
    const list = procsFor(worn.map((w) => w.effectId), cat.procById);
    if (!list.length) return { views: [], self: [], enemy: [], skills: [] };
    const kind = resolveFormula(p.level.script, p.skill.damageType).formula?.damageKind ?? 'physical';
    const rates = procRatesFor(kind, 1 / Math.max(base.timing.cycleTime, 0.01));
    return {
      views: procViews(list, rates, cat.procById, new Map(worn.map((w) => [w.effectId, w.name]))),
      self: expectedProcAttrs(list, rates, 'self'),
      enemy: expectedProcAttrs(list, rates, 'enemy'),
      skills: expectedProcSkills(list, rates),
    };
  });

  protected readonly attacker = computed((): Combatant | null => {
    const cat = this.catalog(), pr = this.procs();
    if (!cat || !pr?.self.length) return this.attackerBase();
    return playerCombatant(this.attackerBuild(), cat, [{ label: 'Procs (expected value)', attrs: pr.self }]).combatant;
  });

  protected readonly target = computed((): Combatant | null => {
    const cat = this.catalog(), pr = this.procs();
    if (!cat || !pr?.enemy.length) return this.targetBase();
    if (this.scenario().opponent === 'player') {
      return playerCombatant(this.targetBuild(), cat, [{ label: 'Proc debuffs (expected value)', attrs: pr.enemy }]).combatant;
    }
    const st = this.monsterState();
    return this.monsterUnit({ ...st, extraAttrs: [...st.extraAttrs, ...pr.enemy] });
  });

  private readonly withProcs = computed(() => (this.procs() ? this.run(this.attacker(), this.target()) : this.base()));
  protected readonly result = computed(() => this.withProcs()?.result ?? null);
  protected readonly timing = computed(() => this.withProcs()?.timing ?? null);

  /** Autocast skills from procs: expected casts per second x average damage of one cast on the target. */
  protected readonly procCasts = computed((): { casts: ProcCastView[]; extraDps: number } => {
    const cat = this.catalog(), pr = this.procs(), c = this.attacker(), t = this.target();
    if (!cat || !pr || !c || !t) return { casts: [], extraDps: 0 };
    const casts = pr.skills.map((s): ProcCastView => {
      const skill = cat.skillById.get(s.skillId);
      const level = skill?.levels.find((l) => l.level === s.level) ?? skill?.levels.at(-1);
      const r = skill && level
        ? calculateDamage({ attacker: c, target: t, skill, level, segment: 'all', attackerCount: this.action().attackerCount })
        : null;
      const avg = r ? (r.normal.min + r.normal.max) / 2 : 0;
      return { name: skill ? `${skill.name} Lv.${level?.level}` : `Skill #${s.skillId}`, perSec: s.perSec, avgDamage: avg, dps: avg * s.perSec };
    });
    return { casts, extraDps: casts.reduce((a, x) => a + x.dps, 0) };
  });

  protected readonly emptyReason = computed(() => {
    const where = this.scenario().opponent === 'monster' ? 'Monster' : 'Opponent player';
    if (!this.attacker()) {
      return this.scenario().youAttack ? 'Pick a pet in You > Pets, deployed slot 1.' : `Pick the attacking monster in the ${where} column.`;
    }
    if (!this.target()) return `Pick the monster to attack in the ${where} column.`;
    if (this.action().skillId == null) return 'Pick an attack or skill.';
    return 'This skill level deals no direct damage (healing or utility script).';
  });
}
