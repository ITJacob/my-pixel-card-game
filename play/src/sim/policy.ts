import {
  DISPLACE_WINDOW, DISTANCE_BAND, EVENT_WINDOW, HP_TIERS, METER_TIERS,
  SURROUND_MIN, TALENT_SLOT,
} from './constants.js';
import { assertBand, BAND_NAMES, describeBranch, predicateText, policyBandValue } from './describe.js';
import { cellKey, hexDist, lcol, lrow, neighbors, toCube } from './geometry.js';
import { effectiveRange, getStacks, hasAnyStatus } from './statuses.js';
import { countUnitBuffs, unitHasBuff, unitHasDebuff } from './targeting.js';
import { effectiveSkillForBranch, resolveBatch, selectVictims } from './targeting.js';
import type {
  Band, Battle, Choice, Intent, PolicyBranch, PolicyId, Predicate, SkillDef, Team, Unit,
} from './types.js';

export const POLICY_IDS: readonly PolicyId[] = ['always', 'night_shadow', 'peril', 'twin'];
export const POLICY_OPTIONS: ReadonlyArray<{ id: PolicyId; label: string }> = [
  { id: 'always', label: '常击' },
  { id: 'night_shadow', label: '深夜兑现' },
  { id: 'peril', label: '危急反制' },
  { id: 'twin', label: '双相裁决' },
];

export function isPolicyId(value: unknown): value is PolicyId {
  return typeof value === 'string' && (POLICY_IDS as readonly string[]).includes(value);
}

export const unitById = (battle: Battle, id: string | null | undefined): Unit | null => (
  id ? battle.units.find((unit) => unit.id === id) ?? null : null
);

export function totalShield(unit: Unit): number {
  let sum = 0;
  for (const sh of unit.shields) {
    if (sh.remain > 0 && sh.amount > 0) sum += sh.amount;
  }
  return sum;
}

export function isExiled(unit: Unit | null | undefined): boolean {
  return Boolean(unit?.alive && unit.statuses.some((st) => st.remain > 0 && st.category === 'exile'));
}

export function activeTaunter(battle: Battle, unit: Unit): Unit | null {
  for (const status of unit.statuses) {
    if (status.remain <= 0 || status.category !== 'taunt') continue;
    if (!status.sourceId) return null;
    const source = unitById(battle, status.sourceId);
    if (source?.alive && source.team !== unit.team && !isExiled(source)) return source;
    status.remain = 0;
  }
  return null;
}

export const targetSelectable = (unit: Unit | null | undefined): unit is Unit => Boolean(unit?.alive);

export function isUntargetable(unit: Unit | null | undefined): boolean {
  return Boolean(unit?.alive && unit.statuses.some((st) => st.remain > 0 && st.category === 'untargetable'));
}

export function isSelectableBy(battle: Battle, observerTeam: Team, target: Unit | null | undefined): target is Unit {
  if (!target?.alive || isExiled(target)) return false;
  if (target.team === observerTeam || !isUntargetable(target)) return true;
  return !battle.units.some((u) => u.alive && u.team === target.team && !isExiled(u) && !isUntargetable(u));
}

export function targetLost(battle: Battle, unit: Unit, target: Unit | null = unitById(battle, unit.targetId)): boolean {
  return !isSelectableBy(battle, unit.team, target);
}

export function nearestEnemy(battle: Battle, unit: Unit): Unit | null {
  let best: Unit | null = null;
  let bestDistance = Infinity;
  for (const other of battle.units) {
    if (!other.alive || other.team === unit.team || !isSelectableBy(battle, unit.team, other)) continue;
    const distance = hexDist(unit, other);
    if (distance < bestDistance || (distance === bestDistance && best && other.idx < best.idx)) {
      best = other;
      bestDistance = distance;
    }
  }
  return best;
}

export function farthestEnemy(battle: Battle, unit: Unit): Unit | null {
  const candidates = battle.units.filter((other) => other.alive && other.team !== unit.team && isSelectableBy(battle, unit.team, other));
  candidates.sort((a, b) => hexDist(b, unit) - hexDist(a, unit)
    || lrow(unit.team, a.row) - lrow(unit.team, b.row)
    || lcol(unit.team, a.col) - lcol(unit.team, b.col)
    || a.idx - b.idx);
  return candidates[0] ?? null;
}

