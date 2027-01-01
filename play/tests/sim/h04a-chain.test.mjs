import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, statusById } from '../../.test-dist/sim/content/index.js';
import { createBattle, step } from '../../.test-dist/sim/battle.js';
import { resolveAction, flushEffects } from '../../.test-dist/sim/effects.js';
import { getStacks, mountLegacyMark } from '../../.test-dist/sim/statuses.js';
import { describeSkill } from '../../.test-dist/sim/describe.js';
import { cellKey } from '../../.test-dist/sim/geometry.js';
import { choose } from '../../.test-dist/sim/policy.js';
import {
  PLAYABLE_CATALOG, CODEX_CATALOG, chainEligibleIds, visibleCatalogForHero, catalogPrice,
  createRun, chooseOpeningHero, buyHero, rollShop, generateEnemy,
} from '../../.test-dist/run/index.js';

const hero = MVP_HEROES.h04A;
const talent = hero.talent;
const l2 = hero.chain.find((skill) => skill.id === 'sk_l2_04A');
const l3 = hero.chain.find((skill) => skill.id === 'sk_l3_04A');
const l4 = hero.chain.find((skill) => skill.id === 'sk_l4_04A');

function dummyTalent() {
  return { ...talent, id: 'h04a_chain_dummy', cost: 99, when: { type: 'hp_percent', pct: 0 } };
}

test('h04A single-chain literals include wallSlam on talent, waybill spread on L2, ring waybill on L3, and 4 distinct bands 1/2/3/0', () => {
  assert.equal(talent.band, 1);
  assert.equal(talent.cost, 2);
  assert.equal(talent.when.type, 'target_not_displaced');
  assert.deepEqual(talent.effects[1], {
    type: 'displace',
    n: 1,
    dir: 'push',
    wallSlam: { dmg: 14, stunTicks: 4, markCategory: 'waybill', markTicks: 6 },
  });

  assert.deepEqual(
    { chainLevel: l2.chainLevel, prerequisite: l2.prerequisite, band: l2.band, cd: l2.cd, cost: l2.cost, when: l2.when, effects: l2.effects },
    {
      chainLevel: 'L2', prerequisite: 't04A', band: 2, cd: 6, cost: 2,
      when: { type: 'target_displaced', window: 5 },
      effects: [
        { type: 'damage', dmg: 20 },
        { type: 'displace', n: 1, dir: 'swap' },
        { type: 'spread_status', categories: ['waybill'], radius: 1, limit: 2, ticks: 6 },
      ],
    },
  );
  assert.deepEqual(
    { chainLevel: l3.chainLevel, prerequisite: l3.prerequisite, band: l3.band, cd: l3.cd, cost: l3.cost, shape: l3.shape, radius: l3.radius, target: l3.target, when: l3.when, effects: l3.effects },
    {
      chainLevel: 'L3', prerequisite: 'sk_l2_04A', band: 3, cd: 8, cost: 3, shape: 'ring', radius: 1,
      target: { side: 'enemy', pick: 'nearest', limit: 3 },
      when: { type: 'target_displaced', window: 5 },
      effects: [{ type: 'damage', dmg: 60 }, { type: 'mark', category: 'waybill', ticks: 6 }],
    },
  );
  assert.deepEqual(
    { chainLevel: l4.chainLevel, prerequisite: l4.prerequisite, band: l4.band, cd: l4.cd, cost: l4.cost, shape: l4.shape, radius: l4.radius, when: l4.when, effects: l4.effects },
    {
      chainLevel: 'L4', prerequisite: 'sk_l3_04A', band: 0, cd: 10, cost: 4, shape: 'ring', radius: 1,
      when: { type: 'has_category', category: 'waybill' },
      effects: [{ type: 'detonate_category', category: 'waybill', baseDmg: 12, perStackDmg: 26 }],
    },
  );
  assert.ok(!l4.effects.some((effect) => effect.type === 'displace'), 'L4 must not displace');

  assert.equal(talent.describe, describeSkill(talent));
  assert.match(talent.describe, /壁咚/);
  assert.equal(l2.describe, describeSkill(l2));
  assert.equal(l3.describe, describeSkill(l3));
  assert.match(l3.describe, /20 点伤害/);
  assert.match(l3.describe, /至多 3 名/);
  assert.equal(l4.describe, '反制档 · 当目标带「面单」时：对环形范围内最近的至多 3 名敌人引爆面单标记（基础 12 + 每层 26 点伤害）（耗 4 能量，冷却 10 拍）。');

  const entry3 = PLAYABLE_CATALOG.find((entry) => entry.skill.id === 'sk_l3_04A');
  assert.ok(entry3 && entry3.chainLevel === 'L3' && entry3.chainRoot === 't04A');
  assert.equal(catalogPrice(entry3), 5);
  assert.equal(PLAYABLE_CATALOG.length, 94);
  assert.equal(CODEX_CATALOG.length, 125);
});

