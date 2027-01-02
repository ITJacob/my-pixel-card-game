import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import { choose } from '../../.test-dist/sim/policy.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';

function dummy(id, col, row, hp = 800, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h16A full chain literals, describe text, storm conduit/chain badges, visual profile, shop progression, and catalog counts', () => {
  const hero = MVP_HEROES.h16A;
  assert.equal(hero.id, 'h16A');
  assert.equal(hero.name, '雷暴枢纽·链弧');
  assert.equal(hero.faction, '派系·捌');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 260);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't16A');
  assert.equal(l2.id, 'sk_l2_16A');
  assert.equal(l3.id, 'sk_l3_16A');
  assert.equal(l4.id, 'sk_l4_16A');
  assert.equal(l4.castTime, 2);

  assert.match(describeSkill(hero.talent), /链式弹射/);
  assert.match(describeSkill(l2), /导雷/);
  assert.match(describeSkill(l2), /冷却 -3/);
  assert.match(describeSkill(l3), /链式弹射/);
  assert.match(describeSkill(l3), /碎甲/);
  assert.match(describeSkill(l4), /每多弹跳 1 次再 \+7/);
  assert.match(describeSkill(l4), /吟唱 2 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /间隔|影辉|1 环|六邻域|perHopBonus|skipSelfSlot/);
  }
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '导雷' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '碎甲' && item.role === 'apply'));
  assert.deepEqual(unitVisualProfile('h16A', 0, 0), { color: 8219470, shape: 'gear' });

  assert.equal(Object.keys(MVP_HEROES).length, 30);
  assert.equal(CODEX_CATALOG.length, 149);
  assert.equal(PLAYABLE_CATALOG.length, 118);
  assert.equal(STATUS_LIST.length, 12);

  const run = createRun(1616);
  run.roster.h16A = createHeroState('h16A', 0);
  const s0 = chainEligibleIds(run, 'h16A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_16A') && !s0.has('sk_l3_16A') && !s0.has('sk_l4_16A'));
  run.roster.h16A.slots = ['sk_l2_16A', null, null, null];
  assert.ok(chainEligibleIds(run, 'h16A', PLAYABLE_CATALOG).has('sk_l3_16A'));
  run.roster.h16A.slots = ['sk_l2_16A', 'sk_l3_16A', null, null];
  assert.ok(chainEligibleIds(run, 'h16A', PLAYABLE_CATALOG).has('sk_l4_16A'));
});

test('h16A chain hops, conduit + cd -3 without cutting own CD, escalating L4 chain, 300t rotation, and 30-seed mirrors', () => {
  const hero = MVP_HEROES.h16A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1617, {
    teams: [
      [
        { hero, col: 4, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        dummy('ally', 3, 6, 800, 10, 0, 1, 0),
      ],
      [
        dummy('e0', 4, 5, 1000, 0, 0, 1, 0),
        dummy('e1', 5, 5, 1000, 0, 0, 1, 0),
        dummy('e2', 5, 4, 1000, 0, 0, 1, 0),
      ],
    ],
  });
  const [caster, ally, e0, e1, e2] = b.units;
  caster.energy = 8;
  caster.gauge = 75;
  caster.talentCd = 5;
  caster.cd = [0, 8, 8];
  caster.targetId = e0.id;
  assert.equal(choose(b, caster)?.skill?.id, 'sk_l2_16A');
  step(b);
  assert.equal(caster.cd[0], 14, 'L2 must not cut its own freshly started CD');
  assert.equal(getStacks(ally, 'conduit'), 1);

  // L4 escalating chain 20 -> 27 -> 34 (approx 15/22/29 split from 60/4 + 7*hop)
  e0.gauge = 30; e1.gauge = 30; e2.gauge = 30;
  resolveAction(b, caster, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.ok(e0.hp < 1000 && e1.hp < 1000 && e2.hp < 1000);
  assert.equal(e0.gauge, 18);

  // 300-tick rotation
  const br = createBattle(1618, {
    teams: [
      [
        { hero, col: 4, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        dummy('ally', 3, 6, 4000, 0, 0, 1, 0),
      ],
      [
        dummy('e0', 4, 5, 4000, 0, 0, 1, 0),
        dummy('e1', 5, 5, 4000, 0, 0, 1, 0),
      ],
    ],
  });
  for (let i = 0; i < 300; i++) step(br);
  const c = br.metrics[0].castsBySkill;
  const row = { t16A: c.t16A ?? 0, l2: c.sk_l2_16A ?? 0, l3: c.sk_l3_16A ?? 0, l4: c.sk_l4_16A ?? 0 };
  console.log('H16A_ROTATION_300T', JSON.stringify(row));
  assert.ok(row.t16A > 0 && row.l2 > 0 && row.l3 > 0 && row.l4 > 0, JSON.stringify(row));

  const res1 = { 0: 0, 1: 0, 2: 0 };
  const res2 = { 0: 0, 1: 0, 2: 0 };
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      teams: [
        [{ hero, col: 4, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 5, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      ],
    });
    res1[b1.winner]++;
    const b2 = runBattle(seed, {
      teams: [
        [
          { hero, col: 3, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
          { hero: MVP_HEROES.h18A, col: 5, row: 8, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
        ],
        [
          { hero, col: 5, row: 5, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
          { hero: MVP_HEROES.h18A, col: 3, row: 3, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
        ],
      ],
    });
    res2[b2.winner]++;
  }
  assert.deepEqual(res1, { 0: 0, 1: 0, 2: 30 });
  assert.deepEqual(res2, { 0: 0, 1: 0, 2: 30 });
});
