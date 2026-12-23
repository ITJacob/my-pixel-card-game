import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_HEROES, BASE_TALENTS, GAUGE, MVP_HEROES, assertBand, choose, createBattle,
  describeBranch, evalWhen, lineCells, narrowBatch, PREDICATE_REGISTRY, policyBranches, runBattle,
  runToEnd, selectVictims, step, targetLost, toCube, hexDist,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import { maxHits, shapeKeys } from '../../.test-dist/sim/targeting.js';

function duelSetup(skillA, skillB, opts = {}) {
  const heroA = { ...BASE_HEROES[0], range: 4, line: 0, talent: skillA };
  const heroB = { ...BASE_HEROES[1], range: 4, line: 0, talent: skillB };
  return {
    teams: [
      [{ hero: heroA, col: 4, row: 6, line: 0, skills: [skillA, ...(opts.extraA ?? [])], policies: opts.policiesA ?? [null, null, null, null] }],
      [{ hero: heroB, col: 4, row: 5, line: 0, skills: [skillB, ...(opts.extraB ?? [])], policies: opts.policiesB ?? [null, null, null, null] }],
    ],
  };
}

function instantSkill(id, extra = {}) {
  return {
    id, name: id, cd: 4, cost: 3, castTime: 0, defaultPolicy: 'always', band: 2,
    when: { type: 'always' }, target: { side: 'enemy', pick: 'stable', limit: 1 }, shape: 'single',
    effects: [{ type: 'damage', dmg: 20 }], ...extra,
  };
}

test('castTime=1 resolves on next tick boundary, deducts energy/CD at start and is visible to enemy_charging', () => {
  const castSkill = instantSkill('cast_one', { castTime: 1, cost: 3, cd: 6, band: 2, effects: [{ type: 'damage', dmg: 50 }] });
  const counterSkill = instantSkill('counter_on_charge', {
    band: 0, when: 'enemy_charging', effects: [{ type: 'damage', dmg: 7 }],
  });
  const setup = duelSetup(castSkill, counterSkill);
  setup.teams[0][0].hero = { ...setup.teams[0][0].hero, rate: GAUGE };
  setup.teams[1][0].hero = { ...setup.teams[1][0].hero, rate: 20 };
  const battle = createBattle(101, setup);
  const caster = battle.units[0];
  const enemy = battle.units[1];
  const hpBefore = enemy.hp;
  step(battle);
  assert.equal(battle.tick, 1);
  assert.ok(battle.log.some((e) => e.type === 'CastStarted' && e.unitId === caster.id && e.tick === 1));
  assert.ok(!battle.log.some((e) => e.type === 'CastCompleted' && e.tick === 1));
  assert.equal(enemy.hp, hpBefore);
  assert.equal(caster.energy, 3);
  assert.equal(caster.cd[0], 6);
  assert.equal(caster.casting, 0);

  enemy.gauge = GAUGE;
  step(battle);
  const chosenCounter = battle.log.find((e) => e.type === 'ActionChosen' && e.unitId === enemy.id && e.tick === 2 && e.skillId === counterSkill.id);
  assert.ok(chosenCounter, '次拍结算前敌方蓄力必须可被 enemy_charging 读到');
  assert.ok(battle.log.some((e) => e.type === 'CastCompleted' && e.unitId === caster.id && e.tick === 2));
  assert.ok(battle.log.some((e) => e.type === 'ActionResolved' && e.skillId === castSkill.id && e.value === 50 && e.tick === 2));
  assert.equal(battle.castStarted, 1);
  assert.equal(battle.castDone, 1);
  assert.equal(battle.castVoid, 0);
});

