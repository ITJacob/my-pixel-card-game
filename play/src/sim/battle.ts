import {
  BASE_PATTERN, COLS, ENERGY_MAX, ENERGY_REGEN_INTERVAL, ENERGY_START, GAUGE, isHellTick, MAX_ENEMY_UNITS, MAX_TICKS,
  phaseForTick, PHASE_VALUES, ROWS, subPhaseForTick, TICK_MS,
} from './constants.js';
export { phaseForTick, subPhaseForTick };
import { assertBand } from './describe.js';
import {
  dealDamage, flushEffects, flushTriggers, isPendingDeath, notifySustain, payChoice, resolveAction, scaleSustainAmount, triggerPhaseResonances, triggerUnitPassives,
} from './effects.js';
import { emit } from './events.js';
import { cellKey, hexDist, lcol, lrow, neighbors, ownHalf } from './geometry.js';
import { activeTaunter, activeWallKeys, choose, intentFor, nearestEnemy, primaryCastTarget, targetLost, totalShield, unitById } from './policy.js';
import { lcg } from './rng.js';
import { effectiveRange, getStacks, mountLegacyMark, queueStatusTrigger } from './statuses.js';
import { evaluateFactionResonances, unitResonanceTier } from './resonances.js';
import { statusById } from './content/index.js';
import type {
  Battle, BattleSetup, BattleSummary, Cell, Choice, Intent, SubPhase, Team, TeamMetrics, Unit, UnitSetup,
} from './types.js';

function makeMetrics(): TeamMetrics {
  return {
    damage: 0, healing: 0, push: 0, pull: 0, swap: 0,
    expireTrig: 0, tickTrig: 0, damagedTrig: 0, reflectDmg: 0,
    detonate: 0, detonateDmg: 0, preyBonusHits: 0, castsBySkill: {},
  };
}

function validateSetup(setup: BattleSetup): void {
  for (let teamIndex = 0; teamIndex < setup.teams.length; teamIndex++) {
    const team = setup.teams[teamIndex];
    const maxUnits = teamIndex === 0 ? 4 : MAX_ENEMY_UNITS;
    if (team.length < 1 || team.length > maxUnits) {
      throw new Error(teamIndex === 0 ? '我方上场人数必须为 1 至 4 人' : `敌方上场人数必须为 1 至 ${maxUnits} 人`);
    }
    const occupied = new Set<string>();
    for (const unit of team) {
      if (!Number.isInteger(unit.col) || !Number.isInteger(unit.row)
        || unit.col < 0 || unit.col >= COLS || unit.row < 0 || unit.row >= ROWS) {
        throw new Error('单位格位超出战场边界');
      }
      if (!ownHalf(teamIndex as Team, unit.row)) throw new Error('单位格位不在本方半区');
      const key = `${unit.col},${unit.row}`;
      if (occupied.has(key)) throw new Error('起始格位重复');
      occupied.add(key);
      const talent = unit.talent ?? unit.hero.talent;
      if (!talent || !unit.hero.talent) throw new Error('英雄缺少天赋技能');
      for (const skill of [unit.hero.talent, talent, ...(unit.skills ?? [])]) {
        if (!skill) continue;
        if (skill.band !== undefined) assertBand(skill.band);
        if (!Number.isInteger(skill.cost) || skill.cost < 0) throw new Error('技能能耗数值无效');
      }
    }
  }
}

function createUnit(source: UnitSetup, team: Team, idx: number): Unit {
  const talent = source.talent ?? source.hero.talent;
  const input = source.skills ?? (source.hero.chain ?? []).slice(0, 4);
  const skills: Array<typeof source.hero.talent | null> = Array.from({ length: 4 }, (_, slot) => input[slot] ?? null);
  let maxHp = source.hero.hp;
  let energy = ENERGY_START;
  let gauge = 0;
  const shields: Array<{ amount: number; remain: number }> = [];
  for (const skill of [talent, ...skills]) {
    const stats = skill?.passive?.stats;
    if (!stats) continue;
    if (stats.maxHpBonus) maxHp += stats.maxHpBonus;
    if (stats.startEnergy) energy = Math.min(ENERGY_MAX, energy + stats.startEnergy);
    if (stats.startGauge) gauge += stats.startGauge;
    if (stats.startShield && stats.startShield.amount > 0) {
      shields.push({ amount: stats.startShield.amount, remain: stats.startShield.ticks });
    }
  }
  const shieldSnapshot = shields.reduce((sum, sh) => sum + sh.amount, 0);
  return {
    id: `${team}-${source.hero.id}-${idx}`,
    team, idx, def: source.hero, col: source.col, row: source.row, line: source.line,
    hp: maxHp, maxHp, hpSnapshot: maxHp, shieldSnapshot,
    energySnapshot: energy, resCastCount: 0, resActionCount: 0,
    gauge, energy, cadence: 0,
    talent, talentCd: 0, talentPolicy: source.talentPolicy ?? null,
    cd: [0, 0, 0, 0], skills,
    policies: Array.from({ length: 4 }, (_, slot) => source.policies?.[slot] ?? null),
    targetId: null, alive: true, lastKillTick: 0, displacedTick: -1, lastDirectDmgTick: -999, lastSkillCastTick: -999,
    statuses: [], shields, atkMods: [], casting: -1, moveDest: null,
    intent: { action: 'wait', skillId: null, band: 4, reason: '尚未获得出手机会', targetId: null, moveDest: null, slot: -1, castTime: 0 },
  };
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const key of Reflect.ownKeys(value)) deepFreeze((value as Record<PropertyKey, unknown>)[key]);
  return Object.freeze(value);
}

