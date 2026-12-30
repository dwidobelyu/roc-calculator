import { pct } from '../../models/attr';
import type { DamageModifiers } from './damage-modifiers';

/**
 * TempAddDam: extra damage from gear rates, added to the attack before DEF. Each DamageCalculator script reads its own
 * set of rates, so this table is the one place that says which script counts what (damage_calculator.lua, 1.2.3.158).
 * A script that is not listed reads none.
 */
type GearRate = 'MDTS' | 'XJWW' | 'SCSZX' | 'WZHY' | 'MSAHQ' | 'ZHNS';

const GENERIC_PHYSICAL: readonly GearRate[] = ['MDTS', 'XJWW', 'MSAHQ', 'ZHNS'];
const GENERIC_MAGIC: readonly GearRate[] = ['WZHY', 'SCSZX', 'MSAHQ', 'XJWW'];

const SCRIPT_RATES: Readonly<Record<string, readonly GearRate[]>> = {
  CommonSkillCritCalc: ['MDTS', 'XJWW', 'WZHY', 'SCSZX', 'MSAHQ'],
  ErDaoLianJi: ['XJWW'],
  CCErDaoLianJi: ['XJWW'],
  CrusaderCommonSkillCritCalcHMT: ['MDTS'],
  PhysicalSkillCalc: GENERIC_PHYSICAL,
  LuoChaPoHuangQuan: GENERIC_PHYSICAL,
  QianCeHuaPhysicalSkillCalc: GENERIC_PHYSICAL,
  PhysicalSkillCalcCanCri: ['XJWW'],
  HolyCross: ['XJWW'],
  HolyCrossHMT: ['XJWW'],
  GrandCross: ['XJWW'],
  HuangJiaWeiShiSkillCalcCri: ['MDTS'],
  JianDingDaJi: ['MDTS'],
  OccultImpaction: ['XJWW', 'MSAHQ'],
  ShenHongQieGe: ['XJWW', 'MSAHQ'],
  YinSuTouZhi: ['XJWW', 'MDTS', 'MSAHQ'],
  ThrowSpiritSphere: ['MSAHQ'],
  LieYingTuJi2: ['ZHNS'],
  SniperStrike: ['ZHNS'],
  YouXiaSkillCalcCri: ['ZHNS'],
  ShanDianChongJi: ['ZHNS'],
  MagicSkillCalc: GENERIC_MAGIC,
  MagicSkillCalcShengQiang: GENERIC_MAGIC,
  LingHunBaoFaCalc: GENERIC_MAGIC,
  SoulDestroyerMixedMagic: GENERIC_MAGIC,
  LeiMingShu: ['WZHY', 'XJWW', 'MSAHQ'],
  Blizzard: ['WZHY', 'XJWW', 'MSAHQ'],
  ShuangBeiTouZhi: ['WZHY', 'XJWW', 'MSAHQ'],
  SNShuangBeiTouZhi: ['WZHY', 'XJWW', 'MSAHQ'],
  BingBaoQiShiXuanWoCalc: ['WZHY', 'SCSZX', 'MSAHQ'],
  Holyzhaohuan: ['WZHY'],
  WaterBall: ['WZHY', 'MSAHQ'],
  ShenPan: ['SCSZX', 'MSAHQ'],
  StaveCrasher: ['WZHY'],
  HuoZhuGongJi: ['WZHY'],
};

/** Skills whose branch of PhysicalSkillCalc leaves TempAddDam out: Envenomed Blade (DC:1883-1893). */
const NO_RATES: readonly number[] = [510209, 510210];

/** Water Ball splits WZHY over its balls, by skill level (DC:4216). */
const WATER_BALLS = [3, 9, 9, 9, 15, 15, 15, 15, 15, 15];

/** Multi-hit spells split the WZHY rate over their hits. */
const wzhySplit = (script: string, skillId: number, level: number): number =>
  script === 'WaterBall' ? WATER_BALLS[level - 1] ?? 15 : script === 'Holyzhaohuan' || skillId === 410208 ? 5 : skillId === 410116 ? 4 : 1;

/** The rates one skill gets: `gearPhys` multiplies 2 x ATK + weapon ATK, `gearMag` multiplies MATK + weapon MATK. */
export function gearRates(script: string, skillId: number, level: number, fightTemp: Readonly<Record<string, number>> = {}):
  Pick<DamageModifiers, 'gearPhys' | 'gearMag'> {
  const reads = NO_RATES.includes(skillId) ? [] : SCRIPT_RATES[script] ?? [];
  const rate = (k: GearRate, key: string) => (reads.includes(k) ? fightTemp[key] ?? 0 : 0);
  const zhns = Math.max(0, pct(rate('ZHNS', 'EQUIP_ZHNS_EXDAMRATE')) - 4.5) / (skillId === 710128 ? 6 : 1);
  return {
    gearPhys: pct(rate('MDTS', 'EQUIP_MDTS_EXDAMRATE_SNAPSHOT') + rate('XJWW', 'XJWW_EXDAMRATE_SNAPSHOT') +
      rate('SCSZX', 'EQUIP_SCSZX_EXDAMRATE_SNAPSHOT')),
    // MSAHQ is not divided by 10000 in the Lua
    gearMag: pct(rate('WZHY', 'EQUIP_WZHY_EXDAMRATE_SNAPSHOT')) / wzhySplit(script, skillId, level) +
      rate('MSAHQ', 'EQUIP_MSAHQ_EXDAMRATE_SNAPSHOT') + zhns,
  };
}

/** Extra damage from the gear rates, from the ATK and MATK the script ends up with. */
export const gearDamage = (m: DamageModifiers): number =>
  (m.gearPhys ?? 0) * (2 * m.atk + m.wuqiAtk) + (m.gearMag ?? 0) * (m.matk + m.wuqiMatk);