export function resolvePolicy(skill: SkillDef, pick: string | null | undefined): string | null {
  return pick ?? skill.defaultPolicy ?? null;
}

export function policyBand(policy: string | undefined): Band {
  return policyBandValue(policy);
}

function presetBranches(policy: PolicyId): PolicyBranch[] {
  if (policy === 'always') {
    return [{ id: 'strike', when: 'always', band: 2, sink: 'skill', sinkScope: 'unit', order: 0 }];
  }
  if (policy === 'night_shadow') {
    return [{ id: 'cash', when: 'night_shadow', band: 3, sink: 'skill', sinkScope: 'unit', order: 0 }];
  }
  if (policy === 'peril') {
    return [{ id: 'counter', when: 'peril', band: 0, sink: 'skill', sinkScope: 'unit', order: 0 }];
  }
  return [
    {
      id: 'seal',
      when: { type: 'any_of', conditions: [{ type: 'phase_is', phase: 'evening' }, { type: 'phase_is', phase: 'midnight' }] },
      band: 3, sink: 'night', sinkScope: 'battle', order: 0,
    },
    {
      id: 'settle',
      when: { type: 'phase_is', phase: 'midnight' },
      band: 3, sink: 'night', sinkScope: 'battle', order: 1,
    },
  ];
}

export function policyBranches(skill: SkillDef, pick: string | null | undefined): PolicyBranch[] {
  const selected = resolvePolicy(skill, pick);
  if (isPolicyId(selected) && (pick !== null && pick !== undefined || !skill.when && !skill.branches?.length)) {
    return presetBranches(selected).map((branch) => ({ ...branch, band: assertBand(branch.band) }));
  }
  if (skill.branches?.length && (pick === null || pick === undefined)) {
    return skill.branches.map((branch, index) => ({
      ...branch,
      band: assertBand(branch.band),
      sink: branch.sink ?? 'skill',
      sinkScope: branch.sinkScope ?? 'unit',
      order: branch.order ?? index,
    }));
  }
  const policyName = selected ?? undefined;
  return [{
    id: 'default',
    when: pick !== null && pick !== undefined ? pick : (skill.when ?? selected ?? 'always'),
    band: assertBand(pick !== null && pick !== undefined
      ? policyBandValue(pick)
      : (skill.band ?? policyBandValue(policyName))),
    sink: skill.sink !== undefined ? skill.sink : 'skill',
    sinkScope: skill.sinkScope ?? 'unit',
    order: 0,
  }];
}

function enemyCharging(battle: Battle, unit: Unit): boolean {
  return battle.units.some((other) => other.alive && other.team !== unit.team && (
    (other.intent.action === 'skill' && (other.intent.band === 0 || (other.intent.castTime ?? 0) > 0))
    || battle.casts.some((cast) => cast.unitId === other.id)
    || (other.talentPolicy === 'peril' && other.talentCd === 0
      && other.energy >= other.talent.cost)
  ));
}

interface EvalTrace {
  statuses: Set<NonNullable<Unit['statuses'][number]>>;
  zones: Set<Battle['zones'][number]>;
}

interface EvalContext {
  battle: Battle;
  unit: Unit;
  target: Unit | null;
  when?: Predicate;
  trace: EvalTrace;
}

type PredicateEvaluator = (ctx: EvalContext) => boolean;

const thresholdTier = (when: Predicate | undefined, table: Record<'common' | 'normal' | 'rare', number>): number => {
  const rawTier = when?.tier ?? (typeof when?.value === 'string' ? when.value : undefined);
  const tier = rawTier === 'common' || rawTier === 'normal' || rawTier === 'rare' ? rawTier : 'normal';
  return typeof when?.value === 'number' ? when.value : table[tier];
};

const readStatus = (trace: EvalTrace, holder: Unit | null, category?: string): boolean => {
  if (!targetSelectable(holder)) return false;
  const matching = holder.statuses.filter((status) => status.remain > 0 && (!category || status.category === category));
  if (!matching.length) return false;
  for (const status of matching) trace.statuses.add(status);
  return true;
};