export function createPreviewUnits(teams: [UnitSetup[], UnitSetup[]]): Unit[] {
  return [
    ...teams[0].map((unit, idx) => createUnit(unit, 0, idx)),
    ...teams[1].map((unit, idx) => createUnit(unit, 1, idx)),
  ];
}

export function createBattle(seed: number, sourceSetup: BattleSetup): Battle {
  validateSetup(sourceSetup);
  const setup = deepFreeze(structuredClone(sourceSetup));
  const rand = lcg(seed);
  const jitter = Math.floor(rand() * 7) - 3;
  const units = [
    ...setup.teams[0].map((unit, idx) => createUnit(unit, 0, idx)),
    ...setup.teams[1].map((unit, idx) => createUnit(unit, 1, idx)),
  ];
  const battle: Battle = {
    seed, setup, tick: 0, clockBonus: 0, jitter, phase: 'day', subPhase: 'dawn', hell: false, units,
    occ: new Set(units.map((unit) => cellKey(unit.col, unit.row))), zones: [], log: [], ended: null,
    flip: setup.flip ?? false, killMode: setup.killMode ?? 'deferred',
    immediateEffects: setup.immediateEffects ?? false,
    pendingDeaths: [], pendingEffects: [], pendingTriggers: [], pendingKillResets: [], pendingClearStatuses: [], pendingStripShields: [], pendingConduits: [], pendingShieldBreaks: [], pendingBankPayouts: [], conduitFiredThisTick: new Set(), wokenThisTick: new Set(), assistFiredThisTick: new Set(), counterFiredThisTick: new Set(), sealFiredThisTick: new Set(), resReflectFiredThisTick: new Set(), activeResonances: [{}, {}], casts: [],
    consumedSinks: new Set(), deathAttackers: new Map(), lastDeathTick: -999,
    ward: setup.enemyWard ? {
      active: true, breachCategory: setup.enemyWard.breachCategory, brokenTick: null, blockedHits: 0,
    } : null,
    opps: [0, 0], wasted: [0, 0], firstHit: [null, null], pushes: 0, switches: 0,
    slotCasts: [0, 0, 0, 0], sameTickReads: 0, statusTicks: 0, statusReads: 0, statusWaste: 0,
    castStarted: 0, castDone: 0, castVoid: 0, overrideCount: 0,
    maxDistinctCategoriesOnUnit: 0, coexistTicks: 0, metrics: [makeMetrics(), makeMetrics()],
  };
  emit(battle, {
    type: 'BattleCreated', tick: 0,
    data: { seed, jitter, setup: structuredClone(setup) },
  });
  if (setup.resonances) {
    for (const team of [0, 1] as Team[]) {
      const teamUnits = battle.units.filter((u) => u.team === team && !u.isSummon);
      const active = evaluateFactionResonances(teamUnits.map((u) => u.def.faction))
        .filter((res) => res.activeTier !== null);
      for (const res of active) {
        const tier = res.activeTier!;
        battle.activeResonances[team][res.faction] = tier;
        const affected = teamUnits.filter((u) => u.def.faction === res.faction);
        for (const u of affected) {
          if (tier.maxHpBonus) {
            u.maxHp += tier.maxHpBonus;
            u.hp += tier.maxHpBonus;
            u.hpSnapshot = u.hp;
          }
          for (const mark of tier.startMarks ?? []) {
            mountLegacyMark(battle, u, mark.category, mark.ticks, u.id);
          }
        }
        emit(battle, {
          type: 'ResonanceActivated',
          tick: 0,
          team,
          value: tier.threshold,
          data: {
            faction: res.faction,
            title: res.title,
            count: res.count,
            summary: tier.summary,
            unitIds: affected.map((u) => u.id),
          },
        });
      }
    }
  }
  return battle;
}

function firstTeam(tick: number, flip: boolean): Team {
  const first = tick % 2 === 0 ? 0 : 1;
  return (flip ? 1 - first : first) as Team;
}

function ordered(battle: Battle, first: Team): Unit[] {
  const teams = [0, 1].map((team) => battle.units.filter((unit) => unit.team === team).sort((a, b) => a.idx - b.idx));
  const out: Unit[] = [];
  for (const pattern of BASE_PATTERN) {
    const team = (pattern ^ first) as Team;
    const unit = teams[team].shift();
    if (unit) out.push(unit);
  }
  let turn: Team = first;
  while (teams[0].length || teams[1].length) {
    const next = teams[turn].shift() ?? teams[1 - turn].shift();
    if (next) out.push(next);
    turn = (1 - turn) as Team;
  }
  return out;
}

