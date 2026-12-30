import { Attr } from '../../../models/attr';
import { Combatant } from '../../../models/combat.models';
import { SkillEntry } from '../../../models/master-data.models';
import { AttrSheet } from '../../attr-sheet';
import { DamageModifiers, buildModifiers, petGlobalFactors } from '../damage-modifiers';
import { resolveFormula } from '../damage-formulas';
import { FormulaContext, SkillInput } from '../formula';
import { gearRates } from '../gear-damage';
import { SPECIAL_FORMULAS } from './index';

// Hand-built inputs. Generic physical with these values: (2*100 + 200) * 2 * 0.5 * 1 - 20 = 380, + 10 + 5 = 395.
const M: DamageModifiers = {
  pvp: false, attackElement: 0, atk: 100, weaponAtk: 200, wuqiAtk: 200, size: 1, sizeInc: 0, race: 0, element: 1,
  elementBonus: 1, def: 0.5, defFlat: 20, npc: 1, matk: 300, weaponMatk: 100, wuqiMatk: 100, mdef: 0.5, mdefFlat: 10, npcMagic: 1,
  additionalAtk: 5, additionalMatk: 7, floatMin: 0.97, floatMax: 1.03, critMultiplier: 1.5,
};
const S: SkillInput = { skillPer: 2, skillNum: 10 };

function unit(set: Record<number, number> = {}, extra: Partial<Combatant> = {}): Combatant {
  const attrs = new AttrSheet();
  for (const [k, v] of Object.entries(set)) attrs.set(+k, v);
  return { kind: 'monster', name: 'u', attrs, level: 50, job: 0, race: 0, size: 0, element: 0, weaponType: 0,
    weaponElement: 0, isBoss: false, ...extra };
}

function ctx(o: { a?: Combatant; t?: Combatant; id?: number; segment?: number; config?: Record<string, number>; state?: Record<string, number> } = {}): FormulaContext {
  const skill = { id: o.id ?? 1, levels: [] } as unknown as SkillEntry;
  return { attacker: o.a ?? unit(), target: o.t ?? unit(), skill, level: { level: 1 } as SkillEntry['levels'][0],
    segment: o.segment ?? 0, hits: 1, pvp: false, config: o.config ?? {}, state: o.state ?? {} };
}

const f = (script: string) => {
  const r = SPECIAL_FORMULAS.find((x) => x.script === script);
  if (!r) throw new Error(script);
  return r;
};

