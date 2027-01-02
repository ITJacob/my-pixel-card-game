import {
  ELITE_IDS, ENEMY_UNITS, FINAL_BOSS_IDS, MID_BOSS_IDS, MINION_IDS, MVP_HEROES,
  anySkillById, enemyUnitById, type EnemyUnitDef,
} from '../sim/content/index.js';
import { describeSkill } from '../sim/describe.js';
import { BOSS_INTERVAL, MAX_ENEMY_UNITS, ROUNDS, isBossRound } from './config.js';
import { derive, SALT } from './seed.js';
import type { EncounterRisk, EnemyFormationKind, EnemyIntel, EnemyUnitIntel } from './types.js';
import type { Cell, Effect, HeroDef, Line, SkillDef, UnitSetup } from '../sim/types.js';

const FRONT_TEMPLATES: Cell[][] = [
  [{ col: 4, row: 5 }, { col: 3, row: 5 }, { col: 5, row: 5 }, { col: 2, row: 5 }, { col: 6, row: 5 }, { col: 4, row: 4 }],
  [{ col: 2, row: 5 }, { col: 6, row: 5 }, { col: 4, row: 5 }, { col: 1, row: 4 }, { col: 7, row: 4 }, { col: 4, row: 4 }],
  [{ col: 3, row: 4 }, { col: 5, row: 4 }, { col: 4, row: 5 }, { col: 2, row: 4 }, { col: 6, row: 4 }, { col: 4, row: 3 }],
];

const BACK_TEMPLATES: Cell[][] = [
  [{ col: 4, row: 2 }, { col: 2, row: 2 }, { col: 6, row: 2 }, { col: 3, row: 1 }, { col: 5, row: 1 }, { col: 4, row: 1 }],
  [{ col: 1, row: 2 }, { col: 7, row: 2 }, { col: 4, row: 1 }, { col: 2, row: 1 }, { col: 6, row: 1 }, { col: 3, row: 2 }],
  [{ col: 3, row: 2 }, { col: 5, row: 2 }, { col: 2, row: 1 }, { col: 6, row: 1 }, { col: 4, row: 2 }, { col: 4, row: 0 }],
];

const FORMATION_LABELS: Record<EnemyFormationKind, string> = {
  swarm: '群怪',
  elite: '精英',
  mixed: '精英+群怪',
  boss: 'Boss',
};

