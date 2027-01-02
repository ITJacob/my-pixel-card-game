import { statusById, summonById } from './content/index.js';
import {
  BASIC_ATTACK_ENERGY, COLS, ENERGY_MAX, ENERGY_START, GAUGE, HELL_DAMAGE_MULT,
  isHellTick, phaseForTick, PHASE_VALUES, ROWS, subPhaseForTick, TALENT_SLOT,
} from './constants.js';
import { emit } from './events.js';
import { cellKey, hexDist, lcol, lrow, neighbors, ownHalf, ringCells } from './geometry.js';
import { activeWallKeys, evalWhen, farthestEnemy, nearestEnemy, unitById } from './policy.js';
import { MORPH_BLOCK, effectiveAtk, getStacks, mountLegacyMark, mountStatus, queueStatusTrigger } from './statuses.js';
import { BUFF_PRIORITY, BUFF_SET, DEBUFF_PRIORITY, DEBUFF_SET, maxHits, narrowBatch, resolveBatch, selectVictims } from './targeting.js';
import { unitResonanceTier } from './resonances.js';
import type {
  BatchSpec, Battle, Cell, Choice, Effect, PassiveTrigger, PendingEffect, PendingTrigger, Unit,
} from './types.js';

export const SLEEP_WAKE_BONUS = 12;

export function scaleSustainAmount(battle: Battle, target: Unit, raw: number): number {
  if (raw <= 0) return raw;
  const pct = unitResonanceTier(battle, target)?.sustainBonusPct ?? 0;
  return pct > 0 ? Math.max(1, Math.round(raw * (100 + pct) / 100)) : raw;
}

export function triggerPhaseResonances(battle: Battle, enteredNight: boolean, enteredHell: boolean): void {
  if (!enteredNight && !enteredHell) return;
  for (const unit of battle.units) {
    if (!unit.alive || unit.isSummon || isDying(battle, unit)) continue;
    const shift = unitResonanceTier(battle, unit)?.onPhaseShift;
    if (!shift) continue;
    if (shift.shield > 0) {
      const amount = scaleSustainAmount(battle, unit, shift.shield);
      unit.shields.push({ amount, remain: shift.shieldTicks });
      emit(battle, {
        type: 'ShieldApplied', unitId: unit.id, targetId: unit.id, team: unit.team, value: amount,
        data: { ticks: shift.shieldTicks, resonance: '派系·壹' },
      });
      notifySustain(battle, unit);
    }
    if (shift.energy > 0) {
      unit.energy = Math.min(ENERGY_MAX, unit.energy + shift.energy);
    }
    if (shift.gauge && shift.gauge > 0) {
      unit.gauge = Math.min(GAUGE, unit.gauge + shift.gauge);
      emit(battle, {
        type: 'GaugeShifted', unitId: unit.id, team: unit.team, value: shift.gauge,
        data: { energy: shift.energy, cd: 0, resonance: '派系·壹' },
      });
    }
  }
}

function enqueueResonanceEffect(battle: Battle, pending: PendingEffect): void {
  if (battle.immediateEffects) {
    immediateEffect(battle, pending);
    if (battle.pendingConduits.length) flushConduits(battle);
    if (battle.pendingShieldBreaks.length) flushShieldBreaks(battle);
    if (battle.pendingStripShields.length) flushStripShields(battle);
  } else {
    battle.pendingEffects.push(pending);
  }
}

export function isPendingDeath(battle: Battle, unitId: string): boolean {
  return battle.pendingDeaths.includes(unitId);
}

function isDying(battle: Battle, unit: Unit): boolean {
  return !unit.alive || unit.hp <= 0 || isPendingDeath(battle, unit.id);
}

export function notifySustain(battle: Battle, unit: Unit): void {
  if (!unit.alive || isDying(battle, unit) || battle.sealFiredThisTick.has(unit.id)) return;
  const st = unit.statuses.find((s) => s.remain > 0 && statusById(s.id)?.trigger === 'on_sustain');
  if (!st) return;
  battle.sealFiredThisTick.add(unit.id);
  queueStatusTrigger(battle, unit.id, st.sourceId ?? null, st.id, 'on_sustain', st.stacks);
}

function queueDeath(battle: Battle, attacker: Unit | null, victim: Unit): void {
  if (victim.hp > 0 || !victim.alive) return;
  if (!battle.pendingDeaths.includes(victim.id)) {
    battle.pendingDeaths.push(victim.id);
    if (attacker) battle.deathAttackers.set(victim.id, attacker.id);
  }
  if (attacker && !victim.isSummon) attacker.lastKillTick = battle.tick;
  if (battle.killMode === 'immediate') {
    victim.hp = 0;
    victim.alive = false;
    battle.occ.delete(cellKey(victim.col, victim.row));
    emit(battle, { type: 'UnitDown', unitId: victim.id, team: victim.team });
    if (!victim.isSummon) {
      for (const s of battle.units) {
        if (!s.alive || s.summonerId !== victim.id) continue;
        s.hp = 0;
        s.alive = false;
        battle.occ.delete(cellKey(s.col, s.row));
        emit(battle, { type: 'UnitDown', unitId: s.id, team: s.team, reason: '召唤师阵亡' });
      }
    }
  }
}

function applyResolvedDamage(
  battle: Battle,
  attacker: Unit,
  target: Unit,
  amount: number,
  isReflect: boolean,
  isDot: boolean,
  pierceShield = false,
  isDerived = false,
): number {
  if (!target.alive) return 0;
  const passiveDmg = isReflect || isDot;
  if (!passiveDmg && !isDerived && amount > 0 && attacker.team !== target.team) {
    for (const st of target.statuses) {
      if (st.remain > 0 && st.category === 'debt_bank') {
        const cap = st.bankMax ?? 160;
        st.bankedDmg = Math.min(cap, (st.bankedDmg ?? 0) + amount);
      }
    }
  }
  let hpDamage = amount;
  let absorbed = 0;
  if (!pierceShield && hpDamage > 0 && target.shields.length > 0) {
    for (const sh of target.shields) {
      if (hpDamage <= 0) break;
      if (sh.remain <= 0 || sh.amount <= 0) continue;
      const take = Math.min(sh.amount, hpDamage);
      sh.amount -= take;
      hpDamage -= take;
      absorbed += take;
      if (take > 0 && sh.amount === 0 && sh.onBreak) {
        battle.pendingShieldBreaks.push({
          holderId: target.id,
          attackerId: attacker.id,
          onBreak: sh.onBreak,
        });
      }
    }
    target.shields = target.shields.filter((sh) => sh.remain > 0 && sh.amount > 0);
  }
  if (hpDamage > 0 && target.hp - hpDamage < 1 && getStacks(target, 'undying') > 0) {
    hpDamage = Math.max(0, target.hp - 1);
  }
  target.hp -= hpDamage;
  battle.metrics[attacker.team].damage += hpDamage;
  if (isReflect) battle.metrics[attacker.team].reflectDmg += hpDamage;
  emit(battle, {
    type: 'DamageApplied', unitId: attacker.id, targetId: target.id, team: attacker.team, value: hpDamage,
    ...(absorbed > 0 ? { data: { absorbed } } : {}),
  });
  if (hpDamage > 0) queueDeath(battle, attacker, target);
  if (!passiveDmg && !isDerived && amount > 0 && attacker.alive && target.alive) {
    for (const status of target.statuses) {
      const def = statusById(status.id);
      if (status.remain > 0 && def?.trigger === 'on_damaged') {
        battle.pendingTriggers.push({
          kind: 'on_damaged', holderId: target.id, attackerId: attacker.id,
          statusId: status.id, stacks: status.stacks,
        });
      }
    }
    if (attacker.team !== target.team) {
      triggerUnitPassives(battle, target, 'on_damaged', attacker);
      const reflectAmt = unitResonanceTier(battle, target)?.onDamagedReflect ?? 0;
      if (reflectAmt > 0 && !battle.resReflectFiredThisTick.has(target.id)) {
        battle.resReflectFiredThisTick.add(target.id);
        enqueueResonanceEffect(battle, {
          unitId: target.id,
          targetId: attacker.id,
          effect: { type: 'reflect_dmg', amount: reflectAmt },
        });
      }
    }
  }
  return hpDamage;
}

function applyFatalLink(battle: Battle, attacker: Unit, victim: Unit, applied: number): number {
  if (applied <= 0 || attacker.team === victim.team || getStacks(victim, 'fatal_link') <= 0) return 0;
  const others = battle.units
    .filter((u) => u.alive && u.team === victim.team && u !== victim && getStacks(u, 'fatal_link') > 0)
    .sort((a, b) => lrow(victim.team, a.row) - lrow(victim.team, b.row)
      || lcol(victim.team, a.col) - lcol(victim.team, b.col)
      || a.idx - b.idx);
  if (!others.length) return 0;
  const conducted = Math.max(1, Math.round(applied * 35 / 100));
  let total = 0;
  for (const linked of others) {
    total += applyResolvedDamage(battle, attacker, linked, conducted, false, false, false, true);
  }
  emit(battle, {
    type: 'FatalLinkTriggered',
    unitId: victim.id,
    team: attacker.team,
    value: conducted,
    data: { targets: others.map((u) => u.id), count: others.length, attackerId: attacker.id },
  });
  return total;
}

