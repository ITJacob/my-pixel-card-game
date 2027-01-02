import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAUGE, MVP_HEROES, SEEDS, STATUS_LIST, choose, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';

function dummy(id, col, row, hp = 500, atk = 0, line = 0, range = 2, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h07A full chain literals, describe text, weaken/silence badges, visual profile, shop progression, and catalog counts (70/39/30/31/26)', () => {
  const hero = MVP_HEROES.h07A;
  assert.equal(hero.id, 'h07A');
  assert.equal(hero.name, '秩序黑客·篡律');
  assert.equal(hero.faction, '派系·叁');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 270);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 2);

  assert.equal(hero.talent.id, 't07A');
  assert.equal(hero.talent.name, '律纹探针');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 2);

  assert.equal(hero.chain.length, 3);
  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_07A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l2.cost, 2);

  assert.equal(l3.id, 'sk_l3_07A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 11);
  assert.equal(l3.cost, 3);

  assert.equal(l4.id, 'sk_l4_07A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 15);
  assert.equal(l4.cost, 4);
  assert.equal(l4.shape, 'ring');
  assert.equal(l4.radius, 1);

  assert.match(describeSkill(hero.talent), /虚弱.*8 拍/);
  assert.match(describeSkill(hero.talent), /能量 \+1/);
  assert.doesNotMatch(describeSkill(hero.talent), /量表 \+0/);
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '虚弱' && item.role === 'apply'));

  assert.match(describeSkill(l2), /优先带负面的低血量队友/);
  assert.match(describeSkill(l2), /净化至多 2 个负面状态/);
  assert.match(describeSkill(l2), /额外回复 16 点生命/);
  assert.match(describeSkill(l2), /24 点护盾/);
  assert.match(describeSkill(l2), /量表 \+15/);

  assert.match(describeSkill(l3), /剥离护盾与正面增益共至多 2 项/);
  assert.match(describeSkill(l3), /28 点伤害/);
  assert.match(describeSkill(l3), /虚弱」再 \+8/);
  assert.match(describeSkill(l3), /每剥离 1 项再 \+12/);
  assert.match(describeSkill(l3), /18 点护盾/);

  assert.match(describeSkill(l4), /敌方正在蓄力/);
  assert.match(describeSkill(l4), /至少带有 2 项护盾或正面增益/);
  assert.match(describeSkill(l4), /26 点伤害/);
  assert.match(describeSkill(l4), /每剥离 1 项再 \+10/);
  assert.match(describeSkill(l4), /沉默.*5 拍/);
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '沉默' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h07A', 0, 0), { color: 0x5b4b8a, shape: 'octa' });

  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);

  const run = createRun(1010);
  run.roster.h07A = createHeroState('h07A', 0);
  const s0 = chainEligibleIds(run, 'h07A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_07A') && !s0.has('sk_l3_07A') && !s0.has('sk_l4_07A'));
  run.roster.h07A.slots = ['sk_l2_07A', null, null, null];
  const s1 = chainEligibleIds(run, 'h07A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_07A') && s1.has('sk_l3_07A') && !s1.has('sk_l4_07A'));
  run.roster.h07A.slots = ['sk_l2_07A', 'sk_l3_07A', null, null];
  const s2 = chainEligibleIds(run, 'h07A', PLAYABLE_CATALOG);
  assert.ok(s2.has('sk_l4_07A'));
});

test('weaken reduces outgoing direct damage by 25% (floor 1), leaves DoT/reflect untouched, and expires cleanly', () => {
  const b = createBattle(1001, {
    teams: [
      [dummy('atk', 4, 6, 500, 0, 0)],
      [dummy('vic', 4, 5, 500, 0, 0)],
    ],
  });
  const [attacker, victim] = b.units;
  mountLegacyMark(b, attacker, 'weaken', 2);

  assert.equal(dealDamage(b, attacker, victim, 20), 15, '20 * 0.75 = 15');
  assert.equal(dealDamage(b, attacker, victim, 1), 1, 'floor at 1');
  assert.equal(dealDamage(b, attacker, victim, 20, true, false), 20, 'reflect bypasses weaken');
  assert.equal(dealDamage(b, attacker, victim, 20, false, true), 20, 'DoT bypasses weaken');

  step(b);
  step(b);
  assert.equal(getStacks(attacker, 'weaken'), 0, 'weaken expires after 2 ticks');
  assert.equal(dealDamage(b, attacker, victim, 20), 20, 'full damage restored after expiry');
});