function shuffled<T>(source: readonly T[], seed: number): T[] {
  const list = [...source];
  for (let i = list.length - 1; i > 0; i--) {
    const j = derive(seed, i, SALT.bossOrder) % (i + 1);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function pickMany<T>(source: readonly T[], count: number, seed: number, round: number, salt: number, unique = false): T[] {
  const pool = [...source];
  const out: T[] = [];
  for (let i = 0; i < count; i++) {
    if (!pool.length) pool.push(...source);
    const idx = derive(seed, round * 31 + i, salt) % pool.length;
    out.push(unique ? pool.splice(idx, 1)[0] : pool[idx]);
  }
  return out;
}

function scaleInt(value: number, pct: number): number {
  return Math.max(1, Math.round((value * pct) / 100));
}

function scaleParamsForRound(round: number, risk: EncounterRisk): { hpPct: number; atkPct: number; dmgPct: number } {
  const t = Math.max(0, Math.min(1, (round - 1) / (ROUNDS - 1)));
  if (risk === 'boss') {
    if (round >= ROUNDS) return { hpPct: 122, atkPct: 118, dmgPct: 115 };
    return {
      hpPct: Math.round(86 + t * 48),
      atkPct: Math.round(86 + t * 36),
      dmgPct: Math.round(86 + t * 34),
    };
  }
  const lateT = round > 10 ? (round - 10) / 40 : 0;
  const hpExtra = Math.round(lateT * 14);
  const offExtra = Math.round(lateT * 10);
  const baseHp = (round === 1 ? 62 : Math.round(68 + t * 62)) + hpExtra;
  const baseAtk = (round === 1 ? 66 : Math.round(72 + t * 50)) + offExtra;
  const baseDmg = (round === 1 ? 65 : Math.round(72 + t * 48)) + offExtra;
  if (risk === 'high') {
    return { hpPct: baseHp + 14, atkPct: baseAtk + 12, dmgPct: baseDmg + 12 };
  }
  return { hpPct: baseHp, atkPct: baseAtk, dmgPct: baseDmg };
}

function bonusGoldFor(round: number, risk: EncounterRisk): number {
  if (risk === 'normal') return 0;
  if (risk === 'boss') return round >= ROUNDS ? 0 : 4;
  if (round <= 10) return 2;
  if (round <= 30) return 3;
  return 4;
}

function extraSkillCount(tier: EnemyUnitDef['tier'], round: number, risk: EncounterRisk): number {
  if (tier === 'minion') return 0;
  if (tier === 'boss') return round >= 20 ? 2 : 1;
  if (round <= 10) return risk === 'high' && round >= 6 ? 1 : 0;
  if (round <= 25) return risk === 'high' ? 2 : 1;
  return 2;
}

function placeUnits(
  defs: EnemyUnitDef[],
  round: number,
  risk: EncounterRisk,
  layoutIdx: number,
): EnemyUnitIntel[] {
  const capped = defs.slice(0, MAX_ENEMY_UNITS);
  const frontCells = [...FRONT_TEMPLATES[layoutIdx % FRONT_TEMPLATES.length]];
  const backCells = [...BACK_TEMPLATES[layoutIdx % BACK_TEMPLATES.length]];
  const used = new Set<string>();
  const takeCell = (line: Line): Cell => {
    const primary = line === 0 ? frontCells : backCells;
    const secondary = line === 0 ? backCells : frontCells;
    for (const pool of [primary, secondary]) {
      while (pool.length) {
        const cell = pool.shift()!;
        const key = `${cell.col},${cell.row}`;
        if (!used.has(key)) {
          used.add(key);
          return cell;
        }
      }
    }
    for (let row = 5; row >= 0; row--) {
      for (let col = 0; col < 9; col++) {
        const key = `${col},${row}`;
        if (!used.has(key)) {
          used.add(key);
          return { col, row };
        }
      }
    }
    return { col: 0, row: 0 };
  };

  const scale = scaleParamsForRound(round, risk);
  return capped.map((def) => {
    const line: Line = def.line === 1 ? 1 : 0;
    const cell = takeCell(line);
    const extras = (def.extraSkills ?? []).slice(0, extraSkillCount(def.tier, round, risk));
    const skills = [def.talent, ...extras];
    if (def.passive && skills.length < 5) skills.push(def.passive);
    return {
      heroId: def.id,
      tier: def.tier,
      col: cell.col,
      row: cell.row,
      line,
      hp: scaleInt(def.hp, scale.hpPct),
      atk: scaleInt(def.atk, scale.atkPct),
      dmgScalePct: scale.dmgPct,
      skillIds: skills.map((s) => s.id),
      policies: skills.map((s) => s.defaultPolicy ?? null),
    };
  });
}

function classifyFormation(defs: EnemyUnitDef[], isBoss: boolean): EnemyFormationKind {
  if (isBoss) return 'boss';
  const hasElite = defs.some((d) => d.tier === 'elite');
  const hasMinion = defs.some((d) => d.tier === 'minion');
  if (hasElite && hasMinion) return 'mixed';
  return hasElite ? 'elite' : 'swarm';
}

function encounterTitle(formation: EnemyFormationKind, defs: EnemyUnitDef[], risk: EncounterRisk): string {
  const lead = defs.find((d) => d.tier === 'boss') ?? defs.find((d) => d.tier === 'elite') ?? defs[0];
  if (formation === 'boss' && lead) return lead.name ?? lead.id;
  if (formation === 'swarm') return risk === 'high' ? '狂潮群阵' : '散兵群阵';
  if (formation === 'elite') return defs.length === 1 ? `${lead?.name ?? '精英'}独战` : `${lead?.name ?? '精英'}战团`;
  return `${lead?.name ?? '精英'}与随从`;
}

function buildSummary(formation: EnemyFormationKind, defs: EnemyUnitDef[], bonusGold: number): string {
  const lead = defs.find((d) => d.tier === 'boss') ?? defs.find((d) => d.tier === 'elite');
  const bonus = bonusGold > 0 ? `，胜奖额外 +${bonusGold} 金` : '';
  if (formation === 'boss' && lead) return `${lead.summary}${bonus}。`;
  if (formation === 'swarm') {
    const counts = new Set(defs.map((d) => d.name)).size;
    return `共 ${defs.length} 名小怪（${counts} 种兵种）抱团推进${bonus}。`;
  }
  if (formation === 'elite') {
    const names = defs.map((d) => d.name).join('、');
    return `精英阵容：${names}${bonus}。`;
  }
  const elites = defs.filter((d) => d.tier === 'elite').length;
  const minions = defs.filter((d) => d.tier === 'minion').length;
  return `${elites} 名精英率 ${minions} 名随从协同作战（${lead?.role ?? '混编'}）${bonus}。`;
}

const EARLY_MINION_IDS = MINION_IDS.slice(0, 8);
const MID_MINION_IDS = MINION_IDS.slice(0, 10);
const EARLY_ELITE_IDS = ELITE_IDS.slice(0, 6);

function pickFormationIds(runSeed: number, round: number, risk: EncounterRisk, optionSalt: number): string[] {
  const roll = derive(runSeed, round, optionSalt) % 100;
  const minionPool = round <= 5 ? EARLY_MINION_IDS : (round <= 10 ? MID_MINION_IDS : MINION_IDS);
  const elitePool = round <= 10 ? EARLY_ELITE_IDS : ELITE_IDS;
  if (round === 1) {
    if (risk === 'normal') return pickMany(EARLY_MINION_IDS.slice(0, 4), 2, runSeed, round, optionSalt + 1);
    return roll < 50
      ? pickMany(EARLY_MINION_IDS, 3, runSeed, round, optionSalt + 2)
      : [pickMany(EARLY_ELITE_IDS, 1, runSeed, round, optionSalt + 3)[0]];
  }
  if (round <= 9) {
    if (risk === 'normal') {
      if (roll < 55) return pickMany(minionPool, round <= 4 ? 2 : 3, runSeed, round, optionSalt + 4);
      if (roll < 82) return pickMany(elitePool, 1, runSeed, round, optionSalt + 5, true);
      return [...pickMany(elitePool, 1, runSeed, round, optionSalt + 6, true), ...pickMany(minionPool, 1, runSeed, round, optionSalt + 7)];
    }
    if (roll < 45) return [...pickMany(elitePool, 1, runSeed, round, optionSalt + 8, true), ...pickMany(minionPool, round <= 5 ? 1 : 2, runSeed, round, optionSalt + 9)];
    if (roll < 75) return pickMany(minionPool, round <= 5 ? 4 : 5, runSeed, round, optionSalt + 10);
    return pickMany(elitePool, 2, runSeed, round, optionSalt + 11, true);
  }
  if (round <= 19) {
    if (risk === 'normal') {
      if (roll < 45) return pickMany(minionPool, 4, runSeed, round, optionSalt + 12);
      if (roll < 80) return [...pickMany(elitePool, 1, runSeed, round, optionSalt + 13, true), ...pickMany(minionPool, 2, runSeed, round, optionSalt + 14)];
      return pickMany(elitePool, 2, runSeed, round, optionSalt + 15, true);
    }
    if (roll < 50) return [...pickMany(elitePool, 1, runSeed, round, optionSalt + 16, true), ...pickMany(minionPool, 3, runSeed, round, optionSalt + 17)];
    if (roll < 80) return pickMany(elitePool, 2, runSeed, round, optionSalt + 18, true);
    return pickMany(minionPool, 6, runSeed, round, optionSalt + 19);
  }
  if (round <= 29) {
    if (risk === 'normal') {
      if (roll < 38) return pickMany(MINION_IDS, 5, runSeed, round, optionSalt + 20);
      if (roll < 78) return [...pickMany(ELITE_IDS, 1, runSeed, round, optionSalt + 21, true), ...pickMany(MINION_IDS, 3, runSeed, round, optionSalt + 22)];
      return [...pickMany(ELITE_IDS, 2, runSeed, round, optionSalt + 23, true), ...pickMany(MINION_IDS, 1, runSeed, round, optionSalt + 24)];
    }
    if (roll < 55) return [...pickMany(ELITE_IDS, 2, runSeed, round, optionSalt + 25, true), ...pickMany(MINION_IDS, 2, runSeed, round, optionSalt + 26)];
    if (roll < 82) return pickMany(ELITE_IDS, 3, runSeed, round, optionSalt + 27, true);
    return [...pickMany(ELITE_IDS, 1, runSeed, round, optionSalt + 28, true), ...pickMany(MINION_IDS, 5, runSeed, round, optionSalt + 29)];
  }
  // 31–49 轮
  if (risk === 'normal') {
    if (roll < 34) return pickMany(MINION_IDS, 6, runSeed, round, optionSalt + 30);
    if (roll < 70) return [...pickMany(ELITE_IDS, 2, runSeed, round, optionSalt + 31, true), ...pickMany(MINION_IDS, 2, runSeed, round, optionSalt + 32)];
    return [...pickMany(ELITE_IDS, 1, runSeed, round, optionSalt + 33, true), ...pickMany(MINION_IDS, 4, runSeed, round, optionSalt + 34)];
  }
  if (roll < 55) return [...pickMany(ELITE_IDS, 2, runSeed, round, optionSalt + 35, true), ...pickMany(MINION_IDS, 4, runSeed, round, optionSalt + 36)];
  if (roll < 85) return [...pickMany(ELITE_IDS, 3, runSeed, round, optionSalt + 37, true), ...pickMany(MINION_IDS, 2, runSeed, round, optionSalt + 38)];
  return [...pickMany(ELITE_IDS, 3, runSeed, round, optionSalt + 39, true), ...pickMany(MINION_IDS, 3, runSeed, round, optionSalt + 40)];
}

function buildBossEncounter(runSeed: number, round: number): EnemyIntel {
  const isFinal = round >= ROUNDS;
  if (isFinal) {
    const bossId = FINAL_BOSS_IDS[derive(runSeed, ROUNDS, SALT.bossOrder) % FINAL_BOSS_IDS.length];
    const bossDef = ENEMY_UNITS[bossId];
    let escorts: string[];
    if (bossId === 'eb_final_colossus') escorts = ['ee_apothecary', 'ee_bastion', 'em_aegis', 'em_bomber'];
    else if (bossId === 'eb_final_eclipse') escorts = ['ee_nightblade', 'ee_alchemist', 'em_trapper'];
    else if (bossId === 'eb_final_arbiter') escorts = ['ee_inquisitor', 'em_aegis', 'em_herald'];
    else escorts = ['ee_ram', 'em_scout', 'em_archer', 'em_shaman', 'em_leech'];
    const defs = [bossDef, ...escorts.map((id) => ENEMY_UNITS[id])];
    const bonusGold = bonusGoldFor(round, 'boss');
    return {
      id: `r${round}-boss-${bossId}`,
      type: `终局 Boss · ${bossDef.name}`,
      name: `第 ${ROUNDS} 轮 · ${bossDef.name}`,
      formation: 'boss',
      risk: 'boss',
      boss: true,
      bossStage: 'final',
      bonusGold,
      summary: buildSummary('boss', defs, bonusGold),
      units: placeUnits(defs, round, 'boss', derive(runSeed, round, SALT.enemy) % FRONT_TEMPLATES.length),
    };
  }
  const midOrder = shuffled(MID_BOSS_IDS, runSeed);
  const idx = Math.min(midOrder.length - 1, Math.max(0, Math.floor(round / BOSS_INTERVAL) - 1));
  const bossId = midOrder[idx];
  const bossDef = ENEMY_UNITS[bossId];
  const minionCount = round <= 10 ? 2 : round <= 20 ? 2 : 3;
  const includeElite = round >= 20;
  const escortIds: string[] = [];
  if (includeElite) {
    const elitePick = ELITE_IDS[derive(runSeed, round, SALT.enemy + 9) % ELITE_IDS.length];
    escortIds.push(elitePick);
  }
  escortIds.push(...pickMany(MINION_IDS, minionCount, runSeed, round, SALT.enemy + 13));
  const defs = [bossDef, ...escortIds.map((id) => ENEMY_UNITS[id])];
  const bonusGold = bonusGoldFor(round, 'boss');
  return {
    id: `r${round}-boss-${bossId}`,
    type: `中段 Boss · ${bossDef.name}`,
    name: `第 ${round} 轮 · ${bossDef.name}`,
    formation: 'boss',
    risk: 'boss',
    boss: true,
    bossStage: 'mid',
    bonusGold,
    summary: buildSummary('boss', defs, bonusGold),
    units: placeUnits(defs, round, 'boss', derive(runSeed, round, SALT.enemy) % FRONT_TEMPLATES.length),
  };
}

function buildRegularChoice(runSeed: number, round: number, risk: EncounterRisk, optionIndex: number, avoidLeadId?: string): EnemyIntel {
  const optionSalt = SALT.enemy + optionIndex * 53 + SALT.enemyOption;
  let ids = pickFormationIds(runSeed, round, risk, optionSalt);
  if (avoidLeadId && ids[0] === avoidLeadId) {
    ids = pickFormationIds(runSeed, round, risk, optionSalt + 17);
  }
  const defs = ids.slice(0, MAX_ENEMY_UNITS).map((id) => ENEMY_UNITS[id]);
  const formation = classifyFormation(defs, false);
  const bonusGold = bonusGoldFor(round, risk);
  const title = encounterTitle(formation, defs, risk);
  const riskText = risk === 'high' ? '高危' : '常规';
  return {
    id: `r${round}-${risk}-${optionIndex}`,
    type: `${riskText}${FORMATION_LABELS[formation]}`,
    name: `${title} · ${defs.length} 敌`,
    formation,
    risk,
    boss: false,
    bonusGold,
    summary: buildSummary(formation, defs, bonusGold),
    units: placeUnits(defs, round, risk, (derive(runSeed, round, optionSalt + 7) + optionIndex) % FRONT_TEMPLATES.length),
  };
}

export function generateEnemyChoices(runSeed: number, round: number): EnemyIntel[] {
  if (isBossRound(round) || round >= ROUNDS) {
    return [buildBossEncounter(runSeed, Math.min(round, ROUNDS))];
  }
  const normal = buildRegularChoice(runSeed, round, 'normal', 0);
  const high = buildRegularChoice(runSeed, round, 'high', 1, normal.units[0]?.heroId);
  return [normal, high];
}

export function generateEnemy(runSeed: number, round: number): EnemyIntel {
  return generateEnemyChoices(runSeed, round)[0];
}

function scaleEffect(effect: Effect, pct: number): Effect {
  if (pct === 100) return effect;
  const next = { ...effect };
  if (effect.type === 'damage' && effect.dmg !== undefined) next.dmg = scaleInt(effect.dmg, pct);
  if (effect.type === 'heal' && effect.amount !== undefined) next.amount = scaleInt(effect.amount, pct);
  if (effect.type === 'shield' && effect.amount !== undefined) next.amount = scaleInt(effect.amount, pct);
  if (effect.type === 'reflect_dmg' && effect.amount !== undefined) next.amount = scaleInt(effect.amount, pct);
  if (effect.type === 'hex_zone' && effect.tickDmg !== undefined) next.tickDmg = scaleInt(effect.tickDmg, pct);
  if (effect.type === 'detonate_category') {
    if (effect.baseDmg !== undefined) next.baseDmg = scaleInt(effect.baseDmg, pct);
    if (effect.perStackDmg !== undefined) next.perStackDmg = scaleInt(effect.perStackDmg, pct);
  }
  return next;
}

export function scaledEnemySkill(skillId: string, dmgScalePct?: number): SkillDef {
  const base = anySkillById(skillId);
  if (!dmgScalePct || dmgScalePct === 100) return base;
  const cloned = structuredClone(base);
  if (cloned.dmg !== undefined) cloned.dmg = scaleInt(cloned.dmg, dmgScalePct);
  if (cloned.passive?.stats?.startShield?.amount !== undefined) {
    cloned.passive.stats.startShield.amount = scaleInt(cloned.passive.stats.startShield.amount, dmgScalePct);
  }
  if (cloned.passive?.stats?.maxHpBonus !== undefined) {
    cloned.passive.stats.maxHpBonus = scaleInt(cloned.passive.stats.maxHpBonus, dmgScalePct);
  }
  cloned.effects = cloned.effects.map((effect) => scaleEffect(effect, dmgScalePct));
  cloned.describe = describeSkill(cloned);
  return cloned;
}

export function enemyUnitSetups(enemy: EnemyIntel): UnitSetup[] {
  return enemy.units.map((unit) => {
    const baseDef: HeroDef = enemyUnitById(unit.heroId) ?? MVP_HEROES[unit.heroId];
    if (!baseDef) throw new Error(`未知敌方单位：${unit.heroId}`);
    const hero: HeroDef = (unit.hp !== undefined || unit.atk !== undefined)
      ? { ...baseDef, hp: unit.hp ?? baseDef.hp, atk: unit.atk ?? baseDef.atk }
      : baseDef;
    const talent = scaledEnemySkill(unit.skillIds[0], unit.dmgScalePct);
    return {
      hero,
      col: unit.col,
      row: unit.row,
      line: unit.line,
      talent,
      talentPolicy: unit.policies ? (unit.policies[0] ?? null) : null,
      skills: [0, 1, 2, 3].map((slot) => (unit.skillIds[slot + 1] ? scaledEnemySkill(unit.skillIds[slot + 1], unit.dmgScalePct) : null)),
      policies: [0, 1, 2, 3].map((slot) => unit.policies ? (unit.policies[slot + 1] ?? null) : null),
    };
  });
}
