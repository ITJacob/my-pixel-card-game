import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAUGE, MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';

function dummy(id, col, row, hp = 600, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h03A full chain literals, describe text, immune/empower/freeze_gauge badges, visual profile, shop progression, and catalog counts (12/76/45/36/31/5)', () => {
  const hero = MVP_HEROES.h03A;
  assert.equal(hero.id, 'h03A');
  assert.equal(hero.name, '长夜值守·更钟');
  assert.equal(hero.faction, '派系·壹');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 295);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 1);

  assert.equal(hero.talent.id, 't03A');
  assert.equal(hero.talent.name, '晨昏叩钟');
  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_03A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 14);
  assert.equal(l3.id, 'sk_l3_03A');
  assert.equal(l3.cd, 10);
  assert.equal(l4.id, 'sk_l4_03A');
  assert.equal(l4.cd, 21);
  assert.equal(l4.cost, 5);
  assert.equal(l4.castTime, 4);

  assert.match(describeSkill(hero.talent), /免控护膜/);
  assert.match(describeSkill(hero.talent), /凝滞/);
  assert.match(describeSkill(l2), /免控护膜.*8 拍/);
  assert.match(describeSkill(l2), /强击.*10 拍/);
  assert.match(describeSkill(l3), /护盾/);
  assert.match(describeSkill(l3), /能量 -2/);
  assert.match(describeSkill(l4), /吟唱 4 拍/);
  assert.match(describeSkill(l4), /35 点伤害/);
  assert.match(describeSkill(l4), /46 点伤害/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /freeze_gauge|immune|empower|st_|shadow/);
  }
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '免控护膜' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '强击' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '护盾' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '凝滞' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h03A', 0, 0), { color: 0x324663, shape: 'hourglass' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);

  const run = createRun(3030);
  run.roster.h03A = createHeroState('h03A', 1);
  const s0 = chainEligibleIds(run, 'h03A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_03A') && !s0.has('sk_l3_03A') && !s0.has('sk_l4_03A'));
  run.roster.h03A.slots = ['sk_l2_03A', null, null, null];
  const s1 = chainEligibleIds(run, 'h03A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_03A') && s1.has('sk_l3_03A') && !s1.has('sk_l4_03A'));
  run.roster.h03A.slots = ['sk_l2_03A', 'sk_l3_03A', null, null];
  assert.ok(chainEligibleIds(run, 'h03A', PLAYABLE_CATALOG).has('sk_l4_03A'));
});

