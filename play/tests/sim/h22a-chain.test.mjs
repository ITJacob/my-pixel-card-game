import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MORPH_ATK_BONUS, MORPH_BLOCK, MORPH_RANGE, MVP_HEROES, SEEDS, STATUS_LIST,
  createBattle, describeSkill, effectiveAtk, effectiveRange, effectiveSkillForBranch, getStacks,
  mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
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

test('h22A full chain literals, describe text, badges, visual profile, shop progression, and catalog counts (24/131/100/31/72/11)', () => {
  const hero = MVP_HEROES.h22A;
  assert.equal(hero.id, 'h22A');
  assert.equal(hero.name, '链枷狼首·借形');
  assert.equal(hero.faction, '派系·玖');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 280);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);

  assert.equal(hero.talent.id, 't22A');
  assert.equal(hero.talent.name, '解枷化狼');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 10);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_22A');
  assert.equal(l2.name, '血爪与链枷');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 9);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_22A');
  assert.equal(l3.name, '撕喉与缚锁');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_22A');
  assert.equal(l4.name, '满月狂嚎');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);
  assert.equal(l4.cost, 4);
  assert.equal(l4.shape, 'cone');
  assert.equal(l4.length, 2);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /巨兽变身/);
  assert.match(dTalent, /归契/);
  assert.match(dTalent, /量表 \+12/);
  assert.match(dL2, /回复 20 点生命/);
  assert.match(dL2, /重伤/);
  assert.match(dL2, /拉拽 1 格/);
  assert.match(dL3, /32 点伤害/);
  assert.match(dL3, /碎甲/);
  assert.match(dL3, /围困/);
  assert.match(dL3, /22 点护盾/);
  assert.match(dL4, /扇面/);
  assert.match(dL4, /28 点伤害/);
  assert.match(dL4, /眩晕.*4 拍/);
  assert.match(dL4, /回复 22 点生命/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /st_morph|morph_rest|wound|brittle|snare|stun|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '巨兽变身' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '归契' && item.role === 'read'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '重伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '碎甲' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '围困' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '眩晕' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h22A', 0, 0), { color: 0x7c3e4c, shape: 'fang' });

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

  const run = createRun(1220);
  run.roster.h22A = createHeroState('h22A', 1);
  const s0 = chainEligibleIds(run, 'h22A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_22A') && !s0.has('sk_l3_22A') && !s0.has('sk_l4_22A'));
  run.roster.h22A.slots = ['sk_l2_22A', null, null, null];
  const s1 = chainEligibleIds(run, 'h22A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_22A') && s1.has('sk_l3_22A') && !s1.has('sk_l4_22A'));
  run.roster.h22A.slots = ['sk_l2_22A', 'sk_l3_22A', null, null];
  assert.ok(chainEligibleIds(run, 'h22A', PLAYABLE_CATALOG).has('sk_l4_22A'));
});