function pickDest(battle: Battle, unit: Unit, target: Unit, occupied: Set<number>): Cell | null {
  let best: Cell | null = null;
  let bestScore = Infinity;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const key = cellKey(col, row);
      if (key !== cellKey(unit.col, unit.row) && occupied.has(key)) continue;
      if (unit.line === 1 && !ownHalf(unit.team, row)) continue;
      const cell = { col, row };
      if (hexDist(cell, target) > effectiveRange(unit)) continue;
      const score = hexDist(cell, unit) * 1000 + lrow(unit.team, row) * 10 + lcol(unit.team, col);
      if (score < bestScore) {
        bestScore = score;
        best = cell;
      }
    }
  }
  if (!best && unit.line === 1) {
    battle.pushes++;
    let fallbackScore = Infinity;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (!ownHalf(unit.team, row)) continue;
        const key = cellKey(col, row);
        if (key !== cellKey(unit.col, unit.row) && occupied.has(key)) continue;
        const cell = { col, row };
        const score = hexDist(cell, target) * 1000 + lrow(unit.team, row) * 10 + lcol(unit.team, col);
        if (score < fallbackScore) {
          fallbackScore = score;
          best = cell;
        }
      }
    }
  }
  return best;
}

function moveAll(battle: Battle, first: Team): void {
  for (const unit of battle.units) {
    if (!unit.alive) continue;
    const taunter = activeTaunter(battle, unit);
    if (taunter) {
      unit.targetId = taunter.id;
      continue;
    }
    let target = unitById(battle, unit.targetId);
    if (targetLost(battle, unit, target)) {
      if (!target && unit.targetId !== null) battle.switches++;
      target = nearestEnemy(battle, unit);
      unit.targetId = target?.id ?? null;
    }
  }
  const wallKeys = activeWallKeys(battle);
  const occupied = new Set([...battle.occ, ...wallKeys]);
  const moves = new Map<string, Cell>();
  for (const unit of battle.units) {
    unit.moveDest = null;
    if (!unit.alive) continue;
    if (unit.statuses.some((st) => st.remain > 0 && (st.category === 'snare' || st.category === 'stun' || st.category === 'sleep' || st.category === 'exile'))) continue;
    const target = unitById(battle, unit.targetId);
    if (!target) continue;
    const dest = pickDest(battle, unit, target, occupied);
    unit.moveDest = dest;
    if (!dest || (dest.col === unit.col && dest.row === unit.row)) continue;
    const current = hexDist(unit, dest);
    const candidates = neighbors(unit.col, unit.row)
      .filter((cell) => !occupied.has(cellKey(cell.col, cell.row))
        && !(unit.line === 1 && !ownHalf(unit.team, cell.row))
        && hexDist(cell, dest) < current)
      .sort((a, b) => hexDist(a, dest) - hexDist(b, dest)
        || lrow(unit.team, a.row) - lrow(unit.team, b.row)
        || lcol(unit.team, a.col) - lcol(unit.team, b.col));
    if (candidates[0]) moves.set(unit.id, candidates[0]);
  }
  const maxUnits = Math.max(0, ...battle.units.map((unit) => unit.idx + 1));
  for (let idx = 0; idx < maxUnits; idx++) {
    for (const team of [first, 1 - first] as Team[]) {
      const unit = battle.units.find((item) => item.team === team && item.idx === idx);
      const next = unit ? moves.get(unit.id) : null;
      if (!unit?.alive || !next) continue;
      const key = cellKey(next.col, next.row);
      if (battle.occ.has(key) || wallKeys.has(key)) continue;
      const from = { col: unit.col, row: unit.row };
      battle.occ.delete(cellKey(unit.col, unit.row));
      unit.col = next.col;
      unit.row = next.row;
      battle.occ.add(key);
      emit(battle, { type: 'UnitMoved', unitId: unit.id, team: unit.team, from, to: next });
    }
  }
}

function advanceClock(battle: Battle): void {
  battle.consumedSinks.clear();
  battle.tick++;
  const clockTick = battle.tick + battle.clockBonus;
  const previousPhase = battle.phase;
  battle.phase = phaseForTick(clockTick);
  battle.subPhase = subPhaseForTick(clockTick);
  const enteredHell = !battle.hell && isHellTick(clockTick);
  if (enteredHell) battle.hell = true;
  if (battle.phase !== previousPhase) {
    emit(battle, {
      type: 'PhaseChanged', value: PHASE_VALUES[battle.phase],
      data: { phase: battle.phase, subPhase: battle.subPhase, hell: battle.hell },
    });
  }
  if (enteredHell) {
    emit(battle, {
      type: 'HellEntered', value: 1,
      data: { hell: true, phase: battle.phase, subPhase: battle.subPhase },
    });
  }
  triggerPhaseResonances(battle, previousPhase !== 'night' && battle.phase === 'night', enteredHell);
}

function effectiveRate(battle: Battle, unit: Unit): number {
  let rate = unit.def.rate;
  for (const skill of [unit.talent, ...unit.skills]) {
    if (skill?.passive?.stats?.rateBonus) rate += skill.passive.stats.rateBonus;
  }
  const resRate = unitResonanceTier(battle, unit)?.rateBonus;
  if (resRate) rate += resRate;
  return rate;
}

