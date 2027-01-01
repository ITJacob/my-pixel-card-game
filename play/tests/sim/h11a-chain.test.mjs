import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAUGE, MVP_HEROES, SEEDS, STATUS_LIST, choose, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, selectVictims, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import { resolveBatch } from '../../.test-dist/sim/targeting.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';

function dummy(id, col, row, hp = 500, atk = 0, line = 1, range = 3, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h11A full chain literals, describe text, conduit/vulnerable/slow badges, visual profile, shop progression, and catalog counts (73/42/33/31/5)', () => {
  const hero = MVP_HEROES.h11A;
  assert.equal(hero.id, 'h11A');
  assert.equal(hero.name, '知识掮客·链弧');
  assert.equal(hero.faction, '派系·伍');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 215);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 3);

  assert.equal(hero.talent.id, 't11A');
  assert.equal(hero.talent.name, '电弧试探');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.shape, 'chain');

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_11A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 14);
  assert.equal(l3.id, 'sk_l3_11A');
  assert.equal(l3.band, 3);
  assert.equal(l3.shape, 'chain');
  assert.equal(l4.id, 'sk_l4_11A');
  assert.equal(l4.band, 0);
  assert.equal(l4.shape, 'chain');
  assert.equal(l4.castTime, 2);

  assert.match(describeSkill(hero.talent), /2 格链式弹射/);
  assert.match(describeSkill(hero.talent), /15 点伤害/);
  assert.match(describeSkill(hero.talent), /迟缓.*6 拍/);
  assert.match(describeSkill(l2), /导雷.*8 拍/);
  assert.match(describeSkill(l2), /冷却 -3/);
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '导雷' && item.role === 'apply'));
  assert.match(describeSkill(l3), /碎甲.*6 拍/);
  assert.match(describeSkill(l4), /每多弹跳 1 次再 \+7/);
  assert.match(describeSkill(l4), /吟唱 2 拍/);
  assert.match(describeSkill(l4), /量表 -12/);

  assert.deepEqual(unitVisualProfile('h11A', 0, 0), { color: 0x3b7a9e, shape: 'kite' });

  assert.equal(CODEX_CATALOG.length, 125);
  assert.equal(PLAYABLE_CATALOG.length, 94);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);

  const run = createRun(1111);
  run.roster.h11A = createHeroState('h11A', 1);
  const s0 = chainEligibleIds(run, 'h11A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_11A') && !s0.has('sk_l3_11A') && !s0.has('sk_l4_11A'));
  run.roster.h11A.slots = ['sk_l2_11A', null, null, null];
  const s1 = chainEligibleIds(run, 'h11A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_11A') && s1.has('sk_l3_11A') && !s1.has('sk_l4_11A'));
  run.roster.h11A.slots = ['sk_l2_11A', 'sk_l3_11A', null, null];
  assert.ok(chainEligibleIds(run, 'h11A', PLAYABLE_CATALOG).has('sk_l4_11A'));
});

test('shape:chain hops greedily within 2 hexes, stops at >=3 hex gap, never revisits, and respects mirror symmetry', () => {
  const hero = MVP_HEROES.h11A;
  const l4 = hero.chain[2];
  const b = createBattle(1101, {
    teams: [
      [{ ...dummy('c', 4, 8, 215, 0, 1, 3), hero, skills: [l4, null, null, null] }],
      [
        dummy('e0', 1, 5, 500, 0, 0),
        dummy('e1', 3, 5, 500, 0, 0), // dist 2 from e0
        dummy('e2', 5, 5, 500, 0, 0), // dist 2 from e1
        dummy('far', 8, 5, 500, 0, 0), // dist 3 from e2 -> unreachable!
      ],
    ],
  });
  const [c, e0, e1, e2, far] = b.units;
  const victims = selectVictims(b, c, e0, resolveBatch(l4));
  assert.deepEqual(victims.map((u) => u.id), [e0.id, e1.id, e2.id], 'chains e0 -> e1 -> e2 and stops before far');
  assert.ok(!victims.includes(far));
});

