import { statusById } from './content/index.js';
import { GAUGE } from './constants.js';
import { emit } from './events.js';
import { cellKey, hexDist, lcol, lrow, neighbors, ownHalf } from './geometry.js';
import { unitById } from './policy.js';
import { getStacks, mountLegacyMark, mountStatus } from './statuses.js';
import { maxHits, narrowBatch, resolveBatch, selectVictims } from './targeting.js';
import type {
  BatchSpec, Battle, Cell, Choice, Effect, PendingEffect, PendingTrigger, Unit,
} from './types.js';

function queueDeath(battle: Battle, attacker: Unit | null, victim: Unit): void {
  if (victim.hp > 0) return;
  if (!battle.pendingDeaths.includes(victim.id)) battle.pendingDeaths.push(victim.id);
  if (attacker) attacker.lastKillTick = battle.tick;
  if (battle.killMode === 'immediate') {
    victim.hp = 0;
    victim.alive = false;
    battle.occ.delete(cellKey(victim.col, victim.row));
    emit(battle, { type: 'UnitDown', unitId: victim.id, team: victim.team });
  }
}

export function dealDamage(battle: Battle, attacker: Unit, victim: Unit, damage: number, isReflect = false): number {
  if (!victim.alive) return 0;
  if (battle.ward?.active && victim.team === 1) {
    battle.ward.blockedHits++;
    emit(battle, { type: 'WardBlocked', unitId: attacker.id, targetId: victim.id, team: attacker.team, value: damage });
    return 0;
  }
  victim.hp -= damage;
  battle.metrics[attacker.team].damage += damage;
  if (isReflect) battle.metrics[attacker.team].reflectDmg += damage;
  emit(battle, { type: 'DamageApplied', unitId: attacker.id, targetId: victim.id, team: attacker.team, value: damage });
  queueDeath(battle, attacker, victim);
  if (!isReflect && attacker.alive) {
    for (const status of victim.statuses) {
      const def = statusById(status.id);
      if (status.remain > 0 && def?.trigger === 'on_damaged') {
        battle.pendingTriggers.push({
          kind: 'on_damaged', holderId: victim.id, attackerId: attacker.id,
          statusId: status.id, stacks: status.stacks,
        });
      }
    }
  }
  return damage;
}

function displacementCell(battle: Battle, caster: Unit, target: Unit, effect: Effect,
  occ: Set<number>, positions: Map<string, Cell>): Cell | 'swap' | null {
  if (effect.dir === 'swap') return 'swap';
  const casterPos = positions.get(caster.id);
  const targetPos = positions.get(target.id);
  if (!casterPos || !targetPos) return null;
  const direction = effect.dir ?? 'push';
  const currentDistance = hexDist(targetPos, casterPos);
  const candidates = neighbors(targetPos.col, targetPos.row)
    .filter((cell) => !occ.has(cellKey(cell.col, cell.row))
      && (direction === 'pull' ? hexDist(cell, casterPos) < currentDistance : hexDist(cell, casterPos) > currentDistance)
      && !(target.line === 1 && !ownHalf(target.team, cell.row)))
    .sort((a, b) => (direction === 'pull' ? hexDist(a, casterPos) - hexDist(b, casterPos) : hexDist(b, casterPos) - hexDist(a, casterPos))
      || lrow(target.team, a.row) - lrow(target.team, b.row)
      || lcol(target.team, a.col) - lcol(target.team, b.col));
  return candidates[0] ?? null;
}

function commitDisplace(battle: Battle, pending: PendingEffect, plan: Cell | 'swap' | null): void {
  const caster = unitById(battle, pending.unitId);
  const target = unitById(battle, pending.targetId);
  if (!caster || !target?.alive || !plan) return;
  if (plan === 'swap') {
    if (caster.id === target.id) return;
    if ((caster.line === 1 && !ownHalf(caster.team, target.row))
      || (target.line === 1 && !ownHalf(target.team, caster.row))) return;
    const from = { col: caster.col, row: caster.row };
    const to = { col: target.col, row: target.row };
    caster.col = to.col;
    caster.row = to.row;
    target.col = from.col;
    target.row = from.row;
    target.displacedTick = battle.tick;
    battle.metrics[caster.team].swap++;
    emit(battle, { type: 'UnitDisplaced', unitId: caster.id, targetId: target.id, team: caster.team, from, to, data: { dir: 'swap' } });
    return;
  }
  const key = cellKey(plan.col, plan.row);
  if (battle.occ.has(key)) return;
  const from = { col: target.col, row: target.row };
  battle.occ.delete(cellKey(target.col, target.row));
  target.col = plan.col;
  target.row = plan.row;
  battle.occ.add(key);
  target.displacedTick = battle.tick;
  const direction = pending.effect.dir ?? 'push';
  battle.metrics[caster.team][direction]++;
  emit(battle, { type: 'UnitDisplaced', unitId: caster.id, targetId: target.id, team: caster.team, from, to: plan, data: { dir: direction } });
}