function advanceUnits(battle: Battle, order: Unit[]): void {
  let anyCoexist = false;
  for (const unit of order) {
    if (!unit.alive) continue;
    unit.hpSnapshot = unit.hp;
    unit.shieldSnapshot = totalShield(unit);
    const categories = new Set(unit.statuses.map((status) => status.category));
    battle.maxDistinctCategoriesOnUnit = Math.max(battle.maxDistinctCategoriesOnUnit, categories.size);
    if (categories.size >= 2) anyCoexist = true;
    const frozen = unit.statuses.some((st) => st.remain > 0 && (st.category === 'freeze_gauge' || st.category === 'exile'));
    const slowed = unit.statuses.some((st) => st.remain > 0 && st.category === 'slow');
    const hasted = unit.statuses.some((st) => st.remain > 0 && st.category === 'haste');
    const rate = effectiveRate(battle, unit);
    const gain = frozen ? 0
      : (slowed && !hasted) ? Math.max(1, Math.floor(rate / 2))
        : (hasted && !slowed) ? Math.ceil(rate * 1.5)
          : rate;
    unit.gauge += gain;
    if (battle.tick % ENERGY_REGEN_INTERVAL === 0) {
      unit.energy = Math.min(ENERGY_MAX, unit.energy + 1);
    }
    const pEnergy = unitResonanceTier(battle, unit)?.periodicEnergy;
    if (pEnergy && battle.tick % pEnergy.interval === 0) {
      unit.energy = Math.min(ENERGY_MAX, unit.energy + pEnergy.amount);
    }
    unit.energySnapshot = unit.energy;
    unit.talentCd = Math.max(0, unit.talentCd - 1);
    for (let slot = 0; slot < unit.cd.length; slot++) unit.cd[slot] = Math.max(0, unit.cd[slot] - 1);
  }
  if (anyCoexist) battle.coexistTicks++;
}

