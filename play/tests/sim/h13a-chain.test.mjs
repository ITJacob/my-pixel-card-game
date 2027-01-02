import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, choose, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import { effectiveSkillForBranch } from '../../.test-dist/sim/targeting.js';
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

test('h13A Wheel of Fortune literals, describe text, passive L2, visual profile, shop progression, and catalog counts', () => {
  const hero = MVP_HEROES.h13A;
  assert.equal(hero.id, 'h13A');
  assert.equal(hero.name, '星轨庄家·命轮');
  assert.equal(hero.faction, '派系·陆');
  assert.equal(hero.hp, 215);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 4);
  assert.equal(hero.line, 1);

  assert.equal(hero.talent.id, 't13A');
  assert.equal(hero.talent.name, '拨动命轮');
  assert.equal(hero.talent.branches.length, 3);
  assert.equal(hero.talent.branches[2].resetCadence, true);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_13A');
  assert.ok(l2.passive && l2.passive.stats?.startEnergy === 1 && l2.passive.stats?.startGauge === 15 && l2.passive.trigger === 'on_damaged');
  assert.equal(l3.id, 'sk_l3_13A');
  assert.equal(l4.id, 'sk_l4_13A');
  assert.equal(l4.castTime, 1);
  assert.equal(l4.branches.length, 2);
  assert.equal(l4.branches[0].resetCadence, true);
  assert.equal(l4.branches[1].resetCadence, true);

  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    const maxLen = (sk.branches?.length ?? 0) >= 3 ? 360 : 280;
    assert.ok(text.length <= maxLen, `${sk.id} describe length ${text.length}: ${text}`);
    assert.doesNotMatch(text, /间隔|影辉|1 环|六邻域|pierceShield|resetCadence|skipSelfSlot|量表 \+0/);
  }
  assert.match(describeSkill(hero.talent), /迅捷/);
  assert.match(describeSkill(hero.talent), /易伤/);
  assert.match(describeSkill(hero.talent), /释放后清空节拍/);
  assert.match(describeSkill(l2), /^被动 · /);
  assert.match(describeSkill(l2), /开局能量 \+1/);
  assert.match(describeSkill(l2), /节拍 \+1/);
  assert.match(describeSkill(l3), /剥离/);
  assert.match(describeSkill(l3), /虚弱/);
  assert.match(describeSkill(l3), /量表 -20/);
  assert.match(describeSkill(l4), /净化/);
  assert.match(describeSkill(l4), /45 点生命/);
  assert.match(describeSkill(l4), /无视护盾/);
  assert.match(describeSkill(l4), /吟唱 1 拍/);

  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '易伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '虚弱' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '眩晕' && item.role === 'apply'));
  assert.deepEqual(unitVisualProfile('h13A', 0, 0), { color: 0x3e628f, shape: 'star' });

  assert.equal(Object.keys(MVP_HEROES).length, 33);
  assert.equal(CODEX_CATALOG.length, 158);
  assert.equal(PLAYABLE_CATALOG.length, 127);
  assert.equal(STATUS_LIST.length, 12);

  const run = createRun(701);
  run.roster.h13A = createHeroState('h13A', 0);
  const s0 = chainEligibleIds(run, 'h13A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_13A') && !s0.has('sk_l3_13A') && !s0.has('sk_l4_13A'));
  run.roster.h13A.slots = ['sk_l2_13A', null, null, null];
  assert.ok(chainEligibleIds(run, 'h13A', PLAYABLE_CATALOG).has('sk_l3_13A'));
  run.roster.h13A.slots = ['sk_l2_13A', 'sk_l3_13A', null, null];
  assert.ok(chainEligibleIds(run, 'h13A', PLAYABLE_CATALOG).has('sk_l4_13A'));
});

test('t13A cycles 3 signs (吉签 -> 厄签 -> 启签 -> reset to 0) and passive sk_l2_13A grants start stats + on_damaged trigger', () => {
  const hero = MVP_HEROES.h13A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1301, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1000, 10, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  assert.equal(h.energy, 4, 'passive startEnergy +1');
  assert.equal(h.gauge, 15, 'passive startGauge +15');

  // Sign 1: cadence 0 -> omen_lucky
  h.targetId = e.id;
  h.gauge = 75;
  h.cd = [99, 99, 99];
  const c0 = choose(b, h);
  assert.equal(c0.branchId, 'omen_lucky');
  resolveAction(b, h, c0, e);
  flushEffects(b);
  assert.equal(getStacks(h, 'haste'), 1);
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 24);
  assert.equal(h.cadence, 1);

  // Sign 2: cadence 1 -> omen_ill
  h.talentCd = 0;
  h.energy = 6;
  e.shields.push({ amount: 50, remain: 20 });
  e.gauge = 30;
  const c1 = choose(b, h);
  assert.equal(c1.branchId, 'omen_ill');
  const hp1 = e.hp;
  resolveAction(b, h, c1, e);
  flushEffects(b);
  assert.equal(hp1 - e.hp, 18, 'omen_ill pierces shield');
  assert.equal(e.shields[0].amount, 50);
  assert.equal(getStacks(e, 'vulnerable'), 1);
  assert.equal(getStacks(e, 'slow'), 1);
  assert.equal(e.gauge, 12);
  assert.equal(h.cadence, 2);

  // Sign 3: cadence 2 -> omen_fate (resets cadence to 0, +2 energy)
  h.talentCd = 0;
  h.energy = 4;
  const c2 = choose(b, h);
  assert.equal(c2.branchId, 'omen_fate');
  const hp2 = e.hp;
  resolveAction(b, h, c2, e);
  flushEffects(b);
  assert.equal(hp2 - e.hp, Math.round(28 * 1.25), 'vulnerable bonus on omen_fate');
  assert.equal(h.energy, 4, '4 - 2 + 2 = 4');
  assert.equal(h.cadence, 0, 'branch resetCadence clears cadence back to 0');

  // Passive on_damaged grants 20 shield + 20 gauge + 1 cadence
  h.cd[0] = 0;
  h.shields = [];
  h.gauge = 10;
  dealDamage(b, e, h, 10);
  flushEffects(b);
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 20);
  assert.equal(h.gauge, 30);
  assert.equal(h.cadence, 1);
});