test('castTime=2 completes at boundary of tick + 2 and never overdraws energy', () => {
  const castSkill = instantSkill('cast_two', { castTime: 2, cost: 5, cd: 8, effects: [{ type: 'damage', dmg: 30 }] });
  const waitSkill = instantSkill('enemy_idle', { cost: 99, effects: [] });
  const setup = duelSetup(castSkill, waitSkill);
  setup.teams[0][0].hero = { ...setup.teams[0][0].hero, rate: GAUGE };
  setup.teams[1][0].hero = { ...setup.teams[1][0].hero, rate: 1 };
  const battle = createBattle(102, setup);
  step(battle);
  assert.equal(battle.units[0].energy, 1);
  assert.equal(battle.units[0].cd[0], 8);
  step(battle);
  assert.equal(battle.castDone, 0);
  assert.ok(battle.units[0].energy >= 0);
  step(battle);
  assert.equal(battle.castDone, 1);
  assert.ok(battle.log.some((e) => e.type === 'CastCompleted' && e.tick === 3));
});

test('casting voids at boundary when caster or registered target is dying and does not retarget', () => {
  const castSkill = instantSkill('cast_void_test', { castTime: 2, cost: 1, effects: [{ type: 'damage', dmg: 40 }] });
  const setup = duelSetup(castSkill, instantSkill('dummy_a', { effects: [] }));
  setup.teams[0][0].hero.rate = GAUGE;
  const battle = createBattle(103, setup);
  step(battle);
  const caster = battle.units[0];
  const oldTarget = battle.units[1];
  caster.targetId = oldTarget.id;
  oldTarget.hp = 0;
  battle.pendingDeaths.push(oldTarget.id);
  step(battle);
  assert.ok(battle.log.some((e) => e.type === 'CastVoided' && e.unitId === caster.id));
  assert.equal(battle.castVoid, 1);
  assert.equal(battle.castDone, 0);
});

test('boundary heal cannot revive units in pendingDeaths', () => {
  const killerSkill = instantSkill('kill_now', { effects: [{ type: 'damage', dmg: 999 }] });
  const healSkill = instantSkill('heal_ally', {
    target: { side: 'ally', pick: 'lowest_hp_percent', limit: 1 }, shape: 'single',
    effects: [{ type: 'heal', amount: 100 }],
  });
  const healerHero = { ...BASE_HEROES[0], talent: healSkill };
  const setup = duelSetup(killerSkill, instantSkill('target_dummy', { effects: [] }));
  setup.teams[0].push({ hero: healerHero, col: 5, row: 6, line: 0, skills: [healSkill], policies: [null] });
  const battle = createBattle(104, setup);
  const killer = battle.units.find((u) => u.team === 0 && u.idx === 0);
  const target = battle.units.find((u) => u.team === 1);
  const healer = battle.units.find((u) => u.team === 0 && u.idx === 1);
  target.hp = 5;
  target.hpSnapshot = 5;
  resolveAction(battle, killer, {
    band: 2, slot: 0, order: 0, kind: 'skill', skill: killerSkill, label: killerSkill.name, reason: '测试',
  }, target);
  assert.ok(battle.pendingDeaths.includes(target.id), `目标 hp=${target.hp} 应进入 pendingDeaths`);
  resolveAction(battle, healer, {
    band: 2, slot: 0, order: 0, kind: 'skill', skill: healSkill, label: healSkill.name, reason: '测试',
  }, target);
  flushEffects(battle);
  assert.ok(target.hp <= 0, `pendingDeaths 单位不应被治疗抬回正值，实际 hp=${target.hp}`);
});