function processStatusBoundary(battle: Battle, order: Unit[]): void {
  const dueSanctuaries: Battle['zones'] = [];
  const dueHazards: Battle['zones'] = [];
  const dueTotems: Battle['zones'] = [];
  for (const zone of battle.zones) {
    zone.remain--;
    zone.age = (zone.age ?? 0) + 1;
    const interval = zone.interval ?? 0;
    if (interval > 0 && zone.age % interval === 0) {
      if (zone.kind === 'sanctuary' && (zone.tickHeal ?? 0) > 0) dueSanctuaries.push(zone);
      else if (zone.kind === 'hazard' && (zone.tickDmg ?? 0) > 0) dueHazards.push(zone);
      else if (zone.kind === 'totem') dueTotems.push(zone);
    }
  }
  // Pass A: all due sanctuary zones heal alive allies inside
  for (const zone of dueSanctuaries) {
    const rawHeal = zone.tickHeal ?? 0;
    for (const unit of order) {
      if (!unit.alive || unit.hp <= 0 || isPendingDeath(battle, unit.id)) continue;
      if (unit.team !== zone.team || !zone.cells.has(cellKey(unit.col, unit.row))) continue;
      zone.used = true;
      const scaledHeal = scaleSustainAmount(battle, unit, rawHeal);
      const effectiveHeal = getStacks(unit, 'wound') > 0 ? Math.floor(scaledHeal / 2) : scaledHeal;
      const gain = Math.min(unit.maxHp - unit.hp, effectiveHeal);
      if (gain > 0) {
        unit.hp += gain;
        battle.metrics[zone.team].healing += gain;
        emit(battle, {
          type: 'HealApplied', unitId: zone.sourceId ?? unit.id, targetId: unit.id, team: zone.team, value: gain,
          data: { zoneKind: 'sanctuary' },
        });
        notifySustain(battle, unit);
      }
    }
  }
  // Pass B: all due hazard zones deal DoT damage to alive enemies inside (no reflect, does not wake sleep)
  for (const zone of dueHazards) {
    const rawDmg = zone.tickDmg ?? 0;
    const source = (zone.sourceId ? unitById(battle, zone.sourceId) : null)
      ?? battle.units.find((u) => u.team === zone.team)
      ?? null;
    if (!source) continue;
    for (const unit of order) {
      if (!unit.alive || unit.hp <= 0 || isPendingDeath(battle, unit.id)) continue;
      if (unit.team === zone.team || !zone.cells.has(cellKey(unit.col, unit.row))) continue;
      zone.used = true;
      dealDamage(battle, source, unit, rawDmg, false, true);
    }
  }
  // Pass C: due totem zones pull enemies 1 hex closer then pulse DoT damage
  if (dueTotems.length > 0) {
    const wallKeys = activeWallKeys(battle);
    const pulledByZone = new Map<typeof battle.zones[number], number>();
    for (const zone of dueTotems) {
      const firstKey = [...zone.cells][0];
      if (firstKey === undefined) continue;
      const totemCell = { col: firstKey % COLS, row: Math.floor(firstKey / COLS) };
      const pulseRadius = zone.pulseRadius ?? 2;
      let pulled = 0;
      const candidates = order.filter((u) => (
        u.alive && u.hp > 0 && !isPendingDeath(battle, u.id)
        && u.team !== zone.team
        && !u.statuses.some((st) => st.remain > 0 && st.category === 'exile')
        && hexDist(u, totemCell) <= pulseRadius
        && hexDist(u, totemCell) > 1
      ));
      const planned: Array<{ unit: Unit; dest: Cell }> = [];
      for (const unit of candidates) {
        const currentDist = hexDist(unit, totemCell);
        const dest = neighbors(unit.col, unit.row)
          .filter((cell) => {
            const k = cellKey(cell.col, cell.row);
            return hexDist(cell, totemCell) < currentDist
              && !battle.occ.has(k) && !wallKeys.has(k)
              && !(unit.line === 1 && !ownHalf(unit.team, cell.row));
          })
          .sort((a, b) => hexDist(a, totemCell) - hexDist(b, totemCell)
            || lrow(zone.team, a.row) - lrow(zone.team, b.row)
            || lcol(zone.team, a.col) - lcol(zone.team, b.col))[0];
        if (dest) planned.push({ unit, dest });
      }
      for (const { unit, dest } of planned) {
        const k = cellKey(dest.col, dest.row);
        if (battle.occ.has(k) || wallKeys.has(k)) continue;
        const from = { col: unit.col, row: unit.row };
        battle.occ.delete(cellKey(from.col, from.row));
        unit.col = dest.col;
        unit.row = dest.row;
        battle.occ.add(k);
        unit.displacedTick = battle.tick;
        battle.metrics[zone.team].pull++;
        zone.used = true;
        pulled++;
        emit(battle, {
          type: 'UnitDisplaced', unitId: zone.sourceId ?? unit.id, targetId: unit.id,
          team: zone.team, from, to: dest, data: { dir: 'pull', steps: 1, totem: true },
        });
      }
      pulledByZone.set(zone, pulled);
    }
    for (const zone of dueTotems) {
      const firstKey = [...zone.cells][0];
      if (firstKey === undefined) continue;
      const totemCell = { col: firstKey % COLS, row: Math.floor(firstKey / COLS) };
      const pulseRadius = zone.pulseRadius ?? 2;
      const rawDmg = zone.tickDmg ?? 0;
      const source = (zone.sourceId ? unitById(battle, zone.sourceId) : null)
        ?? battle.units.find((u) => u.team === zone.team)
        ?? null;
      let hit = 0;
      if (source && rawDmg > 0) {
        for (const unit of order) {
          if (!unit.alive || unit.hp <= 0 || isPendingDeath(battle, unit.id)) continue;
          if (unit.team === zone.team) continue;
          if (unit.statuses.some((st) => st.remain > 0 && st.category === 'exile')) continue;
          if (hexDist(unit, totemCell) > pulseRadius) continue;
          zone.used = true;
          hit++;
          dealDamage(battle, source, unit, rawDmg, false, true);
        }
      }
      emit(battle, {
        type: 'TotemPulse', unitId: zone.sourceId ?? undefined, team: zone.team,
        from: totemCell, value: rawDmg,
        data: { radius: pulseRadius, pulled: pulledByZone.get(zone) ?? 0, hit },
      });
    }
  }
  for (const zone of battle.zones) {
    if (zone.remain > 0) battle.statusTicks++;
    else if (!zone.used) battle.statusWaste++;
  }
  battle.zones = battle.zones.filter((zone) => zone.remain > 0);

  for (const unit of order) {
    if (!unit.alive) continue;
    const regen = unitResonanceTier(battle, unit)?.periodicRegen;
    if (regen && battle.tick % regen.interval === 0 && unit.hp > 0 && unit.hp < unit.maxHp && !isPendingDeath(battle, unit.id)) {
      const baseHeal = Math.max(regen.minHeal, Math.round((unit.maxHp - unit.hp) * regen.missingHpPct / 100));
      const effectiveHeal = getStacks(unit, 'wound') > 0 ? Math.floor(baseHeal / 2) : baseHeal;
      const gain = Math.min(unit.maxHp - unit.hp, effectiveHeal);
      if (gain > 0) {
        unit.hp += gain;
        battle.metrics[unit.team].healing += gain;
        emit(battle, {
          type: 'HealApplied', unitId: unit.id, targetId: unit.id, team: unit.team, value: gain,
          data: { resonance: '派系·柒' },
        });
        notifySustain(battle, unit);
      }
    }
    if (unit.isSummon && unit.summonRemain !== undefined) {
      unit.summonRemain--;
      if (unit.summonRemain <= 0) {
        unit.hp = 0;
        unit.alive = false;
        battle.occ.delete(cellKey(unit.col, unit.row));
        emit(battle, { type: 'UnitDown', unitId: unit.id, team: unit.team, reason: '召唤到期' });
        continue;
      }
    }
    if (unit.shields.length > 0) {
      for (const sh of unit.shields) sh.remain--;
      unit.shields = unit.shields.filter((sh) => sh.remain > 0 && sh.amount > 0);
    }
    if (unit.atkMods.length > 0) {
      for (const mod of unit.atkMods) mod.remain--;
      unit.atkMods = unit.atkMods.filter((mod) => mod.remain > 0 && mod.amount !== 0);
    }
    const next = [];
    for (const status of unit.statuses) {
      const def = statusById(status.id);
      status.remain--;
      status.age++;
      if (def?.trigger === 'on_tick' && status.age % (def.interval ?? 1) === 0) {
        queueStatusTrigger(battle, unit.id, status.sourceId ?? null, status.id, 'on_tick', status.stacks);
      }
      if (status.remain <= 0) {
        if (def?.trigger === 'on_expire') queueStatusTrigger(battle, unit.id, null, status.id, 'on_expire', status.stacks);
        if (status.category === 'debt_bank' && unit.alive && unit.hp > 0 && !isPendingDeath(battle, unit.id)) {
          const payout = Math.round((status.bankedDmg ?? 0) * (status.bankPct ?? 40) / 100);
          if (payout > 0) {
            battle.pendingBankPayouts.push({
              targetId: unit.id,
              sourceId: status.sourceId ?? '',
              amount: payout,
            });
          }
        }
        if (!status.used) battle.statusWaste++;
        emit(battle, {
          type: 'StatusExpired', unitId: unit.id, team: unit.team, value: status.stacks,
          data: { statusId: status.id },
        });
      } else {
        next.push(status);
        battle.statusTicks++;
      }
    }
    unit.statuses = next;
  }
}