export function dealDamage(
  battle: Battle,
  attacker: Unit,
  victim: Unit,
  damage: number,
  isReflect = false,
  isDot = false,
  isDerived = false,
  pierceShield = false,
): number {
  if (!victim.alive || getStacks(victim, 'exile') > 0) return 0;
  const passiveDmg = isReflect || isDot;
  const hellMult = battle.hell ? HELL_DAMAGE_MULT : 1;
  const vulnMult = !passiveDmg && getStacks(victim, 'vulnerable') > 0 ? 1.25 : 1;
  const weakMult = !passiveDmg && getStacks(attacker, 'weaken') > 0 ? 0.75 : 1;
  const empowerMult = !passiveDmg && getStacks(attacker, 'empower') > 0 ? 1.25 : 1;
  const guardMult = !passiveDmg && getStacks(victim, 'guard') > 0 ? 0.75 : 1;
  const furyDealMult = !passiveDmg && getStacks(attacker, 'stance_fury') > 0 ? 1.35 : 1;
  const furyTakeMult = !passiveDmg && getStacks(victim, 'stance_fury') > 0 ? 1.35 : 1;
  const calmTakeMult = !passiveDmg && getStacks(victim, 'stance_calm') > 0 ? 0.75 : 1;
  let resDealMult = 1;
  let resTakeMult = 1;
  if (!passiveDmg) {
    const atkRes = unitResonanceTier(battle, attacker);
    if (atkRes) {
      if (atkRes.nightHellDmgPct && (battle.phase === 'night' || battle.hell || victim.hpSnapshot * 100 < victim.maxHp * 50)) {
        resDealMult *= 1 + atkRes.nightHellDmgPct / 100;
      }
      if (atkRes.closeRangeDmgPct && hexDist(attacker, victim) <= atkRes.closeRangeDmgPct.maxDist) {
        resDealMult *= 1 + atkRes.closeRangeDmgPct.pct / 100;
      }
      if (atkRes.debuffedTargetDmgPct && victim.statuses.some((st) => st.remain > 0 && DEBUFF_SET.has(st.category))) {
        resDealMult *= 1 + atkRes.debuffedTargetDmgPct / 100;
      }
      if (atkRes.allyZoneDmgPct && battle.zones.some((z) => z.remain > 0 && z.team === attacker.team)) {
        resDealMult *= 1 + atkRes.allyZoneDmgPct / 100;
      }
      if (atkRes.highEnergyDmgPct && attacker.energySnapshot >= atkRes.highEnergyDmgPct.minEnergy) {
        resDealMult *= 1 + atkRes.highEnergyDmgPct.pct / 100;
      }
    }
    const defRes = unitResonanceTier(battle, victim);
    if (defRes?.lowHpDmgReducePct && victim.hpSnapshot * 100 < victim.maxHp * defRes.lowHpDmgReducePct.belowPct) {
      resTakeMult *= 1 - defRes.lowHpDmgReducePct.pct / 100;
    }
  }
  const brittleBonus = !passiveDmg && getStacks(victim, 'brittle') > 0 ? 4 : 0;
  const wakeSleep = !passiveDmg && damage > 0 && getStacks(victim, 'sleep') > 0 && !battle.wokenThisTick.has(victim.id);
  const wakeBonus = wakeSleep ? SLEEP_WAKE_BONUS : 0;
  if (wakeSleep) battle.wokenThisTick.add(victim.id);
  const scaled = damage > 0 ? Math.max(1, Math.round(damage * hellMult * vulnMult * weakMult * empowerMult * guardMult * furyDealMult * furyTakeMult * calmTakeMult * resDealMult * resTakeMult)) + brittleBonus + wakeBonus : damage;
  const morphBlock = !passiveDmg && getStacks(victim, 'morph') > 0 ? MORPH_BLOCK : 0;
  const applied = scaled > 0 ? Math.max(1, scaled - morphBlock) : scaled;
  if (battle.ward?.active && victim.team === 1) {
    battle.ward.blockedHits++;
    emit(battle, { type: 'WardBlocked', unitId: attacker.id, targetId: victim.id, team: attacker.team, value: applied });
    return 0;
  }
  if (!passiveDmg && !isDerived && applied > 0 && attacker.alive && getStacks(attacker, 'conduit') > 0 && !battle.conduitFiredThisTick.has(attacker.id)) {
    battle.conduitFiredThisTick.add(attacker.id);
    battle.pendingConduits.push({ attackerId: attacker.id, pivotId: victim.id });
  }
  if (!passiveDmg && !isDerived && applied > 0 && attacker.team !== victim.team) {
    victim.lastDirectDmgTick = battle.tick;
    if (!victim.isSummon && attacker.alive) {
      for (const holder of battle.units) {
        if (!holder.alive || holder.isSummon || holder.team !== victim.team || holder === victim) continue;
        if (battle.counterFiredThisTick.has(holder.id)) continue;
        if (getStacks(holder, 'stun') > 0 || getStacks(holder, 'sleep') > 0) continue;
        const st = holder.statuses.find((s) => s.remain > 0 && statusById(s.id)?.trigger === 'on_ally_damaged');
        if (!st) continue;
        battle.counterFiredThisTick.add(holder.id);
        queueStatusTrigger(battle, holder.id, attacker.id, st.id, 'on_ally_damaged', st.stacks);
      }
    }
    if (getStacks(victim, 'soul_link') > 0) {
      const linked = battle.units.filter((u) => u.alive && u.team === victim.team && getStacks(u, 'soul_link') > 0);
      if (linked.length >= 2) {
        const others = linked.filter((u) => u !== victim);
        const share = Math.floor(applied / linked.length);
        if (share > 0) {
          const victimShare = applied - share * others.length;
          let totalTaken = applyResolvedDamage(battle, attacker, victim, victimShare, false, false, pierceShield, false);
          for (const ally of others) {
            totalTaken += applyResolvedDamage(battle, attacker, ally, share, false, false, pierceShield, true);
          }
          emit(battle, {
            type: 'DamageShared',
            unitId: victim.id,
            team: victim.team,
            value: applied,
            data: { count: linked.length, share, victimShare, attackerId: attacker.id },
          });
          totalTaken += applyFatalLink(battle, attacker, victim, applied);
          return totalTaken;
        }
      }
    }
  }
  if (!passiveDmg && !isDerived && applied > 0) {
    const link = victim.statuses.find((s) => s.remain > 0 && s.category === 'cover' && s.sourceId);
    const guardian = link?.sourceId ? unitById(battle, link.sourceId) : null;
    if (guardian?.alive && guardian !== victim && guardian.team === victim.team) {
      const redirected = Math.floor(applied / 2);
      if (redirected > 0) {
        const selfTaken = applyResolvedDamage(battle, attacker, victim, applied - redirected, false, false, pierceShield, isDerived);
        emit(battle, {
          type: 'DamageRedirected', unitId: victim.id, targetId: guardian.id, team: victim.team, value: redirected,
          data: { attackerId: attacker.id },
        });
        const guardTaken = applyResolvedDamage(battle, attacker, guardian, redirected, false, false, pierceShield, isDerived);
        return selfTaken + guardTaken + applyFatalLink(battle, attacker, victim, applied);
      }
    }
  }
  const taken = applyResolvedDamage(battle, attacker, victim, applied, isReflect, isDot, pierceShield, isDerived);
  if (!passiveDmg && !isDerived && applied > 0) {
    return taken + applyFatalLink(battle, attacker, victim, applied);
  }
  return taken;
}

type DisplacePlan =
  | { kind: 'move'; path: Cell[]; wallSlam?: { blockedBy: 'wall' | 'unit'; blockerId?: string } }
  | { kind: 'swap' }
  | { kind: 'leap'; dest: Cell | null }
  | null;

function stepDisplaceOptions(target: Unit, cursor: Cell, casterPos: Cell, occ: Set<number>, direction: 'push' | 'pull'): Cell[] {
  const currentDistance = hexDist(cursor, casterPos);
  return neighbors(cursor.col, cursor.row)
    .filter((cell) => !occ.has(cellKey(cell.col, cell.row))
      && (direction === 'pull' ? hexDist(cell, casterPos) < currentDistance : hexDist(cell, casterPos) > currentDistance)
      && !(target.line === 1 && !ownHalf(target.team, cell.row)))
    .sort((a, b) => (direction === 'pull' ? hexDist(a, casterPos) - hexDist(b, casterPos) : hexDist(b, casterPos) - hexDist(a, casterPos))
      || lrow(target.team, a.row) - lrow(target.team, b.row)
      || lcol(target.team, a.col) - lcol(target.team, b.col));
}

function planDisplacements(battle: Battle, pendings: PendingEffect[]): DisplacePlan[] {
  const wallKeys = activeWallKeys(battle);
  const snapshotOcc = new Set([...battle.occ, ...wallKeys]);
  const snapshotPositions = new Map<string, Cell>(battle.units.map((unit) => [unit.id, { col: unit.col, row: unit.row }]));
  return pendings.map((pending) => {
    if (pending.effect.type !== 'displace' && pending.effect.type !== 'leap') return null;
    const caster = unitById(battle, pending.unitId);
    const target = unitById(battle, pending.targetId);
    if (!caster?.alive || !target?.alive) return null;
    const casterPos = snapshotPositions.get(caster.id);
    const targetPos = snapshotPositions.get(target.id);
    if (!casterPos || !targetPos) return null;
    if (pending.effect.type === 'leap') {
      const dest = neighbors(targetPos.col, targetPos.row)
        .filter((cell) => !snapshotOcc.has(cellKey(cell.col, cell.row))
          && !(caster.line === 1 && !ownHalf(caster.team, cell.row)))
        .sort((a, b) => hexDist(a, casterPos) - hexDist(b, casterPos)
          || lrow(caster.team, a.row) - lrow(caster.team, b.row)
          || lcol(caster.team, a.col) - lcol(caster.team, b.col))[0];
      return { kind: 'leap', dest: dest ?? null };
    }
    if (pending.effect.dir === 'swap') {
      if (caster.id === target.id) return null;
      if ((caster.line === 1 && !ownHalf(caster.team, targetPos.row))
        || (target.line === 1 && !ownHalf(target.team, casterPos.row))) return null;
      return { kind: 'swap' };
    }
    const direction = pending.effect.dir === 'pull' ? 'pull' : 'push';
    const steps = Math.max(0, Math.floor(pending.effect.n ?? 1));
    const localOcc = new Set(snapshotOcc);
    const path: Cell[] = [];
    let cursor = { ...targetPos };
    for (let i = 0; i < steps; i++) {
      const next = stepDisplaceOptions(target, cursor, casterPos, localOcc, direction)[0];
      if (!next) break;
      localOcc.delete(cellKey(cursor.col, cursor.row));
      localOcc.add(cellKey(next.col, next.row));
      cursor = next;
      path.push({ ...next });
    }
    if (path.length < steps && direction === 'push' && pending.effect.wallSlam) {
      const currentDistance = hexDist(cursor, casterPos);
      const blockerCell = neighbors(cursor.col, cursor.row)
        .filter((cell) => hexDist(cell, casterPos) > currentDistance && localOcc.has(cellKey(cell.col, cell.row)))
        .sort((a, b) => hexDist(b, casterPos) - hexDist(a, casterPos)
          || lrow(target.team, a.row) - lrow(target.team, b.row)
          || lcol(target.team, a.col) - lcol(target.team, b.col))[0];
      const blocker = blockerCell
        ? battle.units.find((u) => u.alive && u.id !== target.id && u.col === blockerCell.col && u.row === blockerCell.row)
        : undefined;
      return {
        kind: 'move',
        path,
        wallSlam: blocker ? { blockedBy: 'unit', blockerId: blocker.id } : { blockedBy: 'wall' },
      };
    }
    return path.length ? { kind: 'move', path } : null;
  });
}

function commitDisplace(battle: Battle, pending: PendingEffect, plan: DisplacePlan): void {
  const caster = unitById(battle, pending.unitId);
  const target = unitById(battle, pending.targetId);
  if (!caster?.alive || !target?.alive || !plan) return;
  if (plan.kind === 'leap') {
    const wallKeys = activeWallKeys(battle);
    caster.targetId = target.id;
    let dest = plan.dest && !battle.occ.has(cellKey(plan.dest.col, plan.dest.row)) && !wallKeys.has(cellKey(plan.dest.col, plan.dest.row)) ? plan.dest : null;
    if (!dest) {
      dest = neighbors(target.col, target.row)
        .filter((cell) => !battle.occ.has(cellKey(cell.col, cell.row))
          && !wallKeys.has(cellKey(cell.col, cell.row))
          && !(caster.line === 1 && !ownHalf(caster.team, cell.row)))
        .sort((a, b) => hexDist(a, caster) - hexDist(b, caster)
          || lrow(caster.team, a.row) - lrow(caster.team, b.row)
          || lcol(caster.team, a.col) - lcol(caster.team, b.col))[0] ?? null;
    }
    if (dest) {
      const from = { col: caster.col, row: caster.row };
      battle.occ.delete(cellKey(from.col, from.row));
      caster.col = dest.col;
      caster.row = dest.row;
      battle.occ.add(cellKey(dest.col, dest.row));
      caster.displacedTick = battle.tick;
      emit(battle, {
        type: 'UnitDisplaced', unitId: caster.id, targetId: caster.id, team: caster.team,
        from, to: dest, cells: [{ ...dest }], data: { dir: 'leap', targetEnemyId: target.id },
      });
    }
    return;
  }
  if (plan.kind === 'swap') {
    if (caster.id === target.id) return;
    if ((caster.line === 1 && !ownHalf(caster.team, target.row))
      || (target.line === 1 && !ownHalf(target.team, caster.row))) return;
    const casterFrom = { col: caster.col, row: caster.row };
    const casterDest = { col: target.col, row: target.row };
    battle.occ.delete(cellKey(casterFrom.col, casterFrom.row));
    battle.occ.delete(cellKey(casterDest.col, casterDest.row));
    caster.col = casterDest.col;
    caster.row = casterDest.row;
    target.col = casterFrom.col;
    target.row = casterFrom.row;
    battle.occ.add(cellKey(caster.col, caster.row));
    battle.occ.add(cellKey(target.col, target.row));
    caster.displacedTick = battle.tick;
    target.displacedTick = battle.tick;
    battle.metrics[caster.team].swap++;
    emit(battle, {
      type: 'UnitDisplaced', unitId: caster.id, targetId: target.id, team: caster.team,
      from: casterFrom, to: casterDest, data: { dir: 'swap' },
    });
    return;
  }
  const direction = pending.effect.dir === 'pull' ? 'pull' : 'push';
  if (plan.path.length > 0) {
    const destination = plan.path[plan.path.length - 1];
    const wallKeys = activeWallKeys(battle);
    const key = cellKey(destination.col, destination.row);
    if (!battle.occ.has(key) && !wallKeys.has(key)) {
      const from = { col: target.col, row: target.row };
      battle.occ.delete(cellKey(target.col, target.row));
      target.col = destination.col;
      target.row = destination.row;
      battle.occ.add(key);
      target.displacedTick = battle.tick;
      battle.metrics[caster.team][direction]++;
      emit(battle, {
        type: 'UnitDisplaced', unitId: caster.id, targetId: target.id, team: caster.team,
        from, to: destination, cells: plan.path.map((cell) => ({ ...cell })),
        data: { dir: direction, steps: plan.path.length },
      });
    }
  }
  if (plan.wallSlam && pending.effect.wallSlam) {
    const slam = pending.effect.wallSlam;
    target.displacedTick = battle.tick;
    if (plan.path.length === 0) battle.metrics[caster.team].push++;
    const targetDealt = dealDamage(battle, caster, target, slam.dmg);
    if (pending.actionEvent) pending.actionEvent.value = (pending.actionEvent.value ?? 0) + targetDealt;
    if (slam.stunTicks && !consumeImmuneIfDebuff(battle, caster, target, 'stun')) {
      mountLegacyMark(battle, target, 'stun', slam.stunTicks);
      interruptUnitCasts(battle, target, '被眩晕打断');
    }
    if (slam.markCategory && !consumeImmuneIfDebuff(battle, caster, target, slam.markCategory)) {
      mountLegacyMark(battle, target, slam.markCategory, slam.markTicks ?? 6);
    }
    if (plan.wallSlam.blockedBy === 'unit' && plan.wallSlam.blockerId) {
      const blocker = unitById(battle, plan.wallSlam.blockerId);
      if (blocker?.alive && blocker.team !== caster.team) {
        const blockerDealt = dealDamage(battle, caster, blocker, slam.dmg);
        if (pending.actionEvent) pending.actionEvent.value = (pending.actionEvent.value ?? 0) + blockerDealt;
        if (slam.markCategory && !consumeImmuneIfDebuff(battle, caster, blocker, slam.markCategory)) {
          mountLegacyMark(battle, blocker, slam.markCategory, slam.markTicks ?? 6);
        }
      }
    }
    emit(battle, {
      type: 'WallSlam', unitId: caster.id, targetId: target.id, team: caster.team, value: slam.dmg,
      data: { blockedBy: plan.wallSlam.blockedBy, blockerId: plan.wallSlam.blockerId },
    });
  }
}

