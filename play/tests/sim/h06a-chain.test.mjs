import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { SLEEP_WAKE_BONUS, dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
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

test('h06A full chain literals, describe text, sleep badges, visual profile, shop progression, and catalog counts (16/88/57/48/31/6)', () => {
  const hero = MVP_HEROES.h06A;
  assert.equal(hero.id, 'h06A');
  assert.equal(hero.name, '秩序法庭·判眠');
  assert.equal(hero.faction, '派系·叁');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 220);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 4);
  assert.equal(SLEEP_WAKE_BONUS, 12);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't06A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 11);
  assert.equal(l2.id, 'sk_l2_06A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l3.id, 'sk_l3_06A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l4.id, 'sk_l4_06A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /沉睡/);
  assert.match(dTalent, /能量 \+1/);
  assert.match(dL2, /强击/);
  assert.match(dL2, /能量 \+2/);
  assert.match(dL2, /冷却 -2/);
  assert.match(dL3, /沉默/);
  assert.match(dL3, /能量 -2/);
  assert.match(dL4, /无视护盾/);
  assert.match(dL4, /沉睡/);
  assert.match(dL4, /沉默/);
  assert.match(dL4, /眩晕/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /enemy_has_category|skipSelfSlot|pierceShield|量表 \+0/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '沉睡' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '强击' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '沉默' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '眩晕' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h06A', 0, 0), { color: 0x5a638c, shape: 'scales' });

  assert.equal(Object.keys(MVP_HEROES).length, 22);
  assert.equal(CODEX_CATALOG.length, 125);
  assert.equal(PLAYABLE_CATALOG.length, 94);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);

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

test('sleep blocks moveAll/choose, interrupts casts, respects immune/cleanse, ignores DoT/reflect, and wakes with +12 bonus on direct hit', () => {
  const hero = MVP_HEROES.h06A;
  const b = createBattle(601, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1000, 10, 0, 1, 15)],
    ],
  });
  const [h, e] = b.units;
  // Interrupt active cast
  b.casts.push({
    unitId: e.id, targetId: h.id, remain: 2,
    choice: { band: 0, slot: 0, order: 0, kind: 'skill', skill: MVP_HEROES.h03A.chain[2], label: '子夜终钟', reason: 'test' },
  });
  e.casting = 0;
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: '休庭令', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 1);
  assert.equal(b.casts.length, 0, 'sleep must interrupt active cast');
  assert.equal(choose(b, e), null, 'sleeping unit must not act');

  // moveAll must skip sleeping unit
  const colBefore = e.col;
  const rowBefore = e.row;
  step(b);
  assert.equal(e.col, colBefore);
  assert.equal(e.row, rowBefore);

  // DoT and reflect must NOT wake sleep
  const dot = dealDamage(b, h, e, 10, false, true);
  assert.equal(dot, 10);
  const refl = dealDamage(b, h, e, 10, true, false);
  assert.equal(refl, 10);
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 1, 'DoT and reflect must not wake sleep');

  // Direct hit wakes sleep ONCE with +12 bonus and emits SleepWoken
  const hit1 = dealDamage(b, h, e, 20, false, false);
  assert.equal(hit1, 32, 'direct hit must add SLEEP_WAKE_BONUS (20 + 12 = 32)');
  const hit2 = dealDamage(b, h, e, 20, false, false);
  assert.equal(hit2, 20, 'second hit in same tick must not double-dip wake bonus');
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 0, 'sleep must clear at flush boundary');
  assert.ok(b.log.some((ev) => ev.type === 'SleepWoken' && ev.unitId === e.id));

  // Immune blocks sleep; cleanse removes sleep
  mountLegacyMark(b, e, 'immune', 8, e.id);
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: '休庭令', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 0, 'immune must block sleep');
  assert.equal(getStacks(e, 'immune'), 0, 'immune consumed');

  mountLegacyMark(b, e, 'sleep', 8, h.id);
  const h07L2 = MVP_HEROES.h07A.chain[0];
  resolveAction(b, e, { band: 2, slot: 0, order: 0, kind: 'skill', skill: h07L2, label: '越权清洗', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(e, 'sleep'), 0, 'cleanse must remove sleep');
});

test('h06A L2 empowers without waking, L3 silences non-sleeping frontline, and L4 deals 56 (67 empowered) pierceShield wake nuke + stun', () => {
  const hero = MVP_HEROES.h06A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(602, {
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

  // L2 empowers self, grants +2 energy, reduces other cds by 2 (not self), and keeps back sleeping
  h.energy = 3;
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, h);
  flushEffects(b);
  assert.equal(getStacks(h, 'empower'), 1);
  assert.equal(getStacks(ally, 'empower'), 0, 'L2 no longer empowers ally');
  assert.equal(h.energy, 3, '3 - 2 + 2 = 3');
  assert.equal(h.talentCd, 6, 'talent cd reduced by 2');
  assert.equal(h.cd[1], 4, 'other skill cd reduced by 2');
  assert.equal(getStacks(back, 'sleep'), 1, 'L2 must not wake sleeping backliner');

  // L3 silences & drains energy on non-sleeping frontline
  front.energy = 5;
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, front);
  flushEffects(b);
  assert.equal(getStacks(front, 'silence'), 1);
  assert.equal(front.energy, 3);
  assert.equal(getStacks(back, 'sleep'), 1, 'L3 on frontline must not wake backliner');

  // L4 with empower hits sleeping shielded backliner: round((32 + 12) * 1.25) + 12 = 55 + 12 = 67 pierceShield!
  const hpBefore = back.hp;
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, back);
  flushEffects(b);
  assert.equal(hpBefore - back.hp, 67, 'empowered L4 wake nuke must deal 67 pierceShield');
  assert.equal(back.shields[0].amount, 50, 'pierceShield must leave shield untouched');
  assert.equal(getStacks(back, 'sleep'), 0, 'L4 must wake sleep');
  assert.equal(getStacks(back, 'stun'), 1, 'L4 must stun target');

  // Without empower: 32 + 12 + 12 = 56 exact
  const b2 = createBattle(603, {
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

test('h06A 300-tick golden rotation uses all 4 skills cleanly and is identical across slot orders', () => {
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
  for (const skills of perms) {
    const b = createBattle(610, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills, policies: [null, null, null, null] }],
        [dummy('front', 4, 5, 5000, 0, 0, 1, 0), dummy('back', 4, 2, 5000, 0, 1, 3, 0)],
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
  assert.ok(base.t06A >= 8 && base.l2 >= 6 && base.l3 >= 6 && base.l4 >= 6, `rotation starved: ${JSON.stringify(base)}`);
  for (const c of counts.slice(1)) {
    assert.deepEqual(c, base, 'distinct bands must make rotation invariant to slot order');
  }
});

test('h06A 1v1 and 2v2 mirrors are exact 0:0:30 draws', () => {
  const hero = MVP_HEROES.h06A;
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
  console.log('H06A_MIRRORS', JSON.stringify({ mirror1v1: res1, mirror2v2: res2 }));
  assert.deepEqual(res1, { 0: 0, 1: 0, 2: 30 });
  assert.deepEqual(res2, { 0: 0, 1: 0, 2: 30 });
});