export function activeWallKeys(battle: Battle): Set<number> {
  const keys = new Set<number>();
  for (const zone of battle.zones) {
    if ((zone.kind !== 'wall' && zone.kind !== 'totem') || zone.remain <= 0 || zone.tick >= battle.tick) continue;
    for (const key of zone.cells) keys.add(key);
  }
  return keys;
}

function matchesZone(zone: Battle['zones'][number], unit: Unit, when?: Predicate): boolean {
  const side = when?.zoneSide ?? 'ally';
  if (side === 'ally' && zone.team !== unit.team) return false;
  if (side === 'enemy' && zone.team === unit.team) return false;
  if (when?.zoneKind) {
    return Array.isArray(when.zoneKind) ? when.zoneKind.includes(zone.kind) : zone.kind === when.zoneKind;
  }
  return zone.kind === 'hunt' || zone.kind === 'beacon';
}

export const PREDICATE_REGISTRY: Record<string, PredicateEvaluator> = {
  always: () => true,
  always_in_range: ({ unit, target }) => Boolean(targetSelectable(target) && hexDist(unit, target) <= effectiveRange(unit)),
  night_shadow: ({ battle }) => battle.subPhase === 'evening' || battle.subPhase === 'midnight',
  peril: ({ battle, unit }) => unit.hpSnapshot * 100 < 50 * unit.maxHp || enemyCharging(battle, unit),
  all_of: ({ battle, unit, target, when, trace }) => (when?.conditions ?? []).every((item) => evalPredicate(battle, unit, target, item, trace)),
  any_of: ({ battle, unit, target, when, trace }) => (when?.conditions ?? []).some((item) => evalPredicate(battle, unit, target, item, trace)),
  not: ({ battle, unit, target, when, trace }) => !evalPredicate(battle, unit, target, when?.condition ?? { type: 'always' }, trace),
  phase_is: ({ battle, when }) => {
    const raw = when?.phase ?? when?.value;
    const wanted = typeof raw === 'string' && raw ? raw : 'day';
    if (wanted === 'hell') return battle.hell;
    if (wanted === 'hell_day') return battle.hell && battle.phase === 'day';
    if (wanted === 'hell_night') return battle.hell && battle.phase === 'night';
    if (wanted === 'dawn' || wanted === 'morning' || wanted === 'noon'
      || wanted === 'dusk' || wanted === 'evening' || wanted === 'midnight') {
      return battle.subPhase === wanted;
    }
    return battle.phase === wanted;
  },
  meter_compare: ({ target, when }) => Boolean(targetSelectable(target)
    && target.gauge >= thresholdTier(when, METER_TIERS)),
  hp_percent: ({ target, when }) => {
    if (!targetSelectable(target)) return false;
    const pct = when?.pct ?? thresholdTier(when, HP_TIERS);
    return target.hpSnapshot * 100 < pct * target.maxHp;
  },
  enemy_charging: ({ battle, unit }) => enemyCharging(battle, unit),
  in_range: ({ unit, target }) => Boolean(targetSelectable(target) && hexDist(unit, target) <= effectiveRange(unit)),
  distance_band: ({ unit, target, when }) => Boolean(targetSelectable(target)
    && hexDist(unit, target) >= (when?.min ?? DISTANCE_BAND[0])
    && hexDist(unit, target) <= (when?.max ?? DISTANCE_BAND[1])),
  surrounded: ({ battle, unit, target }) => {
    if (!targetSelectable(target)) return false;
    const cells = new Set(neighbors(target.col, target.row).map((cell) => cellKey(cell.col, cell.row)));
    return battle.units.filter((other) => other.alive && other.team === unit.team
      && cells.has(cellKey(other.col, other.row))).length >= SURROUND_MIN;
  },
  enemies_clustered: ({ battle, unit, target, when }) => {
    if (!targetSelectable(target)) return false;
    const min = when?.min ?? 2;
    return battle.units.filter((other) => other.alive && other.team !== unit.team
      && hexDist(other, target) <= 1).length >= min;
  },
  facing_is: ({ unit, target }) => {
    if (!targetSelectable(target)) return false;
    const a = toCube(unit);
    const b = toCube(target);
    return a.q === b.q || a.r === b.r || a.s === b.s;
  },
  in_zone: ({ battle, unit, target, when, trace }) => {
    if (!targetSelectable(target)) return false;
    const zone = battle.zones.find((item) => item.remain > 0 && item.tick < battle.tick
      && matchesZone(item, unit, when)
      && item.cells.has(cellKey(target.col, target.row)));
    if (!zone) return false;
    trace.zones.add(zone);
    return true;
  },
  not_in_zone: ({ battle, unit, target, when }) => Boolean(targetSelectable(target)
    && !battle.zones.some((item) => item.remain > 0 && item.tick < battle.tick
      && matchesZone(item, unit, when)
      && item.cells.has(cellKey(target.col, target.row)))),
  has_zone: ({ battle, unit, target, when, trace }) => {
    const nearTarget = Boolean(when?.nearTarget);
    if (nearTarget && !targetSelectable(target)) return false;
    const targetAreaKeys = nearTarget && target
      ? new Set([cellKey(target.col, target.row), ...neighbors(target.col, target.row).map((cell) => cellKey(cell.col, cell.row))])
      : null;
    const zone = battle.zones.find((item) => {
      if (item.remain <= 0 || item.tick >= battle.tick || !matchesZone(item, unit, when)) return false;
      if (!targetAreaKeys) return true;
      for (const key of targetAreaKeys) {
        if (item.cells.has(key)) return true;
      }
      return false;
    });
    if (!zone) return false;
    trace.zones.add(zone);
    return true;
  },
  target_displaced: ({ battle, target, when }) => Boolean(targetSelectable(target)
    && target.displacedTick >= 0 && battle.tick - target.displacedTick <= (when?.window ?? DISPLACE_WINDOW)),
  target_not_displaced: ({ battle, target, when }) => Boolean(targetSelectable(target)
    && (target.displacedTick < 0 || battle.tick - target.displacedTick > (when?.window ?? DISPLACE_WINDOW))),
  target_selectable: ({ target }) => targetSelectable(target),
  on_kill: ({ battle, unit, when }) => unit.lastKillTick > 0 && battle.tick - unit.lastKillTick <= (when?.window ?? EVENT_WINDOW),
  dead_count: ({ battle, unit }) => battle.units.some((other) => !other.alive && !other.isSummon && other.team === unit.team),
  has_status: ({ target, when, trace }) => readStatus(trace, target, when?.category),
  has_mark: ({ target, trace }) => readStatus(trace, target),
  has_category: ({ target, when, trace }) => {
    if (!targetSelectable(target)) return false;
    if (!when?.category) return readStatus(trace, target);
    if (getStacks(target, when.category) < (when.minStacks ?? 1)) return false;
    return readStatus(trace, target, when.category);
  },
  missing_category: ({ target, when }) => Boolean(targetSelectable(target)
    && getStacks(target, when?.category ?? '') < 1),
  category_below: ({ target, when }) => Boolean(targetSelectable(target)
    && getStacks(target, when?.category ?? '') < (when?.maxStacks ?? 1)),
  category_eq: ({ target, when, trace }) => {
    if (!targetSelectable(target)) return false;
    const expected = when?.stacks ?? 0;
    if (getStacks(target, when?.category ?? '') !== expected) return false;
    if (expected > 0) readStatus(trace, target, when?.category);
    return true;
  },
  self_has_category: ({ unit, when, trace }) => {
    if (getStacks(unit, when?.category ?? '') < (when?.minStacks ?? 1)) return false;
    readStatus(trace, unit, when?.category);
    return true;
  },
  self_category_below: ({ unit, when }) => getStacks(unit, when?.category ?? '') < (when?.maxStacks ?? 1),
  self_category_eq: ({ unit, when, trace }) => {
    const expected = when?.stacks ?? 0;
    if (getStacks(unit, when?.category ?? '') !== expected) return false;
    if (expected > 0) readStatus(trace, unit, when?.category);
    return true;
  },
  self_hp_below: ({ unit, when }) => unit.hpSnapshot * 100 < (when?.pct ?? 50) * unit.maxHp,
  ally_hp_below: ({ battle, unit, when }) => battle.units.some((ally) => ally.alive && ally.team === unit.team
    && ally.hpSnapshot * 100 < (when?.pct ?? 50) * ally.maxHp),
  has_ally_category: ({ battle, unit, when, trace }) => {
    const minStacks = when?.minStacks ?? 1;
    const allies = battle.units.filter((ally) => ally.alive && ally.team === unit.team
      && getStacks(ally, when?.category ?? '') >= minStacks);
    for (const ally of allies) readStatus(trace, ally, when?.category);
    return allies.length > 0;
  },
  ally_missing_category: ({ battle, unit, when }) => battle.units.some((ally) => ally.alive && ally.team === unit.team
    && getStacks(ally, when?.category ?? '') === 0),
  enemy_has_category: ({ battle, unit, when, trace }) => {
    const minStacks = when?.minStacks ?? 1;
    const enemies = battle.units.filter((other) => other.alive && other.team !== unit.team
      && getStacks(other, when?.category ?? '') >= minStacks);
    for (const enemy of enemies) readStatus(trace, enemy, when?.category);
    return enemies.length > 0;
  },
  self_has_shield: ({ unit, when }) => unit.shieldSnapshot >= (when?.min ?? 1),
  cadence_at: ({ unit, when }) => unit.cadence >= (when?.min ?? 3),
  cadence_below: ({ unit, when }) => unit.cadence < (when?.max ?? 2),
  self_summon_below: ({ battle, unit, when }) => battle.units.filter((u) => u.alive && u.summonerId === unit.id).length < (when?.max ?? 2),
  self_summon_at: ({ battle, unit, when }) => battle.units.filter((u) => u.alive && u.summonerId === unit.id).length >= (when?.min ?? 1),
  has_far_enemy: ({ battle, unit, when }) => battle.units.some((other) => (
    other.team !== unit.team && isSelectableBy(battle, unit.team, other) && hexDist(unit, other) >= (when?.min ?? 2)
  )),
  self_energy_at: ({ unit, when }) => unit.energy >= (when?.min ?? 8),
  self_energy_below: ({ unit, when }) => unit.energy < (when?.max ?? 8),
  ally_has_debuff: ({ battle, unit }) => battle.units.some((ally) => ally.alive && ally.team === unit.team && unitHasDebuff(ally)),
  target_has_buff: ({ target }) => Boolean(targetSelectable(target) && target && unitHasBuff(target, true)),
  adjacent_ally_count: ({ battle, unit, when }) => battle.units.filter((other) => (
    other.alive && other.team === unit.team && other !== unit && hexDist(other, unit) <= 1
  )).length >= (when?.min ?? 1),
  banked_at: ({ target, when, trace }) => {
    if (!targetSelectable(target)) return false;
    const min = when?.min ?? 20;
    const st = target.statuses.find((s) => s.remain > 0 && s.category === 'debt_bank' && (s.bankedDmg ?? 0) >= min);
    if (!st) return false;
    trace.statuses.add(st);
    return true;
  },
  enemy_energy_at: ({ target, when }) => Boolean(targetSelectable(target) && target && target.energy >= (when?.min ?? 6)),
  any_death_recent: ({ battle, when }) => battle.lastDeathTick > 0 && battle.tick - battle.lastDeathTick <= (when?.window ?? 10),
  outnumbered: ({ battle, unit }) => {
    const myAlive = battle.units.filter((u) => u.alive && !u.isSummon && u.team === unit.team).length;
    const enemyAlive = battle.units.filter((u) => u.alive && !u.isSummon && u.team !== unit.team).length;
    return myAlive < enemyAlive;
  },
  ally_damaged_recent: ({ battle, unit, when }) => battle.units.some((other) => (
    other !== unit && !other.isSummon && other.team === unit.team
    && other.lastDirectDmgTick > 0 && battle.tick - other.lastDirectDmgTick <= (when?.window ?? 4)
  )),
  ally_category_count: ({ battle, unit, when, trace }) => {
    const cat = when?.category ?? '';
    const matched = battle.units.filter((ally) => (
      ally.alive && !ally.isSummon && ally.team === unit.team && getStacks(ally, cat) > 0
    ));
    if (matched.length < (when?.min ?? 2)) return false;
    for (const ally of matched) readStatus(trace, ally, cat);
    return true;
  },
  target_has_shield: ({ target, when }) => Boolean(targetSelectable(target) && target && target.shieldSnapshot >= (when?.min ?? 1)),
  enemy_buff_count: ({ target, when }) => Boolean(targetSelectable(target) && target && countUnitBuffs(target, true) >= (when?.min ?? 2)),
  enemy_cast_recent: ({ battle, target, when }) => Boolean(
    targetSelectable(target) && target
    && target.lastSkillCastTick > 0 && target.lastSkillCastTick < battle.tick
    && battle.tick - target.lastSkillCastTick <= (when?.window ?? 6)
  ),
  enemies_in_range: ({ battle, unit, when }) => battle.units.filter((other) => (
    other.team !== unit.team && isSelectableBy(battle, unit.team, other) && hexDist(unit, other) <= effectiveRange(unit)
  )).length >= (when?.min ?? 2),
  chance: () => false,
};