test('talent push wallSlam triggers on wall or blocking enemy, sets displacedTick, stuns target and splashes waybill onto blocker', () => {
  const dummyHero = { ...hero, hp: 500, atk: 0, talent: dummyTalent() };

  // Case 1: Blocked by board top-right corner (8, 0) pushed from (8, 1) (zero farther neighbors)
  const wallBattle = createBattle(7, {
    teams: [
      [{ hero, col: 8, row: 7, line: 0, talent, skills: [] }],
      [{ hero: dummyHero, col: 8, row: 0, line: 0, skills: [] }],
    ],
  });
  const [pWall, eWall] = wallBattle.units;
  pWall.col = 8; pWall.row = 1;
  wallBattle.occ = new Set(wallBattle.units.map((u) => cellKey(u.col, u.row)));
  wallBattle.tick = 10;
  pWall.targetId = eWall.id;
  resolveAction(wallBattle, pWall, { band: 2, slot: -2, order: 0, kind: 'skill', skill: talent, label: talent.name, reason: '测试' }, eWall);
  flushEffects(wallBattle);
  assert.equal(eWall.hp, 500 - 20 - 14, 'wall slam deals base 20 + slam 14');
  assert.equal(eWall.displacedTick, 10, 'blocked push still sets displacedTick so chain never stalls');
  assert.equal(getStacks(eWall, 'stun'), 1, 'wall slam applies stun');
  assert.equal(getStacks(eWall, 'waybill'), 1, 'wall slam applies waybill');
  assert.equal(choose(wallBattle, eWall), null, 'stunned unit cannot act');

  // Case 2: Blocked by enemy units packed behind target (6-enemy swarm simulation)
  const swarmBattle = createBattle(8, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, talent, skills: [] }],
      [
        { hero: dummyHero, col: 4, row: 4, line: 0, skills: [] },
        { hero: dummyHero, col: 4, row: 3, line: 0, skills: [] },
        { hero: dummyHero, col: 3, row: 3, line: 0, skills: [] },
        { hero: dummyHero, col: 5, row: 3, line: 0, skills: [] },
        { hero: dummyHero, col: 3, row: 4, line: 0, skills: [] },
        { hero: dummyHero, col: 5, row: 4, line: 0, skills: [] },
      ],
    ],
  });
  const caster = swarmBattle.units[0];
  const front = swarmBattle.units[1];
  caster.col = 4; caster.row = 5;
  swarmBattle.occ = new Set(swarmBattle.units.map((u) => cellKey(u.col, u.row)));
  swarmBattle.tick = 10;
  caster.targetId = front.id;
  resolveAction(swarmBattle, caster, { band: 2, slot: -2, order: 0, kind: 'skill', skill: talent, label: talent.name, reason: '测试' }, front);
  flushEffects(swarmBattle);
  assert.equal(front.displacedTick, 10, 'unit-blocked push still marks displacedTick');
  assert.equal(front.hp, 500 - 20 - 14);
  const slamEvent = swarmBattle.log.find((ev) => ev.type === 'WallSlam' && ev.data?.blockedBy === 'unit');
  assert.ok(slamEvent, 'unit-blocked push emits WallSlam with blockedBy=unit');
  const blocker = swarmBattle.units.find((u) => u.id === slamEvent.data?.blockerId);
  assert.ok(blocker && blocker.id !== front.id);
  assert.equal(blocker.hp, 500 - 14, 'enemy blocking behind takes wall slam splash damage');
  assert.equal(getStacks(front, 'waybill'), 1);
  assert.equal(getStacks(blocker, 'waybill'), 1, 'blocker also receives waybill mark');
  assert.equal(getStacks(front, 'stun'), 1);
});

