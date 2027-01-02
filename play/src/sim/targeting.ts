import { COLS, ROWS } from './constants.js';
import { cellKey, coneCells, hexDist, lcol, lineCells, lrow, ringCells } from './geometry.js';
import type { BatchSpec, Battle, Effect, PolicyBranch, Shape, SkillDef, TargetSpec, Unit } from './types.js';

export const DEBUFF_PRIORITY = [
  'stun', 'sleep', 'taunt', 'charm', 'silence', 'disarm', 'snare', 'freeze_gauge', 'wound', 'vulnerable', 'brittle', 'weaken', 'slow', 'cast_tax', 'seal_order', 'death_bill', 'debt_bank', 'fatal_link', 'sewage', 'waybill',
] as const;

export const BUFF_PRIORITY = [
  'undying', 'cover', 'soul_link', 'assist_oath', 'guard_counter', 'untargetable', 'immune', 'guard', 'empower', 'haste', 'conduit', 'affliction', 'root', 'dawn',
] as const;

export const DEBUFF_SET = new Set<string>(DEBUFF_PRIORITY);
export const BUFF_SET = new Set<string>(BUFF_PRIORITY);

export function unitHasDebuff(unit: Unit): boolean {
  return unit.statuses.some((status) => status.remain > 0 && DEBUFF_SET.has(status.category));
}

export function unitHasBuff(unit: Unit, useSnapshot = false): boolean {
  const hasShield = useSnapshot
    ? unit.shieldSnapshot > 0
    : unit.shields.some((sh) => sh.remain > 0 && sh.amount > 0);
  return hasShield || unit.statuses.some((status) => status.remain > 0 && BUFF_SET.has(status.category));
}

export function countUnitBuffs(unit: Unit, useSnapshot = false): number {
  const hasShield = useSnapshot
    ? unit.shieldSnapshot > 0
    : unit.shields.some((sh) => sh.remain > 0 && sh.amount > 0);
  const categories = new Set<string>();
  for (const status of unit.statuses) {
    if (status.remain > 0 && BUFF_SET.has(status.category)) categories.add(status.category);
  }
  return (hasShield ? 1 : 0) + categories.size;
}

export function effectiveSkillForBranch(skill: SkillDef, branch?: Pick<PolicyBranch, 'target' | 'shape' | 'radius' | 'length' | 'effects' | 'resetCadence'>): SkillDef {
  if (!branch) return skill;
  if (!branch.target && !branch.shape && branch.radius === undefined && branch.length === undefined && !branch.effects && branch.resetCadence === undefined) {
    return skill;
  }
  return {
    ...skill,
    target: branch.target ?? skill.target,
    shape: branch.shape ?? skill.shape,
    radius: branch.radius !== undefined ? branch.radius : skill.radius,
    length: branch.length !== undefined ? branch.length : skill.length,
    effects: branch.effects ?? skill.effects,
    resetCadence: branch.resetCadence !== undefined ? branch.resetCadence : skill.resetCadence,
  };
}

export const DEFAULT_TARGET: TargetSpec = {
  side: 'enemy',
  area: { center: 'target', n: 0 },
  pick: 'stable',
  limit: 1,
};

export function resolveBatch(skill: SkillDef | null): BatchSpec {
  if (!skill) return { target: structuredClone(DEFAULT_TARGET), shape: 'single', radius: 0, axis: null, length: 0 };
  const aoe = skill.effects.some((effect) => effect.type === 'damage' && effect.aoe);
  const target = skill.target ? structuredClone(skill.target) : {
    ...structuredClone(DEFAULT_TARGET),
    area: { center: 'target' as const, n: aoe ? 1 : 0 },
    limit: aoe ? 3 : 1,
  };
  if (target.side === 'self') return { target, shape: 'single', radius: 0, axis: null, length: 0 };
  if (target.side === 'ally' && !target.area) target.area = { center: 'self', n: 99 };
  const shape = skill.shape ?? (aoe ? 'ring' : 'single');
  return {
    target,
    shape,
    radius: (shape === 'ring' || shape === 'chain') ? (skill.radius ?? (shape === 'chain' ? 2 : (aoe ? 1 : target.area?.n || 1))) : (skill.radius ?? 0),
    axis: skill.axis ?? null,
    length: (shape === 'line' || shape === 'cone') ? (skill.length ?? (shape === 'cone' ? 2 : 3)) : (skill.length ?? 0),
  };
}

function allCells(): number[] {
  return Array.from({ length: COLS * ROWS }, (_, key) => key);
}

export function shapeKeys(unit: Unit, target: Unit, batch: BatchSpec): number[] {
  if (batch.target.side === 'self') return [cellKey(unit.col, unit.row)];
  if (batch.shape === 'single') {
    if (batch.target.side === 'ally') return allCells();
    return [cellKey(target.col, target.row)];
  }
  if (batch.shape === 'ring') {
    const center = batch.target.area?.center === 'self' ? unit : target;
    const radius = batch.radius && batch.radius > 0 ? batch.radius : (batch.target.area?.n || 1);
    return ringCells(center, radius).map((cell) => cellKey(cell.col, cell.row));
  }
  if (batch.shape === 'cone') {
    return coneCells(unit, target, batch.length || 2).map((cell) => cellKey(cell.col, cell.row));
  }
  return lineCells(unit, target, batch.axis, batch.length || 3).map((cell) => cellKey(cell.col, cell.row));
}