function applyNonDamage(battle: Battle, pending: PendingEffect, plan?: Cell | 'swap' | null): void {
  const caster = unitById(battle, pending.unitId);
  const target = unitById(battle, pending.targetId);
  const effect = pending.effect;
  if (!caster || !target?.alive) return;
  if (effect.type === 'displace') {
    commitDisplace(battle, pending, plan ?? null);
  } else if (effect.type === 'hex_zone') {
    const cells = new Set<number>([cellKey(target.col, target.row)]);
    if ((effect.radius ?? 0) >= 1) {
      for (const cell of neighbors(target.col, target.row)) cells.add(cellKey(cell.col, cell.row));
    }
    battle.zones.push({ cells, remain: effect.ticks ?? 1, team: caster.team, tick: battle.tick, used: false });
    emit(battle, { type: 'ZoneCreated', unitId: caster.id, team: caster.team, cells: [...cells].map((key) => ({ col: key % 9, row: Math.floor(key / 9) })) });
  } else if (effect.type === 'mark') {
    mountLegacyMark(battle, target, effect.category ?? 'mark', effect.ticks ?? 1);
  } else if (effect.type === 'mount_status') {
    mountStatus(battle, target, effect.statusId ?? '');
  } else if (effect.type === 'gauge_shift') {
    target.gauge = Math.max(0, Math.min(GAUGE, target.gauge + (effect.gauge ?? 0)));
    emit(battle, { type: 'GaugeShifted', unitId: target.id, team: target.team, value: effect.gauge ?? 0 });
  } else if (effect.type === 'heal') {
    const gain = Math.min(target.maxHp - target.hp, effect.amount ?? 0);
    target.hp += gain;
    battle.metrics[caster.team].healing += gain;
    emit(battle, { type: 'HealApplied', unitId: caster.id, targetId: target.id, team: caster.team, value: gain });
  }
}

export function flushEffects(battle: Battle): void {
  const occ = new Set(battle.occ);
  const positions = new Map(battle.units.map((unit) => [unit.id, { col: unit.col, row: unit.row }]));
  const plans = battle.pendingEffects.map((pending) => {
    const caster = unitById(battle, pending.unitId);
    const target = unitById(battle, pending.targetId);
    return pending.effect.type === 'displace' && caster && target
      ? displacementCell(battle, caster, target, pending.effect, occ, positions) : null;
  });
  for (let i = 0; i < battle.pendingEffects.length; i++) {
    applyNonDamage(battle, battle.pendingEffects[i], plans[i]);
  }
  battle.pendingEffects.length = 0;
}

function immediateEffect(battle: Battle, pending: PendingEffect): void {
  const caster = unitById(battle, pending.unitId);
  const target = unitById(battle, pending.targetId);
  if (!caster || !target) return;
  const occ = new Set(battle.occ);
  const positions = new Map(battle.units.map((unit) => [unit.id, { col: unit.col, row: unit.row }]));
  const plan = pending.effect.type === 'displace'
    ? displacementCell(battle, caster, target, pending.effect, occ, positions) : null;
  applyNonDamage(battle, pending, plan);
}

export function flushTriggers(battle: Battle): void {
  const triggers = battle.pendingTriggers.splice(0);
  for (const trigger of triggers) {
    const holder = unitById(battle, trigger.holderId);
    if (!holder?.alive) continue;
    const def = statusById(trigger.statusId);
    if (!def) continue;
    const metrics = battle.metrics[holder.team];
    if (trigger.kind === 'on_expire') metrics.expireTrig++;
    if (trigger.kind === 'on_tick') metrics.tickTrig++;
    if (trigger.kind === 'on_damaged') metrics.damagedTrig++;
    emit(battle, { type: 'StatusTriggered', unitId: holder.id, team: holder.team, data: { statusId: def.id, trigger: trigger.kind, stacks: trigger.stacks } });
    for (const effect of def.effects) {
      const target = effect.onAttacker ? unitById(battle, trigger.attackerId) : holder;
      if (!target?.alive) continue;
      if (effect.type === 'heal') {
        const gain = Math.min(target.maxHp - target.hp, (effect.amount ?? 0) * trigger.stacks);
        target.hp += gain;
        metrics.healing += gain;
        emit(battle, { type: 'HealApplied', unitId: holder.id, targetId: target.id, team: holder.team, value: gain });
      } else if (effect.type === 'gauge_shift') {
        const value = (effect.gauge ?? 0) * trigger.stacks;
        target.gauge = Math.max(0, Math.min(GAUGE, target.gauge + value));
        emit(battle, { type: 'GaugeShifted', unitId: target.id, team: target.team, value });
      } else if (effect.type === 'reflect_dmg') {
        dealDamage(battle, holder, target, (effect.amount ?? 0) * trigger.stacks, true);
      }
    }
  }
}