function updateWard(battle: Battle): void {
  if (!battle.ward?.active) return;
  const breached = battle.units.some((unit) => unit.alive && unit.team === 1
    && getStacks(unit, battle.ward?.breachCategory ?? '') > 0);
  if (breached) {
    battle.ward.active = false;
    battle.ward.brokenTick = battle.tick;
    emit(battle, { type: 'WardBroken', tick: battle.tick, team: 1, value: battle.tick });
  }
}

function processDeaths(battle: Battle): number {
  if (battle.killMode !== 'deferred') {
    battle.pendingDeaths.length = 0;
    battle.deathAttackers.clear();
    return 0;
  }
  const ids = battle.pendingDeaths.splice(0);
  const deadHeroes: Array<{ unit: Unit; attackerId: string | undefined }> = [];
  let count = 0;
  for (const id of ids) {
    const unit = unitById(battle, id);
    const attackerId = battle.deathAttackers.get(id);
    battle.deathAttackers.delete(id);
    if (!unit || unit.hp > 0 || !unit.alive) continue;
    unit.hp = 0;
    unit.alive = false;
    battle.occ.delete(cellKey(unit.col, unit.row));
    count++;
    emit(battle, { type: 'UnitDown', unitId: unit.id, team: unit.team });
    if (!unit.isSummon) {
      for (const s of battle.units) {
        if (!s.alive || s.summonerId !== unit.id) continue;
        s.hp = 0;
        s.alive = false;
        battle.occ.delete(cellKey(s.col, s.row));
        emit(battle, { type: 'UnitDown', unitId: s.id, team: s.team, reason: '召唤师阵亡' });
      }
      deadHeroes.push({ unit, attackerId });
    }
  }
  if (deadHeroes.length > 0) {
    battle.lastDeathTick = battle.tick;
  }
  for (const { unit, attackerId } of deadHeroes) {
    const killer = unitById(battle, attackerId);
    if (killer?.alive && killer.hp > 0) {
      for (const status of [...killer.statuses]) {
        if (status.remain <= 0) continue;
        const def = statusById(status.id);
        if (def?.trigger === 'on_kill') queueStatusTrigger(battle, killer.id, unit.id, status.id, 'on_kill', status.stacks);
      }
      triggerUnitPassives(battle, killer, 'on_kill', unit);
      const killRes = unitResonanceTier(battle, killer)?.onKill;
      if (killRes) {
        if (killRes.gauge) killer.gauge = Math.min(GAUGE, killer.gauge + killRes.gauge);
        if (killRes.energy) killer.energy = Math.min(ENERGY_MAX, killer.energy + killRes.energy);
        if (killRes.mark) mountLegacyMark(battle, killer, killRes.mark.category, killRes.mark.ticks, killer.id);
        emit(battle, {
          type: 'GaugeShifted', unitId: killer.id, team: killer.team, value: killRes.gauge,
          data: { energy: killRes.energy, cd: 0, resonance: '派系·贰' },
        });
      }
    }
    for (const status of [...unit.statuses]) {
      if (status.remain <= 0) continue;
      const def = statusById(status.id);
      if (def?.trigger === 'on_death') queueStatusTrigger(battle, unit.id, status.sourceId ?? null, status.id, 'on_death', status.stacks);
    }
  }
  return count;
}

function syncCastingSlot(battle: Battle, unit: Unit | null): void {
  if (!unit) return;
  unit.casting = battle.casts.find((cast) => cast.unitId === unit.id)?.choice.slot ?? -1;
}

function voidInvalidCasts(battle: Battle): void {
  const remaining = [];
  const touched = new Set<string>();
  for (const cast of battle.casts) {
    const unit = unitById(battle, cast.unitId);
    const target = unitById(battle, cast.targetId);
    touched.add(cast.unitId);
    const taunted = Boolean(unit && activeTaunter(battle, unit));
    const stunned = Boolean(unit && unit.statuses.some((st) => st.remain > 0 && st.category === 'stun'));
    const sleeping = Boolean(unit && unit.statuses.some((st) => st.remain > 0 && st.category === 'sleep'));
    const silenced = Boolean(unit && unit.statuses.some((st) => st.remain > 0 && st.category === 'silence'));
    const targetVanished = Boolean(unit && target && target.alive && target.hp > 0 && !isPendingDeath(battle, target.id) && targetLost(battle, unit, target));
    const invalid = !unit?.alive || unit.hp <= 0 || isPendingDeath(battle, unit.id)
      || taunted
      || stunned
      || sleeping
      || silenced
      || !target || targetLost(battle, unit, target) || target.hp <= 0 || isPendingDeath(battle, target.id);
    if (invalid) {
      battle.castVoid++;
      emit(battle, {
        type: 'CastVoided', unitId: cast.unitId, targetId: cast.targetId, team: unit?.team,
        skillId: cast.choice.skill?.id ?? undefined,
        reason: taunted ? '被嘲讽打断' : stunned ? '被眩晕打断' : sleeping ? '被沉睡打断' : silenced ? '被沉默打断' : targetVanished ? '目标潜行丢失' : '施法者或目标已失效',
        data: { slot: cast.choice.slot },
      });
      continue;
    }
    remaining.push(cast);
  }
  battle.casts = remaining;
  for (const id of touched) syncCastingSlot(battle, unitById(battle, id));
}

