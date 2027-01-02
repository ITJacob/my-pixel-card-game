import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { cellKey } from '../../.test-dist/sim/geometry.js';
import { SLEEP_WAKE_BONUS, dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import { evalWhen, choose } from '../../.test-dist/sim/policy.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { ZONE_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h19A full chain literals, describe text, sleep badges, visual profile, shop progression, pool counts, and 5/5 zones', () => {
  const hero = MVP_HEROES.h19A;
  assert.equal(hero.id, 'h19A');
  assert.equal(hero.name, '观众席·催眠');
  assert.equal(hero.faction, '派系·捌');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 220);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 4);
  assert.equal(SLEEP_WAKE_BONUS, 12);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't19A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 11);
  assert.equal(l2.id, 'sk_l2_19A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l3.id, 'sk_l3_19A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l4.id, 'sk_l4_19A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);

  assert.match(describeSkill(hero.talent), /沉睡/);
  assert.match(describeSkill(hero.talent), /能量 \+1/);
  assert.match(describeSkill(l2), /强击/);
  assert.match(describeSkill(l2), /能量 \+2/);
  assert.match(describeSkill(l2), /冷却 -2/);
  assert.match(describeSkill(l3), /沉默/);
  assert.match(describeSkill(l3), /能量 -2/);
  assert.match(describeSkill(l4), /无视护盾/);
  assert.match(describeSkill(l4), /沉睡/);
  assert.match(describeSkill(l4), /沉默/);
  assert.match(describeSkill(l4), /眩晕/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /enemy_has_category|skipSelfSlot|pierceShield|量表 \+0|间隔|影辉|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '沉睡' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '强击' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '沉默' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '眩晕' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h19A', 0, 0), { color: 0xb85d3b, shape: 'stage' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(ZONE_CODEX_LIST.length, 6);
  assert.equal(ZONE_CODEX_LIST.filter((z) => z.implemented).length, 6);

  const run = createRun(1901);
  run.roster.h19A = createHeroState('h19A', 1);
  const s0 = chainEligibleIds(run, 'h19A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_19A') && !s0.has('sk_l3_19A') && !s0.has('sk_l4_19A'));
  run.roster.h19A.slots = ['sk_l2_19A', null, null, null];
  const s1 = chainEligibleIds(run, 'h19A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_19A') && s1.has('sk_l3_19A') && !s1.has('sk_l4_19A'));
  run.roster.h19A.slots = ['sk_l2_19A', 'sk_l3_19A', null, null];
  assert.ok(chainEligibleIds(run, 'h19A', PLAYABLE_CATALOG).has('sk_l4_19A'));
});

test('sleep blocks moveAll/choose, interrupts casts, respects immune/cleanse, ignores DoT/reflect, and wakes with +12 bonus on direct hit', () => {
  const hero = MVP_HEROES.h19A;
  const b = createBattle(1902, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1000, 10, 0, 1, 15)],
    ],
  });
  const [h, e] = b.units;
  b.casts.push({
    unitId: e.id, targetId: h.id, remain: 2,
    choice: { band: 0, slot: 0, order: 0, kind: 'skill', skill: MVP_HEROES.h03A.chain[2], label: '子夜终钟', reason: 'test' },
  });
  e.casting = 0;
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 1);
  assert.equal(b.casts.length, 0, 'sleep must interrupt active cast');
  assert.equal(choose(b, e), null, 'sleeping unit must not act');

  const colBefore = e.col;
  const rowBefore = e.row;
  step(b);
  assert.equal(e.col, colBefore);
  assert.equal(e.row, rowBefore);

  const dot = dealDamage(b, h, e, 10, false, true);
  assert.equal(dot, 10);
  const refl = dealDamage(b, h, e, 10, true, false);
  assert.equal(refl, 10);
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 1, 'DoT and reflect must not wake sleep');

  const hit1 = dealDamage(b, h, e, 20, false, false);
  assert.equal(hit1, 32, 'direct hit must add SLEEP_WAKE_BONUS (20 + 12 = 32)');
  const hit2 = dealDamage(b, h, e, 20, false, false);
  assert.equal(hit2, 20, 'second hit in same tick must not double-dip wake bonus');
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 0, 'sleep must clear at flush boundary');
  assert.ok(b.log.some((ev) => ev.type === 'SleepWoken' && ev.unitId === e.id));

  mountLegacyMark(b, e, 'immune', 8, e.id);
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 0, 'immune must block sleep');
  assert.equal(getStacks(e, 'immune'), 0, 'immune consumed');

  mountLegacyMark(b, e, 'sleep', 8, h.id);
  const h07L2 = MVP_HEROES.h07A.chain[0];
  resolveAction(b, e, { band: 2, slot: 0, order: 0, kind: 'skill', skill: h07L2, label: '越权清洗', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 0, 'cleanse must remove sleep');
});

