import { Component, computed, input, model } from '@angular/core';
import { FEATHER_SLOTS, FeatherKind, featherAttrs, featherLevel, featherMaxLevel } from '../../core/engine/feathers';
import { featherStatueSet } from '../../core/engine/set-bonuses';
import { MAX_BASE_LEVEL } from '../../core/engine/stat-points';
import { FeatherPick } from '../../core/models/build.models';
import { StatBonus } from '../../core/models/master-data.models';
import { Catalog } from '../../core/services/catalog.service';
import { AttrList } from '../../shared/components/attr-list';
import { SectionPanel } from '../../shared/components/section-panel';

/**
 * The feather slots, 5 per Valkyrie statue: attack statues take ATK or MIX feathers, defense statues DEF or MIX.
 * Each slot picks a feather and its level from the game data; the level list stops at what the base level allows.
 */
@Component({
  selector: 'app-feather-editor',
  imports: [AttrList, SectionPanel],
  template: `
    <app-section-panel title="Feathers" [badge]="filled() ? filled() + '/' + total : ''"
      hint="5 feathers per Valkyrie statue: attack statues take ATK or MIX, defense statues DEF or MIX. Each statue forms its own feather set; the set level is the lowest feather level in that statue, so even levels beat one high feather. Pick the feather, then its level.">
      @for (statue of statues; track statue) {
        <fieldset class="slot">
          <legend>{{ statue }}</legend>
          @for (row of rowsOf(statue); track row.index) {
            <div class="feather-row">
              <label class="field">
                <span class="field-label">{{ row.label }}</span>
                <select (change)="pick(row.index, +$any($event.target).value)">
                  <option value="0" [selected]="!row.kind">Empty</option>
                  @for (k of row.options; track k.id) {
                    <option [value]="k.id" [selected]="k.id === row.kind?.id">[{{ k.type }}] {{ k.name }}</option>
                  }
                </select>
              </label>
              @if (row.kind && row.levels.length) {
                <label class="field">
                  <span class="field-label">Level (max {{ row.levels.length }} at base Lv.{{ baseLevel() }})</span>
                  <select (change)="setLevel(row.index, +$any($event.target).value)">
                    @for (lv of row.levels; track lv) {
                      <option [value]="lv" [selected]="lv === row.level">Lv.{{ lv }}</option>
                    }
                  </select>
                </label>
              }
            </div>
            @if (row.kind && !row.levels.length) {
              <p class="small warn">Feathers unlock at base level {{ row.unlockLevel }}; this build is Lv.{{ baseLevel() }}. Raise the base level to set its level.</p>
            } @else if (row.kind) {
              <app-attr-list [attrs]="row.attrs" [names]="catalog().attrNames" />
            }
          }
          @if (summaries().get(statue); as sum) {
            <div class="feather-total">
              <h4 class="sub-head">{{ sum.setLabel }}: Set Stat</h4>
              <app-attr-list [attrs]="sum.flat" [names]="catalog().attrNames" empty="No set: the set needs matching feather colours." />
              <h4 class="sub-head">Feather Bonuses Overview (feathers + set %)</h4>
              <app-attr-list [attrs]="sum.overview" [names]="catalog().attrNames" />
              <h4 class="sub-head">{{ statue }} total (overview + Set Stat)</h4>
              <app-attr-list [attrs]="sum.total" [names]="catalog().attrNames" />
            </div>
          }
        </fieldset>
      }
    </app-section-panel>
  `,
})
export class FeatherEditor {
  readonly catalog = input.required<Catalog>();
  readonly baseLevel = input.required<number>();
  readonly feathers = model.required<(FeatherPick | null)[]>();

  protected readonly statues = [...new Set(FEATHER_SLOTS.map((s) => s.statue))];
  protected readonly total = FEATHER_SLOTS.length;

  private readonly rows = computed(() => {
    const cat = this.catalog();
    return FEATHER_SLOTS.map((slot, index) => {
      const pick = this.feathers()[index] ?? null;
      const kind = pick ? cat.featherById.get(pick.kindId) : undefined;
      const max = kind ? featherMaxLevel(kind, this.baseLevel()) : 0;
      const level = pick && kind ? featherLevel(pick.level, kind, this.baseLevel()) : 0;
      return {
        index,
        statue: slot.statue,
        label: `Feather ${(index % 5) + 1}`,
        options: cat.featherKinds.filter((k) => slot.accepts.includes(k.type)),
        kind,
        level,
        levels: Array.from({ length: max }, (_, i) => i + 1),
        unlockLevel: kind?.levelCap[0]?.[0] ?? 1,
        attrs: kind && level ? featherAttrs(kind, level) : [],
      };
    });
  });

  protected readonly filled = computed(() => this.rows().filter((r) => r.kind).length);

  /** Per statue with feathers: its set and the summed total, to compare with the game's per-statue overview. */
  protected readonly summaries = computed(() => {
    const cat = this.catalog();
    const out = new Map<string, { setLabel: string; flat: StatBonus[]; overview: StatBonus[]; total: StatBonus[] }>();
    for (const statue of this.statues) {
      const rows = this.rowsOf(statue).filter((r) => r.kind);
      if (!rows.length) continue;
      const set = featherStatueSet(statue, this.feathers(), Math.min(this.baseLevel(), MAX_BASE_LEVEL), cat);
      const flat = set?.flat ?? [];
      const boost = (set?.attrs ?? []).filter((a) => !flat.includes(a));
      const overview = sumAttrs([...rows.flatMap((r) => r.attrs), ...boost]);
      out.set(statue, { setLabel: set?.label ?? 'No feather set', flat, overview, total: sumAttrs([...overview, ...flat]) });
    }
    return out;
  });

  protected rowsOf(statue: string) {
    return this.rows().filter((r) => r.statue === statue);
  }

  protected pick(index: number, kindId: number): void {
    const kind: FeatherKind | undefined = this.catalog().featherById.get(kindId);
    // a newly picked feather starts at the highest level the base level allows
    this.set(index, kind ? { kindId, level: featherMaxLevel(kind, this.baseLevel()) } : null);
  }

  protected setLevel(index: number, level: number): void {
    const cur = this.feathers()[index];
    if (cur) this.set(index, { ...cur, level });
  }

  private set(index: number, value: FeatherPick | null): void {
    this.feathers.update((list) => {
      const next = Array.from({ length: FEATHER_SLOTS.length }, (_, i) => list[i] ?? null);
      next[index] = value;
      return next;
    });
  }
}

/** Adds up bonuses of the same attr, keeping first-seen order (the game's overview lists one row per attr). */
function sumAttrs(list: readonly StatBonus[]): StatBonus[] {
  const sum = new Map<number, number>();
  for (const a of list) sum.set(a.attr, (sum.get(a.attr) ?? 0) + a.value);
  return [...sum].map(([attr, value]) => ({ attr, value }));
}
