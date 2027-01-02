import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MORPH_ATK_BONUS, MORPH_BLOCK, MORPH_RANGE, MVP_HEROES, SEEDS, STATUS_LIST,
  createBattle, describeSkill, effectiveAtk, effectiveRange, getStacks,
  mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, flushTriggers, resolveAction } from '../../.test-dist/sim/effects.js';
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

test('h10A full chain literals, describe text, badges, visual profile, shop progression, and catalog counts (22/125/94/31/66/11)', () => {
  const hero = MVP_HEROES.h10A;
  assert.equal(hero.id, 'h10A');
  assert.equal(hero.name, '当铺大盗·窃命');
  assert.equal(hero.faction, '派系·肆');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 255);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 2);

  assert.equal(hero.talent.id, 't10A');
  assert.equal(hero.talent.name, '顺手牵势');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 9);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_10A');
  assert.equal(l2.name, '惯窃本能');
  assert.equal(l2.band, 4);
  assert.equal(l2.cd, 4);
  assert.equal(l2.cost, 0);
  assert.equal(l2.passive?.trigger, 'on_basic_attack');
  assert.equal(l2.passive?.stats?.rateBonus, 1);
  assert.equal(l2.passive?.stats?.startEnergy, 1);

  assert.equal(l3.id, 'sk_l3_10A');
  assert.equal(l3.name, '厄运转嫁');
  assert.equal(l3.band, 2);
  assert.equal(l3.cd, 11);
  assert.equal(l3.cost, 3);

  assert.equal(l4.id, 'sk_l4_10A');
  assert.equal(l4.name, '窃时漏洞');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /窃取护盾或正面增益/);
  assert.match(dTalent, /能量 -1/);
  assert.match(dTalent, /能量 \+1/);
  assert.match(dL2, /被动/);
  assert.match(dL2, /开局能量 \+1/);
  assert.match(dL2, /增速 \+1/);
  assert.match(dL2, /窃取 3 点攻击/);
  assert.match(dL2, /窃取 10 点量表/);
  assert.match(dL3, /转嫁/);
  assert.match(dL3, /易伤/);
  assert.match(dL3, /20 点护盾/);
  assert.match(dL4, /36 点无视护盾伤害/);
  assert.match(dL4, /窃取护盾或正面增益至多 2 项/);
  assert.match(dL4, /窃取 5 点攻击/);
  assert.match(dL4, /窃取60% 量表|窃取 60% 量表/);
  assert.match(dL4, /冷却 \+4/);
  assert.match(dL4, /迅捷/);
  assert.match(dL4, /能量 \+2/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /steal_buff|transfer_debuff|steal_gauge|steal_atk|fallbackCategory|量表 \+0|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '易伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '迅捷' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h10A', 0, 0), { color: 0x4d6b7a, shape: 'crescent' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1010);
  run.roster.h10A = createHeroState('h10A', 1);
  const s0 = chainEligibleIds(run, 'h10A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_10A') && !s0.has('sk_l3_10A') && !s0.has('sk_l4_10A'));
  run.roster.h10A.slots = ['sk_l2_10A', null, null, null];
  const s1 = chainEligibleIds(run, 'h10A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_10A') && s1.has('sk_l3_10A') && !s1.has('sk_l4_10A'));
  run.roster.h10A.slots = ['sk_l2_10A', 'sk_l3_10A', null, null];
  assert.ok(chainEligibleIds(run, 'h10A', PLAYABLE_CATALOG).has('sk_l4_10A'));
});