function evalPredicate(battle: Battle, unit: Unit, target: Unit | null, when: Predicate, trace: EvalTrace): boolean {
  const evaluator = PREDICATE_REGISTRY[when.type];
  return evaluator ? evaluator({ battle, unit, target, when, trace }) : false;
}

export function evalWhen(battle: Battle, unit: Unit, when: Predicate | string | undefined): boolean {
  if (!when) return true;
  const trace: EvalTrace = { statuses: new Set(), zones: new Set() };
  const target = unitById(battle, unit.targetId);
  if (typeof when === 'string') {
    const evaluator = PREDICATE_REGISTRY[when];
    return evaluator ? evaluator({ battle, unit, target, trace }) : false;
  }
  return evalPredicate(battle, unit, target, when, trace);
}

function branchMatches(battle: Battle, unit: Unit, when: Predicate | string, trace: EvalTrace): boolean {
  const target = unitById(battle, unit.targetId);
  if (typeof when === 'string') {
    const evaluator = PREDICATE_REGISTRY[when];
    return evaluator ? evaluator({ battle, unit, target, trace }) : false;
  }
  return evalPredicate(battle, unit, target, when, trace);
}

function validSkillAnchor(battle: Battle, unit: Unit, skill: SkillDef, sticky: Unit | null): Unit | null {
  const batch = resolveBatch(skill);
  const fallback = sticky ?? battle.units.find((other) => other.alive && other.team !== unit.team) ?? unit;
  if (batch.target.side === 'self') return unit;
  if (batch.target.side === 'ally') {
    return selectVictims(battle, unit, fallback, batch)[0] ?? null;
  }
  if (skill.ignoreRange || batch.target.pick === 'farthest') {
    const anchor = batch.target.pick === 'farthest'
      ? farthestEnemy(battle, unit)
      : (isSelectableBy(battle, unit.team, sticky) ? sticky : nearestEnemy(battle, unit));
    if (!anchor) return null;
    if (!skill.ignoreRange && hexDist(unit, anchor) > effectiveRange(unit)) return null;
    return anchor;
  }
  if (!isSelectableBy(battle, unit.team, sticky) || hexDist(unit, sticky) > effectiveRange(unit)) return null;
  const victims = selectVictims(battle, unit, sticky, batch);
  if (!victims.length && !skill.effects.some((effect) => effect.onSelf || effect.onLowestAlly)) return null;
  return sticky;
}