test('full h04A four-card rotation runs talent -> L2 -> L3 -> L4 with zero basic attacks regardless of slots 1..3 order', () => {
  const permutations = [
    [l2, l3, l4],
    [l3, l4, l2],
    [l4, l3, l2],
  ];
  const sequences = [];
  for (const perm of permutations) {
    const battle = createBattle(13, {
      teams: [
        [{ hero, col: 4, row: 9, line: 0, talent, skills: [...perm] }],
        [{ hero: { ...hero, hp: 8000, talent: dummyTalent() }, col: 4, row: 2, line: 0, skills: [] }],
      ],
    });
    const casts = [];
    const bySkill = {};
    let seen = 0;
    while (!battle.ended && battle.tick < 100) {
      step(battle);
      for (const event of battle.log.slice(seen)) {
        if (event.type === 'ActionResolved' && event.team === 0) {
          const key = event.skillId ?? 'basic';
          bySkill[key] = (bySkill[key] ?? 0) + 1;
          casts.push(event.skillId);
          if (event.skillId === 'sk_l4_04A') assert.equal(event.value, 38, 'L4 detonate is 38 undiscounted');
        }
      }
      seen = battle.log.length;
    }
    assert.ok((bySkill.t04A ?? 0) >= 3 && (bySkill.sk_l2_04A ?? 0) >= 3 && (bySkill.sk_l3_04A ?? 0) >= 3 && (bySkill.sk_l4_04A ?? 0) >= 3, JSON.stringify(bySkill));
    sequences.push(casts);
  }
  assert.deepEqual(sequences[0], sequences[1]);
  assert.deepEqual(sequences[1], sequences[2]);
});

test('L3 ring waybill marks multiple adjacent enemies so L4 detonates all of them at once', () => {
  const passive = dummyTalent();
  const battle = createBattle(42, {
    teams: [
      [{ hero, col: 2, row: 7, line: 0, talent, skills: [l3, l4] }],
      [
        { hero: { ...hero, hp: 500, atk: 0, talent: passive }, col: 2, row: 5, line: 0, skills: [] },
        { hero: { ...hero, hp: 500, atk: 0, talent: passive }, col: 3, row: 5, line: 0, skills: [] },
        { hero: { ...hero, hp: 500, atk: 0, talent: passive }, col: 1, row: 5, line: 0, skills: [] },
      ],
    ],
  });
  const caster = battle.units[0];
  const [e0, e1, e2] = battle.units.filter((u) => u.team === 1);
  e0.col = 2; e0.row = 6; e1.col = 3; e1.row = 6; e2.col = 1; e2.row = 6;
  battle.occ = new Set(battle.units.map((u) => cellKey(u.col, u.row)));
  caster.targetId = e0.id;

  resolveAction(battle, caster, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: '测试' }, e0);
  flushEffects(battle);
  assert.equal(getStacks(e0, 'waybill'), 1);
  assert.equal(getStacks(e1, 'waybill'), 1);
  assert.equal(getStacks(e2, 'waybill'), 1, 'L3 ring marks up to 3 clustered enemies');
  assert.deepEqual([e0.hp, e1.hp, e2.hp], [480, 480, 480], 'L3 deals 60/3 = 20 per target');

  resolveAction(battle, caster, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: '测试' }, e0);
  flushEffects(battle);
  assert.deepEqual([480 - e0.hp, 480 - e1.hp, 480 - e2.hp], [38, 38, 38], 'L4 detonates all three marked enemies for 38 each');
  assert.equal(getStacks(e0, 'waybill'), 0);
  assert.equal(getStacks(e1, 'waybill'), 0);
  assert.equal(getStacks(e2, 'waybill'), 0);
});

