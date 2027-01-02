import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, SUMMON_DEFS, createBattle, describeSkill,
  getStacks, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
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

test('h08A full chain literals, describe text, marionette summon, visual profile, shop progression, and catalog counts', () => {
  const hero = MVP_HEROES.h08A;
  assert.equal(hero.id, 'h08A');
  assert.equal(hero.name, '诡影戏班·秘偶');
  assert.equal(hero.faction, '派系·肆');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 225);
  assert.equal(hero.atk, 10);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);
  assert.ok(SUMMON_DEFS.sm_automaton);
  assert.equal(SUMMON_DEFS.sm_automaton.name, '提线秘偶');

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't08A');
  assert.equal(l2.id, 'sk_l2_08A');
  assert.equal(l3.id, 'sk_l3_08A');
  assert.equal(l4.id, 'sk_l4_08A');
  assert.equal(l4.castTime, 2);

  assert.match(describeSkill(hero.talent), /提线秘偶/);
  assert.match(describeSkill(l2), /迅捷/);
  assert.match(describeSkill(l2), /护盾/);
  assert.match(describeSkill(l3), /碎甲/);
  assert.match(describeSkill(l4), /引爆/);
  assert.match(describeSkill(l4), /重伤/);
  assert.match(describeSkill(l4), /吟唱 2 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /sm_automaton|onOwnSummons|perSelfSummonDmg|detonate_summon|self_summon_|量表 \+0|间隔|影辉|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '迅捷' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '碎甲' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '重伤' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h08A', 0, 0), { color: 0x465266, shape: 'chevron' });
  assert.deepEqual(unitVisualProfile('sm_automaton', 0, 0), { color: 0x9c8259, shape: 'diamond' });

  assert.equal(Object.keys(MVP_HEROES).length, 33);
  assert.equal(CODEX_CATALOG.length, 158);
  assert.equal(PLAYABLE_CATALOG.length, 127);
  assert.equal(STATUS_LIST.length, 12);

  const run = createRun(808);
  run.roster.h08A = createHeroState('h08A', 0);
  const s0 = chainEligibleIds(run, 'h08A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_08A') && !s0.has('sk_l3_08A') && !s0.has('sk_l4_08A'));
  run.roster.h08A.slots = ['sk_l2_08A', null, null, null];
  assert.ok(chainEligibleIds(run, 'h08A', PLAYABLE_CATALOG).has('sk_l3_08A'));
  run.roster.h08A.slots = ['sk_l2_08A', 'sk_l3_08A', null, null];
  assert.ok(chainEligibleIds(run, 'h08A', PLAYABLE_CATALOG).has('sk_l4_08A'));
});

test('h08A marionette cap=2, buffs summons only, scales L3 + brittle, and detonates oldest summon with wound', () => {
  const hero = MVP_HEROES.h08A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(809, {
    teams: [
      [
        { hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        dummy('ally', 3, 7, 500, 0, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 1000, 0, 0, 1, 0)],
    ],
  });
  const [h, ally, e] = b.units;
  h.energy = 8;
  b.pendingEffects.push({ unitId: h.id, targetId: h.id, effect: { type: 'summon', summonId: 'sm_automaton', maxActive: 2, duration: 26 } });
  b.pendingEffects.push({ unitId: h.id, targetId: h.id, effect: { type: 'summon', summonId: 'sm_automaton', maxActive: 2, duration: 26 } });
  b.pendingEffects.push({ unitId: h.id, targetId: h.id, effect: { type: 'summon', summonId: 'sm_automaton', maxActive: 2, duration: 26 } });
  flushEffects(b);
  const pets = b.units.filter((u) => u.isSummon && u.alive);
  assert.equal(pets.length, 2, 'maxActive must cap marionettes at 2');

  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(ally, 'haste'), 0, 'L2 buffs marionettes only');
  for (const pet of pets) {
    assert.equal(getStacks(pet, 'haste'), 1);
    assert.equal(pet.shields.reduce((s, sh) => s + sh.amount, 0), 22);
  }

  const hpBeforeL3 = e.hp;
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(hpBeforeL3 - e.hp, 32, '16 + 2 * 8 = 32');
  assert.equal(getStacks(e, 'brittle'), 1);

  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(b.units.filter((u) => u.isSummon && u.alive).length, 1, 'detonate removes oldest marionette');

  // Summoner death clears remaining marionette
  dealDamage(b, e, h, 999);
  step(b);
  assert.equal(b.units.filter((u) => u.isSummon && u.alive).length, 0);
});

test('h08A 300-tick rotation fires all 4 skills identically across 6 slot orders and 30-seed mirrors hold 0:0:30', () => {
  const hero = MVP_HEROES.h08A;
  const [l2, l3, l4] = hero.chain;
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  let baseline = null;
  for (const perm of perms) {
    const skills = [hero.chain[perm[0]], hero.chain[perm[1]], hero.chain[perm[2]], null];
    const b = createBattle(810, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills, policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 4000, 0, 0, 1, 0)],
      ],
    });
    for (let i = 0; i < 300; i++) step(b);
    const c = b.metrics[0].castsBySkill;
    const row = { t08A: c.t08A ?? 0, l2: c.sk_l2_08A ?? 0, l3: c.sk_l3_08A ?? 0, l4: c.sk_l4_08A ?? 0 };
    if (!baseline) {
      baseline = row;
      assert.ok(row.t08A > 0 && row.l2 > 0 && row.l3 > 0 && row.l4 > 0, JSON.stringify(row));
    } else {
      assert.deepEqual(row, baseline);
    }
  }
  console.log('H08A_ROTATION_300T', JSON.stringify(baseline));

  const res1 = { 0: 0, 1: 0, 2: 0 };
  const res2 = { 0: 0, 1: 0, 2: 0 };
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      teams: [
        [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      ],
    });
    res1[b1.winner]++;
    const b2 = runBattle(seed, {
      teams: [
        [
          { hero: MVP_HEROES.h15A, col: 3, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
          { hero, col: 5, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        ],
        [
          { hero: MVP_HEROES.h15A, col: 5, row: 5, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
          { hero, col: 3, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        ],
      ],
    });
    res2[b2.winner]++;
  }
  assert.deepEqual(res1, { 0: 0, 1: 0, 2: 30 });
  assert.deepEqual(res2, { 0: 0, 1: 0, 2: 30 });
});
