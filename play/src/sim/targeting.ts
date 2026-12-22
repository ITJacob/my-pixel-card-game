import { cellKey, hexDist, lcol, lineCells, lrow, ringCells } from './geometry.js';
import type { BatchSpec, Battle, Effect, Shape, SkillDef, Unit } from './types.js';

export const DEFAULT_TARGET = {
  side: 'enemy' as const,
  area: { center: 'target' as const, n: 0 },
  pick: 'stable' as const,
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
  return {
    target,
    shape: skill.shape ?? (aoe ? 'ring' : 'single'),
    radius: skill.radius ?? (aoe ? 1 : 0),
    axis: skill.axis ?? null,
    length: skill.length ?? 0,
  };
}

function allCells(): number[] {
  return Array.from({ length: 108 }, (_, key) => key);
}

export function shapeKeys(unit: Unit, target: Unit, batch: BatchSpec): number[] {
  if (batch.target.side === 'self') return [cellKey(unit.col, unit.row)];
  if (batch.shape === 'single') {
  if (batch.target.side === 'ally') return allCells();
  return [cellKey(target.col, target.row)];
  }
  if (batch.shape === 'ring') return ringCells(target, batch.radius || 1).map((cell) => cellKey(cell.col, cell.row));
  return lineCells(unit, target, batch.axis, batch.length).map((cell) => cellKey(cell.col, cell.row));
}

export function selectVictims(battle: Battle, unit: Unit, target: Unit, batch: BatchSpec): Unit[] {
  const cells = new Set(shapeKeys(unit, target, batch));
  const center = batch.target.area?.center === 'self' ? unit : target;
  const n = batch.target.area?.n ?? 0;
  const side = batch.target.side;
  const candidates = battle.units.filter((other) => other.alive
    && (side === 'self' ? other === unit : side === 'ally' ? other.team === unit.team : other.team !== unit.team)
    && (n === 0 || n >= 99 || hexDist(other, center) <= n)
    && cells.has(cellKey(other.col, other.row)));
  const pick = batch.target.pick ?? 'stable';
  candidates.sort((a, b) => {
    let result = 0;
    if (pick === 'nearest') result = hexDist(a, unit) - hexDist(b, unit);
    else if (pick === 'lowest_hp_percent') result = a.hpSnapshot * b.maxHp - b.hpSnapshot * a.maxHp;
    else if (pick === 'highest_hp_percent') result = b.hpSnapshot * a.maxHp - a.hpSnapshot * b.maxHp;
    return result || lrow(unit.team, a.row) - lrow(unit.team, b.row)
      || lcol(unit.team, a.col) - lcol(unit.team, b.col) || a.idx - b.idx;
  });
  return candidates.slice(0, Math.max(1, batch.target.limit || 1));
}

const shapeWidth = (shape: Shape, batch: BatchSpec): number => (
  shape === 'ring' ? 3 : shape === 'line' ? (batch.length || 3) : 1
);

export function narrowBatch(batch: BatchSpec, effect: Effect): BatchSpec {
  if (!effect.target && !effect.shape) return batch;
  const shape = effect.shape ?? batch.shape;
  const expands = shapeWidth(shape, batch) > shapeWidth(batch.shape, batch);
  const target = effect.target ? {
    ...batch.target,
    ...structuredClone(effect.target),
    limit: Math.min(effect.target.limit ?? batch.target.limit, batch.target.limit),
  } : batch.target;
  return {
    ...batch,
    target,
    shape: expands ? batch.shape : shape,
    radius: shape === 'ring' ? Math.min(batch.radius ?? 1, 1) : 0,
  };
}

export function maxHits(batch: BatchSpec): number {
  return Math.max(1, Math.min(shapeWidth(batch.shape, batch), batch.target.limit || 1));
}