function effectTargets(battle: Battle, unit: Unit, sticky: Unit, effect: Effect,
  batch: BatchSpec, victims: Unit[]): Unit[] {
  if (effect.onLowestAlly) {
    return selectVictims(battle, unit, sticky, {
      shape: 'single', target: { side: 'ally', area: { center: 'self', n: 99 }, pick: 'lowest_hp_percent', limit: 1 },
    });
  }
  if (effect.onSelf) return [unit];
  if (!effect.target && !effect.shape) return victims;
  battle.overrideCount++;
  return selectVictims(battle, unit, sticky, narrowBatch(batch, effect));
}

export function resolveAction(battle: Battle, unit: Unit, choice: Choice, castTarget?: Unit | null): void {
  const target = castTarget ?? unitById(battle, unit.targetId);
  if (!target?.alive) return;
  unit.energy -= choice.kind === 'skill' ? choice.skill?.cost ?? 0 : 0;
  if (choice.slot >= 0 && choice.skill) {
    unit.cd[choice.slot] = choice.skill.cd;
    battle.slotCasts[choice.slot]++;
    battle.metrics[unit.team].castsBySkill[choice.skill.id] = (battle.metrics[unit.team].castsBySkill[choice.skill.id] ?? 0) + 1;
  } else if (!battle.setup.noCdReset) {
    unit.cd[0] = 0;
  }
  const skill = choice.skill;
  const effects = skill?.effects ?? [{ type: 'damage' as const }];
  const batch = resolveBatch(skill);
  const victims = skill ? selectVictims(battle, unit, target, batch) : [target];
  let total = 0;
  for (const effect of effects) {
    const targets = effectTargets(battle, unit, target, effect, batch, victims);
    if (effect.type === 'damage') {
      const raw = skill?.dmg ?? effect.dmg ?? unit.def.atk;
      const source = skill?.dmg !== undefined ? skill.dmg : effect.dmg;
      const divisor = skill?.dmg !== undefined ? maxHits(batch) : Math.max(1, targets.length);
      const per = choice.kind === 'basic' ? unit.def.atk : Math.max(1, Math.round((source ?? raw) / divisor));
      const stackBonus = effect.perSelfStack ? getStacks(unit, effect.perSelfStack.category) * effect.perSelfStack.bonus : 0;
      for (const victim of targets) {
        const categoryBonus = effect.bonusIfCategory && getStacks(victim, effect.bonusIfCategory) > 0 ? effect.bonusDmg ?? 0 : 0;
        if (categoryBonus > 0) battle.metrics[unit.team].preyBonusHits++;
        total += dealDamage(battle, unit, victim, per + stackBonus + categoryBonus);
      }
    } else if (effect.type === 'detonate_category') {
      for (const victim of targets) {
        const stacks = getStacks(victim, effect.category ?? '');
        if (stacks <= 0) continue;
        const damage = (effect.baseDmg ?? 0) + stacks * (effect.perStackDmg ?? 0);
        battle.metrics[unit.team].detonate++;
        battle.metrics[unit.team].detonateDmg += damage;
        victim.statuses = victim.statuses.filter((status) => status.category !== effect.category);
        total += dealDamage(battle, unit, victim, damage);
      }
    } else {
      for (const victim of targets) {
        const pending = { unitId: unit.id, targetId: victim.id, effect };
        if (battle.immediateEffects) immediateEffect(battle, pending);
        else battle.pendingEffects.push(pending);
      }
    }
  }
  if (battle.firstHit[unit.team] === null && total > 0) battle.firstHit[unit.team] = battle.tick;
  emit(battle, {
    type: 'ActionResolved', unitId: unit.id, targetId: target.id, team: unit.team,
    skillId: skill?.id ?? undefined, from: { col: unit.col, row: unit.row }, to: { col: target.col, row: target.row },
    cells: victims.map((victim) => ({ col: victim.col, row: victim.row })), value: total,
    reason: choice.reason, data: { action: choice.label, band: choice.band, slot: choice.slot },
  });
}
