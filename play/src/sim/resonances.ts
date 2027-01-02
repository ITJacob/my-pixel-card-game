import type { Battle, Unit } from './types.js';

export interface FactionResonanceMark {
  category: string;
  ticks: number;
}

export interface FactionResonanceTier {
  threshold: 2 | 3;
  summary: string;
  // Optional start-of-battle components (only used alongside ongoing passives)
  maxHpBonus?: number;
  startMarks?: readonly FactionResonanceMark[];
  // Ongoing / triggered mechanics
  nightHellDmgPct?: number;
  onPhaseShift?: { shield: number; shieldTicks: number; energy: number; gauge?: number };
  closeRangeDmgPct?: { maxDist: number; pct: number };
  onKill?: { gauge: number; energy: number; mark?: FactionResonanceMark };
  debuffedTargetDmgPct?: number;
  onSkillCastTargetGaugeDrain?: number;
  rateBonus?: number;
  everyNCasts?: { every: number; gauge: number; energy: number; cdDelta?: number };
  onSkillCastSelfShield?: { amount: number; ticks: number };
  allyZoneDmgPct?: number;
  everyNActions?: { every: number; heal: number; shield?: number; shieldTicks?: number; gauge: number; energy: number };
  sustainBonusPct?: number;
  periodicRegen?: { interval: number; missingHpPct: number; minHeal: number };
  periodicEnergy?: { interval: number; amount: number };
  highEnergyDmgPct?: { minEnergy: number; pct: number };
  onDamagedReflect?: number;
  lowHpDmgReducePct?: { belowPct: number; pct: number };
}

export interface FactionResonanceDef {
  faction: string;
  title: string;
  tiers: readonly [FactionResonanceTier, FactionResonanceTier];
}

export interface ActiveFactionResonance {
  faction: string;
  title: string;
  count: number;
  activeTier: FactionResonanceTier | null;
  nextThreshold: number | null;
  def: FactionResonanceDef;
}

