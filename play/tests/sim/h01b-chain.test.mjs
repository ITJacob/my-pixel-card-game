import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  createBattle, describeSkill, effectiveSkillForBranch, getStacks, mountLegacyMark,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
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

test('h01B full chain literals, describe text, badges, visual profile, shop progression, and catalog counts (26/137/106/31/78/11)', () => {
  const hero = MVP_HEROES.h01B;
  assert.equal(hero.id, 'h01B');
  assert.equal(hero.name, '黄昏剑誓·双契');
  assert.equal(hero.faction, '派系·壹');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 225);
  assert.equal(hero.atk, 13);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 3);

  assert.equal(hero.talent.id, 't01B');
  assert.equal(hero.talent.name, '守誓·入静');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 9);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_01B');
  assert.equal(l2.name, '破誓·燃狂');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 9);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_01B');
  assert.equal(l3.name, '黄昏双刃');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_01B');
  assert.equal(l4.name, '暮光终裁');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 1);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /静谧姿态/);
  assert.match(dTalent, /22 点护盾/);
  assert.match(dTalent, /净化/);
  assert.match(dL2, /易伤/);
  assert.match(dL2, /狂怒姿态/);
  assert.match(dL3, /直线/);
  assert.match(dL3, /虚弱/);
  assert.match(dL3, /22 点护盾/);
  assert.match(dL4, /42 点无视护盾伤害/);
  assert.match(dL4, /20%/);
  assert.match(dL4, /静谧姿态/);
  assert.match(dL4, /24 点护盾/);
  assert.match(dL4, /吟唱 1 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /stance_calm|stance_fury|switch_stance|pierceShield|perMissingHpPct|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '静谧姿态' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '狂怒姿态' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '易伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '虚弱' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '静谧姿态' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h01B', 0, 0), { color: 0xd46a4e, shape: 'blade' });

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

  const run = createRun(1011);
  run.roster.h01B = createHeroState('h01B', 1);
  const s0 = chainEligibleIds(run, 'h01B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_01B') && !s0.has('sk_l3_01B') && !s0.has('sk_l4_01B'));
  run.roster.h01B.slots = ['sk_l2_01B', null, null, null];
  const s1 = chainEligibleIds(run, 'h01B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_01B') && s1.has('sk_l3_01B') && !s1.has('sk_l4_01B'));
  run.roster.h01B.slots = ['sk_l2_01B', 'sk_l3_01B', null, null];
  assert.ok(chainEligibleIds(run, 'h01B', PLAYABLE_CATALOG).has('sk_l4_01B'));
});

test('h01B stance mechanics: t01B calm+shield+cleanse, L2 calm->fury bonus, L3 dual branches, L4 missing-hp pierce + return calm + castTime=1', () => {
  const hero = MVP_HEROES.h01B;
  const [l2, l3, l4] = hero.chain;

  // t01B enters calm, grants shield 22, cleanses 1 debuff
  const b1 = createBattle(1012, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h1, e1] = b1.units;
  mountLegacyMark(b1, h1, 'weaken', 6);
  resolveAction(b1, h1, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e1);
  flushEffects(b1);
  assert.equal(getStacks(h1, 'stance_calm'), 1);
  assert.equal(getStacks(h1, 'weaken'), 0, 'cleansed 1 debuff');
  assert.equal(h1.shields.reduce((s, sh) => s + sh.amount, 0), 22);

  // L2 switches calm -> fury, triggering leave-calm bonus (energy +2, gauge +20) and applying vulnerable 6
  h1.energy = 4;
  h1.gauge = 10;
  resolveAction(b1, h1, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e1);
  flushEffects(b1);
  assert.equal(getStacks(h1, 'stance_fury'), 1);
  assert.equal(getStacks(h1, 'stance_calm'), 0);
  assert.equal(getStacks(e1, 'vulnerable'), 1);
  assert.equal(h1.energy, 4, '4 - 2 cost + 2 leave-calm bonus = 4');
  assert.equal(h1.gauge, 30, '10 + 20 leave-calm bonus = 30');

  // L3 fury_line: 22 * 1.35 = 30 dmg per target along 7-hex line + self gauge +12
  const b2 = createBattle(1013, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0), dummy('e1', 3, 4, 500, 0, 0, 1, 0)],
    ],
  });
  const [h2, e2a, e2b] = b2.units;
  h2.gauge = 0;
  mountLegacyMark(b2, h2, 'stance_fury', 999);
  const l3Fury = effectiveSkillForBranch(l3, l3.branches.find((br) => br.id === 'fury_line'));
  resolveAction(b2, h2, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3Fury, branchId: 'fury_line', label: l3.name, reason: 'test' }, e2a);
  flushEffects(b2);
  assert.equal(500 - e2a.hp, 30, '22 * 1.35 = 30');
  assert.equal(500 - e2b.hp, 30, '22 * 1.35 = 30');
  assert.equal(h2.gauge, 12);

  // L3 calm_guard: 22 dmg + weaken 6 + lowest-HP ally shield 22
  const b3 = createBattle(1014, {
    teams: [
      [
        { hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: MVP_HEROES.h01A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h01A.chain, null], policies: [null, null, null, null] },
      ],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h3, ally3, e3] = b3.units;
  ally3.hp = 100;
  mountLegacyMark(b3, h3, 'stance_calm', 999);
  const l3Calm = effectiveSkillForBranch(l3, l3.branches.find((br) => br.id === 'calm_guard'));
  resolveAction(b3, h3, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3Calm, branchId: 'calm_guard', label: l3.name, reason: 'test' }, e3);
  flushEffects(b3);
  assert.equal(500 - e3.hp, 22);
  assert.equal(getStacks(e3, 'weaken'), 1);
  assert.equal(ally3.shields.reduce((s, sh) => s + sh.amount, 0), 22);

  // L4: fury + missing 20% + pierceShield -> return to calm + self shield 24
  const b4 = createBattle(1015, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h4, e4] = b4.units;
  h4.hp = 125;
  h4.hpSnapshot = 125; // missing 100 -> 20% = 20 -> (42 + 20) * 1.35 = 84
  e4.shields.push({ amount: 50, remain: 8 });
  mountLegacyMark(b4, h4, 'stance_fury', 999);
  resolveAction(b4, h4, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e4);
  flushEffects(b4);
  assert.equal(500 - e4.hp, 84, '(42 + 20) * 1.35 = 84, piercing shield');
  assert.equal(e4.shields.reduce((s, sh) => s + sh.amount, 0), 50);
  assert.equal(getStacks(h4, 'stance_calm'), 1, 'returned to calm');
  assert.equal(getStacks(h4, 'stance_fury'), 0);
  assert.equal(h4.shields.reduce((s, sh) => s + sh.amount, 0), 24);

  // castTime=1 executes cleanly via step()
  const b5 = createBattle(1016, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h5] = b5.units;
  h5.gauge = 75;
  h5.energy = 6;
  mountLegacyMark(b5, h5, 'stance_fury', 999);
  step(b5);
  assert.equal(b5.casts.length, 1, 'castTime=1 enters active cast queue');
  step(b5);
  assert.equal(b5.casts.length, 0, 'cast completes on next tick');
  assert.ok(b5.log.some((ev) => ev.type === 'ActionResolved' && ev.skillId === 'sk_l4_01B'));
});

