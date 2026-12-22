import {
  BASE_PATTERN, ENERGY_MAX, ENERGY_START, GAUGE, MAX_TICKS, PHASE_TICKS,
  SHADOW_MAX, TICK_MS,
} from './constants.js';
import { flushEffects, flushTriggers, resolveAction } from './effects.js';
import { emit } from './events.js';
import { cellKey, hexDist, lcol, lrow, neighbors, ownHalf } from './geometry.js';
import { choose, intentFor, nearestEnemy, unitById } from './policy.js';
import { lcg } from './rng.js';
import { getStacks } from './statuses.js';
import { statusById } from './content/index.js';
import type {
  Battle, BattleSetup, BattleSummary, Cell, Choice, Team, TeamMetrics, Unit, UnitSetup,
} from './types.js';

function makeMetrics(): TeamMetrics {
  return {
    damage: 0, healing: 0, push: 0, pull: 0, swap: 0,
    expireTrig: 0, tickTrig: 0, damagedTrig: 0, reflectDmg: 0,
    detonate: 0, detonateDmg: 0, preyBonusHits: 0, castsBySkill: {},
  };
}

function validateSetup(setup: BattleSetup): void {
  for (const team of setup.teams) {
    if (team.length < 1 || team.length > 4) throw new Error('Each team must contain 1..4 units');
    const occupied = new Set<string>();
    for (const unit of team) {
      if (unit.col < 0 || unit.col >= 9 || unit.row < 0 || unit.row >= 12) throw new Error('Unit outside board');
      if (!ownHalf(setup.teams[0] === team ? 0 : 1, unit.row)) throw new Error('Unit outside own half');
      const key = `${unit.col},${unit.row}`;
      if (occupied.has(key)) throw new Error('Duplicate starting cell');
      occupied.add(key);
      if (!unit.skills?.length && !unit.hero.talent) throw new Error(`Missing talent: ${unit.hero.id}`);
    }
  }
}

function createUnit(source: UnitSetup, team: Team, idx: number): Unit {
  const skills = (source.skills?.length ? source.skills : [source.hero.talent, ...(source.hero.chain ?? [])])
    .filter((skill): skill is NonNullable<typeof skill> => !!skill).slice(0, 4);
  return {
    id: `${team}-${source.hero.id}-${idx}`,
    team, idx, def: source.hero, col: source.col, row: source.row, line: source.line,
    hp: source.hero.hp, maxHp: source.hero.hp, hpSnapshot: source.hero.hp,
    gauge: 0, energy: ENERGY_START, cd: skills.map(() => 0), skills,
    policies: skills.map((_, slot) => source.policies?.[slot] ?? null),
    targetId: null, alive: true, lastKillTick: 0, displacedTick: -1,
    statuses: [], casting: -1, moveDest: null,
    intent: { action: 'wait', skillId: null, band: 4, reason: '未求值', targetId: null, moveDest: null },
  };
}

export function createBattle(seed: number, sourceSetup: BattleSetup): Battle {
  validateSetup(sourceSetup);
  const setup = structuredClone(sourceSetup);
  const rand = lcg(seed);
  const jitter = Math.floor(rand() * 7) - 3;
  const units = [
    ...setup.teams[0].map((unit, idx) => createUnit(unit, 0, idx)),
    ...setup.teams[1].map((unit, idx) => createUnit(unit, 1, idx)),
  ];
  const battle: Battle = {
    seed, setup, tick: 0, jitter, phase: 'day', shadow: [0, 0], units,
    occ: new Set(units.map((unit) => cellKey(unit.col, unit.row))), zones: [], log: [], ended: null,
    flip: setup.flip ?? false, killMode: setup.killMode ?? 'deferred',
    immediateEffects: setup.immediateEffects ?? false,
    pendingDeaths: [], pendingEffects: [], pendingTriggers: [], casts: [],
    ward: setup.enemyWard ? {
      active: true, breachCategory: setup.enemyWard.breachCategory, brokenTick: null, blockedHits: 0,
    } : null,
    opps: [0, 0], wasted: [0, 0], firstHit: [null, null], pushes: 0, switches: 0,
    slotCasts: [0, 0, 0, 0], sameTickReads: 0, statusTicks: 0, statusReads: 0, statusWaste: 0,
    castStarted: 0, castDone: 0, castVoid: 0, overrideCount: 0,
    maxDistinctCategoriesOnUnit: 0, coexistTicks: 0, metrics: [makeMetrics(), makeMetrics()],
  };
  emit(battle, { type: 'BattleCreated', tick: 0, data: { seed, jitter } });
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
  return out;
}

