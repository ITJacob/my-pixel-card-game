import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, statusById } from '../../.test-dist/sim/content/index.js';
import { createBattle, step } from '../../.test-dist/sim/battle.js';
import { resolveAction, flushEffects } from '../../.test-dist/sim/effects.js';
import { getStacks, mountLegacyMark } from '../../.test-dist/sim/statuses.js';
import { describeSkill } from '../../.test-dist/sim/describe.js';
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

test('h04A single-chain literals and shop catalog entries match approved S01/S02/S03 values', () => {
  assert.equal(talent.band, 2);
  assert.equal(talent.when.type, 'target_not_displaced');

  assert.deepEqual(
    { chainLevel: l2.chainLevel, prerequisite: l2.prerequisite, band: l2.band, cd: l2.cd, cost: l2.cost, when: l2.when, effects: l2.effects },
    {
      chainLevel: 'L2', prerequisite: 't04A', band: 2, cd: 6, cost: 3,
      when: { type: 'target_displaced', window: 5 },
      effects: [{ type: 'damage', dmg: 16 }, { type: 'displace', n: 1, dir: 'swap' }],
    },
  );
  assert.deepEqual(
    { chainLevel: l3.chainLevel, prerequisite: l3.prerequisite, band: l3.band, cd: l3.cd, cost: l3.cost, when: l3.when, effects: l3.effects },
    {
      chainLevel: 'L3', prerequisite: 'sk_l2_04A', band: 3, cd: 8, cost: 3,
      when: { type: 'target_displaced', window: 5 },
      effects: [{ type: 'damage', dmg: 24 }, { type: 'mark', category: 'waybill', ticks: 6 }],
    },
  );
  assert.deepEqual(
    { chainLevel: l4.chainLevel, prerequisite: l4.prerequisite, band: l4.band, cd: l4.cd, cost: l4.cost, shape: l4.shape, radius: l4.radius, when: l4.when, effects: l4.effects },
    {
      chainLevel: 'L4', prerequisite: 'sk_l3_04A', band: 3, cd: 8, cost: 4, shape: 'ring', radius: 1,
      when: { type: 'has_category', category: 'waybill' },
      effects: [{ type: 'detonate_category', category: 'waybill', baseDmg: 12, perStackDmg: 24 }],
    },
  );
  assert.ok(!l4.effects.some((effect) => effect.type === 'displace'), 'L4 must not displace');

  assert.equal(l2.describe, describeSkill(l2));
  assert.equal(l3.describe, '兑现档 · 当目标近 5 拍被位移时：对目标敌人造成 24 点伤害，并施加「面单」标记 6 拍（可被引爆，最多 1 层）（耗 3 能量，冷却 8 拍）。');
  assert.equal(l4.describe, '兑现档 · 当目标带「面单」时：对环形范围内最近的至多 3 名敌人引爆面单标记（基础 12 + 每层 24 点伤害）（耗 4 能量，冷却 8 拍）。');

  const entry3 = PLAYABLE_CATALOG.find((entry) => entry.skill.id === 'sk_l3_04A');
  assert.ok(entry3, 'L3 must enter PLAYABLE_CATALOG');
  assert.equal(entry3.chainLevel, 'L3');
  assert.equal(entry3.chainRoot, 't04A');
  assert.equal(catalogPrice(entry3), 5);
  assert.equal(PLAYABLE_CATALOG.length, 47);
  assert.equal(CODEX_CATALOG.length, 55);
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
          if (event.skillId === 'sk_l4_04A') assert.equal(event.value, 36, 'L4 detonate is 36 undiscounted');
        }
      }
      seen = battle.log.length;
    }
    assert.deepEqual(bySkill, { t04A: 5, sk_l2_04A: 5, sk_l3_04A: 5, sk_l4_04A: 5 });
    const expected = Array.from({ length: 5 }, () => ['t04A', 'sk_l2_04A', 'sk_l3_04A', 'sk_l4_04A']).flat();
    assert.deepEqual(casts, expected);
    sequences.push(casts);
  }
  assert.deepEqual(sequences[0], sequences[1]);
  assert.deepEqual(sequences[1], sequences[2]);
});

test('waybill mark is pure signal with max 1 stack and no autonomous damage', () => {
  const passive = dummyTalent();
  const markOnly = {
    id: 'test_waybill_only', name: '测试贴面单', band: 1, cd: 40, cost: 0, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always' },
    effects: [{ type: 'mark', category: 'waybill', ticks: 6 }],
  };
  const battle = createBattle(7, {
    teams: [
      [{ hero, col: 4, row: 9, line: 0, talent: markOnly, skills: [] }],
      [{ hero: { ...hero, hp: 500, talent: passive }, col: 4, row: 2, line: 0, skills: [] }],
    ],
  });
  const enemy = battle.units[1];
  mountLegacyMark(battle, enemy, 'waybill', 6);
  mountLegacyMark(battle, enemy, 'waybill', 6);
  assert.equal(getStacks(enemy, 'waybill'), 1, 'waybill never exceeds 1 stack');
  const inst = enemy.statuses.find((status) => status.category === 'waybill');
  assert.ok(inst && !statusById(inst.id), 'waybill uses pure fallback mark without autonomous StatusDef');
  const hpStart = enemy.hp;
  for (let i = 0; i < 4; i++) step(battle);
  assert.equal(enemy.hp, hpStart, 'mark itself never deals damage');
});

