import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MORPH_ATK_BONUS, MORPH_BLOCK, MORPH_RANGE, MVP_HEROES, SEEDS, STATUS_LIST,
  createBattle, describeSkill, effectiveAtk, effectiveRange, effectiveSkillForBranch, getStacks,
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

test('h10A full chain literals, describe text, morph badges, visual profile, shop progression, and catalog counts (13/79/48/39/31/6)', () => {
  const hero = MVP_HEROES.h10A;
  assert.equal(hero.id, 'h10A');
  assert.equal(hero.name, '当铺大盗·借形');
  assert.equal(hero.faction, '派系·肆');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 280);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);

  assert.equal(hero.talent.id, 't10A');
  assert.equal(hero.talent.name, '典躯借形');
  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_10A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l3.id, 'sk_l3_10A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 9);
  assert.equal(l4.id, 'sk_l4_10A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 22);
  assert.equal(l4.shape, 'cone');
  assert.equal(l4.length, 2);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /巨兽变身/);
  assert.match(dTalent, /归契/);
  assert.match(dTalent, /射程切为 1 格/);
  assert.match(dTalent, /攻击 \+7/);
  assert.match(dTalent, /固定减 3/);
  assert.match(dTalent, /能量 \+2/);
  assert.match(dL2, /护盾/);
  assert.match(dL2, /易伤/);
  assert.match(dL2, /量表 \+15/);
  assert.match(dL3, /壁咚/);
  assert.match(dL3, /虚弱/);
  assert.match(dL3, /能量 -2/);
  assert.match(dL4, /扇面/);
  assert.match(dL4, /30 点伤害/);
  assert.match(dL4, /眩晕.*4 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.doesNotMatch(text, /morph_rest|st_morph|wallSlam|vulnerable|weaken|量表 \+0/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '巨兽变身' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '归契' && item.role === 'read'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '易伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '虚弱' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '眩晕' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h10A', 0, 0), { color: 0x4d6b7a, shape: 'crescent' });

  assert.equal(Object.keys(MVP_HEROES).length, 22);
  assert.equal(CODEX_CATALOG.length, 125);
  assert.equal(PLAYABLE_CATALOG.length, 94);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);
  assert.ok(STATUS_LIST.some((s) => s.id === 'st_morph' && s.duration === 18 && s.trigger === 'on_expire'));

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

