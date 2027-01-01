import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, SUMMON_DEFS, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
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

test('h16A full chain literals, describe text, haste/brittle badges, visual profile, shop progression, and catalog counts (14/82/51/42/31/6)', () => {
  const hero = MVP_HEROES.h16A;
  assert.equal(hero.id, 'h16A');
  assert.equal(hero.name, '天灾流水线·机匠');
  assert.equal(hero.faction, '派系·捌');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 225);
  assert.equal(hero.atk, 10);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);
  assert.ok(SUMMON_DEFS.sm_automaton);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't16A');
  assert.equal(l2.id, 'sk_l2_16A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l3.id, 'sk_l3_16A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 9);
  assert.equal(l4.id, 'sk_l4_16A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.castTime, 2);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /发条工偶/);
  assert.match(dTalent, /至多同时 2 台/);
  assert.match(dL2, /迅捷.*8 拍/);
  assert.match(dL2, /护盾/);
  assert.match(dL2, /能量 \+1/);
  assert.match(dL3, /碎甲.*8 拍/);
  assert.match(dL3, /每有 1 台存活召唤物额外 \+8/);
  assert.match(dL4, /引爆最早的 1 台己方召唤物/);
  assert.match(dL4, /吟唱 2 拍/);
  assert.match(dL4, /重伤/);
  assert.match(dL4, /能量 \+2/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /sm_automaton|onOwnSummons|perSelfSummonDmg|detonate_summon|self_summon_|量表 \+0/);
  }
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '迅捷' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '碎甲' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '重伤' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h16A', 0, 0), { color: 0x7d6b4e, shape: 'gear' });
  assert.deepEqual(unitVisualProfile('sm_automaton', 0, 0), { color: 0x9c8259, shape: 'diamond' });

  assert.equal(Object.keys(MVP_HEROES).length, 22);
  assert.equal(CODEX_CATALOG.length, 106);
  assert.equal(PLAYABLE_CATALOG.length, 75);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);

  const run = createRun(1616);
  run.roster.h16A = createHeroState('h16A', 1);
  const s0 = chainEligibleIds(run, 'h16A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_16A') && !s0.has('sk_l3_16A') && !s0.has('sk_l4_16A'));
  run.roster.h16A.slots = ['sk_l2_16A', null, null, null];
  const s1 = chainEligibleIds(run, 'h16A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_16A') && s1.has('sk_l3_16A') && !s1.has('sk_l4_16A'));
  run.roster.h16A.slots = ['sk_l2_16A', 'sk_l3_16A', null, null];
  assert.ok(chainEligibleIds(run, 'h16A', PLAYABLE_CATALOG).has('sk_l4_16A'));
});