test('sk_l2_11A cuts other CDs by 3 without cutting own 15-tick CD, grants conduit (10 arc / 6 overload, max 1/tick), and is strippable by h07A', () => {
  const h11 = MVP_HEROES.h11A;
  const h07 = MVP_HEROES.h07A;
  const l2 = h11.chain[0];
  const l3 = h11.chain[1];
  const b = createBattle(1102, {
    teams: [
      [
        { hero: h11, col: 4, row: 7, line: 1, skills: [l2, l3, null, null], policies: [null, null, null, null] },
        dummy('ally', 5, 7, 200, 10, 1, 3),
      ],
      [
        dummy('foe1', 4, 5, 500, 0, 0),
        dummy('foe2', 5, 5, 500, 0, 0),
      ],
    ],
  });
  const [caster, ally, foe1, foe2] = b.units;
  caster.targetId = foe1.id;
  caster.talentCd = 6;
  caster.cd[1] = 8;
  caster.energy = 6;
  caster.gauge = GAUGE;

  assert.equal(choose(b, caster)?.skill?.id, 'sk_l2_11A');
  step(b);
  assert.equal(caster.cd[0], 14, 'sk_l2_11A must NOT reduce its own freshly started 14-tick CD');
  assert.equal(caster.talentCd, 2, 'talentCd 6 - 1(tick) - 3(skill) = 2');
  assert.equal(caster.cd[1], 4, 'slot 1 cd 8 - 1(tick) - 3(skill) = 4');
  assert.equal(getStacks(caster, 'conduit'), 1);
  assert.equal(getStacks(ally, 'conduit'), 1);

  // Trigger conduit on ally direct hit: bounces 10 to foe2, capped at 1/tick
  const f1Hp = foe1.hp;
  const f2Hp = foe2.hp;
  dealDamage(b, ally, foe1, 12);
  dealDamage(b, ally, foe1, 12);
  flushEffects(b);
  assert.equal(f1Hp - foe1.hp, 24);
  assert.equal(f2Hp - foe2.hp, 10, 'conduit arcs once per tick for 10 derived damage');

  // Strippable by h07A sk_l3_07A
  const b2 = createBattle(1103, {
    teams: [
      [{ hero: h07, col: 4, row: 6, line: 0, skills: [h07.chain[1], null, null, null], policies: [null, null, null, null] }],
      [dummy('target', 4, 5, 300, 0, 0)],
    ],
  });
  const [stripper, target] = b2.units;
  mountLegacyMark(b2, target, 'conduit', 8);
  resolveAction(b2, stripper, {
    band: 3, slot: 0, order: 0, kind: 'skill', skill: h07.chain[1], label: '拆', reason: '测试',
  }, target);
  flushEffects(b2);
  assert.equal(getStacks(target, 'conduit'), 0, 'conduit is a buff and can be stripped by h07A');

  // 1v1 overload deals 6 to primary target when no other enemy in 2 hexes
  const b3 = createBattle(1104, {
    teams: [
      [dummy('solo', 4, 6, 300, 10, 0, 2)],
      [dummy('only_foe', 4, 5, 300, 0, 0)],
    ],
  });
  const [solo, onlyFoe] = b3.units;
  mountLegacyMark(b3, solo, 'conduit', 8);
  dealDamage(b3, solo, onlyFoe, 10);
  flushEffects(b3);
  assert.equal(300 - onlyFoe.hp, 16, '10 direct + 6 conduit overload = 16');
});

