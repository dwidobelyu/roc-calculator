import { Component, computed, input, model, signal } from '@angular/core';
import { StatOption } from '../../core/engine/sources/stat-source';
import { SourcePick } from '../../core/models/build.models';
import { StatBonus } from '../../core/models/master-data.models';
import { AttrNames } from '../../core/services/attr-names';
import { AttrList } from '../../shared/components/attr-list';
import { EntityPicker } from '../../shared/components/entity-picker';
import { NumberField } from '../../shared/components/number-field';
import { SectionPanel } from '../../shared/components/section-panel';

/**
 * One editor for every list of stat options: account systems (mount, pet, ...), enchant lines on an item,
 * Divine Armament affixes. Add options, set their level or rolled value, see what they grant.
 */
@Component({
  selector: 'app-source-list-editor',
  imports: [AttrList, EntityPicker, NumberField, SectionPanel],
  template: `
    <app-section-panel [title]="title()" [hint]="hint()" [badge]="badge()">
      @for (c of choices(); track c.name) {
        <label class="field">
          <span class="field-label">{{ c.name }}</span>
          <select [value]="c.picked ?? ''" (change)="pickChoice(c.options, $any($event.target).value)">
            <option value="">None</option>
            @for (o of c.options; track o.id) {
              <option [value]="o.id">{{ o.name }}</option>
            }
          </select>
        </label>
      }
      @if (groups().length > 1) {
        <label class="field">
          <span class="field-label">Category</span>
          <select [value]="group()" (change)="group.set($any($event.target).value)">
            <option value="">All</option>
            @for (g of groups(); track g) {
              <option [value]="g">{{ g }}</option>
            }
          </select>
        </label>
      }
      @if (full()) {
        <p class="small muted">All {{ maxPicks() }} lines are used. Remove one to add another.</p>
      } @else if (items().length) {
        <app-entity-picker
          [label]="'Add ' + title().toLowerCase()"
          [items]="items()"
          [clearOnPick]="true"
          (valueChange)="add($event)"
        />
      } @else {
        <p class="small muted">{{ emptyText() }}</p>
      }
      @for (row of rows(); track row.pick.optionId + '-' + $index) {
        <div class="source-row" [class.inactive]="!row.active">
          <div class="source-head">
            <strong>{{ row.option.name }}</strong>
            @if (row.option.group) {
              <span class="muted small">{{ row.option.group }}</span>
            }
            <button type="button" class="link-button" (click)="remove(row.i)" [attr.aria-label]="'Remove ' + row.option.name">
              Remove
            </button>
          </div>
          @if (!row.active) {
            <p class="small muted">Not available with the current gear or choices above, so it adds nothing.</p>
          }
          @if (row.option.shared; as shared) {
            <label class="field">
              <span class="field-label">{{ row.option.amountLabel }}</span>
              <select (change)="setShared(row.i, +$any($event.target).value)">
                @for (s of shared; track s.amount) {
                  <option [value]="s.amount" [selected]="s.amount === used(row.pick)">{{ bonusText(s) }}</option>
                }
              </select>
            </label>
          }
          @if (row.option.max > row.option.min) {
            <app-number-field
              [label]="row.option.amountLabel + ' (' + row.option.min + ' to ' + row.option.max + ')'"
              [min]="row.option.min"
              [max]="row.option.max"
              [value]="row.pick.amount"
              (valueChange)="setAmount(row.i, $event)"
            />
          }
          <app-attr-list [attrs]="row.option.resolve(row.pick.amount)" [names]="names()" />
          @if (row.option.scaled; as scaled) {
            <p class="small muted">{{ scaled.text }}</p>
          }
        </div>
      }
    </app-section-panel>
  `,
})
export class SourceListEditor {
  readonly title = input.required<string>();
  readonly hint = input('');
  readonly options = input.required<StatOption[]>();
  readonly names = input.required<AttrNames>();
  readonly picks = model.required<SourcePick[]>();
  readonly maxPicks = input(Infinity);
  /** Which options the build can currently use; others cannot be added and show as inactive. */
  readonly available = input<(o: StatOption) => boolean>(() => true);
  readonly emptyText = input('Nothing to pick for the current gear.');
  protected readonly group = signal('');