function processCasts(battle: Battle): void {
  voidInvalidCasts(battle);
  const remaining = [];
  const due = [];
  const touched = new Set<string>();
  for (const cast of battle.casts) {
    touched.add(cast.unitId);
    if (cast.startedTick < battle.tick) cast.remain--;
    if (cast.remain <= 0) due.push(cast);
    else remaining.push(cast);
  }
  battle.casts = remaining;
  for (const id of touched) syncCastingSlot(battle, unitById(battle, id));
  for (const cast of due) {
    const unit = unitById(battle, cast.unitId);
    const target = unitById(battle, cast.targetId);
    if (!unit || !target) continue;
    battle.castDone++;
    emit(battle, {
      type: 'CastCompleted', unitId: unit.id, targetId: target.id, team: unit.team,
      skillId: cast.choice.skill?.id ?? undefined,
      data: { slot: cast.choice.slot, band: cast.choice.band },
    });
    resolveAction(battle, unit, cast.choice, target, true, cast.spentEnergy);
  }
}

function settleBoundary(battle: Battle): void {
  for (let pass = 0; pass < 64; pass++) {
    flushTriggers(battle);
    flushEffects(battle);
    const died = processDeaths(battle);
    voidInvalidCasts(battle);
    if (died === 0 && !battle.pendingTriggers.length && !battle.pendingEffects.length && !battle.pendingDeaths.length && !battle.pendingShieldBreaks.length && !battle.pendingBankPayouts.length) break;
  }
  for (const unit of battle.units) syncCastingSlot(battle, unit);
}

function checkEnd(battle: Battle): void {
  const alive0 = battle.units.filter((unit) => unit.team === 0 && unit.alive && !unit.isSummon);
  const alive1 = battle.units.filter((unit) => unit.team === 1 && unit.alive && !unit.isSummon);
  if (!alive0.length || !alive1.length) {
    battle.ended = {
      winner: !alive0.length && !alive1.length ? 2 : alive0.length ? 0 : 1,
      reason: 'clear',
    };
  } else if (battle.tick >= MAX_TICKS) {
    const hp0 = alive0.reduce((sum, unit) => sum + unit.hp, 0);
    const hp1 = alive1.reduce((sum, unit) => sum + unit.hp, 0);
    battle.ended = { winner: hp0 === hp1 ? 2 : hp0 > hp1 ? 0 : 1, reason: 'timeout' };
  }
  if (battle.ended) {
    emit(battle, {
      type: 'BattleEnded', value: battle.ended.winner, reason: battle.ended.reason,
      data: { tick: battle.tick, survivors: alive0.length + alive1.length },
    });
  }
}

export function step(battle: Battle): void {
  if (battle.ended) return;
  battle.conduitFiredThisTick.clear();
  battle.wokenThisTick.clear();
  battle.assistFiredThisTick.clear();
  battle.counterFiredThisTick.clear();
  battle.sealFiredThisTick.clear();
  battle.resReflectFiredThisTick.clear();
  advanceClock(battle);
  const first = firstTeam(battle.tick, battle.flip);
  const order = ordered(battle, first);
  if (battle.tick === 1) {
    for (const unit of order) {
      if (unit.alive) triggerUnitPassives(battle, unit, 'on_battle_start');
    }
    if (!battle.immediateEffects && battle.pendingEffects.length) flushEffects(battle);
  }
  advanceUnits(battle, order);
  updateWard(battle);
  moveAll(battle, first);

  const choices = new Map<string, Choice | null>();
  const intents = new Map<string, Intent>();
  const opportunityOrder: Unit[] = [];
  for (const unit of order) {
    if (!unit.alive) continue;
    const hasOpportunity = unit.gauge >= GAUGE;
    const choice = choose(battle, unit, hasOpportunity ? battle.consumedSinks : undefined);
    if (hasOpportunity) {
      if (choice?.sink && choice.sinkScope === 'battle') battle.consumedSinks.add(choice.sink);
      opportunityOrder.push(unit);
      choices.set(unit.id, choice);
    }
    intents.set(unit.id, intentFor(unit, choice));
  }

  for (const unit of order) {
    if (!unit.alive) continue;
    const intent = intents.get(unit.id);
    if (!intent) continue;
    unit.intent = intent;
    emit(battle, {
      type: 'IntentDeclared', unitId: unit.id, targetId: unit.intent.targetId ?? undefined,
      team: unit.team, skillId: unit.intent.skillId ?? undefined,
      reason: unit.intent.reason, to: unit.intent.moveDest ?? undefined,
      data: { action: unit.intent.action, band: unit.intent.band, slot: unit.intent.slot },
    });
  }

  for (const unit of opportunityOrder) {
    if (!unit.alive) continue;
    unit.gauge -= GAUGE;
    battle.opps[unit.team]++;
    emit(battle, { type: 'OpportunityGranted', unitId: unit.id, team: unit.team });
    for (const status of [...unit.statuses]) {
      const def = statusById(status.id);
      if (status.remain > 0 && def?.trigger === 'on_opportunity') {
        queueStatusTrigger(battle, unit.id, null, status.id, 'on_opportunity', status.stacks);
      }
    }
    const choice = choices.get(unit.id) ?? null;
    if (!choice) {
      battle.wasted[unit.team]++;
      continue;
    }
    emit(battle, {
      type: 'ActionChosen', unitId: unit.id, targetId: unit.targetId ?? undefined, team: unit.team,
      skillId: choice.skill?.id, reason: choice.reason,
      data: { action: choice.kind, band: choice.band, slot: choice.slot, branchId: choice.branchId },
    });
    if (choice.skill && (choice.skill.castTime ?? 0) > 0) {
      const castTarget = primaryCastTarget(battle, unit, choice);
      if (!castTarget) {
        battle.wasted[unit.team]++;
        continue;
      }
      const spentEnergy = payChoice(battle, unit, choice);
      battle.casts.push({
        unitId: unit.id, choice, targetId: castTarget.id, remain: choice.skill.castTime ?? 0,
        startedTick: battle.tick, spentEnergy,
      });
      unit.casting = choice.slot;
      battle.castStarted++;
      emit(battle, {
        type: 'CastStarted', unitId: unit.id, targetId: castTarget.id, team: unit.team,
        skillId: choice.skill.id, value: choice.skill.castTime ?? 0,
        data: { slot: choice.slot, band: choice.band },
      });
    } else {
      resolveAction(battle, unit, choice);
    }
  }

  processStatusBoundary(battle, order);
  processCasts(battle);
  settleBoundary(battle);
  checkEnd(battle);
}

