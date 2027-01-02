import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, step,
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

test('h06A full chain literals, describe text, cast_tax/disarm/silence badges, visual profile, shop progression, and catalog counts', () => {
  const hero = MVP_HEROES.h06A;
  assert.equal(hero.id, 'h06A');
  assert.equal(hero.name, '秩序法庭·律令');
  assert.equal(hero.faction, '派系·叁');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 265);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't06A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 12);
  assert.equal(l2.id, 'sk_l2_06A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 14);
  assert.equal(l3.id, 'sk_l3_06A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l4.id, 'sk_l4_06A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);
  assert.equal(l4.castTime, 2);

  assert.match(describeSkill(hero.talent), /违约罚单/);
  assert.match(describeSkill(hero.talent), /能量 \+1/);
  assert.match(describeSkill(l2), /缴械/);
  assert.match(describeSkill(l2), /量表 -12/);
  assert.match(describeSkill(l3), /沉默/);
  assert.match(describeSkill(l3), /能量 -2/);
  assert.match(describeSkill(l4), /无视护盾/);
  assert.match(describeSkill(l4), /吟唱 2 拍/);
  assert.match(describeSkill(l4), /眩晕/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /st_cast_tax|pierceShield|量表 \+0|间隔|影辉|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '违约罚单' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '缴械' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '沉默' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '眩晕' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h06A', 0, 0), { color: 0x5a638c, shape: 'scales' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);

  const run = createRun(606);
  run.roster.h06A = createHeroState('h06A', 1);
  const s0 = chainEligibleIds(run, 'h06A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_06A') && !s0.has('sk_l3_06A') && !s0.has('sk_l4_06A'));
  run.roster.h06A.slots = ['sk_l2_06A', null, null, null];
  const s1 = chainEligibleIds(run, 'h06A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_06A') && s1.has('sk_l3_06A') && !s1.has('sk_l4_06A'));
  run.roster.h06A.slots = ['sk_l2_06A', 'sk_l3_06A', null, null];
  assert.ok(chainEligibleIds(run, 'h06A', PLAYABLE_CATALOG).has('sk_l4_06A'));
});

test('h06A mounts cast_tax, disarms, silences, and completes 2-tick piercing verdict with +14 bonus on cast_tax', () => {
  const hero = MVP_HEROES.h06A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(602, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('front', 4, 5, 1000, 10, 0, 1, 0)],
    ],
  });
  const [h, front] = b.units;
  h.energy = 6;
  front.energy = 5;
  front.gauge = 30;

  // Talent mounts st_cast_tax + deals 12 + grants +1 energy
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, front);
  flushEffects(b);
  assert.equal(getStacks(front, 'cast_tax'), 1);
  assert.equal(h.energy, 5, '6 - 2 + 1 = 5');

  // L2 disarms + pushes gauge -12
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, front);
  flushEffects(b);
  assert.equal(getStacks(front, 'disarm'), 1);
  assert.equal(front.gauge, 18);

  // L3 silences + drains 2 energy
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, front);
  flushEffects(b);
  assert.equal(getStacks(front, 'silence'), 1);
  assert.equal(front.energy, 3);

  // L4 completes 2-tick cast, deals 46 + 14 = 60 piercing shield + stun 4
  front.shields.push({ amount: 50, remain: 20 });
  const hpBefore = front.hp;
  const shieldBefore = front.shields[0].amount;
  h.energy = 6;
  h.gauge = 75;
  h.talentCd = 99;
  h.cd = [99, 99, 0];
  h.targetId = front.id;
  step(b);
  assert.equal(b.castStarted, 1);
  step(b);
  step(b);
  assert.equal(b.castDone, 1);
  assert.equal(hpBefore - front.hp, 60, 'L4 deals 46 + 14 = 60 piercing shield against cast_tax');
  assert.equal(front.shields[0].amount, shieldBefore, 'pierceShield leaves shield untouched');
  assert.equal(getStacks(front, 'stun'), 1);
});

test('h06A 300-tick rotation uses all 4 skills cleanly and is identical across slot orders', () => {
  const hero = MVP_HEROES.h06A;
  const [l2, l3, l4] = hero.chain;
  const perms = [
    [l2, l3, l4, null],
    [l2, l4, l3, null],
    [l3, l2, l4, null],
    [l3, l4, l2, null],
    [l4, l2, l3, null],
    [l4, l3, l2, null],
  ];
  const counts = [];
  const enemyCaster = {
    id: 't_enemy_cast', name: '法击', cd: 4, cost: 0, band: 2,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'damage', dmg: 1 }],
  };
  for (const skills of perms) {
    const b = createBattle(610, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills, policies: [null, null, null, null] }],
        [dummy('front', 4, 5, 5000, 0, 0, 1, 14, enemyCaster)],
      ],
    });
    for (let t = 0; t < 300 && !b.ended; t++) step(b);
    const casts = b.metrics[0].castsBySkill;
    counts.push({
      t06A: casts.t06A ?? 0,
      l2: casts.sk_l2_06A ?? 0,
      l3: casts.sk_l3_06A ?? 0,
      l4: casts.sk_l4_06A ?? 0,
    });
  }
  const base = counts[0];
  console.log('H06A_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t06A >= 3 && base.l2 >= 3 && base.l3 >= 3 && base.l4 >= 3, `rotation starved: ${JSON.stringify(base)}`);
  for (const c of counts.slice(1)) {
    assert.deepEqual(c, base, 'distinct bands must make rotation invariant to slot order');
  }
});

test('h06A 1v1 and 2v2 mirrors are exact 0:0:30 draws', () => {
  const hero = MVP_HEROES.h06A;
  const fullSkills = [hero.chain[0], hero.chain[1], hero.chain[2], null];
  const h18 = MVP_HEROES.h18A;
  const res1 = { 0: 0, 1: 0, 2: 0 };
  const res2 = { 0: 0, 1: 0, 2: 0 };
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      teams: [
        [{ hero, col: 4, row: 6, line: 0, skills: fullSkills, policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 5, line: 0, skills: fullSkills, policies: [null, null, null, null] }],
      ],
    });
    res1[b1.winner]++;

    const b2 = runBattle(seed, {
      teams: [
        [
          { hero, col: 3, row: 6, line: 0, skills: fullSkills, policies: [null, null, null, null] },
          { hero: h18, col: 5, row: 8, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
        ],
        [
          { hero, col: 5, row: 5, line: 0, skills: fullSkills, policies: [null, null, null, null] },
          { hero: h18, col: 3, row: 3, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
        ],
      ],
    });
    res2[b2.winner]++;
  }
  console.log('H06A_MIRRORS', JSON.stringify({ mirror1v1: res1, mirror2v2: res2 }));
  assert.deepEqual(res1, { 0: 0, 1: 0, 2: 30 });
  assert.deepEqual(res2, { 0: 0, 1: 0, 2: 30 });
});

test('choose blocks sleeping unit (guard sanity)', () => {
  const b = createBattle(611, {
    teams: [
      [dummy('a', 4, 7, 500, 10, 0, 1, 15)],
      [dummy('b', 4, 5, 500, 10, 0, 1, 15)],
    ],
  });
  mountLegacyMark(b, b.units[0], 'sleep', 8, b.units[1].id);
  assert.equal(choose(b, b.units[0]), null);
});