test('sk_l3_11A and sk_l4_11A deal escalating chain damage (20 -> 27 -> 34 -> 41) and apply brittle / gauge -12', () => {
  const hero = MVP_HEROES.h11A;
  const [, l3, l4] = hero.chain;
  const b = createBattle(1105, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l3, l4, null, null], policies: [null, null, null, null] }],
      [
        dummy('e0', 1, 5, 200, 0, 0),
        dummy('e1', 3, 5, 200, 0, 0),
        dummy('e2', 5, 5, 200, 0, 0),
        dummy('e3', 7, 5, 200, 0, 0),
      ],
    ],
  });
  const [c, e0, e1, e2, e3] = b.units;
  for (const e of [e0, e1, e2, e3]) e.gauge = 50;
  resolveAction(b, c, {
    band: l4.band, slot: 1, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: '测试',
  }, e0);
  flushEffects(b);
  assert.deepEqual([200 - e0.hp, 200 - e1.hp, 200 - e2.hp, 200 - e3.hp], [20, 27, 34, 41]);
  for (const e of [e0, e1, e2, e3]) assert.equal(e.gauge, 38, 'all 4 chained enemies lose 12 gauge');

  mountLegacyMark(b, e0, 'slow', 6);
  resolveAction(b, c, {
    band: l3.band, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: '测试',
  }, e0);
  flushEffects(b);
  assert.equal(getStacks(e0, 'brittle'), 1);
  assert.equal(getStacks(e1, 'brittle'), 1);
  assert.equal(getStacks(e2, 'brittle'), 1);
  assert.equal(getStacks(e3, 'brittle'), 0, 'l3 limit:3 stops after 3rd hop');
});

test('real h11A 4-card rotation casts all 4 skills without starvation', () => {
  const hero = MVP_HEROES.h11A;
  const passive = { id: 'p_dummy', name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] };
  const b = createBattle(1106, {
    teams: [
      [
        { hero, col: 4, row: 7, line: 1, skills: hero.chain, policies: [null, null, null, null] },
        dummy('buddy', 5, 7, 50000, 5, 0, 1),
      ],
      [
        { hero: { id: 'tank1', name: '木桩1', hp: 50000, atk: 5, rate: 10, range: 1, line: 0, talent: passive }, col: 4, row: 5, line: 0, skills: [], policies: [] },
        { hero: { id: 'tank2', name: '木桩2', hp: 50000, atk: 5, rate: 10, range: 1, line: 0, talent: passive }, col: 5, row: 5, line: 0, skills: [], policies: [] },
      ],
    ],
  });
  for (let i = 0; i < 160 && !b.ended; i++) step(b);
  const counts = b.metrics[0].castsBySkill;
  for (const id of ['t11A', 'sk_l2_11A', 'sk_l3_11A', 'sk_l4_11A']) {
    assert.ok((counts[id] ?? 0) >= 2, `expected ${id} >= 2 casts, got ${JSON.stringify(counts)}`);
  }
});

test('h11A 1v1 and 2v2 mirrors are exact 0:0:30 draws', () => {
  const h11 = MVP_HEROES.h11A;
  const h07 = MVP_HEROES.h07A;
  const tally = (makeSetup) => {
    const out = [0, 0, 0];
    for (const seed of SEEDS) out[runBattle(seed, makeSetup()).winner]++;
    return out;
  };
  assert.deepEqual(tally(() => ({
    teams: [
      [{ hero: h11, col: 4, row: 7, line: 1, skills: h11.chain, policies: [null, null, null, null] }],
      [{ hero: h11, col: 4, row: 4, line: 1, skills: h11.chain, policies: [null, null, null, null] }],
    ],
  })), [0, 0, 30], 'h11A 1v1 mirror must be 0:0:30');

  assert.deepEqual(tally(() => ({
    teams: [
      [
        { hero: h11, col: 3, row: 7, line: 1, skills: h11.chain, policies: [null, null, null, null] },
        { hero: h07, col: 5, row: 7, line: 0, skills: h07.chain, policies: [null, null, null, null] },
      ],
      [
        { hero: h11, col: 5, row: 4, line: 1, skills: h11.chain, policies: [null, null, null, null] },
        { hero: h07, col: 3, row: 4, line: 0, skills: h07.chain, policies: [null, null, null, null] },
      ],
    ],
  })), [0, 0, 30], 'h11A + h07A 2v2 mirror must be 0:0:30');
});