describe('special damage scripts', () => {
  it('registers every script once and resolves it without approximation', () => {
    const names = SPECIAL_FORMULAS.map((x) => x.script);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBe(74); // 54 player-skill scripts + 2 pet attack scripts + 18 monster scripts
    for (const n of names) expect(resolveFormula(n, 1).approximated).toBe(false);
  });

  it('PhysicalSkillCalcStr: ratio x (1 + STR/500)', () => {
    // per 2 x 1.2 = 2.4; 400 x 2.4 x 0.5 - 20 = 460; + 10 + 5
    expect(f('PhysicalSkillCalcStr').raw(M, S, 1, ctx({ a: unit({ [Attr.STR_FINAL]: 100 }) }))).toBeCloseTo(475);
  });

  it('ShieldCommonHMT: ratio x (1 + 1.5 VIT / (VIT + 200))', () => {
    // vit_add 1.75, per 3.5; 400 x 3.5 x 0.5 - 20 = 680; + 15
    expect(f('ShieldCommonHMT').raw(M, S, 1, ctx({ a: unit({ [Attr.VIT_FINAL]: 200 }) }))).toBeCloseTo(695);
  });

  it('OccultImpaction: ratio + target DEF / 200', () => {
    // per 2.5; 400 x 2.5 x 0.5 - 20 = 480; + 15
    expect(f('OccultImpaction').raw(M, S, 1, ctx({ t: unit({ [Attr.DEF]: 100 }) }))).toBeCloseTo(495);
  });

  it('LianCiGongJi: x3 vs Large', () => {
    expect(f('LianCiGongJi').raw(M, S, 1, ctx({ t: unit({}, { size: 1 }) }))).toBeCloseTo(395 * 3);
  });

  it('ClashingSpiral: weapon size 1.25 vs Small', () => {
    // (200 + 200 x 1.25) x 2 x 0.5 - 20 = 430; + 15
    expect(f('ClashingSpiral').raw(M, S, 1, ctx({ t: unit({}, { size: 2 }) }))).toBeCloseTo(445);
  });

  it('HolyCross / HolyCrossHMT: weapon type 5 doubles the ratio, no soft DEF', () => {
    const c = ctx({ a: unit({}, { weaponType: 5 }) });
    // 400 x 4 = 1600 (no DEF at all); HMT: 400 x 4 x 0.5 = 800; both + 15
    expect(f('HolyCross').raw(M, S, 1, c)).toBeCloseTo(1615);
    expect(f('HolyCrossHMT').raw(M, S, 1, c)).toBeCloseTo(815);
  });

  it('StableElementDamage: flat x (min(45, lv) - 10) + 50', () => {
    // 22 x 35 + 50 = 820; 820 - 20 = 800; + 5
    expect(f('StableElementDamage').raw(M, { skillPer: 0, skillNum: 22 }, 1, ctx())).toBeCloseTo(805);
  });

  it('AsuraStrikeHMT: ratio x (160 + SP/20) / 10 without DEF%', () => {
    // per (160 + 20) x 2 / 10 = 36; 400 x 36 - 20 = 14380; + 15
    expect(f('AsuraStrikeHMT').raw(M, S, 1, ctx({ a: unit({ [Attr.MAX_SP_FINAL]: 400 }) }))).toBeCloseTo(14395);
  });

  it('ShanDianChongJi: (80 + 2DEX/3 + INT + ATK) with element capped at 1.3, no DEF in PvE', () => {
    // 80 + 60 + 60 + 100 = 300; x 1.3 x 2 = 780; + 10 + 5
    const c = ctx({ a: unit({ [Attr.DEX_FINAL]: 90, [Attr.INT_FINAL]: 60 }), id: 710125 });
    expect(f('ShanDianChongJi').raw({ ...M, element: 1.5 }, S, 1, c)).toBeCloseTo(795);
  });

  it('LieYingTuJi2: ratio + DEX x 0.15 and crit with pro 1 / para 1', () => {
    // per 2 + 15 = 17; 400 x 17 x 0.5 - 20 = 3380; + 15
    const c = ctx({ a: unit({ [Attr.DEX_FINAL]: 100, [Attr.CRI_FINAL]: 50 }), t: unit({ [Attr.CRI_RES_FINAL]: 10 }) });
    expect(f('LieYingTuJi2').raw(M, S, 1, c)).toBeCloseTo(3395);
    expect(f('LieYingTuJi2').critChance!(c)).toBeCloseTo(0.41); // (50 + 1 - 10) / 100
  });

  it('GrandCross: half of ATK x DEF%, weapon x DEF%, MATK x MDEF%', () => {
    // (100 x 0.5 + 200 x 0.5 + 400 x 0.5) / 2 = 175; x 2 = 350 - 20 = 330; + 10 + 5 + 7
    expect(f('GrandCross').raw(M, S, 1, ctx())).toBeCloseTo(352);
  });

  it('SoulDestroyerHMT: physical part + INT part, no table flat', () => {
    // phys 400 x 2 x 0.5 x (1 + 0.1) - 20 = 420; magic 100 x 2 x 5 x 0.5 x (1 + 0.2) - 10 = 590; + 5
    expect(f('SoulDestroyerHMT').raw(M, S, 1, ctx({ a: unit({ [Attr.INT_FINAL]: 100 }) }))).toBeCloseTo(1015);
  });

  it('Holyzhaohuan: flat 40, table flat is a bonus vs Undead', () => {
    const s = { skillPer: 2, skillNum: 1000 };
    // 800 x 0.5 x 1.1 - 10 = 430; + 40 + 7
    expect(f('Holyzhaohuan').raw(M, s, 1, ctx({ t: unit({}, { element: 9 }) }))).toBeCloseTo(477);
    // 800 x 0.5 - 10 = 390; + 47
    expect(f('Holyzhaohuan').raw(M, s, 1, ctx())).toBeCloseTo(437);
  });

  it('ZhuanShengShu: only Undead takes damage', () => {
    // 800 x 0.5 - 10 = 390; + 10 + 7
    expect(f('ZhuanShengShu').raw(M, S, 1, ctx({ t: unit({}, { element: 9 }) }))).toBeCloseTo(407);
    expect(f('ZhuanShengShu').raw(M, S, 1, ctx())).toBe(0);
  });

  it('ShuangBeiTouZhi: Stalker uses ATK, echo parts need Double Cast', () => {
    const a = unit({}, { job: 5202 });
    // (100 + 200) x 2 x 0.5 - 10 = 290; + 10 + 7
    expect(f('ShuangBeiTouZhi').raw(M, S, 1, ctx({ a }))).toBeCloseTo(307);
    expect(f('ShuangBeiTouZhi').raw(M, S, 1, ctx({ a, segment: 1 }))).toBe(0);
  });

  it('ErDaoLianJi: half weapon ATK', () => {
    // weapon 200 - 160 / 2 = 120; (200 + 120) x 2 x 0.5 - 20 = 300; + 15
    expect(f('ErDaoLianJi').raw({ ...M, wuqiAtk: 160 }, S, 1, ctx())).toBeCloseTo(315);
  });

  it('QiangSuanHuoYanPingHMT: target VIT / vitpara and STR / 100 ratio', () => {
    // vitPara 1 + 95/190 = 1.5; per 2 + 1.5 = 3.5; 400 x 1.5 x 3.5 x 0.5 - 20 = 1030; + 15
    const c = ctx({ a: unit({ [Attr.STR_FINAL]: 150 }), t: unit({ [Attr.VIT_FINAL]: 95 }), id: 620216, config: { vitpara: 190 } });
    expect(f('QiangSuanHuoYanPingHMT').raw(M, S, 1, c)).toBeCloseTo(1045);
  });

  it('YinSuTouZhi: crit only from config cripro/cripara', () => {
    const a = unit({ [Attr.CRI_FINAL]: 80 }), t = unit({ [Attr.CRI_RES_FINAL]: 20 });
    expect(f('YinSuTouZhi').critChance!(ctx({ a, t }))).toBe(0);
    // (80 x 0.5 + 10 - 20) / 100
    expect(f('YinSuTouZhi').critChance!(ctx({ a, t, config: { cripro: 10, cripara: 5000 } }))).toBeCloseTo(0.3);
  });

  it('StaveCrasher: MATK against physical DEF', () => {
    // 400 x 2 x 0.5 - 20 = 380; + 10 + 7
    expect(f('StaveCrasher').raw(M, S, 1, ctx())).toBeCloseTo(397);
  });

  describe('combat state inputs', () => {
    const a = unit({ [Attr.CRI_FINAL]: 80 }), t = unit({ [Attr.CRI_RES_FINAL]: 20 });
    const crit = (script: string, state: Record<string, number>, id = 1, config = {}) =>
      f(script).critChance!(ctx({ a, t, id, state, config }));

    it('buff-gated crit scripts read the para their buff grants', () => {
      expect(crit('YouXiaSkillCalcCri', {})).toBe(0);
      expect(crit('YouXiaSkillCalcCri', { critBuff: 1 })).toBeCloseTo(0.28); // (80 x 0.6 - 20) / 100
      expect(crit('YouXiaSkillCalcCri', { critBuff: 1, critUpBuff: 1 })).toBeCloseTo(0.6);
      expect(crit('ReLiPenSheCalcCri', { critBuff: 1 })).toBe(0);
      expect(crit('ReLiPenSheCalcCri', { critBuff: 1, targetMark: 1 })).toBeCloseTo(0.28);
      expect(crit('ReLiPenSheCalcCri', { critBuff: 1, targetMark: 1, critUpBuff: 1 })).toBeCloseTo(0.36);
      expect(crit('JiSuChuoCi', { critBuff: 1 })).toBeCloseTo(0.36);
      expect(crit('HuangJiaWeiShiSkillCalcCri', { critBuff: 1 })).toBe(0);
      expect(crit('HuangJiaWeiShiSkillCalcCri', { critBuff: 1 }, 220315)).toBeCloseTo(0.6);
      expect(crit('XiuLuoSkillCalcCri', { critBuff: 1 }, 320304)).toBeCloseTo(0.6);
      expect(crit('AnCiCalcCri', { critBuff: 1 })).toBeCloseTo(0.6);
    });

    it('ShenHongQieGe: crit only with buff 4102412', () => {
      const config = { cripro: 0, cripara: 10000 };
      expect(crit('ShenHongQieGe', {}, 1, config)).toBe(0);
      expect(crit('ShenHongQieGe', { redCutBuff: 1 }, 1, config)).toBeCloseTo(0.6);
    });

    it('ZhaDanLaJiao / ShuShiMagicCri: stacks x 0.8, +5 stacks with buff 4203127, crit with buff 8510', () => {
      expect(f('ZhaDanLaJiao').raw(M, S, 1, ctx({ state: { chiliStacks: 2 } }))).toBeCloseTo(407 * 2 * 0.8);
      expect(f('ZhaDanLaJiao').raw(M, S, 1, ctx({ state: { chiliStacks: 2, chiliPlus: 1 } }))).toBeCloseTo(407 * 7 * 0.8);
      expect(crit('ZhaDanLaJiao', { chiliCrit: 1 })).toBeCloseTo(0.6);
      expect(crit('ShuShiMagicCri', { chiliCrit: 1 })).toBeCloseTo(0.6);
    });

    it('ChainCrushCombo: +15% ratio per sphere above 2', () => {
      // per 2 x 1.3 = 2.6; 400 x 2.6 x 0.5 - 20 = 500; + 15
      expect(f('ChainCrushCombo').raw(M, S, 1, ctx({ state: { spheres: 4 } }))).toBeCloseTo(515);
      expect(f('ChainCrushCombo').raw(M, S, 1, ctx())).toBeCloseTo(395);
    });

    it('LingHunBaoFaCalc: part N needs N + 1 spirits, x1.25 vs White Imprison', () => {
      expect(f('LingHunBaoFaCalc').raw(M, S, 1, ctx({ segment: 2, state: { spirits: 2 } }))).toBe(0);
      expect(f('LingHunBaoFaCalc').raw(M, S, 1, ctx({ segment: 2, state: { spirits: 3 } }))).toBeCloseTo(407);
      expect(f('LingHunBaoFaCalc').raw(M, S, 1, ctx({ state: { whiteImprison: 1 } }))).toBeCloseTo(407 * 1.25);
    });

    it('ShenPan: part buffs and element doubling', () => {
      expect(f('ShenPan').raw(M, S, 1, ctx({ segment: 1 }))).toBe(0);
      expect(f('ShenPan').raw(M, S, 1, ctx({ segment: 1, state: { judexPart1: 1 } }))).toBeCloseTo(407);
      expect(f('ShenPan').raw(M, S, 1, ctx({ state: { judexSplit: 1 } }))).toBeCloseTo(203.5);
      expect(f('ShenPan').raw(M, S, 1, ctx({ segment: 2, state: { judexSplit: 1 } }))).toBeCloseTo(407);
      // element 1.5 -> 2: 400 x 2 x 2 x 0.5 - 10 = 790; + 17
      expect(f('ShenPan').raw({ ...M, element: 1.5 }, S, 1, ctx({ state: { judexElement: 1 } }))).toBeCloseTo(807);
    });

    it('ShuangBeiTouZhi / SNShuangBeiTouZhi: echo parts', () => {
      const dc = unit({}, { job: 5202, fightTemp: { BELLUZ_7702_DAMUP: 2000 } });
      // DAMPer 0.5 + 0.25 PvE
      expect(f('ShuangBeiTouZhi').raw(M, S, 1, ctx({ a: dc, segment: 1, state: { doubleCastLv: 10 } }))).toBeCloseTo(307 * 0.75);
      expect(f('ShuangBeiTouZhi').raw(M, S, 1, ctx({ a: dc, segment: 2, state: { doubleCastLv: 10 } }))).toBe(0);
      expect(f('ShuangBeiTouZhi').raw(M, S, 1, ctx({ a: dc, segment: 2, state: { doubleCastLv: 10, belluzEcho: 1 } })))
        .toBeCloseTo(307 * 0.3);
      expect(f('SNShuangBeiTouZhi').raw(M, S, 1, ctx({ segment: 1, state: { echoLv: 2 } }))).toBeCloseTo(407 * 0.25);
      expect(f('SNShuangBeiTouZhi').raw(M, S, 1, ctx({ segment: 2, state: { echoLv: 2 } }))).toBe(0);
    });

    it('MagicSkillCalcShengQiang: part 0 of 420310 needs the owner buff', () => {
      expect(f('MagicSkillCalcShengQiang').raw(M, S, 1, ctx({ id: 420310 }))).toBe(0);
      expect(f('MagicSkillCalcShengQiang').raw(M, S, 1, ctx({ id: 420310, state: { ownerBuff: 1 } }))).toBeCloseTo(407);
    });

    it('current SP % for Asura Strike, Void Bolt and Weaken Mind', () => {
      // SP 200: per (160 + 10) x 2 / 10 = 34; 400 x 34 - 20 = 13580; + 15
      const asura = ctx({ a: unit({ [Attr.MAX_SP_FINAL]: 400 }), state: { spPct: 50 } });
      expect(f('AsuraStrikeHMT').raw(M, S, 1, asura)).toBeCloseTo(13595);
      // SP 5000: per 2 + 4 = 6; 400 x 6 x 0.5 - 10 = 1190; + 17
      const voidBolt = ctx({ a: unit({ [Attr.MAX_SP_FINAL]: 10000 }), state: { spPct: 50 } });
      expect(f('XuWuZhiJian').raw(M, S, 1, voidBolt)).toBeCloseTo(1207);
      // target at 25%: per 2 x 1.75 = 3.5; 400 x 3.5 x 0.5 - 10 = 690; + 17
      const weaken = ctx({ t: unit({ [Attr.MAX_SP_FINAL]: 1000 }), state: { targetSpPct: 25 } });
      expect(f('JingShenHaoRuo').raw(M, S, 1, weaken)).toBeCloseTo(707);
    });
  });
});

