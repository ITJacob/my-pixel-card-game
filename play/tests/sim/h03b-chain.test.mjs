import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  choose, createBattle, describeSkill, getStacks,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { AUTONOMOUS_STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST, STATUS_CODEX_LIST, ZONE_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 10, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h03B full chain literals, describe text, badges, visual profile, shop progression, and catalog/status/zone counts (33/158/127/31/99/12/30/42/6)', () => {
  const hero = MVP_HEROES.h03B;
  assert.equal(hero.id, 'h03B');
  assert.equal(hero.name, '长夜值守·催钟');
  assert.equal(hero.faction, '派系·壹');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 205);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 3);

  assert.equal(hero.talent.id, 't03B');
  assert.equal(hero.talent.name, '拨针催更');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_03B');
  assert.equal(l2.name, '入夜借钟');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_03B');
  assert.equal(l3.name, '炼狱共鸣');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_03B');
  assert.equal(l4.name, '末钟叩狱');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 1);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /时钟单向快进 50 拍/);
  assert.match(dTalent, /无视护盾/);
  assert.match(dL2, /时钟单向快进 75 拍/);
  assert.match(dL2, /迅捷/);
  assert.match(dL3, /时钟单向快进 50 拍/);
  assert.match(dL3, /碎甲/);
  assert.match(dL4, /时钟单向快进 150 拍/);
  assert.match(dL4, /凝滞/);
  assert.match(dL4, /吟唱 1 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /t03B|sk_l2_03B|sk_l3_03B|sk_l4_03B|advance_clock|clockBonus|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '迅捷' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '碎甲' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '凝滞' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h03B', 0, 0), { color: 0x465c87, shape: 'chime' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(AUTONOMOUS_STATUS_CODEX_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);
  assert.equal(ZONE_CODEX_LIST.length, 6);
  assert.equal(ZONE_CODEX_LIST.filter((z) => z.implemented).length, 6);

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1030);
  run.roster.h03B = createHeroState('h03B', 1);
  const s0 = chainEligibleIds(run, 'h03B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_03B') && !s0.has('sk_l3_03B') && !s0.has('sk_l4_03B'));
  run.roster.h03B.slots = ['sk_l2_03B', null, null, null];
  const s1 = chainEligibleIds(run, 'h03B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_03B') && s1.has('sk_l3_03B') && !s1.has('sk_l4_03B'));
  run.roster.h03B.slots = ['sk_l2_03B', 'sk_l3_03B', null, null];
  assert.ok(chainEligibleIds(run, 'h03B', PLAYABLE_CATALOG).has('sk_l4_03B'));
});

