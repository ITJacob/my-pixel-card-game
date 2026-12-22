import {
  DISPLACE_WINDOW, DISTANCE_BAND, EVENT_WINDOW, HP_BAND, METER_BAND,
  SURROUND_MIN,
} from './constants.js';
import { cellKey, hexDist, neighbors, toCube } from './geometry.js';
import { getStacks, hasAnyStatus } from './statuses.js';
import type { Battle, Choice, Intent, Predicate, SkillDef, Unit } from './types.js';

export const unitById = (battle: Battle, id: string | null | undefined): Unit | null => (
  id ? battle.units.find((unit) => unit.id === id) ?? null : null
);

export function nearestEnemy(battle: Battle, unit: Unit): Unit | null {
  let best: Unit | null = null;
  let bestDistance = Infinity;
  for (const other of battle.units) {
    if (!other.alive || other.team === unit.team) continue;
    const distance = hexDist(unit, other);
    if (distance < bestDistance || (distance === bestDistance && best && other.idx < best.idx)) {
      best = other;
      bestDistance = distance;
    }
  }
  return best;
}

function enemyCharging(battle: Battle, unit: Unit): boolean {
  if (battle.casts.some((cast) => unitById(battle, cast.unitId)?.team !== unit.team)) return true;
  return battle.units.some((other) => other.alive && other.team !== unit.team
    && other.policies[0] === 'peril' && other.cd[0] === 0 && other.energy >= other.skills[0].cost);
}

function targetOf(battle: Battle, unit: Unit): Unit | null {
  return unitById(battle, unit.targetId);
}

function evaluateObject(battle: Battle, unit: Unit, target: Unit | null, when: Predicate): boolean {
  if (when.type === 'all_of') return (when.conditions ?? []).every((item) => evaluateObject(battle, unit, target, item));
  if (when.type === 'any_of') return (when.conditions ?? []).some((item) => evaluateObject(battle, unit, target, item));
  if (when.type === 'not') return !evaluateObject(battle, unit, target, when.condition ?? { type: 'always' });
  if (when.type === 'always' || when.type === 'always_in_range') return true;
  if (when.type === 'target_displaced') return !!target && target.displacedTick >= 0
    && battle.tick - target.displacedTick <= (when.window ?? DISPLACE_WINDOW);
  if (when.type === 'target_not_displaced') return !!target && (target.displacedTick < 0
    || battle.tick - target.displacedTick > (when.window ?? DISPLACE_WINDOW));
  if (when.type === 'distance_band') {
    if (!target) return false;
    const distance = hexDist(unit, target);
    return distance >= (when.min ?? 0) && distance <= (when.max ?? Infinity);
  }
  if (when.type === 'has_category') return !!target && getStacks(target, when.category ?? '') >= (when.minStacks ?? 1);
  if (when.type === 'missing_category') return !!target && getStacks(target, when.category ?? '') === 0;
  if (when.type === 'category_below') return !!target && getStacks(target, when.category ?? '') < (when.maxStacks ?? 1);
  if (when.type === 'category_eq') return !!target && getStacks(target, when.category ?? '') === when.stacks;
  if (when.type === 'self_has_category') return getStacks(unit, when.category ?? '') >= (when.minStacks ?? 1);
  if (when.type === 'self_category_below') return getStacks(unit, when.category ?? '') < (when.maxStacks ?? 1);
  if (when.type === 'self_category_eq') return getStacks(unit, when.category ?? '') === when.stacks;
  if (when.type === 'self_hp_below') return unit.hpSnapshot * 100 < (when.pct ?? 0) * unit.maxHp;
  if (when.type === 'ally_hp_below') return battle.units.some((ally) => ally.alive && ally.team === unit.team
    && ally.hpSnapshot * 100 < (when.pct ?? 0) * ally.maxHp);
  if (when.type === 'has_ally_category') return battle.units.some((ally) => ally.alive && ally.team === unit.team
    && getStacks(ally, when.category ?? '') >= 1);
  if (when.type === 'ally_missing_category') return battle.units.some((ally) => ally.alive && ally.team === unit.team
    && getStacks(ally, when.category ?? '') === 0);
  return evaluateString(battle, unit, when.type);
}

