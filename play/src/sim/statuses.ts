import { STATUS_LIST, statusById } from './content/index.js';
import { emit } from './events.js';
import type { Battle, StatusDef, StatusInstance, StatusTrigger, Unit } from './types.js';

export const MORPH_RANGE = 1;
export const MORPH_ATK_BONUS = 7;
export const MORPH_BLOCK = 3;

export function getStacks(unit: Unit, category: string): number {
  let total = 0;
  for (const status of unit.statuses) {
    if (status.remain > 0 && status.category === category) total += status.stacks;
  }
  return total;
}

export function effectiveRange(unit: Unit): number {
  return getStacks(unit, 'morph') > 0 ? MORPH_RANGE : unit.def.range;
}

export function effectiveAtk(unit: Unit): number {
  const modSum = unit.atkMods.reduce((sum, mod) => sum + (mod.remain > 0 ? mod.amount : 0), 0);
  return Math.max(1, unit.def.atk + (getStacks(unit, 'morph') > 0 ? MORPH_ATK_BONUS : 0) + modSum);
}

export function hasAnyStatus(unit: Unit): boolean {
  return unit.statuses.some((status) => status.remain > 0);
}

export function queueStatusTrigger(
  battle: Battle,
  holderId: string,
  attackerId: string | null,
  statusId: string,
  kind: StatusTrigger,
  stacks: number,
): void {
  const def = statusById(statusId);
  if (!def || def.trigger !== kind || !def.effects.length) return;
  battle.pendingTriggers.push({ kind, holderId, attackerId, statusId, stacks });
}

export interface MountOptions {
  category?: string;
  duration?: number;
  sourceId?: string;
  bankPct?: number;
  bankMax?: number;
}

function mountWithDef(battle: Battle, target: Unit, def: StatusDef, options: MountOptions = {}): StatusInstance | null {
  if (!target.alive) return null;
  const duration = options.duration ?? def.duration;
  const category = options.category ?? def.category;
  const active = target.statuses.filter((status) => status.id === def.id && status.remain > 0);
  const existing = active[0];
  let instance: StatusInstance;
  if (existing && def.stackPolicy === 'refresh') {
    existing.remain = duration;
    existing.category = category;
    existing.stacks = Math.min(def.maxStacks, existing.stacks + 1);
    existing.used = false;
    if (options.sourceId !== undefined) existing.sourceId = options.sourceId;
    instance = existing;
  } else if (def.stackPolicy === 'independent' && active.length >= def.maxStacks) {
    const oldest = [...active].sort((a, b) => a.remain - b.remain || a.mountedTick - b.mountedTick)[0];
    oldest.remain = duration;
    oldest.category = category;
    oldest.used = false;
    if (options.sourceId !== undefined) oldest.sourceId = options.sourceId;
    instance = oldest;
  } else {
    instance = {
      id: def.id,
      category,
      stacks: 1,
      remain: duration,
      age: 0,
      used: false,
      mountedTick: battle.tick,
      ...(options.sourceId !== undefined ? { sourceId: options.sourceId } : {}),
      ...(category === 'debt_bank' ? {
        bankedDmg: 0,
        bankPct: options.bankPct ?? 40,
        bankMax: options.bankMax ?? 160,
      } : {}),
    };
    target.statuses.push(instance);
  }
  queueStatusTrigger(battle, target.id, null, def.id, 'on_applied', instance.stacks);
  emit(battle, {
    type: 'StatusMounted', unitId: target.id, team: target.team,
    data: { statusId: def.id, category, stacks: getStacks(target, category) },
  });
  return instance;
}

export function mountStatus(battle: Battle, target: Unit, statusId: string, options: MountOptions = {}): StatusInstance | null {
  const def = statusById(statusId);
  return def ? mountWithDef(battle, target, def, options) : null;
}

export function statusDefForMarkCategory(category: string): StatusDef | undefined {
  const categoryMatch = category !== 'mark' && category !== 'zone'
    ? STATUS_LIST.find((status) => status.category === category)
    : undefined;
  const idMatch = STATUS_LIST.find((status) => status.id === `st_${category}_mark`)
    ?? STATUS_LIST.find((status) => status.id === `st_${category}_zone`);
  return categoryMatch ?? idMatch;
}

export function mountLegacyMark(
  battle: Battle,
  target: Unit,
  category: string,
  ticks: number,
  sourceId?: string,
  extra?: { bankPct?: number; bankMax?: number },
): StatusInstance | null {
  const def = statusDefForMarkCategory(category);
  const opts: MountOptions = {
    category,
    duration: ticks,
    ...(sourceId !== undefined ? { sourceId } : {}),
    ...(extra?.bankPct !== undefined ? { bankPct: extra.bankPct } : {}),
    ...(extra?.bankMax !== undefined ? { bankMax: extra.bankMax } : {}),
  };
  if (def) return mountWithDef(battle, target, def, opts);
  const fallback: StatusDef = {
    id: `legacy_mark_${category}`, category, duration: ticks, maxStacks: 1,
    stackPolicy: 'refresh', trigger: 'on_opportunity', effects: [],
  };
  return mountWithDef(battle, target, fallback, opts);
}