test('advance_clock monotonically advances clockBonus/phase/hell without changing battle.tick, fires once on ring AoE, unlocks Hell upgrades, and synergizes with h03A', () => {
  const hero = MVP_HEROES.h03B;
  const h03a = MVP_HEROES.h03A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1031, {
    teams: [
      [
        { hero, col: 3, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: h03a, col: 4, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
      ],
      [
        dummy('e0', 4, 5, 800, 10, 0, 1, 0),
        dummy('e1', 5, 5, 800, 10, 0, 1, 0),
      ],
    ],
  });
  const [h, ally03a, e0, e1] = b.units;
  h.energy = 10;
  ally03a.energy = 10;
  h.targetId = e0.id;
  ally03a.targetId = e0.id;
  assert.equal(b.tick, 0);
  assert.equal(b.clockBonus, 0);
  assert.equal(b.phase, 'day');
  assert.equal(b.hell, false);

  // L4 non-hell ring hitting 2 enemies advances clockBonus by +150 ONCE (NOT +300)
  const l4WindChoice = { band: 0, slot: 2, order: 0, kind: 'skill', skill: { ...l4, effects: l4.branches[1].effects }, label: l4.name, reason: 'test' };
  resolveAction(b, h, l4WindChoice, e0);
  flushEffects(b);
  assert.equal(b.tick, 0, 'battle.tick untouched');
  assert.equal(b.clockBonus, 150, 'ring AoE advances clock ONCE by 150');
  assert.equal(b.hell, false);
  assert.ok(b.log.some((ev) => ev.type === 'ClockAdvanced' && ev.value === 150));

  // Push clockTick to 151 (night) via 1 more advance_clock(50) -> PhaseChanged night unlocks h03A night_toll
  b.pendingEffects.push({ unitId: h.id, targetId: h.id, effect: { type: 'advance_clock', amount: 50 } });
  flushEffects(b);
  assert.equal(b.phase, 'night', 'clockTick 200 -> night');
  assert.ok(b.log.some((ev) => ev.type === 'PhaseChanged' && ev.data?.phase === 'night'));
  const aChoice = choose(b, ally03a);
  assert.equal(aChoice?.branchId, 'night_toll', 'h03A instantly unlocks night_toll branch');

  // Advance +450 -> clockTick 650 >= 601 -> HellEntered!
  b.pendingEffects.push({ unitId: h.id, targetId: h.id, effect: { type: 'advance_clock', amount: 450 } });
  flushEffects(b);
  assert.equal(b.hell, true);
  assert.equal(b.tick, 0, 'battle.tick still 0');
  assert.ok(b.log.some((ev) => ev.type === 'HellEntered'));

  // Hell upgrades:
  // t03B hell_chime: 22 pierceShield * 1.25 = 28 + self gauge +15
  e0.hp = 800;
  e0.shields.push({ amount: 50, remain: 6 });
  h.gauge = 10;
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: { ...hero.talent, effects: hero.talent.branches[0].effects }, label: hero.talent.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(800 - e0.hp, 28, 'round(22 * 1.25) = 28 pierced');
  assert.equal(e0.shields.reduce((s, sh) => s + sh.amount, 0), 50, 'shield bypassed');
  assert.equal(h.gauge, 25, 'self gauge +15');

  // L2 hell_aegis: shield 26 + haste 6 ticks
  h.shields = [];
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: { ...l2, effects: l2.branches[0].effects }, label: l2.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 26);
  assert.equal(getStacks(h, 'haste'), 1);

  // L3 hell_reap: 36 pierceShield * 1.25 = 45 + brittle 6 + gauge -15
  e0.hp = 800;
  e0.gauge = 30;
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: { ...l3, effects: l3.branches[0].effects }, label: l3.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(800 - e0.hp, 45, 'round(36 * 1.25) = 45 pierced');
  assert.equal(getStacks(e0, 'brittle'), 1);
  assert.equal(e0.gauge, 15);

  // L4 hell_judgment: ring 96/3 = 32 pierceShield * 1.25 = 40 (+4 brittle on e0 = 44) + freeze_gauge 4
  e0.hp = 800;
  e1.hp = 800;
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: { ...l4, effects: l4.branches[0].effects }, label: l4.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(800 - e0.hp, 44, 'round(32 * 1.25) + 4 brittle = 44 pierced');
  assert.equal(800 - e1.hp, 40, 'round(32 * 1.25) = 40 pierced');
  assert.equal(getStacks(e1, 'freeze_gauge'), 1);
});

test('h03B full chain 300-tick rotation rushes Hell well before tick 200, hits all 4 skills and both branches identically across all 6 slot orders', () => {
  const hero = MVP_HEROES.h03B;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1032, {
      teams: [
        [{ hero, col: 4, row: 8, line: 1, skills: [...slots, null], policies: [null, null, null, null] }],
        [
          dummy('e0', 4, 5, 3000, 10, 0, 1, 0),
          dummy('e1', 5, 5, 3000, 10, 0, 1, 0),
        ],
      ],
    });
    const counts = { t03B: 0, sk_l2_03B: 0, sk_l3_03B: 0, sk_l4_03B: 0 };
    let hellTick = null;
    let clockAdvances = 0;
    for (let t = 0; t < 300 && !b.ended; t++) {
      step(b);
      if (b.hell && hellTick === null) hellTick = b.tick;
      for (const ev of b.log) {
        if (ev.tick !== b.tick) continue;
        if (ev.type === 'ClockAdvanced') clockAdvances++;
        if (ev.team === 0 && ev.type === 'ActionResolved' && ev.skillId && ev.skillId in counts) {
          counts[ev.skillId]++;
        }
      }
    }
    return { counts, hellTick, clockAdvances };
  };
  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  const base = runChain(perms[0]);
  console.log('H03B_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.hellTick !== null && base.hellTick < 200, `must rush Hell before tick 200, got ${base.hellTick}`);
  assert.ok(base.clockAdvances > 0, 'ClockAdvanced events fired');
  assert.ok(base.counts.t03B > 0, `t03B must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.counts.sk_l2_03B > 0, `L2 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.counts.sk_l3_03B > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.counts.sk_l4_03B > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h03B 1v1 and 2v2 (with h03A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h03B;
  const ally = MVP_HEROES.h03A;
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
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [{ hero, col: 4, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
    ],
  }));
  const mirror2 = runMirror(() => ({
    teams: [
      [
        { hero, col: 3, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally, col: 5, row: 7, line: 0, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
      [
        { hero, col: 5, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally, col: 3, row: 4, line: 0, skills: [...ally.chain, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h03B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h03B 2v2 mirror (with h03A) expected 0:0:30, got ${mirror2.join(':')}`);
});