test('sanctuary active_zone ticks 3 times at age 4/8/12, heals allies only, halves on wound, and ignores default in_zone', () => {
  const b = createBattle(1904, {
    teams: [
      [
        dummy('h0', 4, 8, 500, 0, 1, 3, 0),
        dummy('a1', 4, 7, 300, 0, 0, 1, 0),
        dummy('a2', 3, 7, 300, 0, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h, a1, a2, e] = b.units;
  a1.hp = 200;
  a2.hp = 200;
  e.hp = 200;
  mountLegacyMark(b, a1, 'snare', 20, e.id);
  mountLegacyMark(b, a2, 'snare', 20, e.id);
  mountLegacyMark(b, e, 'snare', 20, h.id);
  mountLegacyMark(b, a2, 'wound', 20, e.id);

  b.zones.push({
    cells: new Set([cellKey(a1.col, a1.row), cellKey(a2.col, a2.row), cellKey(e.col, e.row)]),
    remain: 12,
    team: 0,
    kind: 'sanctuary',
    tick: b.tick,
    used: false,
    sourceId: h.id,
    age: 0,
    interval: 4,
    tickHeal: 12,
  });

  b.tick = 1;
  h.targetId = e.id;
  assert.equal(evalWhen(b, h, { type: 'in_zone' }), false);
  assert.equal(evalWhen(b, h, { type: 'has_zone', zoneKind: 'sanctuary', zoneSide: 'ally' }), true);

  b.tick = 0;
  for (let i = 0; i < 12; i++) step(b);
  assert.equal(a1.hp, 236, 'ally without wound heals 3 * 12 = 36');
  assert.equal(a2.hp, 218, 'ally with wound heals 3 * 6 = 18');
  assert.equal(e.hp, 200, 'enemy must not be healed by ally sanctuary');
  assert.equal(b.zones.length, 0);
});

test('h19A L2 empowers without waking, L3 silences non-sleeping frontline, and L4 deals 56 (67 empowered) pierceShield wake nuke + stun', () => {
  const hero = MVP_HEROES.h19A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1905, {
    teams: [
      [
        { hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        dummy('ally', 3, 7, 500, 10, 0, 1, 0),
      ],
      [
        dummy('front', 4, 5, 1000, 10, 0, 1, 0),
        dummy('back', 4, 2, 1000, 10, 1, 3, 0),
      ],
    ],
  });
  const [h, ally, front, back] = b.units;
  h.talentCd = 8;
  h.cd = [0, 6, 6];
  mountLegacyMark(b, back, 'sleep', 8, h.id);
  back.shields.push({ amount: 50, remain: 8 });
  b.tick = 1;

  h.energy = 3;
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, h);
  flushEffects(b);
  assert.equal(getStacks(h, 'empower'), 1);
  assert.equal(getStacks(ally, 'empower'), 0);
  assert.equal(h.energy, 3);
  assert.equal(h.talentCd, 6);
  assert.equal(h.cd[1], 4);
  assert.equal(getStacks(back, 'sleep'), 1);

  front.energy = 5;
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, front);
  flushEffects(b);
  assert.equal(getStacks(front, 'silence'), 1);
  assert.equal(front.energy, 3);
  assert.equal(getStacks(back, 'sleep'), 1);

  const hpBefore = back.hp;
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, back);
  flushEffects(b);
  assert.equal(hpBefore - back.hp, 67, 'empowered L4 wake nuke must deal 67 pierceShield');
  assert.equal(back.shields[0].amount, 50);
  assert.equal(getStacks(back, 'sleep'), 0);
  assert.equal(getStacks(back, 'stun'), 1);

  const b2 = createBattle(1906, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('back', 4, 2, 1000, 10, 1, 3, 0)],
    ],
  });
  const [h2, back2] = b2.units;
  mountLegacyMark(b2, back2, 'sleep', 8, h2.id);
  const hp2 = back2.hp;
  resolveAction(b2, h2, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, back2);
  flushEffects(b2);
  assert.equal(hp2 - back2.hp, 56, 'base L4 wake nuke must deal 32 + 12 + 12 = 56');
});

test('h19A 300-tick golden rotation uses all 4 skills cleanly and is identical across slot orders', () => {
  const hero = MVP_HEROES.h19A;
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
  for (const skills of perms) {
    const b = createBattle(1910, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills, policies: [null, null, null, null] }],
        [dummy('front', 4, 5, 5000, 0, 0, 1, 0), dummy('back', 4, 2, 5000, 0, 1, 3, 0)],
      ],
    });
    for (let t = 0; t < 300 && !b.ended; t++) step(b);
    const casts = b.metrics[0].castsBySkill;
    counts.push({
      t19A: casts.t19A ?? 0,
      l2: casts.sk_l2_19A ?? 0,
      l3: casts.sk_l3_19A ?? 0,
      l4: casts.sk_l4_19A ?? 0,
    });
  }
  const base = counts[0];
  console.log('H19A_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t19A >= 8 && base.l2 >= 6 && base.l3 >= 6 && base.l4 >= 6, `rotation starved: ${JSON.stringify(base)}`);
  for (const c of counts.slice(1)) {
    assert.deepEqual(c, base, 'distinct bands must make rotation invariant to slot order');
  }
});

test('h19A 1v1 and 2v2 mirrors are exact 0:0:30 draws', () => {
  const hero = MVP_HEROES.h19A;
  const fullSkills = [hero.chain[0], hero.chain[1], hero.chain[2], null];
  const h12 = MVP_HEROES.h12A;
  const res1 = { 0: 0, 1: 0, 2: 0 };
  const res2 = { 0: 0, 1: 0, 2: 0 };
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills: fullSkills, policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 4, line: 1, skills: fullSkills, policies: [null, null, null, null] }],
      ],
    });
    res1[b1.winner]++;

    const b2 = runBattle(seed, {
      teams: [
        [
          { hero: h12, col: 3, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
          { hero, col: 5, row: 8, line: 1, skills: fullSkills, policies: [null, null, null, null] },
        ],
        [
          { hero: h12, col: 5, row: 4, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
          { hero, col: 3, row: 3, line: 1, skills: fullSkills, policies: [null, null, null, null] },
        ],
      ],
    });
    res2[b2.winner]++;
  }
  console.log('H19A_MIRRORS', JSON.stringify({ mirror1v1: res1, mirror2v2: res2 }));
  assert.deepEqual(res1, { 0: 0, 1: 0, 2: 30 });
  assert.deepEqual(res2, { 0: 0, 1: 0, 2: 30 });
});
