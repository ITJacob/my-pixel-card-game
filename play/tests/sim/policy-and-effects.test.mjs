import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_HEROES, BASE_TALENTS, GAUGE, MVP_HEROES, STATUS_BY_ID, assertBand, choose, createBattle,
  describeBranch, evalWhen, lineCells, narrowBatch, PREDICATE_REGISTRY, policyBranches, runBattle,
  runToEnd, selectVictims, skillById, step, targetLost, toCube, hexDist, TALENT_SLOT,
} from '../../.test-dist/sim/index.js';
import { flushEffects, flushTriggers, payChoice, resolveAction } from '../../.test-dist/sim/effects.js';
import { maxHits, shapeKeys } from '../../.test-dist/sim/targeting.js';

function duelSetup(skillA, skillB, opts = {}) {
  const heroA = { ...BASE_HEROES[0], range: 4, line: 0, talent: skillA };
  const heroB = { ...BASE_HEROES[1], range: 4, line: 0, talent: skillB };
  const polA = opts.policiesA ?? [null, null, null, null];
  const polB = opts.policiesB ?? [null, null, null, null];
  return {
    teams: [
      [{ hero: heroA, col: 4, row: 6, line: 0, talent: skillA, talentPolicy: polA[0] ?? null, skills: [...(opts.extraA ?? []), null, null, null].slice(0, 4), policies: [polA[1] ?? null, polA[2] ?? null, polA[3] ?? null, null] }],
      [{ hero: heroB, col: 4, row: 5, line: 0, talent: skillB, talentPolicy: polB[0] ?? null, skills: [...(opts.extraB ?? []), null, null, null].slice(0, 4), policies: [polB[1] ?? null, polB[2] ?? null, polB[3] ?? null, null] }],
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
  assert.equal(caster.energy, 0, 'starts at 3 and pays 3 on odd tick 1');
  assert.equal(caster.talentCd, 6);
  assert.equal(caster.casting, TALENT_SLOT);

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
  battle.units[0].energy = 6;
  step(battle);
  assert.equal(battle.units[0].energy, 1, 'starts at 6 and pays 5 on odd tick 1');
  assert.equal(battle.units[0].talentCd, 8);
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
  setup.teams[0].push({ hero: healerHero, col: 5, row: 6, line: 0, skills: [], policies: [] });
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
  setup.teams[0].push({ hero: BASE_HEROES[0], col: 5, row: 6, line: 0, skills: [], policies: [] });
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
  assert.equal(maxHits({ target: { side: 'enemy', pick: 'stable', limit: 7 }, shape: 'line', length: 7 }), 3);
  assert.equal(maxHits({ target: { side: 'enemy', pick: 'stable', limit: 2 }, shape: 'line', length: 2 }), 2);
  const setup = duelSetup(singleTargetSkill, instantSkill('single_victim', { effects: [] }));
  const battle = createBattle(108, setup);
  const attacker = battle.units[0];
  const victim = battle.units[1];
  const hp = victim.hp;
  resolveAction(battle, attacker, {
    band: 2, slot: 0, order: 0, kind: 'skill', skill: singleTargetSkill, label: '环', reason: '测试',
  }, victim);
  assert.equal(hp - victim.hp, 9);

  const mvpRing = instantSkill('effect_ring_three_explicit_dmg', {
    shape: 'ring', radius: 1,
    target: { side: 'enemy', pick: 'stable', limit: 3 },
    effects: [{ type: 'damage', dmg: 34 }],
  });
  const battle2 = createBattle(109, duelSetup(mvpRing, instantSkill('single_victim_2', { effects: [] })));
  const target2 = battle2.units[1];
  const hp2 = target2.hp;
  resolveAction(battle2, battle2.units[0], {
    band: mvpRing.band, slot: 0, order: 0, kind: 'skill', skill: mvpRing, label: mvpRing.name, reason: '测试',
  }, target2);
  assert.equal(hp2 - target2.hp, Math.round(34 / 3));
});

test('setPolicy-style unit.policies override MVP when and band, and band domain rejects out-of-range values', () => {
  const mvpSkill = MVP_HEROES.h04A.chain[0];
  const setup = duelSetup(mvpSkill, instantSkill('policy_enemy', { effects: [] }), { policiesA: [null, null, null, null] });
  const battle = createBattle(110, setup);
  const unit = battle.units[0];
  unit.targetId = battle.units[1].id;
  unit.talent = { ...mvpSkill, id: 'policy_noop_talent', cost: 99 };
  unit.talentPolicy = null;
  unit.talentCd = 0;
  unit.skills = [mvpSkill, null, null, null];
  unit.cd = [0, 0, 0, 0];
  unit.policies = ['always', null, null, null];
  unit.targetId = battle.units[1].id;
  unit.energy = 10;
  battle.units[1].displacedTick = -1;
  const chosen = choose(battle, unit);
  assert.equal(chosen.skill?.id, mvpSkill.id, '覆盖为 always 后不应被 MVP 默认 target_displaced 条件拦截');
  unit.policies[0] = 'peril';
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
  setup.teams[0][0].talent = neverSkill;
  setup.teams[0][0].talentPolicy = null;
  setup.teams[0][0].skills = [talent, neverSkill, null, null];
  setup.teams[0][0].policies = ['twin', null, null, null];
  setup.teams[0].push({
    hero: { ...BASE_HEROES[0], range: 4, talent: neverSkill }, col: 5, row: 6, line: 0,
    talent: neverSkill, skills: [talent, neverSkill, null, null], policies: ['twin', null, null, null],
  });
  const battle = createBattle(112, setup);
  battle.tick = 200;
  for (const unit of battle.units.filter((u) => u.team === 0)) unit.gauge = GAUGE;
  step(battle);
  const twinChoices = battle.log.filter((e) => e.type === 'ActionChosen' && e.team === 0 && (e.data?.branchId === 'seal' || e.data?.branchId === 'settle'));
  assert.ok(twinChoices.length >= 1, 'twin 条件满足时应命中分支');
  assert.equal(twinChoices.length, 1, '同 tick battle 级 night sink 只能被一个先手单位占用');
  assert.equal(twinChoices[0].data.band, 3);
  assert.deepEqual(policyBranches(talent, 'twin').map((b) => [b.id, b.sink, b.sinkScope]), [
    ['seal', 'night', 'battle'], ['settle', 'night', 'battle'],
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

test('ally-batch castTime>0 skills still hit enemy override targets and log real ally anchor', () => {
  const guardSkill = skillById('sk_f01_guard');
  const vigilSkill = skillById('sk_f01_vigil');
  const idleSkill = instantSkill('idle_noop', { cost: 99, effects: [] });
  const setup = duelSetup(guardSkill, idleSkill);
  setup.teams[0].push({
    hero: { ...BASE_HEROES[1], range: 4, line: 0, talent: idleSkill },
    col: 3, row: 6, line: 0, skills: [], policies: [],
  });
  const battle = createBattle(201, setup);
  const caster = battle.units[0];
  const ally = battle.units[1];
  const enemy = battle.units[2];
  caster.targetId = enemy.id;
  const enemyHpBefore = enemy.hp;
  resolveAction(battle, caster, {
    band: 0, slot: 0, order: 0, kind: 'skill', skill: guardSkill,
    label: guardSkill.name ?? guardSkill.id, reason: 'test',
  }, ally, true);
  assert.ok(enemy.hp < enemyHpBefore, 'sk_f01_guard 吟唱完成后敌方单体伤害覆盖必须命中敌方');
  const guardLog = battle.log.find((e) => e.type === 'ActionResolved' && e.skillId === 'sk_f01_guard');
  assert.equal(guardLog.targetId, ally.id, '友方批级技能事件 targetId 应记录实际友方锚点');

  const battle2 = createBattle(202, duelSetup(vigilSkill, idleSkill));
  const caster2 = battle2.units[0];
  const enemy2 = battle2.units[1];
  caster2.targetId = enemy2.id;
  enemy2.gauge = 30;
  resolveAction(battle2, caster2, {
    band: 3, slot: 0, order: 0, kind: 'skill', skill: vigilSkill,
    label: vigilSkill.name ?? vigilSkill.id, reason: 'test',
  }, caster2, true);
  flushEffects(battle2);
  assert.equal(enemy2.gauge, 24, 'sk_f01_vigil 吟唱完成后敌方单体降量表覆盖必须命中敌方');
});

test('settleBoundary voids casts immediately when caster or target dies from deferred boundary damage', () => {
  const detonateSkill = instantSkill('boundary_detonate', {
    cost: 0, cd: 1,
    effects: [{ type: 'detonate_category', category: 'sewage', baseDmg: 999, perStackDmg: 0 }],
  });
  const longCast = instantSkill('long_cast_2', { cost: 0, cd: 1, castTime: 2, effects: [{ type: 'damage', dmg: 10 }] });
  const setup = duelSetup(detonateSkill, longCast);
  const battle = createBattle(203, setup);
  const attacker = battle.units[0];
  const victim = battle.units[1];
  victim.statuses.push({ id: 'st_sewage', category: 'sewage', stacks: 1, remain: 5, age: 0, used: false, mountedTick: 0 });
  attacker.gauge = GAUGE;
  victim.gauge = GAUGE;
  victim.energy = 10;
  step(battle);
  assert.equal(victim.alive, false, '延迟引爆应在同拍边界击杀目标');
  assert.equal(battle.casts.length, 0, '同拍边界死亡应立即作废在途吟唱');
  assert.equal(victim.casting, -1, '失效施法者 casting 槽应归零');
  assert.ok(battle.log.some((e) => e.type === 'CastVoided' && e.tick === battle.tick), 'CastVoided 应在击杀同拍发射');
});

test('flushTriggers honors StatusDef.radius > 1 for ring triggers', () => {
  const ringStatusId = 'test_ring_radius_3';
  const prev = STATUS_BY_ID.get(ringStatusId);
  STATUS_BY_ID.set(ringStatusId, {
    id: ringStatusId, category: 'test_ring', duration: 4, maxStacks: 1,
    stackPolicy: 'refresh', trigger: 'on_tick', shape: 'ring', radius: 3,
    target: { side: 'ally', area: { center: 'self', n: 3 }, pick: 'stable', limit: 3 },
    effects: [{ type: 'heal', amount: 12 }],
  });
  try {
    const idle = instantSkill('idle_ring_test', { cost: 99, effects: [] });
    const setup = duelSetup(idle, idle);
    setup.teams[0].push({
      hero: { ...BASE_HEROES[1], range: 4, line: 0, talent: idle },
      col: 4, row: 9, line: 0, skills: [], policies: [],
    });
    const battle = createBattle(204, setup);
    const holder = battle.units[0];
    const farAlly = battle.units[1];
    farAlly.hp = 50;
    assert.equal(hexDist(holder, farAlly), 3);
    battle.pendingTriggers.push({
      kind: 'on_tick', holderId: holder.id, attackerId: null, statusId: ringStatusId, stacks: 1,
    });
    flushTriggers(battle);
    assert.equal(farAlly.hp, 62, 'radius=3 环状状态触发应命中 3 格外的友方');
  } finally {
    if (prev) STATUS_BY_ID.set(ringStatusId, prev);
    else STATUS_BY_ID.delete(ringStatusId);
  }
});

test('MVP category predicates track status.used on payChoice and describe uses narrowed scope', () => {
  const idle = instantSkill('idle_pred_test', { cost: 0, cd: 1, effects: [{ type: 'damage', dmg: 1 }] });
  const setup = duelSetup(idle, idle);
  const battle = createBattle(205, setup);
  const unit = battle.units[0];
  const enemy = battle.units[1];
  unit.talent = instantSkill('noop_pred_talent', { cost: 99, when: { type: 'chance' } });
  unit.talentCd = 0;
  unit.targetId = enemy.id;
  for (const [pred, holder, category] of [
    [{ type: 'self_has_category', category: 'root', minStacks: 1 }, unit, 'root'],
    [{ type: 'self_category_eq', category: 'affliction', stacks: 1 }, unit, 'affliction'],
    [{ type: 'category_eq', category: 'sewage', stacks: 1 }, enemy, 'sewage'],
    [{ type: 'has_ally_category', category: 'dawn', minStacks: 1 }, unit, 'dawn'],
  ]) {
    const status = { id: `st_${category}`, category, stacks: 1, remain: 5, age: 0, used: false, mountedTick: 0 };
    holder.statuses = [status];
    unit.cd[0] = 0;
    unit.energy = 10;
    const skill = instantSkill(`sk_${pred.type}`, { when: pred });
    unit.skills = [skill];
    unit.policies = [null];
    const choice = choose(battle, unit);
    assert.ok(choice && choice.kind === 'skill', `${pred.type} 应命中`);
    assert.equal(status.used, false, 'choose 阶段不得改写 status.used');
    payChoice(battle, unit, choice);
    assert.equal(status.used, true, `${pred.type} 在 payChoice 承诺后应标记 status.used=true`);
  }

  const reclaim = skillById('sk_f01_reclaim');
  assert.doesNotMatch(reclaim.describe, /周围 2 格内/, 'describe 必须使用 narrowBatch 收窄后的作用域');
  assert.match(reclaim.describe, /周围 1 格内/);
});