function chainVictims(battle: Battle, unit: Unit, target: Unit, batch: BatchSpec): Unit[] {
  const side = batch.target.side;
  const matchesSide = (other: Unit) => (
    side === 'self' ? other === unit : side === 'ally' ? other.team === unit.team : other.team !== unit.team
  );
  if (!target.alive || !matchesSide(target) || target.statuses.some((st) => st.remain > 0 && st.category === 'exile')) return [];
  const hopRadius = batch.radius && batch.radius > 0 ? batch.radius : 2;
  const limit = Math.max(1, batch.target.limit || 1);
  const visited = new Set<string>([target.id]);
  const out: Unit[] = [target];
  let current = target;
  while (out.length < limit) {
    const next = battle.units
      .filter((other) => other.alive && !visited.has(other.id) && matchesSide(other) && !other.statuses.some((st) => st.remain > 0 && st.category === 'exile') && hexDist(other, current) <= hopRadius)
      .sort((a, b) => hexDist(a, current) - hexDist(b, current)
        || lrow(unit.team, a.row) - lrow(unit.team, b.row)
        || lcol(unit.team, a.col) - lcol(unit.team, b.col)
        || a.idx - b.idx)[0];
    if (!next) break;
    visited.add(next.id);
    out.push(next);
    current = next;
  }
  return out;
}

export function selectVictims(battle: Battle, unit: Unit, target: Unit, batch: BatchSpec): Unit[] {
  if (batch.shape === 'chain') return chainVictims(battle, unit, target, batch);
  const cells = new Set(shapeKeys(unit, target, batch));
  const center = batch.target.area?.center === 'self' ? unit : target;
  const n = batch.target.area?.n ?? 0;
  const side = batch.target.side;
  const candidates = battle.units.filter((other) => other.alive
    && !other.statuses.some((st) => st.remain > 0 && st.category === 'exile')
    && (side === 'self' ? other === unit : side === 'ally' ? other.team === unit.team : other.team !== unit.team)
    && (n === 0 || n >= 99 || hexDist(other, center) <= n)
    && cells.has(cellKey(other.col, other.row)));
  const pick = batch.target.pick ?? 'stable';
  candidates.sort((a, b) => {
    let result = 0;
    if (pick === 'nearest') result = hexDist(a, unit) - hexDist(b, unit);
    else if (pick === 'farthest') result = hexDist(b, unit) - hexDist(a, unit);
    else if (pick === 'lowest_hp_percent') result = a.hpSnapshot * b.maxHp - b.hpSnapshot * a.maxHp;
    else if (pick === 'highest_hp_percent') result = b.hpSnapshot * a.maxHp - a.hpSnapshot * b.maxHp;
    else if (pick === 'debuffed_first') {
      result = (unitHasDebuff(b) ? 1 : 0) - (unitHasDebuff(a) ? 1 : 0)
        || a.hpSnapshot * b.maxHp - b.hpSnapshot * a.maxHp;
    }
    return result || lrow(unit.team, a.row) - lrow(unit.team, b.row)
      || lcol(unit.team, a.col) - lcol(unit.team, b.col) || a.idx - b.idx;
  });
  return candidates.slice(0, Math.max(1, batch.target.limit || 1));
}

function shapeWidth(shape: Shape, batch: BatchSpec): number {
  return shape === 'ring' || shape === 'cone' || shape === 'chain'
    ? 3
    : shape === 'line'
      ? Math.min(3, batch.length || 3)
      : 1;
}

export function narrowBatch(batch: BatchSpec, effect: Effect): BatchSpec {
  if (!effect.target && !effect.shape) return batch;
  const requestedShape = effect.shape ?? batch.shape;
  const shape = shapeWidth(requestedShape, batch) > shapeWidth(batch.shape, batch) ? batch.shape : requestedShape;
  const target = effect.target ? {
    ...batch.target,
    ...structuredClone(effect.target),
    limit: Math.min(effect.target.limit ?? batch.target.limit, batch.target.limit),
    area: effect.target.area && batch.target.area
      ? { ...batch.target.area, ...effect.target.area, n: Math.min(effect.target.area.n, batch.target.area.n || effect.target.area.n) }
      : (effect.target.area ? structuredClone(effect.target.area) : batch.target.area),
  } : batch.target;
  return {
    ...batch,
    target,
    shape,
    radius: (shape === 'ring' || shape === 'chain') ? (batch.radius ?? (shape === 'chain' ? 2 : 1)) : 0,
    length: (shape === 'line' || shape === 'cone') ? (batch.length ?? (shape === 'cone' ? 2 : 3)) : 0,
  };
}

export function maxHits(batch: BatchSpec): number {
  return Math.max(1, Math.min(shapeWidth(batch.shape, batch), batch.target.limit || 1));
}
