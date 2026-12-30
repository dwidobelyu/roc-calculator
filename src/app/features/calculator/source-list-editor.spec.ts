import { TestBed } from '@angular/core/testing';
import { CardDepositKind } from '../../core/engine/sources/kinds/card-deposit.kind';
import { SourcePick } from '../../core/models/build.models';
import { AttrNames } from '../../core/services/attr-names';
import { MasterDataService } from '../../core/services/master-data.service';
import { SourceListEditor } from './source-list-editor';

const card = (id: number, attr: number, group?: number) => ({ id, name: `Card: ${id}`, group, attrs: [{ attr, value: 300 }] });
const cards = [card(1, 28, 1), card(2, 65, 1), card(3, 66, 1), card(9, 47)];
const data = { load: async () => cards } as unknown as MasterDataService;
const names = { of: (id: number) => `Attr ${id}`, format: (_: number, v: number) => `+${v}` } as unknown as AttrNames;

describe('MVP card deposit bonuses', () => {
  it('a pick saved before the choice existed (amount 0) keeps the own bonus', async () => {
    const [first, , , single] = await new CardDepositKind().options(data);
    expect(first.resolve(0)).toEqual(cards[0].attrs);
    expect(first.resolve(2)).toEqual(cards[1].attrs);
    expect(single.shared).toBeUndefined();
  });

  it('each bonus is used once: picking a taken one swaps, and adding a card takes a free one', async () => {
    const f = TestBed.createComponent(SourceListEditor);
    const set = (picks: SourcePick[]) => { f.componentRef.setInput('picks', picks); f.detectChanges(); };
    f.componentRef.setInput('title', 'Card deposit');
    f.componentRef.setInput('options', await new CardDepositKind().options(data));
    f.componentRef.setInput('names', names);
    set([{ optionId: '1', amount: 0 }, { optionId: '2', amount: 0 }]);

    const select: HTMLSelectElement = f.nativeElement.querySelector('.source-row select');
    expect(select.value).toBe('1');
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    expect(f.componentInstance.picks()).toEqual([{ optionId: '1', amount: 2 }, { optionId: '2', amount: 1 }]);

    set([{ optionId: '1', amount: 3 }]);
    (f.componentInstance as unknown as { add(id: string): void }).add('3');
    expect(f.componentInstance.picks()[1]).toEqual({ optionId: '3', amount: 1 });
  });
});

it('options that share a name show their effect, and duplicates are not offered', () => {
  const option = (id: string, name: string, value: number, duplicate = false) =>
    ({ id, name, duplicate, amountLabel: '', min: 0, max: 0, resolve: () => [{ attr: 74, value }] });
  const f = TestBed.createComponent(SourceListEditor);
  f.componentRef.setInput('title', 'Debuffs');
  f.componentRef.setInput('options', [option('1', 'Slow', -30), option('2', 'Slow', -30, true), option('3', 'Slow', -50), option('4', 'Blind', -25)]);
  f.componentRef.setInput('names', names);
  f.componentRef.setInput('picks', [{ optionId: '2', amount: 0 }]);
  f.detectChanges();
  const offered = [...f.nativeElement.querySelectorAll('datalist option')].map((o: HTMLOptionElement) => o.value);
  expect(offered).toEqual(['Slow: Attr 74 +-30 #1', 'Slow: Attr 74 +-50 #3', 'Blind #4']);
  expect(f.nativeElement.querySelector('.source-row strong').textContent).toBe('Slow');
});