export function runToEnd(battle: Battle): Battle {
  while (!battle.ended && battle.tick < MAX_TICKS) step(battle);
  if (!battle.ended) checkEnd(battle);
  return battle;
}

export function canonicalSignature(battle: Battle): string {
  return JSON.stringify(battle.log);
}

export function getSnapshot(battle: Battle) {
  return structuredClone({
    tick: battle.tick,
    clockBonus: battle.clockBonus,
    phase: battle.phase,
    subPhase: battle.subPhase,
    hell: battle.hell,
    ended: battle.ended ? { ...battle.ended } : null,
    occupiedCells: [...battle.occ].sort((a, b) => a - b).map((key) => ({ col: key % COLS, row: Math.floor(key / COLS) })),
    zones: battle.zones.map((zone) => ({
      cells: [...zone.cells].sort((a, b) => a - b).map((key) => ({ col: key % COLS, row: Math.floor(key / COLS) })),
      remain: zone.remain, team: zone.team, tick: zone.tick, used: zone.used,
    })),
    units: battle.units.map((unit) => ({
      id: unit.id, team: unit.team, idx: unit.idx, col: unit.col, row: unit.row, line: unit.line,
      hp: unit.hp, maxHp: unit.maxHp, hpSnapshot: unit.hpSnapshot, gauge: unit.gauge, energy: unit.energy, cadence: unit.cadence,
      talentId: unit.talent.id, talentCd: unit.talentCd, talentPolicy: unit.talentPolicy,
      cd: [...unit.cd], skills: unit.skills.map((skill) => skill?.id ?? null), policies: [...unit.policies],
      targetId: unit.targetId, alive: unit.alive, statuses: unit.statuses,
      shield: unit.shields.reduce((sum, sh) => sum + (sh.remain > 0 ? sh.amount : 0), 0),
      shields: unit.shields.map((sh) => ({ ...sh })),
      displacedTick: unit.displacedTick,
      lastKillTick: unit.lastKillTick, casting: unit.casting, intent: unit.intent, moveDest: unit.moveDest,
      ...(unit.isSummon ? { isSummon: true, summonerId: unit.summonerId, summonRemain: unit.summonRemain } : {}),
    })),
    casts: battle.casts.map((cast) => ({
      unitId: cast.unitId, targetId: cast.targetId, remain: cast.remain, startedTick: cast.startedTick,
      skillId: cast.choice.skill?.id ?? null, slot: cast.choice.slot,
    })),
    metrics: battle.metrics,
  });
}

export function summarize(battle: Battle): BattleSummary {
  return {
    seed: battle.seed,
    winner: battle.ended?.winner ?? 2,
    reason: battle.ended?.reason ?? 'none',
    tick: battle.tick,
    seconds: battle.tick * TICK_MS / 1000,
    signature: canonicalSignature(battle),
    damage: [battle.metrics[0].damage, battle.metrics[1].damage],
    opps: [...battle.opps], wasted: [...battle.wasted], firstHit: [...battle.firstHit],
    switches: battle.switches, pushes: battle.pushes, slotCasts: [...battle.slotCasts],
    sameTickReads: battle.sameTickReads, castStarted: battle.castStarted,
    castDone: battle.castDone, castVoid: battle.castVoid,
    ward: battle.ward ? { ...battle.ward } : null,
    maxDistinctCategoriesOnUnit: battle.maxDistinctCategoriesOnUnit,
    coexistTicks: battle.coexistTicks,
    metrics: structuredClone(battle.metrics),
  };
}

export function runBattle(seed: number, setup: BattleSetup): BattleSummary {
  return summarize(runToEnd(createBattle(seed, setup)));
}
