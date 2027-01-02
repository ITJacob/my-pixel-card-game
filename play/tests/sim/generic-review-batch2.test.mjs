import test from 'node:test';
import assert from 'node:assert/strict';
import { GAUGE, MVP_HEROES, SKILL_BY_ID, STATUS_LIST, choose, createBattle, describeSkill, step } from '../../.test-dist/sim/index.js';
import { resolveAction, flushEffects } from '../../.test-dist/sim/effects.js';
import { getStacks } from '../../.test-dist/sim/statuses.js';
import { catalogPrice, chainLevelKey } from '../../.test-dist/run/shop.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, UNRATED_CHAIN_WEIGHTS,
  chainEligibleIds, chooseOpeningHero, createRun,
} from '../../.test-dist/run/index.js';

const charge = SKILL_BY_ID.get('sk_l1_charge');
const execute = SKILL_BY_ID.get('sk_l1_execute');
const line = SKILL_BY_ID.get('sk_l1_line');
const baseHero = MVP_HEROES.h15A;

function dummy(id, col, row, hp = 500, atk = 0, lineIdx = 0, skills = [null, null, null, null], talentOverride = null) {
  const passiveTalent = talentOverride ?? { ...baseHero.talent, id: `${id}_t`, cost: 99, when: { type: 'chance' } };
  return {
    hero: { ...baseHero, id, hp, atk, rate: 0, range: 1, line: lineIdx, talent: passiveTalent, chain: [] },
    col, row, line: lineIdx, talent: passiveTalent, skills, policies: [null, null, null, null],
  };
}

test('L07/L08/L09 literals, describeSkill, standalone L2/L1 shop pricing and catalog counts (67/36/31/26)', () => {
  assert.equal(CODEX_CATALOG.length, 158);
  assert.equal(PLAYABLE_CATALOG.length, 127);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(STATUS_LIST.length, 12);

  assert.equal(charge.chainLevel, 'L2');
  assert.equal(charge.prerequisite, null);
  assert.equal(charge.band, 0);
  assert.equal(charge.dmg, 18);
  assert.equal(charge.cd, 14);
  assert.equal(charge.cost, 2);
  assert.equal(charge.defaultPolicy, undefined);
  assert.equal(charge.describe, describeSkill(charge));
  assert.match(charge.describe, /^反制档 · /);
  assert.match(charge.describe, /打断吟唱/);
  assert.match(charge.describe, /眩晕.*4 拍/);
  assert.match(charge.describe, /量表 -20/);

  assert.equal(execute.chainLevel, 'L1');
  assert.equal(execute.prerequisite, null);
  assert.equal(execute.band, 3);
  assert.equal(execute.dmg, 22);
  assert.equal(execute.cd, 9);
  assert.equal(execute.cost, 2);
  assert.equal(execute.defaultPolicy, undefined);
  assert.equal(execute.describe, describeSkill(execute));
  assert.match(execute.describe, /22 点伤害/);
  assert.match(execute.describe, /重伤.*6 拍/);

  assert.equal(line.chainLevel, 'L1');
  assert.equal(line.prerequisite, null);
  assert.equal(line.band, 3);
  assert.equal(line.dmg, 42);
  assert.equal(line.cd, 10);
  assert.equal(line.cost, 2);
  assert.equal(line.shape, 'line');
  assert.equal(line.length, 7);
  assert.equal(line.target.limit, 7);
  assert.equal(line.defaultPolicy, undefined);
  assert.equal(line.describe, describeSkill(line));
  assert.match(line.describe, /7 格直线上所有敌人/);
  assert.match(line.describe, /14 点伤害/);
  assert.match(line.describe, /壁咚：追加 10 点撞伤/);

  const chargeEntry = PLAYABLE_CATALOG.find((e) => e.skill.id === 'sk_l1_charge');
  const executeEntry = PLAYABLE_CATALOG.find((e) => e.skill.id === 'sk_l1_execute');
  const lineEntry = PLAYABLE_CATALOG.find((e) => e.skill.id === 'sk_l1_line');
  assert.equal(chainLevelKey(chargeEntry), 'L2');
  assert.equal(catalogPrice(chargeEntry), 3);
  assert.equal(UNRATED_CHAIN_WEIGHTS.L2, 60);
  assert.equal(catalogPrice(executeEntry), 2);
  assert.equal(catalogPrice(lineEntry), 2);
  assert.equal(UNRATED_CHAIN_WEIGHTS.L1, 100);

  const created = createRun(707);
  const state = chooseOpeningHero(created, created.opening[0]).state;
  const heroId = state.team[0];
  state.roster[heroId].slots = [null, null, null, null];
  const eligible = chainEligibleIds(state, heroId, PLAYABLE_CATALOG);
  assert.ok(eligible.has('sk_l1_charge'), 'standalone L2 sk_l1_charge must be visible with empty slots');
  assert.ok(eligible.has('sk_l1_execute'));
  assert.ok(eligible.has('sk_l1_line'));
});