  private readonly byId = computed(() => new Map(this.options().map((o) => [o.id, o])));
  private readonly usable = computed(() => this.options().filter((o) => !o.choice && !o.duplicate && this.available()(o)));
  protected readonly choices = computed(() => {
    const groups = new Map<string, StatOption[]>();
    for (const o of this.options()) if (o.choice) groups.set(o.choice, [...(groups.get(o.choice) ?? []), o]);
    const picked = new Set(this.picks().map((p) => p.optionId));
    return [...groups].map(([name, options]) => ({ name, options, picked: options.find((o) => picked.has(o.id))?.id }));
  });
  protected readonly groups = computed(() => [...new Set(this.usable().map((o) => o.group ?? ''))].filter(Boolean));
  /** Options that share a name (buff levels, for example) show what they grant, so they can be told apart. */
  private readonly labels = computed(() => {
    const count = new Map<string, number>();
    for (const o of this.usable()) count.set(o.name, (count.get(o.name) ?? 0) + 1);
    return new Map(this.usable().map((o) => [o.id, count.get(o.name)! > 1 ? [o.name, this.effectText(o)].filter(Boolean).join(': ') : o.name]));
  });
  protected readonly items = computed(() =>
    this.usable()
      .filter((o) => !o.shared || !this.picks().some((p) => p.optionId === o.id))
      .filter((o) => !this.group() || o.group === this.group())
      .map((o) => {
        const label = this.labels().get(o.id)!;
        return { id: o.id, label: o.group && !this.group() ? `${label} (${o.group})` : label };
      }),
  );
  protected readonly rows = computed(() =>
    this.picks().flatMap((pick, i) => {
      const option = this.byId().get(pick.optionId);
      return option && !option.choice ? [{ pick, i, option, active: this.available()(option) && i < this.maxPicks() }] : [];
    }),
  );
  protected readonly full = computed(() => this.picks().length >= this.maxPicks());
  protected readonly badge = computed(() => {
    const n = this.rows().length;
    return !n ? '' : Number.isFinite(this.maxPicks()) ? `${n}/${this.maxPicks()}` : n;
  });

  protected add(id: string | number | null): void {
    const o = id == null ? undefined : this.byId().get(String(id));
    if (!o || this.full()) return;
    const taken = new Set(this.picks().map((p) => this.used(p)));
    // a shared bonus counts once: use the card's own, or the first free one when another card took it
    const free = o.shared && taken.has(+o.id) ? o.shared.find((s) => !taken.has(s.amount))?.amount : undefined;
    this.picks.update((p) => [...p, { optionId: o.id, amount: free ?? (o.max > o.min ? o.max : o.min) }]);
  }

  /** The shared bonus a pick uses (0 = its own), or null for options without shared bonuses. */
  protected used(p: SourcePick): number | null {
    return this.byId().get(p.optionId)?.shared ? p.amount || +p.optionId : null;
  }

  protected bonusText(s: NonNullable<StatOption['shared']>[number]): string {
    return `${this.attrText(s.attrs)} (${s.name})`;
  }

  /** What an option grants at its highest amount. */
  private effectText(o: StatOption): string {
    const text = this.attrText(o.resolve(o.max));
    return text && o.max > o.min ? `${text} at ${o.max} ${o.amountLabel.toLowerCase()}` : text;
  }

  private attrText(attrs: readonly StatBonus[]): string {
    return attrs.map((a) => `${this.names().of(a.attr)} ${this.names().format(a.attr, a.value)}`).join(', ');
  }

  /** Uses another shared bonus; the pick that had it takes this pick's bonus, so each one stays used once. */
  protected setShared(i: number, amount: number): void {
    const before = this.used(this.picks()[i])!;
    this.picks.update((p) => p.map((x, j) => (j === i ? { ...x, amount } : this.used(x) === amount ? { ...x, amount: before } : x)));
  }

  protected setAmount(i: number, amount: number): void {
    this.picks.update((p) => p.map((x, j) => (j === i ? { ...x, amount } : x)));
  }

  /** Picking a choice option replaces the other options of its group; '' clears the group. */
  protected pickChoice(group: StatOption[], id: string): void {
    const ids = new Set(group.map((g) => g.id));
    const o = group.find((g) => g.id === id);
    this.picks.update((p) => [...p.filter((x) => !ids.has(x.optionId)), ...(o ? [{ optionId: o.id, amount: o.min }] : [])]);
  }

  protected remove(i: number): void {
    this.picks.update((p) => p.filter((_, j) => j !== i));
  }
}
