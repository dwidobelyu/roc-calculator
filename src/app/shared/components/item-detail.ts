import { Component, computed, input } from '@angular/core';
import { StatBonus } from '../../core/models/master-data.models';
import { AttrNames } from '../../core/services/attr-names';
import { Catalog } from '../../core/services/catalog.service';
import { AttrList } from './attr-list';
import { plainText } from './skill-description';

/**
 * What the game tooltip of an equipment or card says: its description text, its own attributes and the text of
 * each effect it carries. Effect text comes from the item row, else from equip-buffs.json.
 */
@Component({
  selector: 'app-item-detail',
  imports: [AttrList],
  template: `
    @let v = view();
    @if (v.desc || attrs().length || v.effects.length) {
      <div class="item-detail">
        @if (v.desc) {
          <p class="item-desc">{{ v.desc }}</p>
        }
        @if (attrs().length) {
          <app-attr-list [attrs]="attrs()" [names]="names()" />
        }
        @if (v.effects.length) {
          <ul class="item-effects">
            @for (e of v.effects; track $index) {
              <li>{{ e }}</li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class ItemDetail {
  readonly cat = input.required<Catalog>();
  readonly desc = input<string | undefined>();
  readonly attrs = input<readonly StatBonus[]>([]);
  readonly effects = input<readonly { effectId: number; desc?: string }[]>([]);

  protected readonly names = computed<AttrNames>(() => this.cat().attrNames);

  protected readonly view = computed(() => {
    const cat = this.cat();
    const text = (e: { effectId: number; desc?: string }) =>
      plainText(e.desc || cat.equipBuffById.get(e.effectId)?.desc || cat.procById.get(e.effectId)?.desc || '');
    return { desc: plainText(this.desc() ?? ''), effects: this.effects().map(text).filter(Boolean) };
  });
}
