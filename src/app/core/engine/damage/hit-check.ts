import { DamageResult } from '../../models/combat.models';

/** Where a damage number seen in the game falls against a computed result. */
export interface HitCheck {
  verdict: 'normal' | 'critical' | 'one-hit' | 'between' | 'low' | 'high';
  /** Distance to the nearest range end, as a share of that end (0.1 = 10%). 0 when it fits. */
  off: number;
}

export function checkHit(seen: number, r: Pick<DamageResult, 'normal' | 'critical' | 'hits' | 'parts'>): HitCheck {
  const { normal, critical, hits } = r;
  const inside = (lo: number, hi: number) => seen >= lo && seen <= hi;
  if (inside(normal.min, normal.max)) return { verdict: 'normal', off: 0 };
  if (critical && inside(critical.min, critical.max)) return { verdict: 'critical', off: 0 };
  // parts hit for different amounts, so an equal share only makes sense for a one-part skill
  if (hits > 1 && r.parts.length === 1 && inside(Math.floor(normal.min / hits), Math.ceil(normal.max / hits))) {
    return { verdict: 'one-hit', off: 0 };
  }
  if (seen < normal.min) return { verdict: 'low', off: (normal.min - seen) / normal.min };
  const top = Math.max(critical?.max ?? 0, normal.max);
  if (seen > top) return { verdict: 'high', off: (seen - top) / top };
  return { verdict: 'between', off: Math.min((seen - normal.max) / normal.max, (critical!.min - seen) / critical!.min) };
}