test('immune blocks 1 enemy debuff/control (preventing cast interruption), consumes itself, lets 2nd through, ignores ally buffs, and is strippable', () => {
  const b = createBattle(301, {
    teams: [
      [dummy('a', 4, 6, 500, 0, 0, 1, 0)],
      [dummy('e', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [a, e] = b.units;
  mountLegacyMark(b, a, 'immune', 8, a.id);
  // Start a cast on a
  b.casts.push({
    unitId: a.id, targetId: e.id, remain: 2, startedTick: b.tick,
    choice: { band: 0, slot: 0, order: 0, kind: 'skill', skill: MVP_HEROES.h03A.chain[2], label: '子夜终钟', reason: 'test' },
  });
  // Enemy attempts to stun a -> blocked by immune, cast stays alive!
  b.pendingEffects.push({ unitId: e.id, targetId: a.id, effect: { type: 'mark', category: 'stun', ticks: 4 } });
  flushEffects(b);
  assert.equal(getStacks(a, 'immune'), 0, 'immune consumed after blocking 1 debuff');
  assert.equal(getStacks(a, 'stun'), 0, 'first enemy stun blocked');
  assert.equal(b.casts.length, 1, 'cast not interrupted when immune blocked stun');
  assert.ok(b.log.some((ev) => ev.type === 'ImmuneBlocked' && ev.data?.category === 'stun'));

  // Second enemy stun gets through and interrupts the cast
  b.pendingEffects.push({ unitId: e.id, targetId: a.id, effect: { type: 'mark', category: 'stun', ticks: 4 } });
  flushEffects(b);
  assert.equal(getStacks(a, 'stun'), 1, 'second enemy stun lands');
  assert.equal(b.casts.length, 0, 'second stun interrupts cast');

  // Ally debuff/buff does not consume immune
  mountLegacyMark(b, a, 'immune', 8, a.id);
  b.pendingEffects.push({ unitId: a.id, targetId: a.id, effect: { type: 'mark', category: 'empower', ticks: 8 } });
  flushEffects(b);
  assert.equal(getStacks(a, 'immune'), 1);
  assert.equal(getStacks(a, 'empower'), 1);

  // h07A strip removes immune & empower
  const stripSkill = MVP_HEROES.h07A.chain[1];
  resolveAction(b, e, { band: 3, slot: 0, order: 0, kind: 'skill', skill: stripSkill, label: '逆向拆解', reason: 'test' }, a);
  flushEffects(b);
  assert.equal(getStacks(a, 'immune') + getStacks(a, 'empower'), 0, 'strip removes buffs including immune/empower');
});

test('empower boosts non-passive direct damage by +25% and does not boost reflect/dot', () => {
  const b = createBattle(302, {
    teams: [
      [dummy('a', 4, 6, 500, 0, 0, 1, 0)],
      [dummy('e', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [a, e] = b.units;
  mountLegacyMark(b, a, 'empower', 8, a.id);
  assert.equal(dealDamage(b, a, e, 20), 25, '20 * 1.25 = 25');
  assert.equal(dealDamage(b, a, e, 22), 28, 'round(22 * 1.25) = 28');
  assert.equal(dealDamage(b, a, e, 20, true), 20, 'reflect unchanged');
  assert.equal(dealDamage(b, a, e, 20, false, true), 20, 'dot unchanged');
});

test('freeze_gauge halts gauge accumulation for its duration and resumes on expiry', () => {
  const b = createBattle(303, {
    teams: [
      [dummy('a', 4, 6, 500, 0, 0, 1, 15)],
      [dummy('e', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [a, e] = b.units;
  a.gauge = 10;
  mountLegacyMark(b, a, 'freeze_gauge', 2, e.id);
  step(b);
  assert.equal(a.gauge, 10, 'gauge frozen tick 1');
  step(b);
  assert.equal(a.gauge, 10, 'gauge frozen tick 2 (expires at boundary)');
  step(b);
  assert.equal(a.gauge, 25, 'gauge resumes +15 on tick 3');
});

test('h03A full chain 4-card rotation casts all skills, completes castTime:2, and respects slot-order independence', () => {
  const hero = MVP_HEROES.h03A;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(304, {
      teams: [
        [{ hero, col: 4, row: 6, line: 0, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 2500, 0, 0, 1, 0)],
      ],
    });
    let dayFrozen = 0;
    let nightFrozen = 0;
    let dayTicks = 0;
    let nightTicks = 0;
    for (let t = 0; t < 300 && !b.ended; t++) {
      step(b);
      const isNight = b.phase === 'night';
      if (isNight) nightTicks++; else dayTicks++;
      if (getStacks(b.units[1], 'freeze_gauge') > 0) {
        if (isNight) nightFrozen++; else dayFrozen++;
      }
    }
    const counts = { t03A: 0, sk_l2_03A: 0, sk_l3_03A: 0, sk_l4_03A: 0 };
    for (const ev of b.log) {
      if (ev.type === 'ActionResolved' && ev.team === 0 && ev.skillId && ev.skillId in counts) counts[ev.skillId]++;
    }
    return {
      counts, castStarted: b.castStarted, castDone: b.castDone, castVoid: b.castVoid,
      dayFrozen, dayTicks, nightFrozen, nightTicks,
    };
  };
  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  const base = runChain(perms[0]);
  console.log('H03A_ROTATION_260T', JSON.stringify(base));
  assert.ok(base.counts.t03A > 0, 'talent must cast');
  assert.ok(base.counts.sk_l2_03A > 0, 'L2 must cast');
  assert.ok(base.counts.sk_l3_03A > 0, 'L3 must cast (no starvation)');
  assert.ok(base.counts.sk_l4_03A > 0, 'L4 must cast');
  assert.ok(base.castDone > 0, 'castTime:2 must complete');
  for (const perm of perms.slice(1)) {
    const r = runChain(perm);
    assert.deepEqual(r.counts, base.counts, 'all 6 slot orders identical');
  }
});

test('h03A 1v1 and 2v2 mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h03A;
  const ally2 = MVP_HEROES.h14A;
  const [l2, l3, l4] = hero.chain;
  const runMirror = (setupFn) => {
    const tally = [0, 0, 0];
    for (const seed of SEEDS) {
      const result = runBattle(seed, setupFn());
      tally[result.winner]++;
    }
    return tally;
  };
  const mirror1 = runMirror(() => ({
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [{ hero, col: 4, row: 5, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
    ],
  }));
  const mirror2 = runMirror(() => ({
    teams: [
      [
        { hero, col: 4, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally2, col: 4, row: 9, line: 1, skills: [...ally2.chain, null], policies: [null, null, null, null] },
      ],
      [
        { hero, col: 4, row: 5, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally2, col: 4, row: 2, line: 1, skills: [...ally2.chain, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h03A 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h03A 2v2 mirror expected 0:0:30, got ${mirror2.join(':')}`);
});