test('t10A steals shield/buff and energy; sk_l3_10A transfers debuffs (preserving ticks, respecting immune) or falls back to vulnerable', () => {
  const hero = MVP_HEROES.h10A;
  const [, l3] = hero.chain;

  // Talent steals shield + energy
  const b1 = createBattle(1011, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 500, 12, 0, 1, 0)],
    ],
  });
  const [h1, e1] = b1.units;
  h1.energy = 3;
  e1.energy = 5;
  e1.shields.push({ amount: 30, remain: 7 });
  mountLegacyMark(b1, e1, 'empower', 6);
  resolveAction(b1, h1, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e1);
  flushEffects(b1);
  assert.equal(e1.shields.length, 0, 'shield stolen from enemy');
  assert.equal(h1.shields.reduce((s, sh) => s + sh.amount, 0), 16, 'remaining shield after 14 dmg granted to thief');
  assert.equal(getStacks(e1, 'empower'), 1, 'count=1 took shield first, leaving empower');
  assert.equal(e1.energy, 4);
  assert.equal(h1.energy, 2, '3 - 2 cost + 1 stolen = 2');

  // L3 transfers up to 2 debuffs preserving remain ticks
  const b2 = createBattle(1012, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 500, 12, 0, 1, 0)],
    ],
  });
  const [h2, e2] = b2.units;
  mountLegacyMark(b2, h2, 'weaken', 5);
  mountLegacyMark(b2, h2, 'slow', 4);
  mountLegacyMark(b2, h2, 'vulnerable', 7);
  resolveAction(b2, h2, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e2);
  flushEffects(b2);
  // DEBUFF_PRIORITY order: vulnerable before weaken before slow
  assert.equal(getStacks(h2, 'vulnerable'), 0);
  assert.equal(getStacks(h2, 'weaken'), 0);
  assert.equal(getStacks(h2, 'slow'), 1, 'only top 2 transferred');
  assert.equal(e2.statuses.find((s) => s.category === 'vulnerable')?.remain, 7);
  assert.equal(e2.statuses.find((s) => s.category === 'weaken')?.remain, 5);
  assert.equal(h2.shields.reduce((s, sh) => s + sh.amount, 0), 20);

  // L3 fallback vulnerable when thief has no debuff; immune blocks it
  const b3 = createBattle(1013, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 500, 12, 0, 1, 0)],
    ],
  });
  const [h3, e3] = b3.units;
  resolveAction(b3, h3, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e3);
  flushEffects(b3);
  assert.equal(getStacks(e3, 'vulnerable'), 1, 'fallback vulnerable applied');
  assert.equal(e3.statuses.find((s) => s.category === 'vulnerable')?.remain, 6);

  mountLegacyMark(b3, e3, 'immune', 6);
  e3.statuses = e3.statuses.filter((s) => s.category !== 'vulnerable');
  resolveAction(b3, h3, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e3);
  flushEffects(b3);
  assert.equal(getStacks(e3, 'vulnerable'), 0, 'immune blocks fallback debuff');
  assert.equal(getStacks(e3, 'immune'), 0, 'immune consumed');
});

