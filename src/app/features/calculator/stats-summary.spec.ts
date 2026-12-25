import { TestBed } from '@angular/core/testing';
import { AttrSheet } from '../../core/engine/attr-sheet';
import { calculateAttributes } from '../../core/engine/attribute-calculator';
import type { JobTables } from '../../core/models/master-data.models';
import { ADVANCED_STATS, BASIC_STATS, SPECIAL_STATS, StatRow } from '../../core/models/stat-panel';
import { Combatant } from '../../core/models/combat.models';
import { StatsSummary, statValue } from './stats-summary';

const row = (list: readonly StatRow[], id: number) => list.find((r) => r[0] === id)!;

describe('in-game stat panel values', () => {
  const a = new AttrSheet();
  a.set(117, 300); a.set(121, 250); // PATK = base + equipment, like the game
  a.set(93, 15240); // ASPD x10000 -> ceil(152.4) %
  a.set(302, -2550); // Variable CT % with 2 decimals
  a.set(116, 12500); // move speed at 125% of the job's base
  a.set(225, 1000);

  it('sums children and formats like RoleInfoHandler', () => {
    expect(statValue(a, row(BASIC_STATS, 117))).toBe('550');
    expect(statValue(a, row(ADVANCED_STATS, 93))).toBe('153%');
    expect(statValue(a, row(ADVANCED_STATS, 302))).toBe('-25.50%');
    expect(statValue(a, row(ADVANCED_STATS, 116))).toBe('125%');
    expect(statValue(a, row(ADVANCED_STATS, 59))).toBe('0%');
    expect(statValue(a, row(SPECIAL_STATS, 225))).toBe('10.00%');
  });

  it('the engine fills HP/SP recovery and move speed', () => {
    const s = new AttrSheet();
    s.set(21, 50); s.set(15, 60); s.set(74, 2500);
    calculateAttributes(s, { HPNUM: {}, SPNUM: {}, EquipAspd: {}, ArmorArray: {} } as unknown as JobTables);
    expect(s.get(131)).toBe(10); // VIT / 5
    expect(s.get(132)).toBe(10); // INT / 6
    expect(s.get(116)).toBe(12500);
  });
});

describe('stat panel layout', () => {
  it('shows the game sections in order, General and Quasi-Stats as left/right pairs, Special only non-zero rows', () => {
    const attrs = new AttrSheet();
    attrs.set(225, 1000);
    const f = TestBed.createComponent(StatsSummary);
    f.componentRef.setInput('combatant', { attrs } as unknown as Combatant);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect([...el.querySelectorAll('summary')].map((s) => s.textContent?.trim())).toEqual(['General Stats', 'Quasi-Stats', 'Special']);
    const labels = (i: number) => [...el.querySelectorAll('dl')[i].querySelectorAll('dt')].map((d) => d.textContent);
    expect(labels(0).slice(0, 4)).toEqual(['HP', 'SP', 'PATK', 'PDEF']);
    expect(labels(1).slice(0, 4)).toEqual(['ASPD', 'MSPD', 'Variable CT', 'Variable CT']);
    expect(labels(2)).toEqual(['DMG vs BOSS']);
    expect(el.querySelectorAll('dl')[0].classList).toContain('stats-pairs');
  });
});