test('h01B full chain 300-tick rotation hits all 4 skills and both L3 branches, and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h01B;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1017, {
      teams: [
        [{ hero, col: 4, row: 8, line: 1, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 3000, 0, 0, 1, 0), dummy('e1', 4, 4, 3000, 0, 0, 1, 0)],
      ],
    });
    const counts = { t01B: 0, sk_l2_01B: 0, sk_l3_01B: 0, sk_l4_01B: 0 };
    const branches = { fury_line: 0, calm_guard: 0 };
    let calmTicks = 0;
    let furyTicks = 0;
    const h = b.units[0];
    for (let t = 0; t < 300 && !b.ended; t++) {
      const wasFury = getStacks(h, 'stance_fury') > 0;
      const wasCalm = getStacks(h, 'stance_calm') > 0;
      step(b);
      if (getStacks(h, 'stance_calm') > 0) calmTicks++;
      if (getStacks(h, 'stance_fury') > 0) furyTicks++;
      for (const ev of b.log) {
        if (ev.tick === b.tick && ev.team === 0 && ev.type === 'ActionResolved' && ev.skillId && ev.skillId in counts) {
          counts[ev.skillId]++;
          if (ev.skillId === 'sk_l3_01B') {
            if (wasFury) branches.fury_line++;
            else if (wasCalm) branches.calm_guard++;
          }
        }
      }
    }
    return { counts, branches, calmTicks, furyTicks };
  };
  const perms = [
    [l2, l3, l4], [l2, l4, l3], [l3, l2, l4],
    [l3, l4, l2], [l4, l2, l3], [l4, l3, l2],
  ];
  const base = runChain(perms[0]);
  console.log('H01B_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.counts.t01B > 0, 'talent must cast');
  assert.ok(base.counts.sk_l2_01B > 0, 'L2 must cast');
  assert.ok(base.counts.sk_l3_01B > 0, 'L3 must cast');
  assert.ok(base.counts.sk_l4_01B > 0, 'L4 must cast');
  assert.ok(base.branches.fury_line > 0 && base.branches.calm_guard > 0, 'both L3 branches must fire');
  assert.ok(base.calmTicks > 0 && base.furyTicks > 0, 'both stances must be active');
  for (const perm of perms.slice(1)) {
    const r = runChain(perm);
    assert.deepEqual(r.counts, base.counts, 'all 6 slot orders identical');
    assert.deepEqual(r.branches, base.branches, 'all 6 slot orders branch counts identical');
  }
});

test('h01B 1v1 and 2v2 (with h01A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h01B;
  const ally2 = MVP_HEROES.h01A;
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
        { hero: ally2, col: 4, row: 7, line: 0, skills: [...ally2.chain, null], policies: [null, null, null, null] },
        { hero, col: 4, row: 9, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
      ],
      [
        { hero: ally2, col: 4, row: 4, line: 0, skills: [...ally2.chain, null], policies: [null, null, null, null] },
        { hero, col: 4, row: 2, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h01B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h01B 2v2 mirror expected 0:0:30, got ${mirror2.join(':')}`);
});