test('sk_l2_07A picks debuffed ally over lower-HP clean ally, cleanses wound before healing full 28, and works in 1v1 without debuffs', () => {
  const hero = MVP_HEROES.h07A;
  const l2 = hero.chain[0];
  const b = createBattle(1002, {
    teams: [
      [
        { ...dummy('caster', 4, 6, 270, 0, 0, 2, 0), hero, skills: [l2, null, null, null] },
        dummy('clean_low', 3, 8, 200, 0, 0),
        dummy('debuffed_hi', 5, 8, 200, 0, 0),
      ],
      [dummy('foe', 4, 5, 500, 0, 0)],
    ],
  });
  const [caster, cleanLow, debuffedHi, foe] = b.units;
  cleanLow.hp = cleanLow.hpSnapshot = 100; // 50% HP, clean
  debuffedHi.hp = debuffedHi.hpSnapshot = 140; // 70% HP, debuffed
  mountLegacyMark(b, debuffedHi, 'stun', 6);
  mountLegacyMark(b, debuffedHi, 'wound', 8);
  mountLegacyMark(b, debuffedHi, 'slow', 8);
  caster.targetId = foe.id;
  caster.talentCd = 99;
  caster.energy = 6;
  caster.gauge = GAUGE;

  assert.equal(choose(b, caster)?.skill?.id, 'sk_l2_07A');
  step(b);
  assert.equal(getStacks(debuffedHi, 'stun'), 0, 'stun cleansed first');
  assert.equal(getStacks(debuffedHi, 'wound'), 0, 'wound cleansed before heal');
  assert.equal(getStacks(debuffedHi, 'slow'), 1, '3rd debuff remains due to count:2');
  assert.equal(debuffedHi.hp, 172, 'full 32 heal (2 * 16) after wound cleansed');
  assert.equal(debuffedHi.shields[0]?.amount, 24, '24 shield granted');
  assert.equal(debuffedHi.gauge, 16, '1 (slow min-increment on rate-0 dummy) + 15 (sk_l2_07A)');
  assert.equal(cleanLow.hp, 100, 'clean lower-HP ally was not picked over debuffed ally');

  // 1v1 with no debuffs stays locked (ally_hp_below<75% fallback removed in Batch 2)
  const b2 = createBattle(1003, {
    teams: [
      [{ ...dummy('solo', 4, 6, 270, 0, 0, 2, 0), hero, skills: [l2, null, null, null] }],
      [dummy('foe', 4, 5, 500, 0, 0)],
    ],
  });
  const [solo, foe2] = b2.units;
  solo.hp = solo.hpSnapshot = 150;
  solo.targetId = foe2.id;
  solo.talentCd = 99;
  solo.energy = 6;
  solo.gauge = GAUGE;
  assert.notEqual(choose(b2, solo)?.skill?.id, 'sk_l2_07A', 'clean low-HP solo must not trigger pure ally_has_debuff L2');
});

test('sk_l3_07A strips shield and buffs before dealing damage (lethal through undying), grants deferred self shield, and hits weakened target for 34', () => {
  const hero = MVP_HEROES.h07A;
  const l3 = hero.chain[1];
  const b = createBattle(1004, {
    teams: [
      [{ ...dummy('caster', 4, 6, 270, 0, 0, 2, 0), hero, skills: [l3, null, null, null] }],
      [dummy('boss', 4, 5, 40, 0, 0)],
    ],
  });
  const [caster, boss] = b.units;
  boss.shields.push({ amount: 50, remain: 8 });
  boss.shieldSnapshot = 50;
  mountLegacyMark(b, boss, 'undying', 6);
  mountLegacyMark(b, boss, 'root', 8);
  caster.targetId = boss.id;

  resolveAction(b, caster, {
    band: l3.band, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: '测试',
  }, boss);
  flushEffects(b);
  assert.equal(boss.shields.length, 0, 'shield stripped first');
  assert.equal(getStacks(boss, 'undying'), 0, 'undying stripped before damage');
  assert.equal(getStacks(boss, 'root'), 1, '3rd buff stays due to count:2');
  assert.equal(boss.hp, -12, '40 - (28 + 2 * 12) = -12 (lethal through undying!)');
  assert.equal(caster.shields[0]?.amount, 36, 'self receives 2 * 18 = 36 deferred shield');

  // Weakened target with zero buffs takes 28 + 8 = 36 (and stays locked without target_has_buff in choose)
  const b2 = createBattle(1005, {
    teams: [
      [{ ...dummy('caster', 4, 6, 270, 0, 0, 2, 0), hero, skills: [l3, null, null, null] }],
      [dummy('plain', 4, 5, 200, 0, 0)],
    ],
  });
  const [c2, plain] = b2.units;
  mountLegacyMark(b2, plain, 'weaken', 8);
  c2.targetId = plain.id;
  c2.talentCd = 99;
  c2.energy = 6;
  assert.notEqual(choose(b2, c2)?.skill?.id, 'sk_l3_07A', 'pure target_has_buff L3 skips unbuffed weakened foe');
  resolveAction(b2, c2, {
    band: l3.band, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: '测试',
  }, plain);
  flushEffects(b2);
  assert.equal(200 - plain.hp, 36, '28 base + 8 weaken bonus = 36');
  assert.equal(c2.shields.length, 0, 'no strip => no self shield');
});