test('sk_l2_10A passive steals atk/energy/gauge on basic attack with floor 1, cap +18, and expiry; sk_l4_10A steals clamped gauge, buffs, atk, adds cd +4, haste, and energy', () => {
  const hero = MVP_HEROES.h10A;
  const [l2, , l4] = hero.chain;

  const b = createBattle(1014, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 800, 20, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  assert.equal(h.energy, 4, 'ENERGY_START 3 + startEnergy 1 = 4');
  e.gauge = 35;
  e.energy = 5;
  h.gauge = 0;

  // Basic attack triggers sk_l2_10A passive
  resolveAction(b, h, { band: 4, slot: -1, order: 0, kind: 'basic', skill: null, label: '普攻', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(effectiveAtk(h), 15, '12 + 3 stolen');
  assert.equal(effectiveAtk(e), 17, '20 - 3 stolen');
  assert.equal(e.energy, 4);
  assert.equal(h.energy, 6, '4 + 1 basic + 1 stolen = 6');
  assert.equal(e.gauge, 25);
  assert.equal(h.gauge, 10);
  assert.equal(h.cd[0], 4, 'passive enters 4-tick cd');

  // Test floor 1 and cap +18 directly via effects
  const bCap = createBattle(1015, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l4, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 800, 3, 0, 1, 0)],
    ],
  });
  const [hc, ec] = bCap.units;
  hc.atkMods.push({ amount: 16, remain: 10 });
  bCap.pendingEffects.push({ unitId: hc.id, targetId: ec.id, effect: { type: 'steal_atk', amount: 5, ticks: 14, cap: 18 } });
  flushEffects(bCap);
  assert.equal(effectiveAtk(ec), 1, 'target atk floored at 1 (3 - 2 = 1)');
  assert.equal(effectiveAtk(hc), 30, '12 + 16 + 2 = 30 (cap 18 respected)');

  bCap.pendingEffects.push({ unitId: hc.id, targetId: ec.id, effect: { type: 'steal_atk', amount: 5, ticks: 14, cap: 18 } });
  flushEffects(bCap);
  assert.equal(effectiveAtk(hc), 30, 'capped at +18 bonus');

  // Expiry restores atk
  const bExp = createBattle(1016, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 800, 12, 0, 1, 0)],
    ],
  });
  const [hx, ex] = bExp.units;
  bExp.pendingEffects.push({ unitId: hx.id, targetId: ex.id, effect: { type: 'steal_atk', amount: 4, ticks: 2, cap: 18 } });
  flushEffects(bExp);
  assert.equal(effectiveAtk(hx), 16);
  assert.equal(effectiveAtk(ex), 8);
  step(bExp);
  step(bExp);
  assert.equal(effectiveAtk(hx), 12, 'atkMod expired');
  assert.equal(effectiveAtk(ex), 12, 'target atk restored');

  // L4 full payload + steal_gauge clamping
  const b4 = createBattle(1017, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 800, 15, 0, 1, 0)],
    ],
  });
  const [h4, e4] = b4.units;
  h4.energy = 6;
  h4.gauge = 0;
  e4.gauge = 60; // 60% = 36 (within 20..45)
  e4.cd[0] = 2;
  e4.shields.push({ amount: 50, remain: 6 });
  mountLegacyMark(b4, e4, 'empower', 6);
  mountLegacyMark(b4, e4, 'guard', 6);
  resolveAction(b4, h4, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e4);
  flushEffects(b4);
  assert.equal(800 - e4.hp, 27, 'pierceShield ignores 50 shield, guard reduces 36 by 25% to 27');
  assert.equal(e4.shields.length, 0, 'shield stolen');
  assert.equal(h4.shields.reduce((s, sh) => s + sh.amount, 0), 50);
  assert.equal(getStacks(h4, 'guard'), 1, 'guard higher priority than empower stolen');
  assert.equal(getStacks(e4, 'empower'), 1, 'only 2 stolen total (shield + guard)');
  assert.equal(e4.gauge, 24, '60 - 36 = 24');
  assert.equal(h4.gauge, 36, 'stole 36 gauge');
  assert.equal(e4.cd[0], 6, 'enemy cd +4');
  assert.equal(getStacks(h4, 'haste'), 1, 'self haste applied');
  assert.equal(h4.energy, 4, '6 - 4 cost + 2 self energy = 4');
  assert.equal(effectiveAtk(h4), 17, '12 + 5 stolen');
  assert.equal(effectiveAtk(e4), 10, '15 - 5 stolen');

  // High gauge clamped at maxAmount 45
  e4.gauge = 90; // 60% = 54 -> clamped to 45
  h4.gauge = 0;
  b4.pendingEffects.push({ unitId: h4.id, targetId: e4.id, effect: { type: 'steal_gauge', pct: 60, minAmount: 20, maxAmount: 45 } });
  flushEffects(b4);
  assert.equal(e4.gauge, 45);
  assert.equal(h4.gauge, 45);

  // Low gauge respects minAmount but capped by available gauge
  e4.gauge = 12; // 60% = 7 -> min 20 -> capped to 12
  h4.gauge = 0;
  b4.pendingEffects.push({ unitId: h4.id, targetId: e4.id, effect: { type: 'steal_gauge', pct: 60, minAmount: 20, maxAmount: 45 } });
  flushEffects(b4);
  assert.equal(e4.gauge, 0);
  assert.equal(h4.gauge, 12);
});

