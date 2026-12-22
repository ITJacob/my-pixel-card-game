import { statusById } from './content/index.js';
import { emit } from './events.js';
import type { Battle, StatusDef, StatusInstance, Unit } from './types.js';

export function getStacks(unit: Unit, category: string): number {
  let total = 0;
  for (const status of unit.statuses) {
    if (status.remain > 0 && status.category === category) total += status.stacks;
  }
  return total;
}

export function hasAnyStatus(unit: Unit): boolean {
  return unit.statuses.some((status) => status.remain > 0);
}

function pushStatus(battle: Battle, target: Unit, def: StatusDef): StatusInstance {
  const status: StatusInstance = {
    id: def.id,
    category: def.category,
    stacks: 1,
    remain: def.duration,
    age: 0,
    used: false,
    mountedTick: battle.tick,
  };
  target.statuses.push(status);
  return status;
}

export function mountStatus(battle: Battle, target: Unit, statusId: string): void {
  const def = statusById(statusId);
  if (!def || !target.alive) return;
  const active = target.statuses.filter((status) => status.id === def.id && status.remain > 0);
  const existing = active[0];
  if (existing && def.stackPolicy === 'refresh') {
    existing.remain = def.duration;
    existing.stacks = Math.min(def.maxStacks, existing.stacks + 1);
    existing.used = false;
  } else if (def.stackPolicy === 'independent' && active.length >= def.maxStacks) {
    active.sort((a, b) => a.remain - b.remain)[0].remain = def.duration;
  } else {
    pushStatus(battle, target, def);
  }
  emit(battle, {
    type: 'StatusMounted', unitId: target.id, team: target.team,
    data: { statusId, category: def.category, stacks: getStacks(target, def.category) },
  });
}

export function mountLegacyMark(battle: Battle, target: Unit, category: string, ticks: number): void {
  const def: StatusDef = {
    id: 'legacy_mark', category, duration: ticks, maxStacks: 1,
    stackPolicy: 'refresh', trigger: 'on_opportunity', effects: [],
  };
  const existing = target.statuses.find((status) => status.id === def.id && status.remain > 0);
  if (existing) {
    existing.category = category;
    existing.remain = ticks;
    existing.stacks = 1;
    existing.used = false;
    existing.mountedTick = battle.tick;
  } else {
    pushStatus(battle, target, def);
  }
  emit(battle, {
    type: 'StatusMounted', unitId: target.id, team: target.team,
    data: { statusId: def.id, category, stacks: 1 },
  });
}