test('L4 detonates only marked victims for undiscounted 36, consumes mark, and never starves talent without L3', () => {
  const setupHero = { ...hero };
  const battle = createBattle(42, {
    teams: [
      [
        { hero: setupHero, col: 2, row: 8, line: 0, talent, skills: [l4] },
        { hero: setupHero, col: 3, row: 8, line: 0, talent, skills: [] },
      ],
      [
        { hero: setupHero, col: 2, row: 3, line: 0 },
        { hero: setupHero, col: 3, row: 3, line: 0 },
        { hero: setupHero, col: 1, row: 3, line: 0 },
      ],
    ],
  });
  const p0 = battle.units[0];
  const [e0, e1, e2] = battle.units.filter((unit) => unit.team === 1);
  e0.col = 2; e0.row = 6; e1.col = 3; e1.row = 6; e2.col = 1; e2.row = 6;
  p0.col = 2; p0.row = 7;
  battle.occ = new Set(battle.units.map((unit) => unit.col + unit.row * 100));
  mountLegacyMark(battle, e0, 'waybill', 10);
  mountLegacyMark(battle, e1, 'waybill', 10);
  const [hp0, hp1, hp2] = [e0.hp, e1.hp, e2.hp];
  p0.targetId = e0.id;
  resolveAction(battle, p0, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: '测试' }, e0);
  flushEffects(battle);
  assert.equal(hp0 - e0.hp, 36);
  assert.equal(hp1 - e1.hp, 36);
  assert.equal(hp2 - e2.hp, 0, 'unmarked enemy in ring takes zero damage');
  assert.equal(getStacks(e0, 'waybill'), 0, 'detonate removes mark');
  assert.equal(getStacks(e1, 'waybill'), 0);

  const passive = dummyTalent();
  const solo = createBattle(13, {
    teams: [
      [{ hero: setupHero, col: 4, row: 9, line: 0, talent, skills: [l4] }],
      [{ hero: { ...setupHero, hp: 8000, talent: passive }, col: 4, row: 2, line: 0, skills: [] }],
    ],
  });
  while (!solo.ended && solo.tick < 100) step(solo);
  assert.equal(solo.metrics[0].castsBySkill.sk_l4_04A ?? 0, 0, 'L4 never fires without waybill source');
  assert.equal(solo.metrics[0].castsBySkill.t04A, 7, 'talent is not starved when L3 is absent');
});

test('multi-waybill spread scenario: an AoE mark source (family ally or spread skill) lets L4 detonate multiple targets at once', () => {
  const spreadSkill = {
    id: 'test_waybill_spread', name: '面单扩散源', band: 1, cd: 20, cost: 2, shape: 'ring', radius: 1,
    target: { side: 'enemy', pick: 'nearest', limit: 3 }, when: { type: 'always' },
    effects: [{ type: 'mark', category: 'waybill', ticks: 10 }],
  };
  const battle = createBattle(42, {
    teams: [
      [
        { hero, col: 2, row: 8, line: 0, talent, skills: [l4] },
        { hero, col: 3, row: 8, line: 0, talent: spreadSkill, skills: [] },
      ],
      [
        { hero, col: 2, row: 3, line: 0 },
        { hero, col: 3, row: 3, line: 0 },
        { hero, col: 1, row: 3, line: 0 },
      ],
    ],
  });
  const [ally] = battle.units.filter((unit) => unit.team === 0 && unit !== battle.units[0]);
  const caster = battle.units[0];
  const [e0, e1, e2] = battle.units.filter((unit) => unit.team === 1);
  e0.col = 2; e0.row = 6; e1.col = 3; e1.row = 6; e2.col = 1; e2.row = 6;
  caster.col = 2; caster.row = 7;
  ally.col = 3; ally.row = 7;
  battle.occ = new Set(battle.units.map((unit) => unit.col + unit.row * 100));

  ally.targetId = e0.id;
  resolveAction(battle, ally, { band: 1, slot: 0, order: 0, kind: 'skill', skill: spreadSkill, label: spreadSkill.name, reason: '测试' }, e0);
  flushEffects(battle);
  assert.equal(getStacks(e0, 'waybill'), 1);
  assert.equal(getStacks(e1, 'waybill'), 1);
  assert.equal(getStacks(e2, 'waybill'), 1, 'spread source marks multiple enemies in ring');

  const [hp0, hp1, hp2] = [e0.hp, e1.hp, e2.hp];
  caster.targetId = e0.id;
  resolveAction(battle, caster, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: '测试' }, e0);
  flushEffects(battle);
  assert.deepEqual([hp0 - e0.hp, hp1 - e1.hp, hp2 - e2.hp], [36, 36, 36], 'L4 detonates all three spread waybills for 36 each');
});

test('real shop chain visibility walks L2 -> L3 -> L4, refills lower tiers on retrain, and is exclusive to h04A', () => {
  let state = chooseOpeningHero(createRun(99), 'h04A').state;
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
  const fullWithGeneric = structuredClone(state);
  fullWithGeneric.roster.h04A.slots = [l2.id, l3.id, l4.id, 'sk_l1_siege'];
  assert.deepEqual([...chainEligibleIds(fullWithGeneric, 'h04A', PLAYABLE_CATALOG)].filter((id) => exclusiveIds.has(id)), []);
  assert.ok(![...chainEligibleIds(fullWithGeneric, 'h04A', PLAYABLE_CATALOG)].includes('sk_l1_siege'), 'equipped generic in 4th slot not offered again');
  assert.deepEqual(vis([l2.id, l4.id, null, null]), ['sk_l3_04A']);
  assert.deepEqual(vis([l4.id, null, null, null]), ['sk_l2_04A', 'sk_l3_04A']);
  for (const id of ['sk_l2_04A', 'sk_l3_04A', 'sk_l4_04A']) {
    assert.ok(!visibleCatalogForHero(state, 'h05B', PLAYABLE_CATALOG).some((entry) => entry.skill.id === id));
  }
});

test('same hero can never be bought twice in Run and hero offers never repeat owned heroes', () => {
  let state = chooseOpeningHero(createRun(99), 'h04A').state;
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