test('ring center=self, narrowBatch radius preservation, ray lineCells and multi-cell displace', () => {
  const batchSkill = instantSkill('ring_self', {
    shape: 'ring', radius: 1,
    target: { side: 'ally', area: { center: 'self', n: 1 }, pick: 'lowest_hp_percent', limit: 2 },
    effects: [{ type: 'damage', dmg: 12 }],
  });
  const setup = duelSetup(batchSkill, instantSkill('far_target', { effects: [] }));
  setup.teams[0].push({ hero: BASE_HEROES[0], col: 5, row: 6, line: 0, skills: [BASE_TALENTS.t1], policies: [null] });
  const battle = createBattle(105, setup);
  const unit = battle.units.find((u) => u.team === 0 && u.idx === 0);
  const ally = battle.units.find((u) => u.team === 0 && u.idx === 1);
  const sticky = battle.units.find((u) => u.team === 1);
  const batch = { target: batchSkill.target, shape: 'ring', radius: 1 };
  assert.ok(shapeKeys(unit, sticky, batch).includes(7 * 9 + 4) || shapeKeys(unit, sticky, batch).length > 1);
  const victims = selectVictims(battle, unit, sticky, batch);
  assert.ok(victims.includes(ally), '自身中心环技应命中自身周围友方');
  assert.ok(!victims.includes(sticky), '自身中心环技不应以远处粘滞敌人为圆心命中它');

  const wide = { target: { side: 'enemy', area: { center: 'target', n: 3 }, pick: 'stable', limit: 3 }, shape: 'ring', radius: 3 };
  const narrowed = narrowBatch(wide, { type: 'damage', target: { side: 'enemy', limit: 1 } });
  assert.equal(narrowed.radius, 3);
  assert.equal(narrowed.target.limit, 1);
  assert.equal(narrowed.shape, 'ring');

  const from = { col: 2, row: 6 };
  const to = { col: 6, row: 6 };
  const ray = lineCells(from, to, null, 3);
  assert.ok(ray.every((cell) => hexDist(from, cell) <= 3 && hexDist(from, cell) >= 1));
  assert.ok(!ray.some((cell) => cell.col === 0 && cell.row === 6), '直线不应向 from 背后双向延伸');
  const longRay = lineCells(from, to, null, 4);
  assert.ok(longRay.some((cell) => cell.col === to.col && cell.row === to.row));

  const nonAxisTo = { col: 5, row: 4 };
  const nonAxisDist = hexDist(from, nonAxisTo);
  const nonAxisRay = lineCells(from, nonAxisTo, null, nonAxisDist + 1);
  assert.ok(nonAxisRay.some((cell) => cell.col === nonAxisTo.col && cell.row === nonAxisTo.row));
  assert.ok(nonAxisRay.every((cell) => hexDist(from, cell) <= nonAxisDist + 1));

  const pushSkill = instantSkill('push_two', {
    effects: [{ type: 'displace', n: 2, dir: 'push' }],
  });
  const pushSetup = duelSetup(pushSkill, instantSkill('push_victim', { effects: [] }));
  pushSetup.teams[0][0].col = 4;
  pushSetup.teams[0][0].row = 6;
  pushSetup.teams[1][0].col = 4;
  pushSetup.teams[1][0].row = 5;
  const pushBattle = createBattle(106, pushSetup);
  const caster = pushBattle.units[0];
  const pushed = pushBattle.units[1];
  const startDist = hexDist(caster, pushed);
  resolveAction(pushBattle, caster, {
    band: 2, slot: 0, order: 0, kind: 'skill', skill: pushSkill, label: '推', reason: '测试',
  }, pushed);
  flushEffects(pushBattle);
  assert.equal(hexDist(caster, pushed), startDist + 2);
  assert.ok(pushBattle.occ.has(pushed.row * 9 + pushed.col));
});