test('h22A morph lifecycle: t22A mounts st_morph (range 3->1, atk 11->18, block -3, gauge +12) and bare h22A respects 10-tick morph_rest', () => {
  const b = createBattle(1221, {
    teams: [
      [{ hero: MVP_HEROES.h22A, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 600, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  h.gauge = 0;
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: MVP_HEROES.h22A.talent, label: '解枷化狼', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(h, 'morph'), 1);
  assert.equal(effectiveRange(h), MORPH_RANGE);
  assert.equal(effectiveAtk(h), 11 + MORPH_ATK_BONUS);
  assert.equal(MORPH_BLOCK, 3);
  assert.equal(h.gauge, 12);
  assert.equal(dealDamage(b, e, h, 10), 7, 'flat block -3');

  const b2 = createBattle(1222, {
    teams: [
      [{ hero: MVP_HEROES.h22A, col: 4, row: 7, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 1500, 0, 0, 1, 0)],
    ],
  });
  const [h2] = b2.units;
  const talentTicks = [];
  for (let t = 0; t < 80 && !b2.ended; t++) {
    step(b2);
    for (const ev of b2.log) {
      if (ev.tick === b2.tick && ev.type === 'ActionResolved' && ev.unitId === h2.id && ev.skillId === 't22A') {
        talentTicks.push(b2.tick);
      }
    }
  }
  assert.ok(talentTicks.length >= 2, `expected >=2 morph casts in 80 ticks, got ${talentTicks.join(',')}`);
  for (let i = 1; i < talentTicks.length; i++) {
    assert.ok(talentTicks[i] - talentTicks[i - 1] >= 28, `morph_rest must prevent immediate re-morph (${talentTicks.join(',')})`);
  }
});

test('h22A L2, L3, and L4 dual-form branches match approved literals', () => {
  const hero = MVP_HEROES.h22A;
  const [l2, l3, l4] = hero.chain;

  // L2 beast_claw: ring 1 18/target + self heal 20
  const b1 = createBattle(1223, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0), dummy('e1', 5, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h1, e1a, e1b] = b1.units;
  h1.hp = 150;
  mountStatus(b1, h1, 'st_morph');
  const l2Beast = effectiveSkillForBranch(l2, l2.branches.find((br) => br.id === 'beast_claw'));
  resolveAction(b1, h1, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2Beast, branchId: 'beast_claw', label: l2.name, reason: 'test' }, e1a);
  flushEffects(b1);
  assert.equal(500 - e1a.hp, 18);
  assert.equal(500 - e1b.hp, 18);
  assert.equal(h1.hp, 170, 'self heal +20');

  // L2 human_flail: 20 dmg + wound 6 + pull 1
  const b2 = createBattle(1224, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, skills: [l2, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h2, e2] = b2.units;
  const startRow = e2.row;
  const l2Human = effectiveSkillForBranch(l2, l2.branches.find((br) => br.id === 'human_flail'));
  resolveAction(b2, h2, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2Human, branchId: 'human_flail', label: l2.name, reason: 'test' }, e2);
  flushEffects(b2);
  assert.equal(500 - e2.hp, 20);
  assert.equal(getStacks(e2, 'wound'), 1);
  assert.ok(e2.row > startRow, 'enemy pulled 1 hex closer');

  // L3 beast_bite: 32 (+12 vs wound = 44) + brittle 6
  const b3 = createBattle(1225, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h3, e3] = b3.units;
  mountStatus(b3, h3, 'st_morph');
  mountLegacyMark(b3, e3, 'wound', 6);
  const l3Beast = effectiveSkillForBranch(l3, l3.branches.find((br) => br.id === 'beast_bite'));
  resolveAction(b3, h3, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3Beast, branchId: 'beast_bite', label: l3.name, reason: 'test' }, e3);
  flushEffects(b3);
  assert.equal(500 - e3.hp, 44, '32 + 12 wound bonus = 44');
  assert.equal(getStacks(e3, 'brittle'), 1);

  // L3 human_bind: 22 dmg + snare 6 + self shield 22
  const b4 = createBattle(1226, {
    teams: [
      [{ hero, col: 4, row: 8, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h4, e4] = b4.units;
  const l3Human = effectiveSkillForBranch(l3, l3.branches.find((br) => br.id === 'human_bind'));
  resolveAction(b4, h4, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3Human, branchId: 'human_bind', label: l3.name, reason: 'test' }, e4);
  flushEffects(b4);
  assert.equal(500 - e4.hp, 22);
  assert.equal(getStacks(e4, 'snare'), 1);
  assert.equal(h4.shields.reduce((s, sh) => s + sh.amount, 0), 22);

  // L4 cone: 28/target + stun 4 + self heal 22
  const b5 = createBattle(1227, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0), dummy('e1', 4, 4, 500, 0, 0, 1, 0)],
    ],
  });
  const [h5, e5a, e5b] = b5.units;
  h5.hp = 150;
  mountStatus(b5, h5, 'st_morph');
  resolveAction(b5, h5, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e5a);
  flushEffects(b5);
  assert.equal(500 - e5a.hp, 28);
  assert.equal(500 - e5b.hp, 28);
  assert.equal(getStacks(e5a, 'stun'), 1);
  assert.equal(getStacks(e5b, 'stun'), 1);
  assert.equal(h5.hp, 172, 'self heal +22');
});

test('h22A full chain 300-tick rotation hits all 4 skills and both forms, and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h22A;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1228, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 3000, 0, 0, 1, 0), dummy('e1', 4, 4, 3000, 0, 0, 1, 0)],
      ],
    });
    const counts = { t22A: 0, sk_l2_22A: 0, sk_l3_22A: 0, sk_l4_22A: 0 };
    const branches = { beast_claw: 0, human_flail: 0, beast_bite: 0, human_bind: 0 };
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
          if (ev.skillId === 'sk_l2_22A') branches[wasMorphed ? 'beast_claw' : 'human_flail']++;
          if (ev.skillId === 'sk_l3_22A') branches[wasMorphed ? 'beast_bite' : 'human_bind']++;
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
  console.log('H22A_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.counts.t22A > 0, 'talent must cast');
  assert.ok(base.counts.sk_l2_22A > 0, 'L2 must cast');
  assert.ok(base.counts.sk_l3_22A > 0, 'L3 must cast');
  assert.ok(base.counts.sk_l4_22A > 0, 'L4 must cast');
  assert.ok(base.branches.beast_claw > 0 && base.branches.human_flail > 0, 'both L2 branches must fire');
  assert.ok(base.branches.beast_bite > 0 && base.branches.human_bind > 0, 'both L3 branches must fire');
  assert.ok(base.morphTicks > 0 && base.restTicks > 0, 'both morph and morph_rest must be active');
  for (const perm of perms.slice(1)) {
    const r = runChain(perm);
    assert.deepEqual(r.counts, base.counts, 'all 6 slot orders identical');
    assert.deepEqual(r.branches, base.branches, 'all 6 slot orders branch counts identical');
  }
});

test('h22A 1v1 and 2v2 (with h21A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h22A;
  const ally2 = MVP_HEROES.h21A;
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
  assert.deepEqual(mirror1, [0, 0, 30], `h22A 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h22A 2v2 mirror expected 0:0:30, got ${mirror2.join(':')}`);
});