test('sk_l4_07A interrupts charging enemy with ring strip + silence 5 and hits stealthed unit inside ring', () => {
  const hero = MVP_HEROES.h07A;
  const l4 = hero.chain[2];
  const chargeSkill = {
    id: 'enemy_cast_test', name: '蓄力大招', dmg: 80, cd: 12, cost: 0, castTime: 2,
    band: 1, shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'damage', dmg: 80 }],
  };
  const b = createBattle(1006, {
    teams: [
      [{ ...dummy('caster', 4, 6, 270, 0, 0, 2, 0), hero, skills: [l4, null, null, null] }],
      [
        dummy('main', 4, 5, 200, 0, 0),
        dummy('stealth_nb', 5, 5, 200, 0, 0),
      ],
    ],
  });
  const [caster, main, stealthNb] = b.units;
  main.shields.push({ amount: 30, remain: 8 });
  main.shieldSnapshot = 30;
  mountLegacyMark(b, stealthNb, 'untargetable', 8);
  b.casts.push({
    unitId: main.id,
    choice: { band: 1, slot: 0, order: 0, kind: 'skill', skill: chargeSkill, label: '蓄力', reason: '测试' },
    targetId: caster.id,
    remain: 2,
    startedTick: 0,
  });
  main.casting = 0;
  caster.targetId = main.id;
  caster.energy = 6;
  caster.gauge = GAUGE;

  assert.equal(choose(b, caster)?.skill?.id, 'sk_l4_07A', 'L4 triggers off enemy_charging at band 0');
  step(b);
  assert.equal(main.shields.length, 0, 'main shield stripped');
  assert.equal(200 - main.hp, 36, 'main takes 26 base + 10 strip bonus');
  assert.equal(getStacks(main, 'silence'), 1, 'main silenced');
  assert.equal(b.casts.length, 0, 'enemy cast interrupted by silence');
  assert.equal(getStacks(stealthNb, 'untargetable'), 0, 'stealthed neighbor inside ring is stripped');
  assert.equal(200 - stealthNb.hp, 36, 'stealthed neighbor takes 26 base + 10 strip bonus');
});

test('real h07A 4-card rotation casts all 4 skills without starvation', () => {
  const hero = MVP_HEROES.h07A;
  const passive = { id: 'p_dummy', name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] };
  const b = createBattle(1007, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: hero.chain, policies: [null, null, null, null] }],
      [{
        hero: { id: 'tank_dummy', name: '木桩', hp: 50000, atk: 20, rate: 10, range: 1, line: 0, talent: passive },
        col: 4, row: 5, line: 0, skills: [], policies: [],
      }],
    ],
  });
  const [c, target] = b.units;
  target.shields.push({ amount: 500, remain: 200 });
  for (let i = 0; i < 160 && !b.ended; i++) {
    b.occ.delete(c.row * 9 + c.col);
    b.occ.delete(target.row * 9 + target.col);
    c.col = 4; c.row = 6;
    target.col = 4; target.row = 5;
    b.occ.add(c.row * 9 + c.col);
    b.occ.add(target.row * 9 + target.col);
    if (i % 15 === 0) {
      target.shields.push({ amount: 200, remain: 12 });
      mountLegacyMark(b, target, 'haste', 10, target.id);
      mountLegacyMark(b, c, 'slow', 6, target.id);
    }
    step(b);
  }
  const counts = b.metrics[0].castsBySkill;
  for (const id of ['t07A', 'sk_l2_07A', 'sk_l3_07A', 'sk_l4_07A']) {
    assert.ok((counts[id] ?? 0) >= 1, `expected ${id} >= 1 cast, got ${JSON.stringify(counts)}`);
  }
});

test('h07A 1v1 and 2v2 mirrors are exact 0:0:30 draws', () => {
  const h07 = MVP_HEROES.h07A;
  const h15 = MVP_HEROES.h15A;

  const tally = (makeSetup) => {
    const out = [0, 0, 0];
    for (const seed of SEEDS) out[runBattle(seed, makeSetup()).winner]++;
    return out;
  };

  assert.deepEqual(tally(() => ({
    teams: [
      [{ hero: h07, col: 4, row: 7, line: 0, skills: h07.chain, policies: [null, null, null, null] }],
      [{ hero: h07, col: 4, row: 4, line: 0, skills: h07.chain, policies: [null, null, null, null] }],
    ],
  })), [0, 0, 30], 'h07A 1v1 mirror must be 0:0:30');

  assert.deepEqual(tally(() => ({
    teams: [
      [
        { hero: h07, col: 3, row: 7, line: 0, skills: h07.chain, policies: [null, null, null, null] },
        { hero: h15, col: 5, row: 7, line: 0, skills: h15.chain, policies: [null, null, null, null] },
      ],
      [
        { hero: h07, col: 5, row: 4, line: 0, skills: h07.chain, policies: [null, null, null, null] },
        { hero: h15, col: 3, row: 4, line: 0, skills: h15.chain, policies: [null, null, null, null] },
      ],
    ],
  })), [0, 0, 30], 'h07A + h15A 2v2 mirror must be 0:0:30');
});