function pickDest(battle: Battle, unit: Unit, target: Unit, occupied: Set<number>): Cell | null {
  let best: Cell | null = null;
  let bestScore = Infinity;
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 9; col++) {
      const key = cellKey(col, row);
      if (key !== cellKey(unit.col, unit.row) && occupied.has(key)) continue;
      if (unit.line === 1 && !ownHalf(unit.team, row)) continue;
      const cell = { col, row };
      if (hexDist(cell, target) > unit.def.range) continue;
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
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 9; col++) {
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
    let target = unitById(battle, unit.targetId);
    if (!target?.alive) {
      if (!target && unit.targetId !== null) battle.switches++;
      target = nearestEnemy(battle, unit);
      unit.targetId = target?.id ?? null;
    }
  }
  const occupied = new Set(battle.occ);
  const moves = new Map<string, Cell>();
  for (const unit of battle.units) {
    unit.moveDest = null;
    if (!unit.alive) continue;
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
  const maxUnits = Math.max(battle.setup.teams[0].length, battle.setup.teams[1].length);
  for (let idx = 0; idx < maxUnits; idx++) {
    for (const team of [first, 1 - first] as Team[]) {
      const unit = battle.units.find((item) => item.team === team && item.idx === idx);
      const next = unit ? moves.get(unit.id) : null;
      if (!unit?.alive || !next) continue;
      const key = cellKey(next.col, next.row);
      if (battle.occ.has(key)) continue;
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
  battle.tick++;
  battle.phase = Math.floor((battle.tick + battle.jitter) / PHASE_TICKS) % 2 === 0 ? 'day' : 'night';
  if (battle.phase === 'night' && battle.tick % 12 === 0) {
    battle.shadow[0] = Math.min(SHADOW_MAX, battle.shadow[0] + 1);
    battle.shadow[1] = Math.min(SHADOW_MAX, battle.shadow[1] + 1);
  }
  for (const zone of battle.zones) {
    zone.remain--;
    if (zone.remain > 0) battle.statusTicks++;
    else if (!zone.used) battle.statusWaste++;
  }
  battle.zones = battle.zones.filter((zone) => zone.remain > 0);
}

function advanceUnits(battle: Battle, order: Unit[]): void {
  let anyCoexist = false;
  for (const unit of order) {
    if (!unit.alive) continue;
    unit.hpSnapshot = unit.hp;
    const next = [];
    for (const status of unit.statuses) {
      const def = statusById(status.id);
      status.remain--;
      status.age++;
      if (def?.trigger === 'on_tick' && status.age % (def.interval ?? 1) === 0 && status.remain >= 0) {
        battle.pendingTriggers.push({
          kind: 'on_tick', holderId: unit.id, attackerId: null, statusId: status.id, stacks: status.stacks,
        });
      }
      if (status.remain <= 0) {
        if (def?.trigger === 'on_expire') {
          battle.pendingTriggers.push({
            kind: 'on_expire', holderId: unit.id, attackerId: null, statusId: status.id, stacks: status.stacks,
          });
        }
        if (!status.used) battle.statusWaste++;
      } else {
        next.push(status);
        battle.statusTicks++;
      }
    }
    unit.statuses = next;
    const categories = new Set(unit.statuses.map((status) => status.category));
    battle.maxDistinctCategoriesOnUnit = Math.max(battle.maxDistinctCategoriesOnUnit, categories.size);
    if (categories.size >= 2) anyCoexist = true;
    unit.gauge += unit.def.rate;
    unit.energy = Math.min(ENERGY_MAX, unit.energy + 1);
    for (let slot = 0; slot < unit.cd.length; slot++) unit.cd[slot] = Math.max(0, unit.cd[slot] - 1);
  }
  if (anyCoexist) battle.coexistTicks++;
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

function processDeaths(battle: Battle): void {
  if (battle.killMode !== 'deferred') {
    battle.pendingDeaths.length = 0;
    return;
  }
  for (const id of battle.pendingDeaths) {
    const unit = unitById(battle, id);
    if (unit && unit.hp <= 0 && unit.alive) {
      unit.hp = 0;
      unit.alive = false;
      battle.occ.delete(cellKey(unit.col, unit.row));
      emit(battle, { type: 'UnitDown', unitId: unit.id, team: unit.team });
    }
  }
  battle.pendingDeaths.length = 0;
}

function processCasts(battle: Battle): void {
  for (const cast of battle.casts) cast.remain--;
  const due = battle.casts.filter((cast) => cast.remain <= 0);
  battle.casts = battle.casts.filter((cast) => cast.remain > 0);
  for (const cast of due) {
    const unit = unitById(battle, cast.unitId);
    const target = unitById(battle, cast.targetId);
    if (unit) unit.casting = -1;
    if (!unit?.alive || !target?.alive) {
      battle.castVoid++;
      emit(battle, { type: 'CastVoided', unitId: cast.unitId, targetId: cast.targetId, skillId: cast.choice.skill?.id ?? undefined });
      continue;
    }
    resolveAction(battle, unit, cast.choice, target);
    battle.castDone++;
    emit(battle, { type: 'CastCompleted', unitId: unit.id, targetId: target.id, team: unit.team, skillId: cast.choice.skill?.id ?? undefined });
  }
}

function checkEnd(battle: Battle): void {
  const alive0 = battle.units.filter((unit) => unit.team === 0 && unit.alive);
  const alive1 = battle.units.filter((unit) => unit.team === 1 && unit.alive);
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
    emit(battle, { type: 'BattleEnded', value: battle.ended.winner, reason: battle.ended.reason });
  }
}

export function step(battle: Battle): void {
  if (battle.ended) return;
  advanceClock(battle);
  const first = firstTeam(battle.tick, battle.flip);
  const order = ordered(battle, first);
  advanceUnits(battle, order);
  updateWard(battle);
  moveAll(battle, first);
  const choices = new Map<string, Choice | null>();
  for (const unit of battle.units) {
    if (!unit.alive) continue;
    const choice = choose(battle, unit);
    choices.set(unit.id, choice);
    unit.intent = intentFor(unit, choice);
    emit(battle, {
      type: 'IntentDeclared', unitId: unit.id, targetId: unit.targetId ?? undefined,
      team: unit.team, skillId: unit.intent.skillId ?? undefined,
      reason: unit.intent.reason, to: unit.intent.moveDest ?? undefined,
      data: { action: unit.intent.action, band: unit.intent.band },
    });
  }
  for (const unit of order) {
    if (!unit.alive || unit.gauge < GAUGE) continue;
    unit.gauge -= GAUGE;
    battle.opps[unit.team]++;
    emit(battle, { type: 'OpportunityGranted', unitId: unit.id, team: unit.team });
    const choice = choices.get(unit.id) ?? null;
    if (!choice) {
      battle.wasted[unit.team]++;
      continue;
    }
    const target = unitById(battle, unit.targetId);
    if (choice.skill && (choice.skill.castTime ?? 0) > 0 && target) {
      battle.casts.push({
        unitId: unit.id, choice, targetId: target.id, remain: choice.skill.castTime ?? 0,
      });
      unit.casting = choice.slot;
      battle.castStarted++;
      emit(battle, {
        type: 'CastStarted', unitId: unit.id, targetId: target.id, team: unit.team,
        skillId: choice.skill.id, value: choice.skill.castTime ?? 0,
      });
    } else {
      resolveAction(battle, unit, choice);
    }
  }
  flushTriggers(battle);
  if (!battle.immediateEffects) flushEffects(battle);
  processDeaths(battle);
  processCasts(battle);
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