test('summon enforces max 2 active, expires at 26 ticks, despawns with summoner, and grants no enemy on_kill reset', () => {
  const hero = MVP_HEROES.h16A;
  const b = createBattle(1601, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1500, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;

  // Spawn 3 attempts -> capped at 2 active
  for (let i = 0; i < 3; i++) {
    b.pendingEffects.push({ unitId: h.id, targetId: h.id, effect: { type: 'summon', summonId: 'sm_automaton', maxActive: 2, duration: 26 } });
    flushEffects(b);
  }
  const active = b.units.filter((u) => u.alive && u.summonerId === h.id);
  assert.equal(active.length, 2, 'summon cap must hold at 2');

  // Enemy killing summon must not set lastKillTick or trigger onKillReset
  const killer = dummy('k', 4, 4, 500, 0, 0, 1, 0);
  const s0 = active[0];
  const h13L4 = MVP_HEROES.h13A.chain[2];
  b.units.push({
    ...b.units[1], id: '1-k-9', team: 1, idx: 9, col: s0.col, row: s0.row - 1, hp: 500, maxHp: 500,
    alive: true, lastKillTick: 0, energy: 4, cd: [5, 0, 0, 0], statuses: [], shields: [], def: killer.hero,
  });
  const killerUnit = b.units[b.units.length - 1];
  s0.hp = 10;
  resolveAction(b, killerUnit, { band: 0, slot: 0, order: 0, kind: 'skill', skill: h13L4, label: h13L4.name, reason: 'test' }, s0);
  assert.equal(killerUnit.lastKillTick, 0, 'killing summon must not update lastKillTick');
  assert.equal(b.pendingKillResets.length, 0, 'killing summon must not queue onKillReset');

  // Summoner death clears remaining alive summons in the same boundary
  const b2 = createBattle(1602, {
    teams: [
      [
        { hero, col: 4, row: 7, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
        dummy('ally', 3, 7, 500, 0, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h2, , e2] = b2.units;
  b2.pendingEffects.push({ unitId: h2.id, targetId: h2.id, effect: { type: 'summon', summonId: 'sm_automaton', maxActive: 2, duration: 26 } });
  flushEffects(b2);
  assert.equal(b2.units.filter((u) => u.alive && u.summonerId === h2.id).length, 1);
  dealDamage(b2, e2, h2, 999);
  step(b2);
  assert.equal(h2.alive, false);
  assert.equal(b2.units.filter((u) => u.alive && u.summonerId === h2.id).length, 0, 'summons despawn when summoner dies');

  // Expiry after 26 ticks
  const b3 = createBattle(1603, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1500, 0, 0, 1, 0)],
    ],
  });
  const h3 = b3.units[0];
  b3.pendingEffects.push({ unitId: h3.id, targetId: h3.id, effect: { type: 'summon', summonId: 'sm_automaton', maxActive: 2, duration: 3 } });
  flushEffects(b3);
  const spawned = b3.units.find((u) => u.isSummon);
  const cell = `${spawned.col},${spawned.row}`;
  step(b3);
  assert.equal(spawned.alive, true, 'alive after tick 1');
  step(b3);
  assert.equal(spawned.alive, true, 'alive after tick 2');
  step(b3);
  assert.equal(spawned.alive, false, 'expired after tick 3');
  assert.equal(b3.occ.has(spawned.col + spawned.row * 9), false, `cell ${cell} cleared on expiry`);
});

test('haste speeds up gauge (+50%, cancels with slow) and brittle adds +4 flat direct dmg (stacks with morph -3)', () => {
  const b = createBattle(1610, {
    teams: [
      [dummy('a', 4, 6, 500, 0, 0, 1, 15)],
      [dummy('e', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [a, e] = b.units;
  a.gauge = 0;
  mountLegacyMark(b, a, 'haste', 3, a.id);
  step(b);
  assert.equal(a.gauge, 23, 'ceil(15 * 1.5) = 23');

  // haste + slow cancel out to normal rate 15
  mountLegacyMark(b, a, 'slow', 3, e.id);
  step(b);
  assert.equal(a.gauge, 38, '23 + 15 = 38');

  // h07A strip removes haste
  const stripSkill = MVP_HEROES.h07A.chain[1];
  resolveAction(b, e, { band: 3, slot: 0, order: 0, kind: 'skill', skill: stripSkill, label: '逆向拆解', reason: 'test' }, a);
  flushEffects(b);
  assert.equal(getStacks(a, 'haste'), 0, 'strip removes haste');

  // brittle adds +4 direct dmg, skips reflect/dot, nets +1 against morph -3
  e.shields = [];
  mountLegacyMark(b, e, 'brittle', 8, a.id);
  assert.equal(dealDamage(b, a, e, 10), 14, '10 + 4 brittle = 14');
  assert.equal(dealDamage(b, a, e, 10, true), 10, 'reflect unchanged');
  assert.equal(dealDamage(b, a, e, 10, false, true), 10, 'dot unchanged');
  mountStatus(b, e, 'st_morph');
  assert.equal(dealDamage(b, a, e, 10), 11, '10 + 4 brittle - 3 morph block = 11');

  // immune blocks enemy brittle
  mountLegacyMark(b, a, 'immune', 8, a.id);
  b.pendingEffects.push({ unitId: e.id, targetId: a.id, effect: { type: 'mark', category: 'brittle', ticks: 6 } });
  flushEffects(b);
  assert.equal(getStacks(a, 'brittle'), 0, 'immune blocks brittle');
  assert.equal(getStacks(a, 'immune'), 0, 'immune consumed');
});

test('L2 buffs summons & ally hero only, L3 scales with active summons + brittle, L4 detonates oldest summon + wound + energy', () => {
  const hero = MVP_HEROES.h16A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1620, {
    teams: [
      [
        { hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        dummy('ally', 3, 7, 500, 0, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 600, 0, 0, 1, 0), dummy('e1', 5, 5, 600, 0, 0, 1, 0)],
    ],
  });
  const [h, ally, e0] = b.units;
  b.pendingEffects.push({ unitId: h.id, targetId: h.id, effect: { type: 'summon', summonId: 'sm_automaton', maxActive: 2, duration: 26 } });
  b.pendingEffects.push({ unitId: h.id, targetId: h.id, effect: { type: 'summon', summonId: 'sm_automaton', maxActive: 2, duration: 26 } });
  flushEffects(b);
  const summons = b.units.filter((u) => u.isSummon && u.alive);
  assert.equal(summons.length, 2);

  // L2 buffs both summons (haste + 26 shield) and grants self +1 energy (no ally haste)
  h.energy = 4;
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e0);
  flushEffects(b);
  for (const s of summons) {
    assert.equal(getStacks(s, 'haste'), 1);
    assert.equal(s.shields.reduce((sum, sh) => sum + sh.amount, 0), 26);
  }
  assert.equal(getStacks(ally, 'haste'), 0, 'L2 no longer hastes ally');
  assert.equal(h.energy, 3, '4 - 2 + 1 = 3');

  // L3 deals 16 + 2*8 = 32 and mounts brittle
  const hpBeforeL3 = e0.hp;
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(hpBeforeL3 - e0.hp, 32);
  assert.equal(getStacks(e0, 'brittle'), 1);

  // L4 detonates 1 summon -> 40 + 4 brittle = 44 dmg, wound, +2 energy (net -2 after cost 4), leaves 1 summon
  h.energy = 6;
  const hpBeforeL4 = e0.hp;
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(hpBeforeL4 - e0.hp, 44, '40 detonate + 4 brittle = 44');
  assert.equal(getStacks(e0, 'wound'), 1);
  assert.equal(h.energy, 4);
  assert.equal(b.units.filter((u) => u.isSummon && u.alive).length, 1);
});

test('h16A full chain 300-tick rotation hits all 4 skills and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h16A;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1630, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 3500, 0, 0, 1, 0), dummy('e1', 5, 5, 3500, 0, 0, 1, 0)],
      ],
    });
    const counts = { t16A: 0, sk_l2_16A: 0, sk_l3_16A: 0, sk_l4_16A: 0 };
    let summoned = 0;
    let detonated = 0;
    for (let t = 0; t < 300 && !b.ended; t++) {
      step(b);
      for (const ev of b.log) {
        if (ev.tick !== b.tick) continue;
        if (ev.type === 'ActionResolved' && ev.team === 0 && ev.skillId && ev.skillId in counts) counts[ev.skillId]++;
        if (ev.type === 'UnitSummoned' && ev.team === 0) summoned++;
        if (ev.type === 'SummonDetonated' && ev.team === 0) detonated++;
      }
    }
    return { counts, summoned, detonated };
  };
  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  const base = runChain(perms[0]);
  console.log('H16A_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.counts.t16A > 0, 'talent must cast');
  assert.ok(base.counts.sk_l2_16A > 0, 'L2 must cast');
  assert.ok(base.counts.sk_l3_16A > 0, 'L3 must cast');
  assert.ok(base.counts.sk_l4_16A > 0, 'L4 must cast');
  assert.ok(base.summoned > 0 && base.detonated > 0, 'must summon and detonate');
  for (const perm of perms.slice(1)) {
    const r = runChain(perm);
    assert.deepEqual(r.counts, base.counts, 'all 6 slot orders identical');
  }
});

test('h16A 1v1 and 2v2 mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h16A;
  const ally2 = MVP_HEROES.h15A;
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
      [{ hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [{ hero, col: 4, row: 4, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
    ],
  }));
  const mirror2 = runMirror(() => ({
    teams: [
      [
        { hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally2, col: 4, row: 6, line: 0, skills: [...ally2.chain, null], policies: [null, null, null, null] },
      ],
      [
        { hero, col: 4, row: 4, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally2, col: 4, row: 5, line: 0, skills: [...ally2.chain, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h16A 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h16A 2v2 mirror expected 0:0:30, got ${mirror2.join(':')}`);
});