function evaluateString(battle: Battle, unit: Unit, id: string): boolean {
  const target = targetOf(battle, unit);
  if (id === 'always') return true;
  if (id === 'night_shadow') return battle.phase === 'night' && battle.shadow[unit.team] >= 3;
  if (id === 'peril') return unit.hp * 100 < 50 * unit.maxHp || enemyCharging(battle, unit);
  if (id === 'on_kill') return unit.lastKillTick > 0 && battle.tick - unit.lastKillTick <= EVENT_WINDOW;
  if (id === 'dead_count') return battle.units.some((other) => !other.alive && other.team === unit.team);
  if (id === 'distance_band') {
    if (!target?.alive) return false;
    const distance = hexDist(unit, target);
    return distance >= DISTANCE_BAND[0] && distance <= DISTANCE_BAND[1];
  }
  if (id === 'surrounded') {
    if (!target?.alive) return false;
    const cells = new Set(neighbors(target.col, target.row).map((cell) => cellKey(cell.col, cell.row)));
    return battle.units.filter((other) => other.alive && other.team === unit.team
      && cells.has(cellKey(other.col, other.row))).length >= SURROUND_MIN;
  }
  if (id === 'target_displaced') return !!target?.alive && target.displacedTick >= 0
    && battle.tick - target.displacedTick <= DISPLACE_WINDOW;
  if (id === 'facing_is') {
    if (!target?.alive) return false;
    const a = toCube(unit);
    const b = toCube(target);
    return a.q === b.q || a.r === b.r || a.s === b.s;
  }
  if (id === 'meter_compare') return !!target?.alive && target.gauge >= METER_BAND;
  if (id === 'enemy_charging') return enemyCharging(battle, unit);
  if (id === 'has_status' || id === 'has_mark') return !!target?.alive && hasAnyStatus(target);
  if (id === 'has_category') return !!target?.alive && hasAnyStatus(target);
  if (id === 'hp_percent') return !!target?.alive && target.hpSnapshot * 100 < HP_BAND * target.maxHp;
  if (id === 'phase_is') return battle.phase === 'day';
  if (id === 'in_zone') {
    if (!target?.alive) return false;
    const zone = battle.zones.find((item) => item.remain > 0 && item.cells.has(cellKey(target.col, target.row)));
    if (zone?.tick === battle.tick) battle.sameTickReads++;
    if (zone) {
      battle.statusReads++;
      zone.used = true;
    }
    return !!zone;
  }
  return false;
}

export function evalWhen(battle: Battle, unit: Unit, when: Predicate | string | undefined): boolean {
  if (!when) return true;
  if (typeof when === 'string') return evaluateString(battle, unit, when);
  return evaluateObject(battle, unit, targetOf(battle, unit), when);
}

export function policyBand(policy: string | undefined): number {
  return policy === 'peril' ? 0 : policy === 'always' ? 2 : 3;
}

function reasonOf(skill: SkillDef, policy: string | null): string {
  const when = skill.when ?? policy ?? skill.defaultPolicy ?? 'always';
  return typeof when === 'string' ? when : when.type;
}

export function choose(battle: Battle, unit: Unit): Choice | null {
  const target = targetOf(battle, unit);
  if (!target?.alive || hexDist(unit, target) > unit.def.range) return null;
  const choices: Choice[] = [{
    band: 4, slot: -1, order: 0, kind: 'basic', skill: null,
    label: '普攻', reason: '基础档兜底',
  }];
  for (let slot = 0; slot < unit.skills.length; slot++) {
    if (slot === unit.casting) continue;
    const skill = unit.skills[slot];
    if (unit.cd[slot] > 0 || unit.energy < skill.cost) continue;
    const policy = unit.policies[slot] ?? skill.defaultPolicy ?? null;
    if (!evalWhen(battle, unit, skill.when ?? policy ?? undefined)) continue;
    choices.push({
      band: skill.band ?? policyBand(policy ?? undefined), slot, order: 0, kind: 'skill', skill,
      label: skill.displayName ?? skill.name ?? '技能', reason: reasonOf(skill, policy),
    });
  }
  choices.sort((a, b) => a.band - b.band || a.slot - b.slot || a.order - b.order);
  return choices[0];
}

export function intentFor(unit: Unit, choice: Choice | null): Intent {
  return {
    action: choice?.kind ?? 'wait',
    skillId: choice?.skill?.id ?? null,
    band: choice?.band ?? 4,
    reason: choice?.reason ?? '目标不在射程内',
    targetId: unit.targetId,
    moveDest: unit.moveDest ? { ...unit.moveDest } : null,
  };
}