function applyGaugeShift(target: Unit, effect: Effect, scale = 1, skipSlot?: number): number {
  const gauge = (effect.gauge ?? 0) * scale;
  target.gauge = Math.max(0, Math.min(GAUGE, target.gauge + gauge));
  if (effect.energy) target.energy = Math.max(0, Math.min(ENERGY_MAX, target.energy + effect.energy * scale));
  if (effect.cd) {
    const delta = effect.cd * scale;
    if (effect.slot !== undefined) {
      if (effect.slot === TALENT_SLOT) target.talentCd = Math.max(0, target.talentCd + delta);
      else if (effect.slot >= 0 && effect.slot < target.cd.length) target.cd[effect.slot] = Math.max(0, target.cd[effect.slot] + delta);
    } else {
      if (skipSlot !== TALENT_SLOT) target.talentCd = Math.max(0, target.talentCd + delta);
      for (let slot = 0; slot < target.cd.length; slot++) {
        if (slot !== skipSlot) target.cd[slot] = Math.max(0, target.cd[slot] + delta);
      }
    }
  }
  return gauge;
}

function consumeImmuneIfDebuff(battle: Battle, caster: Unit, target: Unit, category: string): boolean {
  if (caster.team === target.team || !DEBUFF_SET.has(category)) return false;
  const immuneInst = target.statuses.find((s) => s.remain > 0 && s.category === 'immune');
  if (!immuneInst) return false;
  immuneInst.remain = 0;
  target.statuses = target.statuses.filter((s) => s.remain > 0);
  emit(battle, {
    type: 'ImmuneBlocked', unitId: target.id, targetId: caster.id, team: target.team,
    data: { category },
  });
  return true;
}

function interruptUnitCasts(battle: Battle, unit: Unit, reason: string): void {
  const remaining = [];
  let changed = false;
  for (const cast of battle.casts) {
    if (cast.unitId === unit.id) {
      changed = true;
      battle.castVoid++;
      emit(battle, {
        type: 'CastVoided', unitId: unit.id, targetId: cast.targetId, team: unit.team,
        skillId: cast.choice.skill?.id ?? undefined, reason,
        data: { slot: cast.choice.slot },
      });
      continue;
    }
    remaining.push(cast);
  }
  if (changed) {
    battle.casts = remaining;
    unit.casting = -1;
  }
}

interface FlushContext {
  gaugeBeforeFlush: Map<string, number>;
  atkBeforeFlush: Map<string, number>;
  atkPosBonusBeforeFlush: Map<string, number>;
  stolenGrants: Array<() => void>;
  transferredDebuffs: Array<() => void>;
}

function makeFlushContext(battle: Battle): FlushContext {
  const gaugeBeforeFlush = new Map<string, number>();
  const atkBeforeFlush = new Map<string, number>();
  const atkPosBonusBeforeFlush = new Map<string, number>();
  for (const unit of battle.units) {
    gaugeBeforeFlush.set(unit.id, unit.gauge);
    atkBeforeFlush.set(unit.id, effectiveAtk(unit));
    atkPosBonusBeforeFlush.set(
      unit.id,
      unit.atkMods.filter((m) => m.remain > 0 && m.amount > 0).reduce((s, m) => s + m.amount, 0),
    );
  }
  return { gaugeBeforeFlush, atkBeforeFlush, atkPosBonusBeforeFlush, stolenGrants: [], transferredDebuffs: [] };
}