test('swap validates caster.alive and marks displacedTick on both participants', () => {
  const swapSkill = instantSkill('swap_test', { effects: [{ type: 'displace', dir: 'swap', n: 1 }] });
  const setup = duelSetup(swapSkill, instantSkill('swap_target', { effects: [] }));
  const battle = createBattle(107, setup);
  const caster = battle.units[0];
  const target = battle.units[1];
  const a0 = { col: caster.col, row: caster.row };
  const b0 = { col: target.col, row: target.row };
  resolveAction(battle, caster, {
    band: 2, slot: 0, order: 0, kind: 'skill', skill: swapSkill, label: '换', reason: '测试',
  }, target);
  flushEffects(battle);
  assert.deepEqual({ col: caster.col, row: caster.row }, b0);
  assert.deepEqual({ col: target.col, row: target.row }, a0);
  assert.equal(caster.displacedTick, battle.tick);
  assert.equal(target.displacedTick, battle.tick);

  caster.alive = true;
  caster.hp = caster.maxHp;
  target.alive = true;
  const c1 = { col: caster.col, row: caster.row };
  caster.alive = false;
  resolveAction(battle, caster, {
    band: 2, slot: 0, order: 0, kind: 'skill', skill: swapSkill, label: '换', reason: '测试',
  }, target);
  flushEffects(battle);
  assert.deepEqual({ col: target.col, row: target.row }, a0, 'caster 失活时 swap 不应落账');
  assert.deepEqual(c1, c1);
});

test('MVP and effect.dmg skills discount per maxHits(batch) even on single target', () => {
  const singleTargetSkill = instantSkill('effect_ring_two', {
    shape: 'ring', radius: 1,
    target: { side: 'enemy', pick: 'stable', limit: 2 },
    effects: [{ type: 'damage', dmg: 18 }],
  });
  assert.equal(maxHits({ target: singleTargetSkill.target, shape: 'ring', radius: 1 }), 2);
  const setup = duelSetup(singleTargetSkill, instantSkill('single_victim', { effects: [] }));
  const battle = createBattle(108, setup);
  const attacker = battle.units[0];
  const victim = battle.units[1];
  const hp = victim.hp;
  resolveAction(battle, attacker, {
    band: 2, slot: 0, order: 0, kind: 'skill', skill: singleTargetSkill, label: '环', reason: '测试',
  }, victim);
  assert.equal(hp - victim.hp, 9);

  const mvpRing = MVP_HEROES.h04A.chain[1];
  const battle2 = createBattle(109, duelSetup(mvpRing, instantSkill('single_victim_2', { effects: [] })));
  const target2 = battle2.units[1];
  const hp2 = target2.hp;
  resolveAction(battle2, battle2.units[0], {
    band: mvpRing.band, slot: 0, order: 0, kind: 'skill', skill: mvpRing, label: mvpRing.name, reason: '测试',
  }, target2);
  assert.equal(hp2 - target2.hp, Math.round(30 / 3));
});

test('setPolicy-style unit.policies override MVP when and band, and band domain rejects out-of-range values', () => {
  const mvpSkill = MVP_HEROES.h04A.chain[0];
  const setup = duelSetup(mvpSkill, instantSkill('policy_enemy', { effects: [] }), { policiesA: [null, null, null, null] });
  const battle = createBattle(110, setup);
  const unit = battle.units[0];
  unit.targetId = battle.units[1].id;
  unit.skills = [null, mvpSkill, null, null];
  unit.cd = [0, 0, 0, 0];
  unit.policies = [null, 'always', null, null];
  unit.targetId = battle.units[1].id;
  unit.energy = 10;
  battle.units[1].displacedTick = -1;
  const chosen = choose(battle, unit);
  assert.equal(chosen.skill?.id, mvpSkill.id, '覆盖为 always 后不应被 MVP 默认 target_displaced 条件拦截');
  unit.policies[1] = 'peril';
  unit.hpSnapshot = Math.floor(unit.maxHp * 0.2);
  const perilChosen = choose(battle, unit);
  assert.equal(perilChosen.skill?.id, mvpSkill.id);
  assert.equal(perilChosen.band, 0, 'unit.policies 覆盖时 band 也应跟随策略覆盖');

  const bad = structuredClone(setup);
  bad.teams[0][0].skills[0] = { ...mvpSkill, band: 7 };
  assert.throws(() => createBattle(111, bad), /档位/);
  assert.throws(() => assertBand(5));
});