describe('game client 1.2.3.153 and 1.2.3.158 rules', () => {
  const generic = (script: string, type: number) => resolveFormula(script, type).formula!;

  it('each script counts its own gear rates', () => {
    const gear = { EQUIP_MDTS_EXDAMRATE_SNAPSHOT: 1000, XJWW_EXDAMRATE_SNAPSHOT: 500, EQUIP_WZHY_EXDAMRATE_SNAPSHOT: 2000, EQUIP_ZHNS_EXDAMRATE: 47000 };
    const rates = (script: string, id = 1) => gearRates(script, id, 1, gear);
    const [canCri, phys, magic, stone, blade, none] = [rates('PhysicalSkillCalcCanCri'), rates('PhysicalSkillCalc'), rates('MagicSkillCalc'),
      rates('MagicSkillCalc', 410208), rates('PhysicalSkillCalc', 510209), rates('AsuraStrikeHMT')];
    expect(canCri).toEqual({ gearPhys: 0.05, gearMag: 0 });
    expect(phys.gearPhys).toBeCloseTo(0.15);
    expect(phys.gearMag).toBeCloseTo(0.2); // only what is above 450%
    expect(magic).toEqual({ gearPhys: 0.05, gearMag: 0.2 });
    expect(stone.gearMag).toBeCloseTo(0.04);
    expect([blade, none]).toEqual([{ gearPhys: 0, gearMag: 0 }, { gearPhys: 0, gearMag: 0 }]);
    // (400 x 2 + 0.05 x (2 x 100 + 200)) x 0.5 - 20 = 390; + 15
    expect(generic('PhysicalSkillCalcCanCri', 1).raw({ ...M, ...canCri }, S, 1, ctx())).toBeCloseTo(405);
  });

  it('1.2.3.158 skill rules: Concentrate Pierce, R.I.P. in PvP, Cart Ram, Raging Palm Strike', () => {
    const base = 400 * 0.5; // one point of ratio is worth 200 here, then - 20 + 15
    const crit = generic('PhysicalSkillCalcCanCri', 1), skill = generic('PhysicalSkillCalc', 1);
    const a = unit({ [Attr.MAX_HP_FINAL]: 100000, [Attr.DEX_FINAL]: 175, [Attr.STR_FINAL]: 200 });
    const t = unit({ [Attr.DEX_FINAL]: 100 });
    expect(crit.raw(M, S, 1, ctx({ a, id: 220213 }))).toBeCloseTo(4 * base - 5);
    expect(crit.raw(M, S, 1, ctx({ a, t, id: 900119 }))).toBeCloseTo(2 * base - 5);
    expect(crit.raw(M, S, 1, { ...ctx({ a, t, id: 900119 }), pvp: true })).toBeCloseTo(2.5 * base - 5);
    expect(skill.raw(M, S, 1, ctx({ a, id: 610205, state: { cartWeight: 5000 } }))).toBeCloseTo(2 * 1.2 * 1.2 * base - 5);
    expect([0, 1, 2].map((segment) => skill.raw(M, S, 1, ctx({ id: 320207, segment })))).toEqual([0, 395, 0]);
  });

  it('a Stalker casts copied spells with ATK', () => {
    // ATK 100 + weapon 200 in place of MATK 300 + 100: 300 x 2 x 0.5 - 10 = 290; + 17
    expect(generic('MagicSkillCalc', 2).raw(M, S, 1, ctx({ a: unit({}, { job: 5203 }), id: 520242 }))).toBeCloseTo(307);
  });

  it('pets have their own chain: 70% / 30% against players, PvE DMG Bonus against monsters', () => {
    const pet = unit({ [Attr.PVE_DAM]: 8000, [Attr.PET_IGNORE_PVP_RES]: 1000, [Attr.DEEPEN_FINAL]: 9000 }, { kind: 'pet' });
    const total = (t: Combatant, kind: 'normal' | 'magic') => petGlobalFactors(pet, t, kind).reduce((p, x) => p * x.value, 1);
    expect(total(unit({}, { kind: 'player' }), 'normal')).toBeCloseTo(0.77);
    expect(total(unit({}, { kind: 'player' }), 'magic')).toBeCloseTo(0.33);
    expect(total(unit(), 'normal')).toBeCloseTo(1.65);
  });

  it('MagicSkillCalc: Napalm Vulcan (410210) ratio + min(VIT, 200) / 100, other skills unchanged', () => {
    const a = unit({ [Attr.VIT_FINAL]: 250 });
    // per 2 + 2 = 4; 400 x 4 x 0.5 - 10 = 790; + 17
    expect(generic('MagicSkillCalc', 2).raw(M, S, 1, ctx({ a, id: 410210 }))).toBeCloseTo(807);
    expect(generic('MagicSkillCalc', 2).raw(M, S, 1, ctx({ a, id: 400006 }))).toBeCloseTo(407);
  });

  it('ShieldCommonHMT: SHIELD_SKILLPER_ADD joins the ratio before the VIT factor; ShieldCommon ignores it', () => {
    const a = unit({ [Attr.VIT_FINAL]: 200 }, { fightTemp: { SHIELD_SKILLPER_ADD: 10000 } });
    // (2 + 1) x 1.75 = 5.25; 400 x 5.25 x 0.5 - 20 = 1030; + 15
    expect(f('ShieldCommonHMT').raw(M, S, 1, ctx({ a }))).toBeCloseTo(1045);
    expect(f('ShieldBoomerangHMT').raw(M, S, 1, ctx({ a }))).toBeCloseTo(1045);
    // no VIT factor and no add: 400 x 2 x 0.5 - 20 = 380; + 15
    expect(f('ShieldCommon').raw(M, S, 1, ctx({ a }))).toBeCloseTo(395);
  });

  it('SoulDestroyerMixedMagic: half ATK into MATK, ratio + min(INT/100 + STR/200, 2.5), MDEF path', () => {
    // MATK 300 + 50 = 350, weapon 100 + 100 = 200; per 2 + 1.5 = 3.5; 550 x 3.5 x 0.5 - 10 = 952.5; + 17
    const a = unit({ [Attr.INT_FINAL]: 100, [Attr.STR_FINAL]: 100 });
    expect(f('SoulDestroyerMixedMagic').raw(M, S, 1, ctx({ a }))).toBeCloseTo(969.5);
    // INT 300: 3 capped at 2.5; per 4.5; 550 x 4.5 x 0.5 - 10 = 1227.5; + 17
    expect(f('SoulDestroyerMixedMagic').raw(M, S, 1, ctx({ a: unit({ [Attr.INT_FINAL]: 300 }) }))).toBeCloseTo(1244.5);
    // EQUIP_YCDJ_INTLIMIT 5000 raises the cap to 3.0: per 5; 550 x 5 x 0.5 - 10 = 1365; + 17
    const capped = unit({ [Attr.INT_FINAL]: 300 }, { fightTemp: { EQUIP_YCDJ_INTLIMIT: 5000 } });
    expect(f('SoulDestroyerMixedMagic').raw(M, S, 1, ctx({ a: capped }))).toBeCloseTo(1382);
  });

  it('PvP compresses only the weapon part; refine ATK/MATK stay whole (DC:1431-1436)', () => {
    const p = unit({ [Attr.WEAPON_ATK_FINAL]: 300, [Attr.TOTAL_REFINE]: 100, [Attr.WEAPON_MATK_FINAL]: 300, [Attr.TOTAL_MREFINE]: 80 },
      { kind: 'player', level: 30 });
    const m = buildModifiers(p, unit({}, { kind: 'player' }), 0);
    expect(m.wuqiAtk).toBeLessThan(300);
    expect(m.weaponAtk - m.wuqiAtk).toBeCloseTo(100);
    expect(m.wuqiMatk).toBeLessThan(300);
    expect(m.weaponMatk - m.wuqiMatk).toBeCloseTo(80);
    // PvE: nothing compressed
    const pve = buildModifiers(p, unit(), 0);
    expect([pve.wuqiAtk, pve.weaponAtk]).toEqual([300, 400]);
  });

  describe('falcon scripts (ShanDianChongJi_Archer / _Sonic)', () => {
    // DEX 100, LUK 50, refine 10, Steel Crow Lv.5 (ATKper 0.35); M = 1, W = 2 x 100 + 200 = 400
    const hunter = unit(
      { [Attr.DEX_FINAL]: 100, [Attr.LUK_FINAL]: 50, [Attr.REFINE]: 10, [Attr.CRI_FINAL]: 400 },
      { skillLevels: { 710107: 5, 710207: 5 } },
    );

    it('Blitz Beat: lightning (no DEF in PvE) + Steel Crow part x DEF; the table ratio is not used', () => {
      // lightning (1100 + 200 + 33) x 0.5 = 666.5; steel 0.35 x 400 = 140 x 0.5 = 70; + 10 + 5
      expect(f('ShanDianChongJi_Archer').raw(M, S, 1, ctx({ a: hunter, id: 710125 }))).toBeCloseTo(751.5);
      expect(f('ShanDianChongJi_Archer').raw(M, { ...S, skillPer: 9 }, 1, ctx({ a: hunter, id: 710125 }))).toBeCloseTo(751.5);
    });

    it('Sonic Blast: lightning x (1 + 0.2 Lv), Steel Crow part x half of that', () => {
      // 666.5 x 1.2 = 799.8; 140 x 0.6 = 84 x 0.5 = 42; + 15
      expect(f('ShanDianChongJi_Archer_Sonic').raw(M, S, 1, ctx({ a: hunter, id: 710212 }))).toBeCloseTo(856.8);
    });

    it('crits only with buff 4048: CRIT / 4 vs CRIT RES; Burst Claw adds crit damage (+15% in PvE)', () => {
      const c = ctx({ a: hunter, id: 710125 });
      expect(f('ShanDianChongJi_Archer').critChance!(c)).toBe(0);
      expect(f('ShanDianChongJi_Archer').critChance!(ctx({ a: hunter, id: 710125, state: { falconCrit: 1 } }))).toBeCloseTo(1);
      // Burst Claw Lv.5: 500 + 1000 + 1500 = 3000 -> 1.5 x 1.3
      expect(f('ShanDianChongJi_Archer').critMultiplier!(M, c)).toBeCloseTo(1.95);
    });
  });
});