test('sk_l3_13A strips shield for 36 + weaken + gauge -20; sk_l4_13A runs both fate_reboot and fate_verdict branches', () => {
  const hero = MVP_HEROES.h13A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1302, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1000, 10, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  h.targetId = e.id;
  e.shields.push({ amount: 50, remain: 20 });
  e.gauge = 40;
  const hp0 = e.hp;
  resolveAction(b, h, { band: 2, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(e.shields.length, 0, 'L3 strips shield');
  assert.equal(hp0 - e.hp, 36, '24 + 12 = 36');
  assert.equal(getStacks(e, 'weaken'), 1);
  assert.equal(e.gauge, 20);

  // L4 branch 1: fate_reboot when HP < 50%
  h.hp = 90;
  h.cadence = 2;
  h.talentCd = 8;
  h.cd = [0, 8, 0];
  h.shields = [];
  h.gauge = 10;
  mountLegacyMark(b, h, 'vulnerable', 10, e.id);
  const rebootSkill = effectiveSkillForBranch(l4, l4.branches[0]);
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: rebootSkill, label: l4.name, reason: 'test' }, h);
  flushEffects(b);
  assert.equal(getStacks(h, 'vulnerable'), 0, 'reboot cleanses debuff');
  assert.equal(h.hp, 135, '90 + 45 heal');
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 36);
  assert.equal(h.gauge, 55);
  assert.equal(h.talentCd, 2, 'talent cd reduced by 6');
  assert.equal(h.cd[1], 2, 'L3 cd reduced by 6');
  assert.equal(h.cadence, 0, 'reboot resets cadence');

  // L4 branch 2: fate_verdict when healthy and cadence >= 2
  h.hp = 215;
  h.cadence = 2;
  e.energy = 5;
  e.gauge = 45;
  e.shields.push({ amount: 50, remain: 20 });
  mountLegacyMark(b, e, 'vulnerable', 10, h.id);
  const verdictSkill = effectiveSkillForBranch(l4, l4.branches[1]);
  const hpV = e.hp;
  resolveAction(b, h, { band: 0, slot: 2, order: 1, kind: 'skill', skill: verdictSkill, label: l4.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(hpV - e.hp, Math.round((48 + 14) * 1.25), 'verdict deals vulnerable bonus + multiplier piercing shield');
  assert.equal(e.shields[0].amount, 50);
  assert.equal(e.gauge, 10);
  assert.equal(e.energy, 2);
  assert.equal(getStacks(e, 'stun'), 1);
  assert.equal(h.cadence, 0);
});

test('archived onKillReset engine trigger remains intact for future sniper/executioner heroes', () => {
  const execSkill = {
    id: 'syn_exec_reset', name: '终局清台', band: 0, cd: 16, cost: 4,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' },
    resetCadence: true,
    onKillReset: { resetCd: true, refundEnergy: 4, setCadence: 3 },
    effects: [{ type: 'damage', dmg: 100, pierceShield: true }],
  };
  const b = createBattle(1303, {
    teams: [
      [dummy('sniper', 4, 7, 500, 0, 1, 4, 0)],
      [dummy('low', 4, 5, 40, 0, 0, 1, 0)],
    ],
  });
  const [sniper, low] = b.units;
  sniper.energy = 6;
  sniper.cd = [16, 0, 0];
  resolveAction(b, sniper, { band: 0, slot: 0, order: 0, kind: 'skill', skill: execSkill, label: 'exec', reason: 'test' }, low);
  flushEffects(b);
  assert.equal(sniper.cd[0], 0);
  assert.equal(sniper.energy, 6, '6 - 4 cost + 4 refund = 6');
  assert.equal(sniper.cadence, 3);
});

test('h13A 300-tick rotation fires all active skills identically across 6 slot orders and 30-seed mirrors hold 0:0:30', () => {
  const hero = MVP_HEROES.h13A;
  const [l2, l3, l4] = hero.chain;
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  let baseline = null;
  for (const perm of perms) {
    const skills = [hero.chain[perm[0]], hero.chain[perm[1]], hero.chain[perm[2]], null];
    const b = createBattle(1304, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills, policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 4000, 10, 0, 1, 14)],
      ],
    });
    for (let i = 0; i < 300; i++) step(b);
    const c = b.metrics[0].castsBySkill;
    const row = { t13A: c.t13A ?? 0, l3: c.sk_l3_13A ?? 0, l4: c.sk_l4_13A ?? 0 };
    if (!baseline) {
      baseline = row;
      assert.ok(row.t13A > 0 && row.l3 > 0 && row.l4 > 0, JSON.stringify(row));
    } else {
      assert.deepEqual(row, baseline);
    }
  }
  console.log('H13A_ROTATION_300T', JSON.stringify(baseline));

  const res1 = { 0: 0, 1: 0, 2: 0 };
  const res2 = { 0: 0, 1: 0, 2: 0 };
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 4, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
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