test('st_morph switches range/atk, applies flat block -3 (min 1, not dot/reflect), is non-dispellable, and triggers morph_rest + energy +2 on expire', () => {
  const b = createBattle(1001, {
    teams: [
      [{ hero: MVP_HEROES.h10A, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 600, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  assert.equal(effectiveRange(h), 3);
  assert.equal(effectiveAtk(h), 11);

  mountStatus(b, h, 'st_morph');
  assert.equal(getStacks(h, 'morph'), 1);
  assert.equal(effectiveRange(h), MORPH_RANGE);
  assert.equal(effectiveAtk(h), 11 + MORPH_ATK_BONUS);
  assert.equal(MORPH_BLOCK, 3);

  // Flat block -3 on direct damage, min 1; reflect/dot unaffected
  assert.equal(dealDamage(b, e, h, 10), 7, '10 - 3 = 7');
  assert.equal(dealDamage(b, e, h, 2), 1, 'min 1');
  assert.equal(dealDamage(b, e, h, 10, true), 10, 'reflect bypasses morph block');
  assert.equal(dealDamage(b, e, h, 10, false, true), 10, 'dot bypasses morph block');

  // Non-dispellable: strip cannot remove morph
  const stripSkill = MVP_HEROES.h07A.chain[1];
  resolveAction(b, e, { band: 3, slot: 0, order: 0, kind: 'skill', skill: stripSkill, label: '逆向拆解', reason: 'test' }, h);
  flushEffects(b);
  assert.equal(getStacks(h, 'morph'), 1, 'morph cannot be stripped');

  // Expire triggers morph_rest (10 ticks) and +2 energy
  h.energy = 4;
  const st = h.statuses.find((s) => s.id === 'st_morph');
  st.remain = 0;
  b.pendingTriggers.push({ kind: 'on_expire', holderId: h.id, attackerId: null, statusId: 'st_morph', stacks: 1 });
  flushTriggers(b);
  assert.equal(getStacks(h, 'morph'), 0);
  assert.equal(effectiveRange(h), 3);
  assert.equal(effectiveAtk(h), 11);
  assert.equal(getStacks(h, 'morph_rest'), 1);
  assert.equal(h.statuses.find((s) => s.category === 'morph_rest')?.remain, 10);
  assert.equal(h.energy, 6);

  // Non-cleanseable: cleanse cannot remove morph_rest
  const cleanseSkill = MVP_HEROES.h07A.chain[0];
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: cleanseSkill, label: '越权清洗', reason: 'test' }, h);
  flushEffects(b);
  assert.equal(getStacks(h, 'morph_rest'), 1, 'morph_rest cannot be cleansed');
});

test('bare h10A respects morph_rest window after basic attacks reset talentCd', () => {
  const b = createBattle(1002, {
    teams: [
      [{ hero: MVP_HEROES.h10A, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 1500, 0, 0, 1, 0)],
    ],
  });
  const [h] = b.units;
  const talentTicks = [];
  for (let t = 0; t < 80 && !b.ended; t++) {
    step(b);
    for (const ev of b.log) {
      if (ev.tick === b.tick && ev.type === 'ActionResolved' && ev.unitId === h.id && ev.skillId === 't10A') {
        talentTicks.push(b.tick);
      }
    }
  }
  assert.ok(talentTicks.length >= 2, `expected >=2 morph casts in 80 ticks, got ${talentTicks.join(',')}`);
  for (let i = 1; i < talentTicks.length; i++) {
    assert.ok(talentTicks[i] - talentTicks[i - 1] >= 28, `morph_rest must prevent immediate re-morph (${talentTicks.join(',')})`);
  }
});

test('L2, L3, and L4 branch behaviors match approved literals', () => {
  const hero = MVP_HEROES.h10A;
  const [l2, l3, l4] = hero.chain;

  // L2 human branch: 20 dmg + vulnerable 8 + self gauge +15
  const b1 = createBattle(1011, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h1, e1] = b1.units;
  h1.gauge = 0;
  const l2Human = effectiveSkillForBranch(l2, l2.branches.find((br) => br.id === 'human_mark'));
  resolveAction(b1, h1, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2Human, branchId: 'human_mark', label: l2.name, reason: 'test' }, e1);
  flushEffects(b1);
  assert.equal(500 - e1.hp, 20);
  assert.equal(getStacks(e1, 'vulnerable'), 1);
  assert.equal(h1.gauge, 15);

  // L2 beast branch: ring 1 18/target + self shield 26
  const b2 = createBattle(1012, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0), dummy('e1', 5, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h2, e2a, e2b] = b2.units;
  mountStatus(b2, h2, 'st_morph');
  const l2Beast = effectiveSkillForBranch(l2, l2.branches.find((br) => br.id === 'beast_sweep'));
  resolveAction(b2, h2, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2Beast, branchId: 'beast_sweep', label: l2.name, reason: 'test' }, e2a);
  flushEffects(b2);
  assert.equal(500 - e2a.hp, 18);
  assert.equal(500 - e2b.hp, 18);
  assert.equal(h2.shields.reduce((s, sh) => s + sh.amount, 0), 26);

  // L3 human branch: 24 dmg + weaken 8 + energy -2
  const b3 = createBattle(1013, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h3, e3] = b3.units;
  e3.energy = 6;
  const l3Human = effectiveSkillForBranch(l3, l3.branches.find((br) => br.id === 'human_tax'));
  resolveAction(b3, h3, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3Human, branchId: 'human_tax', label: l3.name, reason: 'test' }, e3);
  flushEffects(b3);
  assert.equal(500 - e3.hp, 24);
  assert.equal(getStacks(e3, 'weaken'), 1);
  assert.equal(e3.energy, 4);

  // L3 beast branch: 32 dmg + push wallSlam (+14 & stun 4)
  const b4 = createBattle(1014, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0), dummy('b1', 3, 4, 500, 0, 0, 1, 0), dummy('b2', 4, 4, 500, 0, 0, 1, 0), dummy('b3', 3, 5, 500, 0, 0, 1, 0), dummy('b4', 5, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h4, e4] = b4.units;
  mountStatus(b4, h4, 'st_morph');
  const l3Beast = effectiveSkillForBranch(l3, l3.branches.find((br) => br.id === 'beast_ram'));
  resolveAction(b4, h4, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3Beast, branchId: 'beast_ram', label: l3.name, reason: 'test' }, e4);
  flushEffects(b4);
  assert.equal(500 - e4.hp, 46, '32 + 14 wallSlam = 46');
  assert.equal(getStacks(e4, 'stun'), 1);

  // L4 cone: 30/target + stun 4
  const b5 = createBattle(1015, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0), dummy('e1', 4, 4, 500, 0, 0, 1, 0)],
    ],
  });
  const [h5, e5a, e5b] = b5.units;
  mountStatus(b5, h5, 'st_morph');
  resolveAction(b5, h5, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e5a);
  flushEffects(b5);
  assert.equal(500 - e5a.hp, 30);
  assert.equal(500 - e5b.hp, 30);
  assert.equal(getStacks(e5a, 'stun'), 1);
  assert.equal(getStacks(e5b, 'stun'), 1);
});