function applyNonDamage(battle: Battle, pending: PendingEffect, plan: DisplacePlan = null, ctx?: FlushContext): void {
  const caster = unitById(battle, pending.unitId);
  const target = unitById(battle, pending.targetId);
  const effect = pending.effect;
  if (!caster || !target?.alive) return;
  if (effect.onlyIfSelfHpBelowPct !== undefined && !(caster.hp * 100 < caster.maxHp * effect.onlyIfSelfHpBelowPct)) return;
  if (effect.type === 'displace' || effect.type === 'leap') {
    commitDisplace(battle, pending, plan);
  } else if (effect.type === 'hex_zone') {
    const kind = effect.zoneKind ?? 'hunt';
    const extraZone = {
      sourceId: caster.id,
      age: 0,
      ...(effect.interval !== undefined ? { interval: effect.interval } : {}),
      ...(effect.pulseRadius !== undefined ? { pulseRadius: effect.pulseRadius } : {}),
      ...(effect.tickDmg !== undefined ? { tickDmg: effect.tickDmg } : {}),
      ...(effect.tickHeal !== undefined ? { tickHeal: effect.tickHeal } : {}),
    };
    const extraData = {
      ...(effect.interval !== undefined ? { interval: effect.interval } : {}),
      ...(effect.pulseRadius !== undefined ? { pulseRadius: effect.pulseRadius } : {}),
      ...(effect.tickDmg !== undefined ? { tickDmg: effect.tickDmg } : {}),
      ...(effect.tickHeal !== undefined ? { tickHeal: effect.tickHeal } : {}),
    };
    if (effect.placement === 'behind_target') {
      const dist = hexDist(caster, target);
      const behind = neighbors(target.col, target.row)
        .filter((cell) => hexDist(caster, cell) > dist && !battle.occ.has(cellKey(cell.col, cell.row)));
      if (!behind.length) return;
      const cells = new Set(behind.map((cell) => cellKey(cell.col, cell.row)));
      battle.zones.push({ cells, remain: effect.ticks ?? 1, team: caster.team, kind, tick: battle.tick, used: false, ...extraZone });
      emit(battle, {
        type: 'ZoneCreated', unitId: caster.id, team: caster.team,
        cells: behind.map((cell) => ({ ...cell })),
        data: { remain: effect.ticks ?? 1, kind, placement: 'behind_target', ...extraData },
      });
    } else if (effect.placement === 'near_target') {
      const wallKeys = activeWallKeys(battle);
      const nearTarget = neighbors(target.col, target.row)
        .filter((cell) => {
          const k = cellKey(cell.col, cell.row);
          return !battle.occ.has(k) && !wallKeys.has(k);
        })
        .sort((a, b) => hexDist(a, caster) - hexDist(b, caster)
          || lrow(caster.team, a.row) - lrow(caster.team, b.row)
          || lcol(caster.team, a.col) - lcol(caster.team, b.col));
      const chosen = nearTarget[0] ?? neighbors(caster.col, caster.row)
        .filter((cell) => {
          const k = cellKey(cell.col, cell.row);
          return !battle.occ.has(k) && !wallKeys.has(k);
        })
        .sort((a, b) => hexDist(a, target) - hexDist(b, target)
          || lrow(caster.team, a.row) - lrow(caster.team, b.row)
          || lcol(caster.team, a.col) - lcol(caster.team, b.col))[0];
      if (!chosen) return;
      const cells = new Set([cellKey(chosen.col, chosen.row)]);
      battle.zones.push({ cells, remain: effect.ticks ?? 1, team: caster.team, kind, tick: battle.tick, used: false, ...extraZone });
      emit(battle, {
        type: 'ZoneCreated', unitId: caster.id, team: caster.team,
        cells: [{ ...chosen }],
        data: { remain: effect.ticks ?? 1, kind, placement: 'near_target', ...extraData },
      });
    } else {
      const radius = Math.max(0, effect.radius ?? 0);
      const cells = new Set(ringCells(target, radius).map((cell) => cellKey(cell.col, cell.row)));
      battle.zones.push({ cells, remain: effect.ticks ?? 1, team: caster.team, kind, tick: battle.tick, used: false, ...extraZone });
      emit(battle, {
        type: 'ZoneCreated', unitId: caster.id, team: caster.team,
        cells: [...cells].map((key) => ({ col: key % COLS, row: Math.floor(key / COLS) })),
        data: { remain: effect.ticks ?? 1, kind, ...extraData },
      });
    }
  } else if (effect.type === 'mark') {
    const markCategory = effect.category ?? 'mark';
    if (consumeImmuneIfDebuff(battle, caster, target, markCategory)) return;
    mountLegacyMark(battle, target, markCategory, effect.ticks ?? 1, caster.id, {
      ...(effect.bankPct !== undefined ? { bankPct: effect.bankPct } : {}),
      ...(effect.bankMax !== undefined ? { bankMax: effect.bankMax } : {}),
    });
    if (markCategory === 'taunt' && caster.alive && caster.team !== target.team) {
      target.targetId = caster.id;
      interruptUnitCasts(battle, target, '被嘲讽打断');
    } else if (markCategory === 'charm') {
      interruptUnitCasts(battle, target, '被魅惑打断');
    } else if (markCategory === 'stun') {
      interruptUnitCasts(battle, target, '被眩晕打断');
    } else if (markCategory === 'sleep') {
      interruptUnitCasts(battle, target, '被沉睡打断');
    } else if (markCategory === 'silence') {
      interruptUnitCasts(battle, target, '被沉默打断');
    } else if (markCategory === 'exile') {
      interruptUnitCasts(battle, target, '被放逐打断');
    }
  } else if (effect.type === 'mount_status') {
    const def = statusById(effect.statusId ?? '');
    if (def && consumeImmuneIfDebuff(battle, caster, target, def.category)) return;
    mountStatus(battle, target, effect.statusId ?? '', { sourceId: caster.id });
  } else if (effect.type === 'gauge_shift') {
    const value = applyGaugeShift(target, effect, 1, effect.skipSelfSlot && target === caster ? pending.sourceSlot : undefined);
    emit(battle, {
      type: 'GaugeShifted', unitId: target.id, team: target.team, value,
      data: { energy: effect.energy ?? 0, cd: effect.cd ?? 0 },
    });
  } else if (effect.type === 'cadence_shift') {
    const delta = effect.amount ?? 0;
    target.cadence = Math.max(0, target.cadence + delta);
    emit(battle, {
      type: 'CadenceShifted', unitId: target.id, team: target.team, value: target.cadence,
      data: { delta },
    });
  } else if (effect.type === 'heal') {
    if (isDying(battle, target)) return;
    const rawHeal = scaleSustainAmount(battle, target, effect.amount ?? 0);
    const effectiveHeal = getStacks(target, 'wound') > 0 ? Math.floor(rawHeal / 2) : rawHeal;
    const gain = Math.min(target.maxHp - target.hp, effectiveHeal);
    target.hp += gain;
    battle.metrics[caster.team].healing += gain;
    emit(battle, { type: 'HealApplied', unitId: caster.id, targetId: target.id, team: caster.team, value: gain });
    if (gain > 0) notifySustain(battle, target);
  } else if (effect.type === 'spread_status') {
    const cats = effect.categories?.length ? effect.categories : (effect.category ? [effect.category] : []);
    if (!cats.length) return;
    const radius = Math.max(1, effect.radius ?? 1);
    const limit = Math.max(1, effect.limit ?? 2);
    const neighborsList = battle.units
      .filter((other) => other.alive && !isDying(battle, other) && other !== target && other.team !== caster.team && hexDist(other, target) <= radius)
      .sort((a, b) => hexDist(a, target) - hexDist(b, target)
        || lrow(caster.team, a.row) - lrow(caster.team, b.row)
        || lcol(caster.team, a.col) - lcol(caster.team, b.col)
        || a.idx - b.idx)
      .slice(0, limit);
    let spreadCount = 0;
    for (const cat of cats) {
      const srcInst = target.statuses.find((s) => s.remain > 0 && s.category === cat);
      if (!srcInst) continue;
      const def = statusById(srcInst.id);
      for (const neighbor of neighborsList) {
        if (consumeImmuneIfDebuff(battle, caster, neighbor, cat)) continue;
        if (def) mountStatus(battle, neighbor, srcInst.id, { sourceId: caster.id });
        else mountLegacyMark(battle, neighbor, cat, effect.ticks ?? Math.max(1, srcInst.remain), caster.id);
        spreadCount++;
      }
    }
    if (spreadCount > 0) {
      emit(battle, {
        type: 'StatusSpread', unitId: caster.id, targetId: target.id, team: caster.team, value: spreadCount,
        data: { categories: cats, targets: neighborsList.map((u) => u.id) },
      });
    }
  } else if (effect.type === 'amplify_stacks') {
    if (isDying(battle, target)) return;
    const cat = effect.category ?? '';
    const mult = Math.max(1, effect.multiplier ?? 2);
    const inst = target.statuses.find((s) => s.remain > 0 && s.category === cat);
    if (!inst) return;
    const def = statusById(inst.id);
    const maxStacks = def?.maxStacks ?? 5;
    const before = inst.stacks;
    inst.stacks = Math.min(maxStacks, inst.stacks * mult);
    if (def) inst.remain = def.duration;
    inst.used = false;
    inst.sourceId = caster.id;
    emit(battle, {
      type: 'StatusAmplified', unitId: caster.id, targetId: target.id, team: caster.team, value: inst.stacks,
      data: { category: cat, before, after: inst.stacks },
    });
  } else if (effect.type === 'self_damage') {
    if (!caster.alive || isDying(battle, caster)) return;
    const raw = Math.max(0, Math.round(effect.amount ?? 0));
    const loss = Math.min(Math.max(0, caster.hp - 1), raw);
    caster.hp -= loss;
    emit(battle, { type: 'SelfDamageApplied', unitId: caster.id, team: caster.team, value: loss });
  } else if (effect.type === 'shield') {
    if (isDying(battle, target)) return;
    const amount = scaleSustainAmount(battle, target, Math.max(0, Math.round(effect.amount ?? 0)));
    const ticks = Math.max(1, effect.ticks ?? 8);
    if (amount > 0) {
      target.shields.push({ amount, remain: ticks, ...(effect.onBreak ? { onBreak: effect.onBreak } : {}) });
      emit(battle, {
        type: 'ShieldApplied', unitId: caster.id, targetId: target.id, team: caster.team, value: amount,
        data: { ticks, ...(effect.onBreak ? { onBreak: true } : {}) },
      });
      notifySustain(battle, target);
    }
  } else if (effect.type === 'reflect_dmg') {
    dealDamage(battle, caster, target, effect.amount ?? effect.dmg ?? 0, true);
  } else if (effect.type === 'settle_bank') {
    const st = target.statuses.find((s) => s.remain > 0 && s.category === 'debt_bank');
    const banked = st?.bankedDmg ?? 0;
    const pct = effect.bankPct ?? st?.bankPct ?? 60;
    const bonus = st ? Math.round(banked * pct / 100) : 0;
    if (st) {
      target.statuses = target.statuses.filter((s) => s !== st);
      emit(battle, {
        type: 'StatusExpired', unitId: target.id, team: target.team, value: st.stacks,
        data: { statusId: st.id },
      });
    }
    const total = (effect.baseDmg ?? 0) + bonus;
    const dealt = total > 0 ? dealDamage(battle, caster, target, total, true, false, true, true) : 0;
    if (pending.actionEvent) pending.actionEvent.value = (pending.actionEvent.value ?? 0) + dealt;
    emit(battle, {
      type: 'DebtSettled', unitId: caster.id, targetId: target.id, team: caster.team, value: dealt,
      data: { banked, pct, early: true },
    });
  } else if (effect.type === 'cleanse') {
    if (isDying(battle, target)) return;
    const maxCleanse = Math.max(1, effect.count ?? 1);
    let cleansed = 0;
    const categories: string[] = [];
    while (cleansed < maxCleanse) {
      let bestCat: string | null = null;
      let bestIdx = Infinity;
      for (const st of target.statuses) {
        if (st.remain <= 0 || !DEBUFF_SET.has(st.category)) continue;
        const idx = DEBUFF_PRIORITY.indexOf(st.category as typeof DEBUFF_PRIORITY[number]);
        if (idx >= 0 && idx < bestIdx) {
          bestIdx = idx;
          bestCat = st.category;
        }
      }
      if (!bestCat) break;
      target.statuses = target.statuses.filter((st) => st.category !== bestCat);
      cleansed++;
      categories.push(bestCat);
    }
    if (cleansed > 0) {
      emit(battle, {
        type: 'StatusCleansed', unitId: caster.id, targetId: target.id, team: caster.team, value: cleansed,
        data: { categories },
      });
      if (effect.healPerCleanse) {
        const rawHeal = scaleSustainAmount(battle, target, cleansed * effect.healPerCleanse);
        const effectiveHeal = getStacks(target, 'wound') > 0 ? Math.floor(rawHeal / 2) : rawHeal;
        const gain = Math.min(target.maxHp - target.hp, effectiveHeal);
        target.hp += gain;
        battle.metrics[caster.team].healing += gain;
        emit(battle, { type: 'HealApplied', unitId: caster.id, targetId: target.id, team: caster.team, value: gain });
        if (gain > 0) notifySustain(battle, target);
        if (pending.actionEvent) pending.actionEvent.value = (pending.actionEvent.value ?? 0) + gain;
      }
    }
  } else if (effect.type === 'strip') {
    if (isDying(battle, target)) return;
    const maxStrip = Math.max(1, effect.count ?? 1);
    let stripped = 0;
    const categories: string[] = [];
    if (effect.stripShield && stripped < maxStrip && target.shields.some((s) => s.remain > 0 && s.amount > 0)) {
      target.shields = [];
      stripped++;
      categories.push('shield');
    }
    while (stripped < maxStrip) {
      let bestCat: string | null = null;
      let bestIdx = Infinity;
      for (const st of target.statuses) {
        if (st.remain <= 0 || !BUFF_SET.has(st.category)) continue;
        const idx = BUFF_PRIORITY.indexOf(st.category as typeof BUFF_PRIORITY[number]);
        if (idx >= 0 && idx < bestIdx) {
          bestIdx = idx;
          bestCat = st.category;
        }
      }
      if (!bestCat) break;
      target.statuses = target.statuses.filter((st) => st.category !== bestCat);
      stripped++;
      categories.push(bestCat);
    }
    if (stripped > 0) {
      emit(battle, {
        type: 'StatusStripped', unitId: caster.id, targetId: target.id, team: caster.team, value: stripped,
        data: { categories },
      });
    }
    if (effect.selfShieldPerStrip && stripped > 0 && caster.alive && !isDying(battle, caster)) {
      battle.pendingStripShields.push({
        unitId: caster.id,
        amount: effect.selfShieldPerStrip * stripped,
        ticks: Math.max(1, effect.shieldTicks ?? 8),
      });
    }
    const rawBase = effect.baseDmg ?? 0;
    const perBase = rawBase <= 0 ? 0 : Math.max(1, Math.round(rawBase / Math.max(1, pending.batchMaxHits ?? 1)));
    const bonus = effect.bonusIfCategory && getStacks(target, effect.bonusIfCategory) > 0 ? (effect.bonusDmg ?? 0) : 0;
    const totalDmg = perBase + bonus + stripped * (effect.perStripDmg ?? 0);
    if (totalDmg > 0) {
      const dealt = dealDamage(battle, caster, target, totalDmg);
      if (pending.actionEvent) pending.actionEvent.value = (pending.actionEvent.value ?? 0) + dealt;
    }
  } else if (effect.type === 'detonate_category') {
    if (isDying(battle, target)) return;
    const stacks = getStacks(target, effect.category ?? '');
    if (stacks <= 0) return;
    target.statuses = target.statuses.filter((status) => status.category !== effect.category);
    const damage = (effect.baseDmg ?? 0) + stacks * (effect.perStackDmg ?? 0);
    battle.metrics[caster.team].detonate++;
    battle.metrics[caster.team].detonateDmg += damage;
    emit(battle, {
      type: 'StatusDetonated', unitId: caster.id, targetId: target.id, team: caster.team, value: stacks,
      data: { category: effect.category ?? '', damage },
    });
    const dealt = dealDamage(battle, caster, target, damage);
    if (pending.actionEvent) pending.actionEvent.value = (pending.actionEvent.value ?? 0) + dealt;
  } else if (effect.type === 'summon') {
    if (!caster.alive || isDying(battle, caster)) return;
    const def = summonById(effect.summonId ?? '');
    if (!def) return;
    const active = battle.units.filter((u) => u.alive && !isDying(battle, u) && u.summonerId === caster.id);
    if (active.length >= (effect.maxActive ?? 2)) return;
    const anchor = unitById(battle, caster.targetId) ?? nearestEnemy(battle, caster) ?? caster;
    const wallKeys = activeWallKeys(battle);
    const findOpen = (radius: number) => ringCells(caster, radius)
      .filter((cell) => !battle.occ.has(cellKey(cell.col, cell.row)) && !wallKeys.has(cellKey(cell.col, cell.row)))
      .sort((a, b) => hexDist(a, anchor) - hexDist(b, anchor)
        || lrow(caster.team, a.row) - lrow(caster.team, b.row)
        || lcol(caster.team, a.col) - lcol(caster.team, b.col));
    const chosen = findOpen(1)[0] ?? findOpen(2)[0];
    if (!chosen) return;
    const nextIdx = Math.max(-1, ...battle.units.filter((u) => u.team === caster.team).map((u) => u.idx)) + 1;
    const duration = effect.duration ?? def.duration;
    const summonHero = {
      id: def.id,
      name: def.name,
      hp: def.hp,
      atk: def.atk,
      rate: def.rate,
      range: def.range,
      line: def.line,
      talent: {
        id: `t_${def.id}`,
        name: '基础工偶',
        chainLevel: 'L0' as const,
        prerequisite: null,
        band: 4 as const,
        cd: 99,
        cost: 99,
        shape: 'single' as const,
        target: { side: 'enemy' as const, pick: 'stable' as const, limit: 1 },
        when: { type: 'always' as const },
        effects: [],
      },
    };
    const summoned: Unit = {
      id: `${caster.team}-${def.id}-${nextIdx}`,
      team: caster.team,
      idx: nextIdx,
      def: summonHero,
      col: chosen.col,
      row: chosen.row,
      line: def.line,
      hp: def.hp,
      maxHp: def.hp,
      hpSnapshot: def.hp,
      shieldSnapshot: 0,
      energySnapshot: ENERGY_START,
      resCastCount: 0,
      resActionCount: 0,
      gauge: 0,
      energy: ENERGY_START,
      cadence: 0,
      talent: summonHero.talent,
      talentCd: 99,
      talentPolicy: null,
      cd: [0, 0, 0, 0],
      skills: [null, null, null, null],
      policies: [null, null, null, null],
      targetId: null,
      alive: true,
      lastKillTick: 0,
      displacedTick: -1,
      lastDirectDmgTick: -999,
      lastSkillCastTick: -999,
      statuses: [],
      shields: [],
      atkMods: [],
      casting: -1,
      moveDest: null,
      intent: { action: 'wait', skillId: null, band: 4, reason: '等待指令', targetId: null, moveDest: null, slot: -1, castTime: 0 },
      isSummon: true,
      summonerId: caster.id,
      summonRemain: duration,
    };
    battle.units.push(summoned);
    battle.occ.add(cellKey(chosen.col, chosen.row));
    emit(battle, {
      type: 'UnitSummoned', unitId: caster.id, targetId: summoned.id, team: caster.team, to: chosen, value: duration,
      data: { summonId: def.id, name: def.name },
    });
  } else if (effect.type === 'detonate_summon') {
    if (!caster.alive) return;
    const summons = battle.units
      .filter((u) => u.alive && u.summonerId === caster.id)
      .sort((a, b) => (a.summonRemain ?? 999) - (b.summonRemain ?? 999) || a.idx - b.idx);
    if (!summons.length) return;
    const baseRadius = Math.max(1, effect.radius ?? 1);
    const limit = Math.max(1, effect.limit ?? 3);
    const enemiesInRange = (center: Unit, r: number) => battle.units
      .filter((u) => u.alive && u.team !== caster.team && hexDist(u, center) <= r)
      .sort((a, b) => hexDist(a, center) - hexDist(b, center)
        || lrow(caster.team, a.row) - lrow(caster.team, b.row)
        || lcol(caster.team, a.col) - lcol(caster.team, b.col)
        || a.idx - b.idx);
    let chosen = summons.find((s) => enemiesInRange(s, baseRadius).length > 0);
    let useRadius = baseRadius;
    if (!chosen) {
      chosen = summons[0];
      useRadius = baseRadius + 1;
    }
    const targets = enemiesInRange(chosen, useRadius).slice(0, limit);
    let totalDealt = 0;
    for (const enemy of targets) {
      totalDealt += dealDamage(battle, caster, enemy, effect.dmg ?? 34);
      if (effect.markCategory && !consumeImmuneIfDebuff(battle, caster, enemy, effect.markCategory)) {
        mountLegacyMark(battle, enemy, effect.markCategory, effect.markTicks ?? 6, caster.id);
      }
    }
    if (pending.actionEvent) pending.actionEvent.value = (pending.actionEvent.value ?? 0) + totalDealt;
    chosen.hp = 0;
    chosen.alive = false;
    battle.occ.delete(cellKey(chosen.col, chosen.row));
    emit(battle, {
      type: 'SummonDetonated', unitId: caster.id, targetId: chosen.id, team: caster.team,
      from: { col: chosen.col, row: chosen.row }, value: totalDealt,
      data: { radius: useRadius, hitCount: targets.length },
    });
    emit(battle, { type: 'UnitDown', unitId: chosen.id, team: chosen.team, reason: '过载自爆' });
  } else if (effect.type === 'switch_stance') {
    if (!target.alive) return;
    const nextStance = effect.stance === 'fury' ? 'fury' : 'calm';
    const nextCategory = nextStance === 'fury' ? 'stance_fury' : 'stance_calm';
    const hadCalm = getStacks(target, 'stance_calm') > 0;
    const hadFury = getStacks(target, 'stance_fury') > 0;
    target.statuses = target.statuses.filter((s) => s.category !== 'stance_fury' && s.category !== 'stance_calm');
    mountLegacyMark(battle, target, nextCategory, 999, caster.id);
    const leaveCalmBonus = hadCalm && nextStance === 'fury';
    if (leaveCalmBonus) {
      target.energy = Math.min(ENERGY_MAX, target.energy + 2);
      target.gauge = Math.max(0, target.gauge + 20);
    }
    emit(battle, {
      type: 'StanceSwitched',
      unitId: target.id,
      targetId: target.id,
      team: target.team,
      value: nextStance === 'fury' ? 1 : 0,
      data: {
        stance: nextStance,
        from: hadCalm ? 'calm' : hadFury ? 'fury' : 'none',
        leaveCalmBonus,
      },
    });
  } else if (effect.type === 'steal_buff') {
    if (isDying(battle, target) || !caster.alive || isDying(battle, caster)) return;
    const maxSteal = Math.max(1, effect.count ?? 1);
    let stolen = 0;
    const categories: string[] = [];
    const stolenShields: Array<{ amount: number; remain: number }> = [];
    if (effect.stealShield && stolen < maxSteal && target.shields.some((s) => s.remain > 0 && s.amount > 0)) {
      for (const sh of target.shields) {
        if (sh.remain > 0 && sh.amount > 0) stolenShields.push({ amount: sh.amount, remain: sh.remain });
      }
      target.shields = [];
      stolen++;
      categories.push('shield');
    }
    const stolenStatuses: Array<{ id: string; category: string; remain: number; stacks: number }> = [];
    while (stolen < maxSteal) {
      let bestCat: string | null = null;
      let bestIdx = Infinity;
      for (const st of target.statuses) {
        if (st.remain <= 0 || !BUFF_SET.has(st.category)) continue;
        const idx = BUFF_PRIORITY.indexOf(st.category as typeof BUFF_PRIORITY[number]);
        if (idx >= 0 && idx < bestIdx) {
          bestIdx = idx;
          bestCat = st.category;
        }
      }
      if (!bestCat) break;
      const picked = target.statuses.filter((st) => st.remain > 0 && st.category === bestCat);
      const bestRemain = Math.max(...picked.map((st) => st.remain));
      const totalStacks = picked.reduce((sum, st) => sum + st.stacks, 0);
      stolenStatuses.push({ id: picked[0].id, category: bestCat, remain: bestRemain, stacks: totalStacks });
      target.statuses = target.statuses.filter((st) => st.category !== bestCat);
      stolen++;
      categories.push(bestCat);
    }
    if (stolen > 0) {
      const grant = () => {
        if (!caster.alive || isDying(battle, caster)) return;
        for (const sh of stolenShields) {
          caster.shields.push({ amount: sh.amount, remain: sh.remain });
          emit(battle, {
            type: 'ShieldApplied', unitId: caster.id, targetId: caster.id, team: caster.team, value: sh.amount,
            data: { ticks: sh.remain, stolen: true },
          });
          if (sh.amount > 0) notifySustain(battle, caster);
        }
        for (const st of stolenStatuses) {
          const def = statusById(st.id);
          if (def) mountStatus(battle, caster, st.id, { category: st.category, duration: st.remain, sourceId: caster.id });
          else mountLegacyMark(battle, caster, st.category, st.remain, caster.id);
        }
      };
      if (ctx) ctx.stolenGrants.push(grant);
      else grant();
      emit(battle, {
        type: 'BuffStolen', unitId: caster.id, targetId: target.id, team: caster.team, value: stolen,
        data: { categories },
      });
    }
  } else if (effect.type === 'transfer_debuff') {
    if (!caster.alive || isDying(battle, caster) || !target.alive || isDying(battle, target)) return;
    const maxTransfer = Math.max(1, effect.count ?? 1);
    let transferred = 0;
    const categories: string[] = [];
    const pickedDebuffs: Array<{ id: string; category: string; remain: number; stacks: number }> = [];
    while (transferred < maxTransfer) {
      let bestCat: string | null = null;
      let bestIdx = Infinity;
      for (const st of caster.statuses) {
        if (st.remain <= 0 || !DEBUFF_SET.has(st.category)) continue;
        const idx = DEBUFF_PRIORITY.indexOf(st.category as typeof DEBUFF_PRIORITY[number]);
        if (idx >= 0 && idx < bestIdx) {
          bestIdx = idx;
          bestCat = st.category;
        }
      }
      if (!bestCat) break;
      const picked = caster.statuses.filter((st) => st.remain > 0 && st.category === bestCat);
      const bestRemain = Math.max(...picked.map((st) => st.remain));
      const totalStacks = picked.reduce((sum, st) => sum + st.stacks, 0);
      pickedDebuffs.push({ id: picked[0].id, category: bestCat, remain: bestRemain, stacks: totalStacks });
      caster.statuses = caster.statuses.filter((st) => st.category !== bestCat);
      transferred++;
      categories.push(bestCat);
    }
    const usedFallback = transferred === 0 && Boolean(effect.fallbackCategory);
    const deliver = () => {
      if (!target.alive || isDying(battle, target)) return;
      if (pickedDebuffs.length > 0) {
        for (const st of pickedDebuffs) {
          if (consumeImmuneIfDebuff(battle, caster, target, st.category)) continue;
          const def = statusById(st.id);
          if (def) mountStatus(battle, target, st.id, { category: st.category, duration: st.remain, sourceId: caster.id });
          else mountLegacyMark(battle, target, st.category, st.remain, caster.id);
          if (st.category === 'taunt' && caster.alive && caster.team !== target.team) {
            target.targetId = caster.id;
            interruptUnitCasts(battle, target, '被嘲讽打断');
          } else if (st.category === 'charm') {
            interruptUnitCasts(battle, target, '被魅惑打断');
          } else if (st.category === 'stun') {
            interruptUnitCasts(battle, target, '被眩晕打断');
          } else if (st.category === 'sleep') {
            interruptUnitCasts(battle, target, '被沉睡打断');
          } else if (st.category === 'silence') {
            interruptUnitCasts(battle, target, '被沉默打断');
          }
        }
      } else if (effect.fallbackCategory) {
        const fbCat = effect.fallbackCategory;
        if (!consumeImmuneIfDebuff(battle, caster, target, fbCat)) {
          mountLegacyMark(battle, target, fbCat, effect.fallbackTicks ?? 6, caster.id);
        }
      }
    };
    if (ctx) ctx.transferredDebuffs.push(deliver);
    else deliver();
    if (transferred > 0 || usedFallback) {
      emit(battle, {
        type: 'DebuffTransferred', unitId: caster.id, targetId: target.id, team: caster.team, value: transferred,
        data: { categories, fallback: usedFallback },
      });
    }
  } else if (effect.type === 'steal_gauge') {
    if (!caster.alive || isDying(battle, caster) || !target.alive || isDying(battle, target)) return;
    const baseGauge = Math.max(0, ctx?.gaugeBeforeFlush.get(target.id) ?? target.gauge);
    let raw = effect.pct !== undefined
      ? Math.round(baseGauge * effect.pct / 100)
      : (effect.amount ?? 0);
    if (effect.minAmount !== undefined) raw = Math.max(effect.minAmount, raw);
    if (effect.maxAmount !== undefined) raw = Math.min(effect.maxAmount, raw);
    const stolen = Math.max(0, Math.min(baseGauge, raw));
    if (stolen > 0) {
      target.gauge = Math.max(0, target.gauge - stolen);
      const grant = () => {
        if (!caster.alive || isDying(battle, caster)) return;
        caster.gauge = Math.max(0, Math.min(GAUGE, caster.gauge + stolen));
      };
      if (ctx) ctx.stolenGrants.push(grant);
      else grant();
      emit(battle, {
        type: 'GaugeShifted', unitId: target.id, team: target.team, value: -stolen,
        data: { energy: 0, cd: 0, stolenBy: caster.id },
      });
      emit(battle, {
        type: 'GaugeShifted', unitId: caster.id, team: caster.team, value: stolen,
        data: { energy: 0, cd: 0, stolenFrom: target.id },
      });
    }
  } else if (effect.type === 'steal_atk') {
    if (!caster.alive || isDying(battle, caster) || !target.alive || isDying(battle, target)) return;
    const amount = Math.max(0, effect.amount ?? 0);
    const ticks = Math.max(1, effect.ticks ?? 14);
    const baseTargetAtk = ctx?.atkBeforeFlush.get(target.id) ?? effectiveAtk(target);
    const loss = Math.min(amount, Math.max(0, baseTargetAtk - 1));
    const currentPosBonus = ctx?.atkPosBonusBeforeFlush.get(caster.id)
      ?? caster.atkMods.filter((m) => m.remain > 0 && m.amount > 0).reduce((s, m) => s + m.amount, 0);
    const gain = effect.cap !== undefined ? Math.min(loss, Math.max(0, effect.cap - currentPosBonus)) : loss;
    if (loss > 0) {
      target.atkMods.push({ amount: -loss, remain: ticks });
      const grant = () => {
        if (!caster.alive || isDying(battle, caster) || gain <= 0) return;
        const livePos = caster.atkMods.filter((m) => m.remain > 0 && m.amount > 0).reduce((s, m) => s + m.amount, 0);
        const applied = effect.cap !== undefined ? Math.min(gain, Math.max(0, effect.cap - livePos)) : gain;
        if (applied > 0) caster.atkMods.push({ amount: applied, remain: ticks });
      };
      if (ctx) ctx.stolenGrants.push(grant);
      else grant();
      emit(battle, {
        type: 'AtkStolen', unitId: caster.id, targetId: target.id, team: caster.team, value: gain,
        data: { loss, ticks },
      });
    }
  } else if (effect.type === 'advance_clock') {
    const delta = Math.max(1, Math.round(effect.amount ?? 50));
    battle.clockBonus += delta;
    const clockTick = battle.tick + battle.clockBonus;
    const previousPhase = battle.phase;
    battle.phase = phaseForTick(clockTick);
    battle.subPhase = subPhaseForTick(clockTick);
    const enteredHell = !battle.hell && isHellTick(clockTick);
    if (enteredHell) battle.hell = true;
    emit(battle, {
      type: 'ClockAdvanced', unitId: caster.id, team: caster.team, value: delta,
      data: { clockTick, phase: battle.phase, subPhase: battle.subPhase, hell: battle.hell },
    });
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
}

export function flushKillResets(battle: Battle): void {
  const resets = battle.pendingKillResets.splice(0);
  for (const item of resets) {
    const unit = unitById(battle, item.unitId);
    if (!unit || isDying(battle, unit)) continue;
    if (item.reset.resetCd) {
      if (item.slot === TALENT_SLOT) unit.talentCd = 0;
      else if (item.slot >= 0 && item.slot < unit.cd.length) unit.cd[item.slot] = 0;
    }
    if (item.reset.refundEnergy) {
      unit.energy = Math.min(ENERGY_MAX, unit.energy + item.reset.refundEnergy);
    }
    if (item.reset.refundGauge) {
      unit.gauge += item.reset.refundGauge;
    }
    if (item.reset.setCadence !== undefined) {
      unit.cadence = Math.max(0, item.reset.setCadence);
    }
    emit(battle, {
      type: 'SkillReset', unitId: unit.id, team: unit.team, skillId: item.skillId,
      data: {
        slot: item.slot,
        resetCd: Boolean(item.reset.resetCd),
        refundEnergy: item.reset.refundEnergy ?? 0,
        cadence: unit.cadence,
      },
    });
  }
}

export function flushClearStatuses(battle: Battle): void {
  const clears = battle.pendingClearStatuses.splice(0);
  for (const item of clears) {
    const unit = unitById(battle, item.unitId);
    if (!unit?.alive) continue;
    const removed = unit.statuses.filter((st) => st.category === item.category);
    if (!removed.length) continue;
    unit.statuses = unit.statuses.filter((st) => st.category !== item.category);
    for (const st of removed) {
      emit(battle, {
        type: 'StatusExpired', unitId: unit.id, team: unit.team, value: st.stacks,
        data: { statusId: st.id },
      });
    }
  }
}

export function flushStripShields(battle: Battle): void {
  const items = battle.pendingStripShields.splice(0);
  for (const item of items) {
    const unit = unitById(battle, item.unitId);
    if (!unit?.alive || isDying(battle, unit) || item.amount <= 0) continue;
    const scaledAmt = scaleSustainAmount(battle, unit, item.amount);
    unit.shields.push({ amount: scaledAmt, remain: item.ticks });
    emit(battle, {
      type: 'ShieldApplied', unitId: unit.id, targetId: unit.id, team: unit.team, value: scaledAmt,
      data: { ticks: item.ticks },
    });
    notifySustain(battle, unit);
  }
}

export function flushConduits(battle: Battle): void {
  const items = battle.pendingConduits.splice(0);
  for (const item of items) {
    const attacker = unitById(battle, item.attackerId);
    const pivot = unitById(battle, item.pivotId);
    if (!attacker?.alive || !pivot) continue;
    const bounce = battle.units
      .filter((other) => other.alive && !isDying(battle, other) && other !== pivot && other.team !== attacker.team && hexDist(other, pivot) <= 2)
      .sort((a, b) => hexDist(a, pivot) - hexDist(b, pivot)
        || lrow(attacker.team, a.row) - lrow(attacker.team, b.row)
        || lcol(attacker.team, a.col) - lcol(attacker.team, b.col)
        || a.idx - b.idx)[0];
    if (bounce) {
      const dealt = dealDamage(battle, attacker, bounce, 10, false, false, true);
      emit(battle, {
        type: 'ConduitArc', unitId: attacker.id, targetId: bounce.id, team: attacker.team, value: dealt,
        data: { pivotId: pivot.id },
      });
    } else if (pivot.alive && !isDying(battle, pivot)) {
      const dealt = dealDamage(battle, attacker, pivot, 6, false, false, true);
      emit(battle, {
        type: 'ConduitArc', unitId: attacker.id, targetId: pivot.id, team: attacker.team, value: dealt,
        data: { pivotId: pivot.id, overload: true },
      });
    }
  }
}

export function flushShieldBreaks(battle: Battle): void {
  const items = battle.pendingShieldBreaks.splice(0);
  for (const item of items) {
    const holder = unitById(battle, item.holderId);
    if (!holder?.alive) continue;
    const radius = Math.max(0, item.onBreak.radius ?? 1);
    const limit = Math.max(1, item.onBreak.limit ?? 3);
    const targets = battle.units
      .filter((other) => other.alive && !isDying(battle, other) && other.team !== holder.team && hexDist(other, holder) <= radius)
      .sort((a, b) => hexDist(a, holder) - hexDist(b, holder)
        || lrow(holder.team, a.row) - lrow(holder.team, b.row)
        || lcol(holder.team, a.col) - lcol(holder.team, b.col)
        || a.idx - b.idx)
      .slice(0, limit);
    let totalDealt = 0;
    for (const victim of targets) {
      if (item.onBreak.dmg > 0) {
        totalDealt += dealDamage(battle, holder, victim, item.onBreak.dmg, true, false, true);
      }
      if (item.onBreak.gauge) {
        victim.gauge = Math.max(0, victim.gauge + item.onBreak.gauge);
        emit(battle, {
          type: 'GaugeShifted', unitId: victim.id, team: victim.team, value: item.onBreak.gauge,
          data: { energy: 0, cd: 0 },
        });
      }
      if (item.onBreak.stunTicks && item.onBreak.stunTicks > 0 && !consumeImmuneIfDebuff(battle, holder, victim, 'stun')) {
        mountLegacyMark(battle, victim, 'stun', item.onBreak.stunTicks, holder.id);
        interruptUnitCasts(battle, victim, '被眩晕打断');
      }
    }
    emit(battle, {
      type: 'ShieldBroken',
      unitId: holder.id,
      targetId: item.attackerId,
      team: holder.team,
      from: { col: holder.col, row: holder.row },
      value: totalDealt,
      data: {
        hitCount: targets.length,
        radius,
        stunTicks: item.onBreak.stunTicks ?? 0,
        gauge: item.onBreak.gauge ?? 0,
      },
    });
  }
}

export function flushBankPayouts(battle: Battle): void {
  const items = battle.pendingBankPayouts.splice(0);
  for (const item of items) {
    const target = unitById(battle, item.targetId);
    if (!target?.alive || isDying(battle, target) || item.amount <= 0) continue;
    const source = unitById(battle, item.sourceId) ?? battle.units.find((u) => u.team !== target.team);
    if (!source) continue;
    const dealt = dealDamage(battle, source, target, item.amount, true, false, true, true);
    emit(battle, {
      type: 'DebtSettled', unitId: source.id, targetId: target.id, team: source.team, value: dealt,
      data: { early: false },
    });
  }
}

function flushWoken(battle: Battle): void {
  if (battle.wokenThisTick.size === 0) return;
  for (const unitId of battle.wokenThisTick) {
    const unit = unitById(battle, unitId);
    if (!unit) continue;
    const before = unit.statuses.length;
    unit.statuses = unit.statuses.filter((st) => !(st.remain > 0 && st.category === 'sleep'));
    if (unit.statuses.length < before) {
      emit(battle, { type: 'SleepWoken', unitId: unit.id, team: unit.team });
    }
  }
  battle.wokenThisTick.clear();
}

const DAMAGE_FLUSH_TYPES = new Set(['strip', 'steal_buff', 'transfer_debuff', 'detonate_category', 'settle_bank', 'detonate_summon']);

export function flushEffects(battle: Battle): void {
  flushWoken(battle);
  const pendings = battle.pendingEffects.splice(0);
  const plans = planDisplacements(battle, pendings);
  const ctx = makeFlushContext(battle);
  for (let i = 0; i < pendings.length; i++) {
    if (DAMAGE_FLUSH_TYPES.has(pendings[i].effect.type)) applyNonDamage(battle, pendings[i], plans[i], ctx);
  }
  for (let i = 0; i < pendings.length; i++) {
    if (!DAMAGE_FLUSH_TYPES.has(pendings[i].effect.type)) applyNonDamage(battle, pendings[i], plans[i], ctx);
  }
  for (const grant of ctx.stolenGrants) grant();
  for (const deliver of ctx.transferredDebuffs) deliver();
  flushConduits(battle);
  flushShieldBreaks(battle);
  flushBankPayouts(battle);
  flushWoken(battle);
  flushStripShields(battle);
  flushClearStatuses(battle);
  flushKillResets(battle);
}

function immediateEffect(battle: Battle, pending: PendingEffect): void {
  flushEffectsForImmediate(battle, pending);
}

function flushEffectsForImmediate(battle: Battle, pending: PendingEffect): void {
  const plans = planDisplacements(battle, [pending]);
  const ctx = makeFlushContext(battle);
  applyNonDamage(battle, pending, plans[0], ctx);
  for (const grant of ctx.stolenGrants) grant();
  for (const deliver of ctx.transferredDebuffs) deliver();
}

function scaleStatusEffect(effect: Effect, stacks: number): Effect {
  if (effect.type === 'heal') return { ...effect, amount: (effect.amount ?? 0) * stacks };
  if (effect.type === 'gauge_shift') return {
    ...effect,
    gauge: (effect.gauge ?? 0) * stacks,
    energy: effect.energy === undefined ? undefined : effect.energy * stacks,
    cd: effect.cd === undefined ? undefined : effect.cd * stacks,
  };
  return effect;
}

function triggerTargets(battle: Battle, holder: Unit, attacker: Unit | null, defTarget: BatchSpec['target'] | undefined,
  defShape: BatchSpec['shape'] | undefined, effect: Effect, batch: BatchSpec): Unit[] {
  if (effect.onAttacker) return attacker?.alive ? [attacker] : [];
  if (effect.onSelf) return [holder];
  if (!defTarget && !defShape && !effect.target && !effect.shape) return [holder];
  const narrowed = narrowBatch(batch, effect);
  let anchor: Unit;
  if (narrowed.target.side === 'self') {
    anchor = holder;
  } else if (narrowed.target.side === 'ally') {
    anchor = selectVictims(battle, holder, holder, {
      ...narrowed, shape: 'single', target: { ...narrowed.target, limit: 1 },
    })[0] ?? holder;
  } else {
    anchor = unitById(battle, holder.targetId) ?? attacker ?? holder;
  }
  return selectVictims(battle, holder, anchor, narrowed);
}

export function flushTriggers(battle: Battle): void {
  for (let pass = 0; pass < 4 && battle.pendingTriggers.length > 0; pass++) {
    const triggers = battle.pendingTriggers.splice(0);
    for (const trigger of triggers) {
    const holder = unitById(battle, trigger.holderId);
    if (!holder || (!holder.alive && trigger.kind !== 'on_death')) continue;
    const def = statusById(trigger.statusId);
    if (!def) continue;
    if (trigger.kind === 'on_ally_attack') {
      const enemyTarget = unitById(battle, trigger.attackerId);
      if (!holder.alive || !enemyTarget?.alive) continue;
      if (getStacks(holder, 'disarm') > 0 || getStacks(holder, 'stun') > 0 || getStacks(holder, 'sleep') > 0) continue;
      emit(battle, {
        type: 'StatusTriggered', unitId: holder.id, team: holder.team,
        targetId: enemyTarget.id,
        data: { statusId: def.id, trigger: trigger.kind, stacks: trigger.stacks },
      });
      const assistDmg = (def.effects[0]?.dmg ?? 14) * trigger.stacks;
      dealDamage(battle, holder, enemyTarget, assistDmg, false, false, true, false);
      continue;
    }
    if (trigger.kind === 'on_ally_damaged') {
      const attacker = unitById(battle, trigger.attackerId);
      if (!holder.alive || !attacker?.alive) continue;
      if (getStacks(holder, 'stun') > 0 || getStacks(holder, 'sleep') > 0) continue;
      emit(battle, {
        type: 'StatusTriggered', unitId: holder.id, team: holder.team,
        targetId: attacker.id,
        data: { statusId: def.id, trigger: trigger.kind, stacks: trigger.stacks },
      });
      const counterDmg = (def.effects[0]?.dmg ?? 18) * trigger.stacks;
      dealDamage(battle, holder, attacker, counterDmg, true, false, true, false);
      const gaugeDelta = (def.effects.find((ef) => ef.type === 'gauge_shift')?.gauge ?? -10) * trigger.stacks;
      const eff: Effect = { type: 'gauge_shift', gauge: gaugeDelta };
      if (battle.immediateEffects) immediateEffect(battle, { unitId: holder.id, targetId: attacker.id, effect: eff });
      else battle.pendingEffects.push({ unitId: holder.id, targetId: attacker.id, effect: eff });
      continue;
    }
    if (trigger.kind === 'on_death') {
      if (holder.isSummon) continue;
      if (def.id === 'st_will_pact') {
        const survivors = battle.units.filter((u) => u.alive && !u.isSummon && u.team === holder.team);
        for (const ally of survivors) {
          ally.shields.push({ amount: 24, remain: 8 });
          ally.gauge = Math.max(0, ally.gauge + 15);
          ally.energy = Math.min(ENERGY_MAX, ally.energy + 2);
          emit(battle, { type: 'ShieldApplied', unitId: holder.id, targetId: ally.id, team: ally.team, value: 24 });
          notifySustain(battle, ally);
        }
        if (survivors.length > 0) {
          emit(battle, {
            type: 'DeathLegacy',
            unitId: holder.id,
            team: holder.team,
            value: survivors.length,
            data: { statusId: def.id, shield: 24, gauge: 15, energy: 2 },
          });
        }
      } else if (def.id === 'st_death_bill') {
        const source = unitById(battle, trigger.attackerId);
        const sourceTeam = source ? source.team : (1 - holder.team) as 0 | 1;
        const dmgAttacker = source ?? holder;
        const blastTargets = battle.units
          .filter((u) => u.alive && u.team === holder.team && hexDist(u, holder) <= 1)
          .sort((a, b) => hexDist(a, holder) - hexDist(b, holder)
            || lrow(sourceTeam, a.row) - lrow(sourceTeam, b.row)
            || lcol(sourceTeam, a.col) - lcol(sourceTeam, b.col)
            || a.idx - b.idx)
          .slice(0, 3);
        let totalBlast = 0;
        for (const victim of blastTargets) {
          totalBlast += dealDamage(battle, dmgAttacker, victim, 28 * trigger.stacks, true, false, true, false);
        }
        const rewardAllies = battle.units.filter((u) => u.alive && !u.isSummon && u.team === sourceTeam);
        for (const ally of rewardAllies) {
          ally.shields.push({ amount: 16, remain: 6 });
          ally.energy = Math.min(ENERGY_MAX, ally.energy + 2);
          emit(battle, { type: 'ShieldApplied', unitId: dmgAttacker.id, targetId: ally.id, team: ally.team, value: 16 });
          notifySustain(battle, ally);
        }
        emit(battle, {
          type: 'DeathBillDetonated',
          unitId: holder.id,
          targetId: source?.id,
          team: sourceTeam,
          from: { col: holder.col, row: holder.row },
          value: totalBlast,
          data: { statusId: def.id, hitCount: blastTargets.length, alliesBuffed: rewardAllies.length },
        });
      }
      emit(battle, {
        type: 'StatusTriggered', unitId: holder.id, team: holder.team,
        targetId: trigger.attackerId ?? undefined,
        data: { statusId: def.id, trigger: trigger.kind, stacks: trigger.stacks },
      });
      continue;
    }
    const metrics = battle.metrics[holder.team];
    if (trigger.kind === 'on_expire') metrics.expireTrig++;
    if (trigger.kind === 'on_tick') metrics.tickTrig++;
    if (trigger.kind === 'on_damaged') metrics.damagedTrig++;
    emit(battle, {
      type: 'StatusTriggered', unitId: holder.id, team: holder.team,
      targetId: trigger.attackerId ?? undefined,
      data: { statusId: def.id, trigger: trigger.kind, stacks: trigger.stacks },
    });
    const batch: BatchSpec = {
      target: def.target ? structuredClone(def.target) : { side: 'self', pick: 'stable', limit: 1 },
      shape: def.shape ?? 'single',
      radius: def.radius ?? def.target?.area?.n ?? 1,
      axis: null,
      length: 3,
    };
    const attacker = unitById(battle, trigger.attackerId);
    for (const effect of def.effects) {
      const targets = triggerTargets(battle, holder, attacker, def.target, def.shape, effect, batch);
      for (const target of targets) {
        if (effect.type === 'reflect_dmg') {
          dealDamage(battle, holder, target, (effect.amount ?? effect.dmg ?? 0) * trigger.stacks, true);
        } else if (effect.type === 'damage') {
          if (trigger.kind === 'on_tick') {
            const dmgSource = attacker ?? holder;
            dealDamage(battle, dmgSource, target, (effect.dmg ?? effect.amount ?? 0) * trigger.stacks, false, true);
          } else if (trigger.kind === 'on_skill_cast' || trigger.kind === 'on_sustain') {
            const dmgSource = attacker ?? holder;
            dealDamage(battle, dmgSource, target, (effect.dmg ?? effect.amount ?? 0) * trigger.stacks, true, false, true, Boolean(effect.pierceShield));
          } else {
            dealDamage(battle, holder, target, (effect.dmg ?? effect.amount ?? 0) * trigger.stacks);
          }
        } else {
          const scaled = scaleStatusEffect(effect, trigger.stacks);
          if (battle.immediateEffects) immediateEffect(battle, { unitId: holder.id, targetId: target.id, effect: scaled });
          else battle.pendingEffects.push({ unitId: holder.id, targetId: target.id, effect: scaled });
        }
      }
    }
    }
    if (!battle.immediateEffects && battle.pendingEffects.length) flushEffects(battle);
  }
}

function effectTargets(battle: Battle, unit: Unit, sticky: Unit, effect: Effect, batch: BatchSpec, victims: Unit[],
  enemySticky: Unit | null): Unit[] {
  if (effect.onLowestAlly) {
    return selectVictims(battle, unit, sticky, {
      shape: 'single', target: { side: 'ally', area: { center: 'self', n: 99 }, pick: 'lowest_hp_percent', limit: 1 },
    });
  }
  if (effect.onOwnSummons) {
    return battle.units
      .filter((other) => other.alive && other.summonerId === unit.id)
      .sort((a, b) => a.idx - b.idx);
  }
  if (effect.type === 'summon' || effect.type === 'detonate_summon' || effect.type === 'advance_clock') return [unit];
  if (effect.onLowestOtherAlly) {
    const others = battle.units
      .filter((other) => other.alive && !other.isSummon && other.team === unit.team && other !== unit)
      .sort((a, b) => a.hpSnapshot * b.maxHp - b.hpSnapshot * a.maxHp
        || lrow(unit.team, a.row) - lrow(unit.team, b.row)
        || lcol(unit.team, a.col) - lcol(unit.team, b.col)
        || a.idx - b.idx);
    return others.length ? [others[0]] : [];
  }
  if (effect.type === 'self_damage' || effect.onSelf) return [unit];
  if (!effect.target && !effect.shape) return victims;
  battle.overrideCount++;
  const narrowed = narrowBatch(batch, effect);
  if (narrowed.target.side === 'enemy') {
    if (!enemySticky?.alive) return [];
    return selectVictims(battle, unit, enemySticky, narrowed);
  }
  return selectVictims(battle, unit, sticky, narrowed);
}

export function triggerUnitPassives(battle: Battle, unit: Unit, trigger: PassiveTrigger, attacker?: Unit | null): void {
  if (!unit.alive || isDying(battle, unit)) return;
  const slots: Array<{ skill: typeof unit.talent | null; slot: number }> = [
    { skill: unit.talent, slot: TALENT_SLOT },
    ...unit.skills.map((skill, slot) => ({ skill, slot })),
  ];
  for (const { skill, slot } of slots) {
    if (!skill?.passive || skill.passive.trigger !== trigger) continue;
    const cd = slot === TALENT_SLOT ? unit.talentCd : (unit.cd[slot] ?? 0);
    if (cd > 0) continue;
    if (skill.passive.when) {
      const savedHpSnapshot = unit.hpSnapshot;
      if (trigger === 'on_damaged') unit.hpSnapshot = unit.hp;
      const matched = evalWhen(battle, unit, skill.passive.when);
      unit.hpSnapshot = savedHpSnapshot;
      if (!matched) continue;
    }
    if (skill.cd > 0) {
      if (slot === TALENT_SLOT) unit.talentCd = skill.cd;
      else unit.cd[slot] = skill.cd;
    }
    battle.metrics[unit.team].castsBySkill[skill.id] = (battle.metrics[unit.team].castsBySkill[skill.id] ?? 0) + 1;
    emit(battle, {
      type: 'PassiveTriggered', unitId: unit.id, targetId: attacker?.id, team: unit.team,
      skillId: skill.id, data: { slot, trigger },
    });
    for (const effect of skill.effects) {
      let targets: Unit[] = [];
      if (effect.onAttacker || effect.target?.side === 'enemy') {
        if (attacker?.alive && !isDying(battle, attacker)) targets = [attacker];
      } else if (effect.onLowestAlly) {
        targets = selectVictims(battle, unit, unit, {
          shape: 'single', target: { side: 'ally', area: { center: 'self', n: 99 }, pick: 'lowest_hp_percent', limit: 1 },
        });
      } else if (effect.onSymmetricEnemy) {
        const mirror = { col: COLS - 1 - unit.col, row: ROWS - 1 - unit.row };
        const sym = battle.units
          .filter((other) => other.alive && !isDying(battle, other) && !other.isSummon && other.team !== unit.team)
          .sort((a, b) => hexDist(a, mirror) - hexDist(b, mirror)
            || lrow(unit.team, a.row) - lrow(unit.team, b.row)
            || lcol(unit.team, a.col) - lcol(unit.team, b.col)
            || a.idx - b.idx)[0];
        if (sym) targets = [sym];
      } else if (effect.onSelf || effect.type === 'self_damage') {
        targets = [unit];
      } else {
        targets = [unit];
      }
      for (const target of targets) {
        const pending: PendingEffect = { unitId: unit.id, targetId: target.id, effect, sourceSlot: slot };
        if (battle.immediateEffects) {
          immediateEffect(battle, pending);
          if (battle.pendingConduits.length) flushConduits(battle);
          if (battle.pendingShieldBreaks.length) flushShieldBreaks(battle);
          if (battle.pendingStripShields.length) flushStripShields(battle);
        } else {
          battle.pendingEffects.push(pending);
        }
      }
    }
  }
}

export function payChoice(battle: Battle, unit: Unit, choice: Choice): number {
  for (const status of new Set(choice.statusRefs ?? [])) {
    if (status.remain > 0) {
      status.used = true;
      battle.statusReads++;
    }
  }
  for (const zone of new Set(choice.zoneRefs ?? [])) {
    if (zone.remain <= 0) continue;
    if (zone.tick === battle.tick) battle.sameTickReads++;
    battle.statusReads++;
    zone.used = true;
  }
  if (choice.kind === 'skill' && choice.skill) {
    let spent = 0;
    if (choice.skill.spendAllEnergy) {
      spent = unit.energy;
      unit.energy = 0;
    } else {
      spent = Math.min(unit.energy, choice.skill.cost);
      unit.energy = Math.max(0, unit.energy - choice.skill.cost);
    }
    if (choice.slot === TALENT_SLOT) {
      unit.talentCd = choice.skill.cd;
    } else if (choice.slot >= 0 && choice.slot < unit.cd.length) {
      unit.cd[choice.slot] = choice.skill.cd;
      battle.slotCasts[choice.slot] = (battle.slotCasts[choice.slot] ?? 0) + 1;
    }
    unit.lastSkillCastTick = battle.tick;
    battle.metrics[unit.team].castsBySkill[choice.skill.id] = (battle.metrics[unit.team].castsBySkill[choice.skill.id] ?? 0) + 1;
    return spent;
  } else if (choice.kind === 'basic') {
    if (!battle.setup.noCdReset) unit.talentCd = 0;
    if (!unit.isSummon) unit.energy = Math.min(ENERGY_MAX, unit.energy + BASIC_ATTACK_ENERGY);
  }
  return 0;
}

export function resolveAction(battle: Battle, unit: Unit, choice: Choice, castTarget?: Unit | null, paid = false, spentEnergyOverride?: number): void {
  if (choice.kind === 'basic' && getStacks(unit, 'charm') > 0) {
    if (!unit.alive || isDying(battle, unit)) return;
    const allyTarget = battle.units
      .filter((other) => other.alive && !isDying(battle, other) && other.team === unit.team && other !== unit)
      .sort((a, b) => hexDist(a, unit) - hexDist(b, unit)
        || lrow(unit.team, a.row) - lrow(unit.team, b.row)
        || lcol(unit.team, a.col) - lcol(unit.team, b.col)
        || a.idx - b.idx)[0];
    if (allyTarget) {
      const dealt = dealDamage(battle, unit, allyTarget, effectiveAtk(unit), false, false, true);
      emit(battle, {
        type: 'CharmAttack', unitId: unit.id, targetId: allyTarget.id, team: unit.team, value: dealt,
        data: { friendlyFire: true },
      });
      emit(battle, {
        type: 'ActionResolved', unitId: unit.id, targetId: allyTarget.id, team: unit.team,
        from: { col: unit.col, row: unit.row }, to: { col: allyTarget.col, row: allyTarget.row },
        cells: [{ col: allyTarget.col, row: allyTarget.row }], value: dealt,
        reason: choice.reason, data: { action: '魅惑攻击', band: choice.band, slot: choice.slot, charmed: true },
      });
    } else {
      const backlash = Math.max(1, Math.floor(effectiveAtk(unit) / 2));
      const dealt = dealDamage(battle, unit, unit, backlash, false, false, true);
      emit(battle, {
        type: 'CharmAttack', unitId: unit.id, targetId: unit.id, team: unit.team, value: dealt,
        data: { selfBacklash: true },
      });
      emit(battle, {
        type: 'ActionResolved', unitId: unit.id, targetId: unit.id, team: unit.team,
        from: { col: unit.col, row: unit.row }, to: { col: unit.col, row: unit.row },
        cells: [{ col: unit.col, row: unit.row }], value: dealt,
        reason: choice.reason, data: { action: '魅惑反噬', band: choice.band, slot: choice.slot, charmed: true },
      });
    }
    unit.cadence += 1;
    return;
  }
  const skill = choice.skill;
  const batch = resolveBatch(skill);
  const pickedEnemy = !castTarget && batch.target.side === 'enemy' && batch.target.pick === 'farthest'
    ? farthestEnemy(battle, unit)
    : null;
  const stickyEnemy = (castTarget && castTarget.team !== unit.team ? castTarget : null) ?? pickedEnemy ?? unitById(battle, unit.targetId);
  const target = castTarget ?? pickedEnemy ?? stickyEnemy ?? (batch.target.side === 'self' ? unit : null);
  if (!target?.alive) return;
  const spentEnergy = paid ? (spentEnergyOverride ?? skill?.cost ?? 0) : payChoice(battle, unit, choice);
  if (choice.kind === 'skill' && choice.skill) {
    for (const status of [...unit.statuses]) {
      if (status.remain > 0) {
        const def = statusById(status.id);
        if (def?.trigger === 'on_skill_cast') {
          queueStatusTrigger(battle, unit.id, status.sourceId ?? null, status.id, 'on_skill_cast', status.stacks);
        }
      }
    }
    triggerUnitPassives(battle, unit, 'on_skill_cast', target);
  }
  const effects = skill?.effects ?? [{ type: 'damage' as const }];
  const victims = skill ? selectVictims(battle, unit, target, batch) : [target];
  const prevPending = new Set(battle.pendingDeaths);
  const prevDead = new Set(battle.units.filter((u) => !u.alive).map((u) => u.id));
  const queuedEffects: PendingEffect[] = [];
  let total = 0;
  let firstEnemyHit: Unit | null = null;
  for (const effect of effects) {
    const targets = effectTargets(battle, unit, target, effect, batch, victims, stickyEnemy);
    if (effect.type === 'damage') {
      const raw = effect.dmg ?? skill?.dmg ?? effectiveAtk(unit);
      const per = choice.kind === 'basic'
        ? effectiveAtk(unit)
        : (raw <= 0 ? 0 : Math.max(1, Math.round(raw / maxHits(batch))));
      const stackBonus = effect.perSelfStack ? getStacks(unit, effect.perSelfStack.category) * effect.perSelfStack.bonus : 0;
      const shieldBonus = effect.perSelfShieldPct ? Math.round(unit.shieldSnapshot * effect.perSelfShieldPct / 100) : 0;
      const missingHpBonus = effect.perMissingHpPct
        ? Math.round(Math.max(0, unit.maxHp - unit.hpSnapshot) * effect.perMissingHpPct / 100)
        : 0;
      const spentBonus = effect.perSpentEnergyDmg ? spentEnergy * effect.perSpentEnergyDmg : 0;
      const summonBonus = effect.perSelfSummonDmg
        ? battle.units.filter((u) => u.alive && u.summonerId === unit.id).length * effect.perSelfSummonDmg
        : 0;
      const allyCatBonus = effect.perAllyCategory
        ? battle.units.filter((u) => u.alive && !u.isSummon && u.team === unit.team && getStacks(u, effect.perAllyCategory!.category) > 0).length * effect.perAllyCategory.bonus
        : 0;
      for (let vi = 0; vi < targets.length; vi++) {
        const victim = targets[vi];
        if (!firstEnemyHit && victim.team !== unit.team) firstEnemyHit = victim;
        const categoryBonus = effect.bonusIfCategory && getStacks(victim, effect.bonusIfCategory) > 0 ? effect.bonusDmg ?? 0 : 0;
        const hopBonus = effect.perHopBonus ? vi * effect.perHopBonus : 0;
        const isolatedBonus = effect.bonusIfIsolated && !battle.units.some((other) => (
          other.alive && other.team === victim.team && other !== victim && hexDist(other, victim) <= 1
        ))
          ? effect.bonusIfIsolated
          : 0;
        if (categoryBonus > 0) battle.metrics[unit.team].preyBonusHits++;
        total += dealDamage(battle, unit, victim, per + stackBonus + shieldBonus + missingHpBonus + spentBonus + summonBonus + allyCatBonus + categoryBonus + hopBonus + isolatedBonus, false, false, false, Boolean(effect.pierceShield));
      }
    } else {
      for (const victim of targets) {
        const pending: PendingEffect = {
          unitId: unit.id,
          targetId: victim.id,
          effect,
          sourceSlot: choice.slot,
          ...(effect.type === 'strip' ? { batchMaxHits: maxHits(batch) } : {}),
        };
        if (battle.immediateEffects) {
          immediateEffect(battle, pending);
          if (battle.pendingConduits.length) flushConduits(battle);
          if (battle.pendingShieldBreaks.length) flushShieldBreaks(battle);
          if (battle.pendingStripShields.length) flushStripShields(battle);
        } else {
          battle.pendingEffects.push(pending);
          queuedEffects.push(pending);
        }
      }
    }
  }
  if (skill?.resetCadence) unit.cadence = 0;
  else unit.cadence += 1;
  const resTier = unitResonanceTier(battle, unit);
  if (resTier) {
    if (choice.kind === 'skill' && choice.skill) {
      unit.resCastCount += 1;
      if (resTier.onSkillCastTargetGaugeDrain) {
        const drainTarget = firstEnemyHit;
        if (drainTarget?.alive && !isDying(battle, drainTarget)) {
          enqueueResonanceEffect(battle, {
            unitId: unit.id,
            targetId: drainTarget.id,
            effect: { type: 'gauge_shift', gauge: -resTier.onSkillCastTargetGaugeDrain },
          });
        }
      }
      if (resTier.everyNCasts && unit.resCastCount % resTier.everyNCasts.every === 0 && unit.alive && !isDying(battle, unit)) {
        enqueueResonanceEffect(battle, {
          unitId: unit.id,
          targetId: unit.id,
          sourceSlot: choice.slot,
          effect: {
            type: 'gauge_shift',
            gauge: resTier.everyNCasts.gauge,
            energy: resTier.everyNCasts.energy,
            ...(resTier.everyNCasts.cdDelta ? { cd: resTier.everyNCasts.cdDelta, skipSelfSlot: true } : {}),
          },
        });
      }
      if (resTier.onSkillCastSelfShield && unit.alive && !isDying(battle, unit)) {
        enqueueResonanceEffect(battle, {
          unitId: unit.id,
          targetId: unit.id,
          effect: { type: 'shield', amount: resTier.onSkillCastSelfShield.amount, ticks: resTier.onSkillCastSelfShield.ticks },
        });
      }
    }
    unit.resActionCount += 1;
    if (resTier.everyNActions && unit.resActionCount % resTier.everyNActions.every === 0 && unit.alive && !isDying(battle, unit)) {
      const boon = resTier.everyNActions;
      if (boon.heal > 0) {
        enqueueResonanceEffect(battle, {
          unitId: unit.id,
          targetId: unit.id,
          effect: { type: 'heal', amount: boon.heal },
        });
      }
      if (boon.shield && boon.shield > 0) {
        enqueueResonanceEffect(battle, {
          unitId: unit.id,
          targetId: unit.id,
          effect: { type: 'shield', amount: boon.shield, ticks: boon.shieldTicks ?? 6 },
        });
      }
      if (boon.gauge > 0 || boon.energy > 0) {
        enqueueResonanceEffect(battle, {
          unitId: unit.id,
          targetId: unit.id,
          effect: { type: 'gauge_shift', gauge: boon.gauge, energy: boon.energy },
        });
      }
    }
  }
  if (skill?.clearSelfCategory) {
    battle.pendingClearStatuses.push({ unitId: unit.id, category: skill.clearSelfCategory });
    if (battle.immediateEffects) flushClearStatuses(battle);
  }
  if (skill?.onKillReset) {
    const scoredKill = battle.units.some((u) => (
      u.team !== unit.team && !u.isSummon && (
        (!prevPending.has(u.id) && battle.pendingDeaths.includes(u.id) && battle.deathAttackers.get(u.id) === unit.id)
        || (battle.killMode === 'immediate' && !prevDead.has(u.id) && !u.alive)
      )
    ));
    if (scoredKill) {
      battle.pendingKillResets.push({ unitId: unit.id, skillId: skill.id, slot: choice.slot, reset: skill.onKillReset });
      if (battle.immediateEffects) flushKillResets(battle);
    }
  }
  if (battle.firstHit[unit.team] === null && total > 0) battle.firstHit[unit.team] = battle.tick;
  if (choice.kind === 'basic' && total > 0) {
    triggerUnitPassives(battle, unit, 'on_basic_attack', firstEnemyHit ?? target);
  }
  if (!unit.isSummon && total > 0 && firstEnemyHit?.alive) {
    for (const holder of battle.units) {
      if (!holder.alive || holder.isSummon || holder.team !== unit.team || holder === unit) continue;
      if (battle.assistFiredThisTick.has(holder.id)) continue;
      if (getStacks(holder, 'disarm') > 0 || getStacks(holder, 'stun') > 0 || getStacks(holder, 'sleep') > 0) continue;
      const st = holder.statuses.find((s) => s.remain > 0 && statusById(s.id)?.trigger === 'on_ally_attack');
      if (!st) continue;
      battle.assistFiredThisTick.add(holder.id);
      queueStatusTrigger(battle, holder.id, firstEnemyHit.id, st.id, 'on_ally_attack', st.stacks);
    }
  }
  const eventAnchor = batch.target.side === 'enemy' ? (stickyEnemy ?? target) : (victims[0] ?? target);
  const actionEvent = emit(battle, {
    type: 'ActionResolved', unitId: unit.id, targetId: eventAnchor.id, team: unit.team,
    skillId: skill?.id ?? undefined, from: { col: unit.col, row: unit.row }, to: { col: eventAnchor.col, row: eventAnchor.row },
    cells: victims.map((victim) => ({ col: victim.col, row: victim.row })), value: total,
    reason: choice.reason, data: { action: choice.label, band: choice.band, slot: choice.slot },
  });
  for (const pending of queuedEffects) pending.actionEvent = actionEvent;
}