test('waybill mark is pure signal with max 1 stack and no autonomous damage', () => {
  const passive = dummyTalent();
  const battle = createBattle(7, {
    teams: [
      [{ hero, col: 4, row: 9, line: 0, talent: passive, skills: [] }],
      [{ hero: { ...hero, hp: 500, talent: passive }, col: 4, row: 2, line: 0, skills: [] }],
    ],
  });
  const enemy = battle.units[1];
  mountLegacyMark(battle, enemy, 'waybill', 6);
  mountLegacyMark(battle, enemy, 'waybill', 6);
  assert.equal(getStacks(enemy, 'waybill'), 1);
  const inst = enemy.statuses.find((status) => status.category === 'waybill');
  assert.ok(inst && !statusById(inst.id));
  const hpStart = enemy.hp;
  for (let i = 0; i < 4; i++) step(battle);
  assert.equal(enemy.hp, hpStart);
});

function runWithOpening(heroId, startSeed = 99) {
  let seed = startSeed;
  while (!createRun(seed).opening.includes(heroId)) seed++;
  return chooseOpeningHero(createRun(seed), heroId).state;
}

test('real shop chain visibility walks L2 -> L3 -> L4, refills lower tiers on retrain, and is exclusive to h04A', () => {
  let state = runWithOpening('h04A', 99);
  state.roster.h05B = { ...structuredClone(state.roster.h04A), heroId: 'h05B', slots: [null, null, null, null] };
  const exclusiveIds = new Set(['sk_l2_04A', 'sk_l3_04A', 'sk_l4_04A']);
  const vis = (slots) => {
    const copy = structuredClone(state);
    copy.roster.h04A.slots = slots;
    return [...chainEligibleIds(copy, 'h04A', PLAYABLE_CATALOG)].filter((id) => exclusiveIds.has(id)).sort();
  };
  assert.deepEqual(vis([null, null, null, null]), ['sk_l2_04A']);
  assert.deepEqual(vis([l2.id, null, null, null]), ['sk_l3_04A']);
  assert.deepEqual(vis([l2.id, l3.id, null, null]), ['sk_l4_04A']);
  assert.deepEqual(vis([l2.id, l3.id, l4.id, null]), []);
  assert.deepEqual(vis([l2.id, l4.id, null, null]), ['sk_l3_04A']);
  assert.deepEqual(vis([l4.id, null, null, null]), ['sk_l2_04A', 'sk_l3_04A']);
  for (const id of ['sk_l2_04A', 'sk_l3_04A', 'sk_l4_04A']) {
    assert.ok(!visibleCatalogForHero(state, 'h05B', PLAYABLE_CATALOG).some((entry) => entry.skill.id === id));
  }
});

test('same hero can never be bought twice in Run and hero offers never repeat owned heroes', () => {
  let state = runWithOpening('h04A', 99);
  state.mode = 'preparation';
  state.gold = 1000;
  const forged = { ...state, shop: [...state.shop, { id: 'dup-h04A', kind: 'hero', heroId: 'h04A', price: 30 }] };
  const result = buyHero(forged, 'dup-h04A');
  assert.equal(result.ok, false);
  assert.equal(result.reason, '英雄不可购买');

  for (let refresh = 0; refresh < 20; refresh++) {
    state = rollShop(state, PLAYABLE_CATALOG, false);
    assert.ok(state.shop.every((offer) => offer.kind !== 'hero' || !state.roster[offer.heroId]));
  }

  for (let round = 1; round <= 50; round++) {
    const enemy = generateEnemy(777, round);
    const elites = enemy.units.filter((unit) => unit.tier === 'elite').map((unit) => unit.heroId);
    assert.equal(new Set(elites).size, elites.length);
  }
});
