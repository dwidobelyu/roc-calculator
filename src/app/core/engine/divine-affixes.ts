import { AttrNames } from '../services/attr-names';
import { StatOption, rangedOption } from './sources/stat-source';

/** A dream affix row of divine-armament.json (kind "divineAffix"): one attribute, one quality's roll range. */
export interface DivineAffixRow {
  kind: string;
  garage: number;
  attrs: { attr: number; min: number; max: number }[];
}

/**
 * Divine Traits per affix pool (EquipmentEntry.affixGarage). One option per attribute; its range spans every
 * quality, since the trait panel shows only the rolled value.
 */
export function divineAffixPools(rows: readonly DivineAffixRow[], names: AttrNames): Map<number, StatOption[]> {
  const ranges = new Map<number, Map<number, { min: number; max: number }>>();
  for (const r of rows) {
    if (r.kind !== 'divineAffix') continue;
    const pool = ranges.get(r.garage) ?? new Map<number, { min: number; max: number }>();
    ranges.set(r.garage, pool);
    for (const a of r.attrs) {
      const cur = pool.get(a.attr);
      pool.set(a.attr, { min: Math.min(cur?.min ?? a.min, a.min), max: Math.max(cur?.max ?? a.max, a.max) });
    }
  }
  return new Map(
    [...ranges].map(([garage, pool]) => [
      garage,
      [...pool].map(([attr, r]) => rangedOption(`${garage}-${attr}`, names.of(attr), attr, r.min, r.max)),
    ]),
  );
}
