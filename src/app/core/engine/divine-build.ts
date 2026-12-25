import { EquipmentEntry, StatBonus } from '../models/master-data.models';
import { AttrNames } from '../services/attr-names';

/**
 * One Build of a Divine Armament item (divine-legendary.json, EquipAttributeFatherTable row): the item carries one of
 * its Builds, named by the prefix ("Fire" Ravage Whip, tooltip "Build: Fire").
 */
export interface DivineBuild {
  fatherId: number;
  name: string;
  prefix?: string;
  attrs: StatBonus[];
  /** attr + value once the item's refine reaches `refine` ("Refine +6: PATK +18%"). */
  refineAttrs: (StatBonus & { refine: number })[];
  /** Scripted entries (procs, skill triggers, stat-dependent bonuses); shown as text. */
  scripted: number;
  /** The scripted entries as buff script + params; entryEffectAttrs counts the scripts it ports (e.g. MaxAttrPerAdd). */
  entryEffects?: EquipmentEntry['entryEffects'];
  /** Tooltip lines (AttributeText); null = the next entry of `attrs`, formatted like the game's attr line. */
  text?: (string | null)[];
}

/** divine-legendary.json row, keyed by equipment id. */
export interface DivineLegendaryEntry {
  season: number;
  level: number;
  effects: DivineBuild[];
}

/** What a Build adds at a refine level: its attrs plus each refine bonus the item has reached. */
export function buildAttrs(build: DivineBuild, refine: number): StatBonus[] {
  return [...build.attrs, ...build.refineAttrs.filter((r) => refine >= r.refine).map(({ attr, value }) => ({ attr, value }))];
}

/** The Build's tooltip lines as AttrDescUtil.GetDreamAttrStr builds them; without text, its attrs. */
export function buildLines(build: DivineBuild, names: AttrNames): string[] {
  const attrLine = (a: StatBonus | undefined) => (a ? `${names.of(a.attr)} ${names.format(a.attr, a.value)}` : '');
  if (!build.text) return build.attrs.map(attrLine);
  let next = 0;
  return build.text.map((t) => t ?? attrLine(build.attrs[next++])).filter(Boolean);
}