test('L07 sk_l1_charge interrupts enemy cast via stun, deals 18 dmg, drains 20 gauge, and enters 16-tick cd; wallSlam stun also interrupts', () => {
  const casterTalent = { ...baseHero.talent, id: 'c_t', cost: 99, when: { type: 'chance' } };
  const foeCastSkill = {
    id: 'foe_big_cast', displayName: '蓄力重击', dmg: 80, cd: 12, cost: 0, castTime: 2,
    band: 1, shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'damage', dmg: 80 }],
  };
  const battle = createBattle(101, {
    teams: [
      [dummy('caster', 4, 6, 500, 0, 0, [charge, null, null, null], casterTalent)],
      [dummy('foe', 4, 5, 500, 0, 0, [foeCastSkill, null, null, null])],
    ],
  });
  const caster = battle.units[0];
  const foe = battle.units[1];
  caster.targetId = foe.id;
  foe.targetId = caster.id;
  caster.energy = 10;
  foe.energy = 10;
  foe.gauge = GAUGE;

  // Tick 1: enemy starts castTime:2 cast via real step
  step(battle);
  assert.equal(battle.casts.length, 1);

  const picked = choose(battle, caster);
  assert.equal(picked?.skill?.id, 'sk_l1_charge');
  assert.equal(picked?.band, 0);

  const foeGaugeBefore = foe.gauge;
  caster.gauge = GAUGE;
  step(battle);

  assert.equal(500 - foe.hp, 18, 'sk_l1_charge deals 18 dmg');
  assert.ok(getStacks(foe, 'stun') > 0, 'applies stun');
  assert.equal(battle.casts.length, 0, 'stun interrupts active cast');
  assert.equal(battle.castVoid, 1);
  assert.ok(battle.log.some((e) => e.type === 'CastVoided' && e.reason === '被眩晕打断'));
  assert.equal(foe.gauge, Math.max(0, foeGaugeBefore - 20), 'foe gauge shifted by -20');
  assert.equal(caster.cd[0], 14, 'sk_l1_charge enters 14-tick cooldown');

  // Verify wallSlam.stunTicks also interrupts an active cast
  const wallTalent = {
    id: 'syn_wall_slam_talent', name: '重撞测试', band: 1, cd: 7, cost: 2,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' },
    effects: [{ type: 'damage', dmg: 14 }, { type: 'displace', n: 1, dir: 'push', wallSlam: { dmg: 14, stunTicks: 4, markCategory: 'waybill', markTicks: 6 } }],
  };
  const wb = createBattle(102, {
    teams: [
      [{ ...dummy('pusher', 8, 6, 500, 0, 0, [null, null, null, null], wallTalent), hero: { ...MVP_HEROES.h12A, rate: 0 } }],
      [dummy('wall_foe', 8, 0, 500, 0, 0, [foeCastSkill, null, null, null])],
    ],
  });
  const pusher = wb.units[0];
  const wallFoe = wb.units[1];
  pusher.col = 8; pusher.row = 1;
  pusher.targetId = wallFoe.id;
  wallFoe.targetId = pusher.id;
  pusher.energy = 10;
  wallFoe.gauge = GAUGE;
  step(wb);
  assert.equal(wb.casts.length, 1);
  pusher.gauge = GAUGE;
  step(wb);
  assert.equal(wb.casts.length, 0, 'wallSlam stun interrupts active cast');
  assert.ok(wb.log.some((e) => e.type === 'CastVoided' && e.reason === '被眩晕打断'));
});

test('L08 sk_l1_execute stays idle above 50% HP and deals 22 dmg + 6-tick wound (halving heals) below 50%', () => {
  const battle = createBattle(201, {
    teams: [
      [dummy('caster', 4, 6, 500, 0, 0, [execute, null, null, null])],
      [dummy('foe', 4, 5, 200, 0, 0)],
    ],
  });
  const caster = battle.units[0];
  const foe = battle.units[1];
  caster.targetId = foe.id;
  caster.energy = 10;

  // Exactly 50% HP should not trigger hp_percent(50)
  foe.hp = foe.hpSnapshot = 100;
  assert.equal(choose(battle, caster)?.kind, 'basic');

  // Below 50% HP triggers sk_l1_execute
  foe.hp = foe.hpSnapshot = 99;
  const picked = choose(battle, caster);
  assert.equal(picked?.skill?.id, 'sk_l1_execute');
  caster.gauge = GAUGE;
  step(battle);
  assert.equal(foe.hp, 99 - 22);
  assert.ok(getStacks(foe, 'wound') > 0);

  // Subsequent heal 20 should be halved to 10
  const healSkill = {
    id: 'test_heal_20', displayName: '测试治疗', dmg: 0, cd: 5, cost: 0, castTime: 0,
    band: 0, shape: 'single', target: { side: 'self', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'heal', amount: 20 }],
  };
  foe.skills[0] = healSkill;
  foe.cd[0] = 0;
  foe.targetId = caster.id;
  foe.gauge = GAUGE;
  const hpBeforeHeal = foe.hp;
  step(battle);
  assert.equal(foe.hp - hpBeforeHeal, 10, 'wound halves heal from 20 to 10');
});