test('h10A full chain 300-tick rotation hits all 4 skills and both forms, and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h10A;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1020, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 3000, 0, 0, 1, 0), dummy('e1', 4, 4, 3000, 0, 0, 1, 0)],
      ],
    });
    const counts = { t10A: 0, sk_l2_10A: 0, sk_l3_10A: 0, sk_l4_10A: 0 };
    const branches = { beast_sweep: 0, human_mark: 0, beast_ram: 0, human_tax: 0 };
    let morphTicks = 0;
    let restTicks = 0;
    const h = b.units[0];
    for (let t = 0; t < 300 && !b.ended; t++) {
      const wasMorphed = getStacks(h, 'morph') > 0;
      step(b);
      if (getStacks(h, 'morph') > 0) morphTicks++;
      if (getStacks(h, 'morph_rest') > 0) restTicks++;
      for (const ev of b.log) {
        if (ev.tick === b.tick && ev.type === 'ActionResolved' && ev.team === 0 && ev.skillId && ev.skillId in counts) {
          counts[ev.skillId]++;
          if (ev.skillId === 'sk_l2_10A') branches[wasMorphed ? 'beast_sweep' : 'human_mark']++;
          if (ev.skillId === 'sk_l3_10A') branches[wasMorphed ? 'beast_ram' : 'human_tax']++;
        }
      }
    }
    return { counts, branches, morphTicks, restTicks };
  };
  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  const base = runChain(perms[0]);
  console.log('H10A_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.counts.t10A > 0, 'talent must cast');
  assert.ok(base.counts.sk_l2_10A > 0, 'L2 must cast');
  assert.ok(base.counts.sk_l3_10A > 0, 'L3 must cast');
  assert.ok(base.counts.sk_l4_10A > 0, 'L4 must cast');
  assert.ok(base.branches.beast_sweep > 0 && base.branches.human_mark > 0, 'both L2 branches must fire');
  assert.ok(base.branches.beast_ram > 0 && base.branches.human_tax > 0, 'both L3 branches must fire');
  assert.ok(base.morphTicks > 0 && base.restTicks > 0, 'both morph and morph_rest must be active');
  for (const perm of perms.slice(1)) {
    const r = runChain(perm);
    assert.deepEqual(r.counts, base.counts, 'all 6 slot orders identical');
    assert.deepEqual(r.branches, base.branches, 'all 6 slot orders branch counts identical');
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