test('policy contract: twin branches, battle sink mutual exclusion, chance=false, tiers and pure when reads', () => {
  const talent = instantSkill('twin_host', { cost: 0, cd: 1, effects: [{ type: 'damage', dmg: 5 }] });
  const neverSkill = instantSkill('never_slot0', { when: { type: 'chance' } });
  const setup = duelSetup(talent, instantSkill('twin_foe', { cost: 99, effects: [] }), {
    policiesA: [null, 'twin', null, null], extraA: [neverSkill],
  });
  setup.teams[0][0].skills = [neverSkill, talent];
  setup.teams[0].push({
    hero: { ...BASE_HEROES[0], range: 4, talent: neverSkill }, col: 5, row: 6, line: 0,
    skills: [neverSkill, talent], policies: [null, 'twin'],
  });
  const battle = createBattle(112, setup);
  battle.phase = 'night';
  battle.shadow = [6, 6];
  for (const unit of battle.units.filter((u) => u.team === 0)) unit.gauge = GAUGE;
  step(battle);
  const twinChoices = battle.log.filter((e) => e.type === 'ActionChosen' && e.team === 0 && (e.data?.branchId === 'seal' || e.data?.branchId === 'settle'));
  assert.ok(twinChoices.length >= 1, 'twin 条件满足时应命中分支');
  assert.equal(twinChoices.length, 1, '同 tick battle 级 shadow sink 只能被一个先手单位占用');
  assert.equal(twinChoices[0].data.band, 3);
  assert.deepEqual(policyBranches(talent, 'twin').map((b) => [b.id, b.sink, b.sinkScope]), [
    ['seal', 'shadow', 'battle'], ['settle', 'shadow', 'battle'],
  ]);

  assert.equal(PREDICATE_REGISTRY.chance !== undefined, true);
  assert.equal(evalWhen(battle, battle.units[0], { type: 'chance' }), false);
  assert.equal(evalWhen(battle, battle.units[0], { type: 'phase_is', phase: 'night' }), true);
  assert.equal(evalWhen(battle, battle.units[0], { type: 'phase_is', phase: 'day' }), false);
  const described = describeBranch({ when: { type: 'always' }, band: 3 }, talent);
  assert.match(described, /兑现档/);
  assert.doesNotMatch(described, /damage|when|band/i);

  const enemy = battle.units.find((u) => u.team === 1);
  const unit = battle.units[0];
  enemy.targetId = unit.id;
  enemy.intent = { action: 'skill', skillId: talent.id, band: 0, reason: '', targetId: unit.id, moveDest: null, castTime: 1 };
  assert.equal(evalWhen(battle, unit, { type: 'enemy_charging' }), true);
  assert.equal(evalWhen(battle, unit, { type: 'target_selectable' }), true);
  assert.equal(targetLost(battle, unit, enemy), false);

  for (const [tier, expected] of [['common', true], ['normal', false], ['rare', false]]) {
    enemy.gauge = 35;
    assert.equal(evalWhen(battle, unit, { type: 'meter_compare', tier }), expected, `meter ${tier}`);
  }
  for (const [tier, expected] of [['common', true], ['normal', true], ['rare', false]]) {
    enemy.hpSnapshot = Math.floor(enemy.maxHp * 0.4);
    assert.equal(evalWhen(battle, unit, { type: 'hp_percent', tier }), expected, `hp ${tier}`);
  }

  const before = {
    sameTickReads: battle.sameTickReads, statusReads: battle.statusReads, statusWaste: battle.statusWaste,
    statuses: unit.statuses.map((s) => s.used), zones: battle.zones.map((z) => z.used),
  };
  unit.statuses.push({ id: 'st_prey', category: 'prey', stacks: 1, remain: 5, age: 0, used: false, mountedTick: 0 });
  const usedBefore = unit.statuses.map((s) => s.used);
  evalWhen(battle, unit, { type: 'has_category', category: 'prey' });
  assert.deepEqual(unit.statuses.map((s) => s.used), usedBefore, 'evalWhen 不得改写 status.used');
  assert.equal(battle.statusReads, before.statusReads);
});