export const FACTION_RESONANCES: readonly FactionResonanceDef[] = [
  {
    faction: '派系·壹',
    title: '终末清算',
    tiers: [
      {
        threshold: 2,
        nightHellDmgPct: 12,
        onPhaseShift: { shield: 18, shieldTicks: 8, energy: 1 },
        summary: '对生命低于 50% 的敌人或黑夜/炼狱中非反伤造伤 +12%；进入黑夜或炼狱时获 18 点护盾（8 拍）与能量 +1',
      },
      {
        threshold: 3,
        nightHellDmgPct: 22,
        onPhaseShift: { shield: 30, shieldTicks: 10, energy: 1, gauge: 18 },
        summary: '对生命低于 50% 的敌人或黑夜/炼狱中非反伤造伤 +22%；进入黑夜或炼狱时获 30 点护盾（10 拍）、能量 +1 与量表 +18',
      },
    ],
  },
  {
    faction: '派系·贰',
    title: '冲突升温',
    tiers: [
      {
        threshold: 2,
        closeRangeDmgPct: { maxDist: 2, pct: 10 },
        onKill: { gauge: 18, energy: 1 },
        summary: '对距离 ≤ 2 格的敌人非反伤造伤 +10%；击杀敌方英雄后自拉条 +18 并回复能量 +1',
      },
      {
        threshold: 3,
        closeRangeDmgPct: { maxDist: 2, pct: 18 },
        onKill: { gauge: 28, energy: 1, mark: { category: 'empower', ticks: 4 } },
        summary: '对距离 ≤ 2 格的敌人非反伤造伤 +18%；击杀敌方英雄后自拉条 +28、回复能量 +1 并获 4 拍强击',
      },
    ],
  },
  {
    faction: '派系·叁',
    title: '法条补丁',
    tiers: [
      {
        threshold: 2,
        debuffedTargetDmgPct: 10,
        onSkillCastTargetGaugeDrain: 8,
        summary: '对带有负面状态的敌人非反伤造伤 +10%；施放技能或天赋命中敌方时使主目标量表 -8',
      },
      {
        threshold: 3,
        debuffedTargetDmgPct: 18,
        onSkillCastTargetGaugeDrain: 14,
        startMarks: [{ category: 'immune', ticks: 6 }],
        summary: '对带有负面状态的敌人非反伤造伤 +18%；施放技能或天赋命中敌方时使主目标量表 -14，开局另获 6 拍免控护膜',
      },
    ],
  },
  {
    faction: '派系·肆',
    title: '借期',
    tiers: [
      {
        threshold: 2,
        rateBonus: 2,
        everyNCasts: { every: 2, gauge: 14, energy: 1 },
        summary: '行动条增速常驻 +2；每施放 2 次技能或天赋，自拉条 +14 并回复能量 +1',
      },
      {
        threshold: 3,
        rateBonus: 4,
        everyNCasts: { every: 2, gauge: 22, energy: 1, cdDelta: -1 },
        summary: '行动条增速常驻 +4；每施放 2 次技能或天赋，自拉条 +22、回复能量 +1 且其余技能冷却 -1 拍',
      },
    ],
  },
  {
    faction: '派系·伍',
    title: '知识税',
    tiers: [
      {
        threshold: 2,
        onSkillCastSelfShield: { amount: 10, ticks: 6 },
        allyZoneDmgPct: 12,
        summary: '每次施放技能或天赋自获 10 点护盾（6 拍）；战场存在己方格域时非反伤造伤 +12%',
      },
      {
        threshold: 3,
        onSkillCastSelfShield: { amount: 18, ticks: 8 },
        allyZoneDmgPct: 22,
        summary: '每次施放技能或天赋自获 18 点护盾（8 拍）；战场存在己方格域时非反伤造伤 +22%',
      },
    ],
  },
  {
    faction: '派系·陆',
    title: '命运开门',
    tiers: [
      {
        threshold: 2,
        everyNActions: { every: 3, heal: 16, gauge: 16, energy: 1 },
        summary: '每累计 3 次出手触发命运垂青：回复 16 点生命、自拉条 +16 并回复能量 +1',
      },
      {
        threshold: 3,
        everyNActions: { every: 3, heal: 26, shield: 16, shieldTicks: 6, gauge: 24, energy: 1 },
        summary: '每累计 3 次出手触发命运垂青：回复 26 点生命、获 16 点护盾（6 拍）、自拉条 +24 并回复能量 +1',
      },
    ],
  },
  {
    faction: '派系·柒',
    title: '以血养命',
    tiers: [
      {
        threshold: 2,
        sustainBonusPct: 15,
        periodicRegen: { interval: 10, missingHpPct: 8, minHeal: 10 },
        summary: '受到的治疗与护盾量 +15%；每 10 拍自动回复已损失生命的 8%（至少 10 点）',
      },
      {
        threshold: 3,
        sustainBonusPct: 28,
        periodicRegen: { interval: 8, missingHpPct: 12, minHeal: 16 },
        summary: '受到的治疗与护盾量 +28%；每 8 拍自动回复已损失生命的 12%（至少 16 点）',
      },
    ],
  },
  {
    faction: '派系·捌',
    title: '按序创世',
    tiers: [
      {
        threshold: 2,
        periodicEnergy: { interval: 8, amount: 1 },
        highEnergyDmgPct: { minEnergy: 6, pct: 12 },
        summary: '每 8 拍为该派系全员额外回复能量 +1；自身能量 ≥ 6 时非反伤造伤 +12%',
      },
      {
        threshold: 3,
        periodicEnergy: { interval: 5, amount: 1 },
        highEnergyDmgPct: { minEnergy: 6, pct: 22 },
        summary: '每 5 拍为该派系全员额外回复能量 +1；自身能量 ≥ 6 时非反伤造伤 +22%',
      },
    ],
  },
  {
    faction: '派系·玖',
    title: '债务反照',
    tiers: [
      {
        threshold: 2,
        maxHpBonus: 25,
        onDamagedReflect: 6,
        lowHpDmgReducePct: { belowPct: 50, pct: 12 },
        summary: '最大生命 +25；每拍首次受敌方直伤时反震攻击者 6 点伤害，自身生命低于 50% 时所受非反伤直伤 -12%',
      },
      {
        threshold: 3,
        maxHpBonus: 50,
        onDamagedReflect: 10,
        lowHpDmgReducePct: { belowPct: 50, pct: 20 },
        summary: '最大生命 +50；每拍首次受敌方直伤时反震攻击者 10 点伤害，自身生命低于 50% 时所受非反伤直伤 -20%',
      },
    ],
  },
];

const RESONANCE_BY_FACTION = new Map<string, FactionResonanceDef>(
  FACTION_RESONANCES.map((def) => [def.faction, def]),
);

export function factionResonanceById(faction: string): FactionResonanceDef | undefined {
  return RESONANCE_BY_FACTION.get(faction);
}

export function unitResonanceTier(battle: Battle, unit: Unit): FactionResonanceTier | null {
  if (unit.isSummon || !unit.def.faction) return null;
  return battle.activeResonances[unit.team]?.[unit.def.faction] ?? null;
}

export function evaluateFactionResonances(factions: ReadonlyArray<string | undefined>): ActiveFactionResonance[] {
  const counts = new Map<string, number>();
  for (const faction of factions) {
    if (!faction || !RESONANCE_BY_FACTION.has(faction)) continue;
    counts.set(faction, (counts.get(faction) ?? 0) + 1);
  }
  const out: ActiveFactionResonance[] = [];
  for (const def of FACTION_RESONANCES) {
    const count = counts.get(def.faction) ?? 0;
    if (count < 1) continue;
    let activeTier: FactionResonanceTier | null = null;
    for (const tier of def.tiers) {
      if (count >= tier.threshold) activeTier = tier;
    }
    const nextTier = def.tiers.find((tier) => count < tier.threshold) ?? null;
    out.push({
      faction: def.faction,
      title: def.title,
      count,
      activeTier,
      nextThreshold: nextTier?.threshold ?? null,
      def,
    });
  }
  return out;
}