test('archived st_morph engine regression: range/atk switch, flat block -3, non-dispellable, morph_rest + energy +2 on expire', () => {
  const b = createBattle(1001, {
    teams: [
      [{ hero: MVP_HEROES.h10A, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 600, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  assert.equal(effectiveRange(h), 2);
  assert.equal(effectiveAtk(h), 12);

  mountStatus(b, h, 'st_morph');
  assert.equal(getStacks(h, 'morph'), 1);
  assert.equal(effectiveRange(h), MORPH_RANGE);
  assert.equal(effectiveAtk(h), 12 + MORPH_ATK_BONUS);
  assert.equal(MORPH_BLOCK, 3);

  assert.equal(dealDamage(b, e, h, 10), 7, '10 - 3 = 7');
  assert.equal(dealDamage(b, e, h, 2), 1, 'min 1');
  assert.equal(dealDamage(b, e, h, 10, true), 10, 'reflect bypasses morph block');
  assert.equal(dealDamage(b, e, h, 10, false, true), 10, 'dot bypasses morph block');

  const stripSkill = MVP_HEROES.h07A.chain[1];
  resolveAction(b, e, { band: 3, slot: 0, order: 0, kind: 'skill', skill: stripSkill, label: '逆向拆解', reason: 'test' }, h);
  flushEffects(b);
  assert.equal(getStacks(h, 'morph'), 1, 'morph cannot be stripped');

  h.energy = 4;
  const st = h.statuses.find((s) => s.id === 'st_morph');
  st.remain = 0;
  b.pendingTriggers.push({ kind: 'on_expire', holderId: h.id, attackerId: null, statusId: 'st_morph', stacks: 1 });
  flushTriggers(b);
  assert.equal(getStacks(h, 'morph'), 0);
  assert.equal(effectiveRange(h), 2);
  assert.equal(effectiveAtk(h), 12);
  assert.equal(getStacks(h, 'morph_rest'), 1);
  assert.equal(h.statuses.find((s) => s.category === 'morph_rest')?.remain, 10);
  assert.equal(h.energy, 6);

  const cleanseSkill = MVP_HEROES.h07A.chain[0];
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: cleanseSkill, label: '越权清洗', reason: 'test' }, h);
  flushEffects(b);
  assert.equal(getStacks(h, 'morph_rest'), 1, 'morph_rest cannot be cleansed');
});

test('h10A full chain 300-tick rotation hits t10A, L3, L4, and L2 passive, and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h10A;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1020, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 3000, 12, 0, 1, 15)],
      ],
    });
    const counts = { t10A: 0, sk_l2_10A: 0, sk_l3_10A: 0, sk_l4_10A: 0 };
    for (let t = 0; t < 300 && !b.ended; t++) {
      step(b);
      for (const ev of b.log) {
        if (ev.tick === b.tick && ev.team === 0 && (ev.type === 'ActionResolved' || ev.type === 'PassiveTriggered') && ev.skillId && ev.skillId in counts) {
          counts[ev.skillId]++;
        }
      }
    }
    return counts;
  };
  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  const base = runChain(perms[0]);
  console.log('H10A_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t10A > 0, `t10A must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l2_10A > 0, `L2 passive must trigger, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_10A > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_10A > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h10A 1v1 and 2v2 mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h10A;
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
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [{ hero, col: 4, row: 4, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
    ],
  }));
  const mirror2 = runMirror(() => ({
    teams: [
      [
        { hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally2, col: 4, row: 9, line: 1, skills: [...ally2.chain, null], policies: [null, null, null, null] },
      ],
      [
        { hero, col: 4, row: 4, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: ally2, col: 4, row: 2, line: 1, skills: [...ally2.chain, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h10A 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h10A 2v2 mirror expected 0:0:30, got ${mirror2.join(':')}`);
});