test('L09 sk_l1_line pierces collinear enemies for 14 dmg each, pushes 1 hex, sets displacedTick, and wallSlams blocked enemies', () => {
  // Multi-target line pierce along axis (4,6) -> (4,5) -> (3,4)
  const b1 = createBattle(301, {
    teams: [
      [dummy('caster', 4, 6, 500, 0, 0, [line, null, null, null])],
      [
        dummy('e1', 4, 5, 500, 0, 0),
        dummy('e2', 3, 4, 500, 0, 1),
      ],
    ],
  });
  const c1 = b1.units[0];
  const e1 = b1.units[1];
  const e2 = b1.units[2];
  c1.targetId = e1.id;
  e2.statuses.push({ id: 'legacy:snare', category: 'snare', remain: 5, stacks: 1 });
  c1.energy = 10;
  c1.gauge = GAUGE;
  step(b1);
  assert.equal(500 - e1.hp, 14, 'first enemy on line takes 14 dmg');
  assert.equal(500 - e2.hp, 14, 'second enemy on line takes 14 dmg');
  assert.equal(e1.displacedTick, 1, 'e1 displacedTick recorded');
  assert.equal(e2.displacedTick, 1, 'e2 displacedTick recorded');

  // Wall slam + blocker splash: caster at (8,2) pushes front at (8,1) into occupied (8,0)/(7,0)/(7,1)
  const b2 = createBattle(302, {
    teams: [
      [dummy('caster', 8, 6, 500, 0, 0, [line, null, null, null])],
      [
        dummy('front', 8, 1, 500, 0, 0),
        dummy('blocker', 8, 0, 500, 0, 1),
        dummy('side', 7, 0, 500, 0, 1),
        dummy('side2', 7, 1, 500, 0, 1),
      ],
    ],
  });
  const c2 = b2.units[0];
  const front = b2.units[1];
  const blocker = b2.units[2];
  const side = b2.units[3];
  const side2 = b2.units[4];
  c2.col = 8; c2.row = 2;
  c2.targetId = front.id;
  for (const u of [front, blocker, side, side2]) {
    u.statuses.push({ id: 'legacy:snare', category: 'snare', remain: 5, stacks: 1 });
  }
  c2.energy = 10;
  c2.gauge = GAUGE;
  step(b2);
  const slamCount = b2.log.filter((e) => e.type === 'WallSlam').length;
  assert.ok(slamCount >= 1, 'wall slam must trigger when pushed into blocked enemy/wall');
  assert.equal(front.displacedTick, 1, 'displacedTick still recorded on blocked push');
  assert.ok(500 - front.hp >= 24, `front should take 14 + 10 wallSlam dmg (took ${500 - front.hp})`);
  assert.ok([blocker, side, side2].some((u) => 500 - u.hp >= 10), 'a blocking enemy should take at least 10 splash dmg');
});

test('L09 sk_l1_line on range-4 caster hits enemies before target (dist 2), at target (dist 4), and behind target (dist 6, 7) for 14 dmg each', () => {
  // Exact axial ray q = -1: (4,9) -> (3,7)[d=2] -> (2,5)[d=4] -> (1,3)[d=6] -> (0,2)[d=7]
  const casterDummy = dummy('caster', 4, 9, 500, 0, 1, [line, null, null, null]);
  casterDummy.hero.range = 4;
  const b = createBattle(303, {
    teams: [
      [casterDummy],
      [
        dummy('before', 3, 5, 500, 0, 0),
        dummy('target', 2, 5, 500, 0, 0),
        dummy('behind1', 1, 3, 500, 0, 1),
        dummy('behind2', 0, 2, 500, 0, 1),
      ],
    ],
  });
  const [caster, before, target, behind1, behind2] = b.units;
  b.occ.delete(before.row * 9 + before.col);
  before.col = 3; before.row = 7;
  b.occ.add(before.row * 9 + before.col);
  caster.targetId = target.id;
  for (const foe of [before, target, behind1, behind2]) {
    foe.statuses.push({ id: 'legacy:snare', category: 'snare', remain: 5, stacks: 1 });
  }
  caster.energy = 10;
  caster.gauge = GAUGE;
  step(b);
  assert.equal(500 - before.hp, 14, 'enemy before target (dist 2) takes 14 dmg');
  assert.equal(500 - target.hp, 14, 'target enemy (dist 4) takes 14 dmg');
  assert.equal(500 - behind1.hp, 14, 'enemy behind target (dist 6) takes 14 dmg');
  assert.equal(500 - behind2.hp, 14, 'enemy behind target (dist 7) takes 14 dmg');
});