export function primaryCastTarget(battle: Battle, unit: Unit, choice: Choice): Unit | null {
  if (!choice.skill) return targetSelectable(unitById(battle, unit.targetId)) ? unitById(battle, unit.targetId) : null;
  return validSkillAnchor(battle, unit, choice.skill, unitById(battle, unit.targetId));
}

export function choose(battle: Battle, unit: Unit, consumedSinks?: Set<string>): Choice | null {
  if (unit.statuses.some((st) => st.remain > 0 && (st.category === 'stun' || st.category === 'sleep' || st.category === 'exile'))) return null;
  const disarmed = unit.statuses.some((st) => st.remain > 0 && st.category === 'disarm');
  if (unit.statuses.some((st) => st.remain > 0 && st.category === 'charm')) {
    return disarmed ? null : {
      band: 4, slot: -1, slotOrder: -1, order: 0, kind: 'basic', skill: null,
      label: '普攻', reason: `${BAND_NAMES[4]}档·被魅惑强制攻击友方`, sink: null, sinkScope: 'unit',
    };
  }
  const target = unitById(battle, unit.targetId);
  const inBasicRange = Boolean(isSelectableBy(battle, unit.team, target) && hexDist(unit, target) <= effectiveRange(unit));
  const choices: Choice[] = [];
  if (inBasicRange && !disarmed) {
    choices.push({
      band: 4, slot: -1, slotOrder: -1, order: 0, kind: 'basic', skill: null,
      label: '普攻', reason: `${BAND_NAMES[4]}档·射程内有目标`, sink: null, sinkScope: 'unit',
    });
  }
  if (activeTaunter(battle, unit)) {
    const basic = choices[0];
    return basic ? { ...basic, reason: `${BAND_NAMES[4]}档·被嘲讽强制普攻` } : null;
  }
  if (unit.statuses.some((st) => st.remain > 0 && st.category === 'silence')) {
    const basic = choices[0];
    return basic ? { ...basic, reason: `${BAND_NAMES[4]}档·被沉默仅可普攻` } : null;
  }
  const skillSlots: Array<{ skill: SkillDef | null; slot: number; cd: number; pick: string | null }> = [
    { skill: unit.talent, slot: TALENT_SLOT, cd: unit.talentCd, pick: unit.talentPolicy ?? null },
    ...Array.from({ length: Math.min(4, unit.skills.length) }, (_, slot) => ({
      skill: unit.skills[slot] ?? null, slot, cd: unit.cd[slot] ?? 0, pick: unit.policies[slot] ?? null,
    })),
  ];
  for (const entry of skillSlots) {
    const { skill, slot, cd, pick } = entry;
    if (!skill || skill.passive) continue;
    if (!skill.ignoreRange && !inBasicRange) continue;
    if (slot === unit.casting || battle.casts.some((cast) => cast.unitId === unit.id && cast.choice.slot === slot)) continue;
    if (cd > 0 || unit.energy < skill.cost) continue;
    const branches = policyBranches(skill, pick);
    for (let index = 0; index < branches.length; index++) {
      const branch = branches[index];
      const sink = branch.sink ?? 'skill';
      const sinkScope = branch.sinkScope ?? 'unit';
      if (sink && sinkScope === 'battle' && consumedSinks?.has(sink)) continue;
      const trace: EvalTrace = { statuses: new Set(), zones: new Set() };
      if (!branchMatches(battle, unit, branch.when, trace)) continue;
      const effSkill = effectiveSkillForBranch(skill, branch);
      const anchor = validSkillAnchor(battle, unit, effSkill, target);
      if (!anchor) continue;
      const band = assertBand(branch.band);
      choices.push({
        band, slot, slotOrder: slot, order: branch.order ?? index, kind: 'skill', skill: effSkill,
        label: skill.displayName ?? skill.name ?? '技能',
        reason: `${BAND_NAMES[band]}档·${predicateText(branch.when)}`,
        policyId: pick ?? skill.defaultPolicy ?? null, branchId: branch.id,
        sink, sinkScope,
        statusRefs: [...trace.statuses], zoneRefs: [...trace.zones],
      });
    }
  }
  choices.sort((a, b) => a.band - b.band || a.slot - b.slot || a.order - b.order);
  const seenSinks = new Set<string>();
  const arbitrated: Choice[] = [];
  for (const choice of choices) {
    if (choice.sink && choice.sinkScope !== 'battle') {
      if (seenSinks.has(choice.sink)) continue;
      seenSinks.add(choice.sink);
    }
    arbitrated.push(choice);
  }
  return arbitrated[0] ?? null;
}

export function intentFor(unit: Unit, choice: Choice | null): Intent {
  const stunned = unit.statuses.some((st) => st.remain > 0 && st.category === 'stun');
  const disarmed = unit.statuses.some((st) => st.remain > 0 && st.category === 'disarm');
  return {
    action: choice?.kind ?? 'wait',
    skillId: choice?.skill?.id ?? null,
    band: choice?.band ?? 4,
    reason: choice?.reason ?? (stunned ? '处于眩晕中' : disarmed ? '被缴械无法普攻' : '目标不在射程内'),
    targetId: unit.targetId,
    moveDest: unit.moveDest ? { ...unit.moveDest } : null,
    slot: choice?.slot ?? -1,
    castTime: choice?.skill?.castTime ?? 0,
  };
}

export { describeBranch, effectiveSkillForBranch };
