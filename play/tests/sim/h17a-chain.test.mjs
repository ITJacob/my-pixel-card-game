import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 900, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h17A full chain literals, describe text, visual profile, status codex, shop progression, and pool counts (20/100/69/60/31/6/32)', () => {
  const hero = MVP_HEROES.h17A;
  assert.equal(hero.id, 'h17A');
  assert.equal(hero.name, '正午公证处·双契');
  assert.equal(hero.faction, '派系·捌');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 285);
  assert.equal(hero.atk, 13);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 1);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't17A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 1);
  assert.equal(hero.talent.branches.length, 3);
  assert.equal(l2.id, 'sk_l2_17A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 12);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_17A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 9);
  assert.equal(l3.cost, 3);
  assert.equal(l3.shape, 'cone');
  assert.equal(l3.length, 2);
  assert.equal(l4.id, 'sk_l4_17A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.branches.length, 2);

  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length}: ${text}`);
    assert.doesNotMatch(text, /间隔|影辉|1 环|六邻域|stance_fury|stance_calm|switch_stance/);
  }
  assert.match(describeSkill(hero.talent), /狂怒姿态/);
  assert.match(describeSkill(hero.talent), /静谧姿态/);
  assert.match(describeSkill(l2), /免控护膜/);
  assert.match(describeSkill(l3), /扇面/);
  assert.match(describeSkill(l3), /重伤/);
  assert.match(describeSkill(l4), /正午/);
  assert.match(describeSkill(l4), /眩晕/);

  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '狂怒姿态' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '静谧姿态' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '静谧姿态' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h17A', 0, 0), { color: 0xb53838, shape: 'pillar' });

  assert.equal(Object.keys(MVP_HEROES).length, 22);
  assert.equal(CODEX_CATALOG.length, 106);
  assert.equal(PLAYABLE_CATALOG.length, 75);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 27);
  assert.equal(STATUS_CODEX_LIST.length, 38);

  const furyEntry = RULE_STATUS_CODEX_LIST.find((e) => e.category === 'stance_fury');
  const calmEntry = RULE_STATUS_CODEX_LIST.find((e) => e.category === 'stance_calm');
  assert.ok(furyEntry && furyEntry.producedBy.includes('双契启誓'));
  assert.ok(calmEntry && calmEntry.producedBy.includes('双契启誓') && calmEntry.producedBy.includes('正午裁决'));

  const run = createRun(1701);
  run.roster.h17A = createHeroState('h17A', 1);
  const s0 = chainEligibleIds(run, 'h17A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_17A') && !s0.has('sk_l3_17A') && !s0.has('sk_l4_17A'));
  run.roster.h17A.slots = ['sk_l2_17A', null, null, null];
  const s1 = chainEligibleIds(run, 'h17A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_17A') && s1.has('sk_l3_17A') && !s1.has('sk_l4_17A'));
  run.roster.h17A.slots = ['sk_l2_17A', 'sk_l3_17A', null, null];
  assert.ok(chainEligibleIds(run, 'h17A', PLAYABLE_CATALOG).has('sk_l4_17A'));
});

test('stance_fury and stance_calm are mutually exclusive, undispellable, scale direct dmg asymmetrically, and grant leave-Calm bonus only on calm->fury', () => {
  const b = createBattle(1702, {
    teams: [
      [{ hero: MVP_HEROES.h17A, col: 4, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 900, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;

  // Open Calm (no leave-calm bonus)
  h.energy = 4;
  h.gauge = 10;
  resolveAction(b, h, { band: 1, slot: -2, order: 2, kind: 'skill', skill: { ...MVP_HEROES.h17A.talent, effects: [{ type: 'switch_stance', onSelf: true, stance: 'calm' }] }, label: 'open_calm', reason: 'test' }, e, true);
  flushEffects(b);
  assert.equal(getStacks(h, 'stance_calm'), 1);
  assert.equal(getStacks(h, 'stance_fury'), 0);
  assert.equal(h.energy, 4);
  assert.equal(h.gauge, 10);

  // Calm reduces non-reflect direct dmg taken by 25% (40 -> 30)
  const hpBeforeCalmHit = h.hp;
  dealDamage(b, e, h, 40);
  assert.equal(hpBeforeCalmHit - h.hp, 30);

  // Transition Calm -> Fury grants +2 energy and +20 gauge and clears Calm
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: { ...MVP_HEROES.h17A.talent, effects: [{ type: 'switch_stance', onSelf: true, stance: 'fury' }] }, label: 'calm_to_fury', reason: 'test' }, e, true);
  flushEffects(b);
  assert.equal(getStacks(h, 'stance_calm'), 0);
  assert.equal(getStacks(h, 'stance_fury'), 1);
  assert.equal(h.energy, 6);
  assert.equal(h.gauge, 30);

  // Fury multiplies direct dmg dealt by 1.35 (20 -> 27) and direct dmg taken by 1.35 (20 -> 27)
  const eHpBefore = e.hp;
  dealDamage(b, h, e, 20);
  assert.equal(eHpBefore - e.hp, 27);
  const hHpBefore = h.hp;
  dealDamage(b, e, h, 20);
  assert.equal(hHpBefore - h.hp, 27);

  // Reflect / DoT ignore stance multiplier
  const eHpReflect = e.hp;
  dealDamage(b, h, e, 20, true);
  assert.equal(eHpReflect - e.hp, 20);

  // Undispellable by h07A L3 strip & h07A L2 cleanse
  const stripSkill = MVP_HEROES.h07A.chain[1];
  resolveAction(b, e, { band: 3, slot: 1, order: 0, kind: 'skill', skill: stripSkill, label: 'strip', reason: 'test' }, h, true);
  flushEffects(b);
  assert.equal(getStacks(h, 'stance_fury'), 1, 'strip must not remove stance');
  const cleanseSkill = MVP_HEROES.h07A.chain[0];
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: cleanseSkill, label: 'cleanse', reason: 'test' }, h, true);
  flushEffects(b);
  assert.equal(getStacks(h, 'stance_fury'), 1, 'cleanse must not remove stance');

  // Fury -> Calm gives NO bonus
  h.energy = 4;
  h.gauge = 10;
  resolveAction(b, h, { band: 1, slot: -2, order: 1, kind: 'skill', skill: { ...MVP_HEROES.h17A.talent, effects: [{ type: 'switch_stance', onSelf: true, stance: 'calm' }] }, label: 'fury_to_calm', reason: 'test' }, e, true);
  flushEffects(b);
  assert.equal(getStacks(h, 'stance_calm'), 1);
  assert.equal(getStacks(h, 'stance_fury'), 0);
  assert.equal(h.energy, 4);
  assert.equal(h.gauge, 10);
});

test('sk_l2_17A shields self (26) + lowest other ally (20) + immune (6); sk_l3_17A hits 3 in cone for 27 each with gauge -12 and wound', () => {
  const b = createBattle(1703, {
    teams: [
      [
        { hero: MVP_HEROES.h17A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h17A.chain], policies: [null, null, null, null] },
        dummy('ally1', 3, 7, 200, 0, 1, 3, 0),
        dummy('ally2', 5, 7, 200, 0, 1, 3, 0),
      ],
      [
        dummy('e0', 4, 5, 900, 0, 0, 1, 0),
        dummy('e1', 4, 4, 900, 0, 0, 1, 0),
        dummy('e2', 3, 4, 900, 0, 0, 1, 0),
      ],
    ],
  });
  const [h, ally1, ally2, e0, e1, e2] = b.units;
  ally1.hp = 100;
  ally1.hpSnapshot = 100;
  ally2.hp = 190;
  ally2.hpSnapshot = 190;
  mountLegacyMark(b, h, 'stance_calm', 999, h.id);

  // L2 shields self (26) + lowest other ally (20) + self immune (6)
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: MVP_HEROES.h17A.chain[0], label: 'l2', reason: 'test' }, h);
  flushEffects(b);
  assert.equal(h.shields.reduce((s, sh) => s + sh.amount, 0), 26);
  assert.equal(ally1.shields.reduce((s, sh) => s + sh.amount, 0), 20);
  assert.equal(ally2.shields.reduce((s, sh) => s + sh.amount, 0), 0);
  assert.equal(getStacks(h, 'immune'), 1);

  // Switch to Fury and fire L3 cone hitting all 3 enemies
  h.statuses = h.statuses.filter((s) => s.category !== 'stance_calm');
  mountLegacyMark(b, h, 'stance_fury', 999, h.id);
  e0.gauge = 30; e1.gauge = 30; e2.gauge = 30;
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: MVP_HEROES.h17A.chain[1], label: 'l3', reason: 'test' }, e0);
  flushEffects(b);
  for (const enemy of [e0, e1, e2]) {
    assert.equal(900 - enemy.hp, 27, `${enemy.id} should take 27 (20 * 1.35)`);
    assert.equal(enemy.gauge, 18, `${enemy.id} gauge -12`);
    assert.equal(getStacks(enemy, 'wound'), 1, `${enemy.id} wounded`);
  }
});

test('sk_l4_17A deals full Fury-scaled damage BEFORE switching back to Calm (46 normal, 62+stun at noon)', () => {
  // Regular Fury verdict
  const b1 = createBattle(1704, {
    teams: [
      [{ hero: MVP_HEROES.h17A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h17A.chain], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 900, 0, 0, 1, 0)],
    ],
  });
  const [h1, e1] = b1.units;
  mountLegacyMark(b1, h1, 'stance_fury', 999, h1.id);
  const furyBranch = MVP_HEROES.h17A.chain[2].branches[1];
  resolveAction(b1, h1, { band: 0, slot: 2, order: 1, kind: 'skill', skill: { ...MVP_HEROES.h17A.chain[2], effects: furyBranch.effects }, label: 'fury_verdict', reason: 'test' }, e1);
  flushEffects(b1);
  assert.equal(900 - e1.hp, 46, '34 * 1.35 = 46 before switching to calm');
  assert.equal(getStacks(h1, 'stance_calm'), 1);
  assert.equal(getStacks(h1, 'stance_fury'), 0);
  assert.equal(h1.shields.reduce((s, sh) => s + sh.amount, 0), 18);

  // Noon Fury verdict
  const b2 = createBattle(1705, {
    teams: [
      [{ hero: MVP_HEROES.h17A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h17A.chain], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 900, 0, 0, 1, 0)],
    ],
  });
  const [h2, e2] = b2.units;
  b2.subPhase = 'noon';
  mountLegacyMark(b2, h2, 'stance_fury', 999, h2.id);
  const noonBranch = MVP_HEROES.h17A.chain[2].branches[0];
  resolveAction(b2, h2, { band: 0, slot: 2, order: 0, kind: 'skill', skill: { ...MVP_HEROES.h17A.chain[2], effects: noonBranch.effects }, label: 'noon_verdict', reason: 'test' }, e2);
  flushEffects(b2);
  assert.equal(900 - e2.hp, 62, '46 * 1.35 = 62 before switching to calm');
  assert.equal(getStacks(e2, 'stun'), 1, 'noon verdict stuns 4 ticks');
  assert.equal(getStacks(h2, 'stance_calm'), 1);
  assert.equal(h2.shields.reduce((s, sh) => s + sh.amount, 0), 22);
});

test('h17A 300-tick rotation activates all 4 skills across 6 slot orders identically, and 30-seed 1v1 mirrors stay 0:0:30', () => {
  const perms = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  let baseline = null;
  for (const perm of perms) {
    const skills = [MVP_HEROES.h17A.chain[perm[0]], MVP_HEROES.h17A.chain[perm[1]], MVP_HEROES.h17A.chain[perm[2]], null];
    const b = createBattle(1706, {
      teams: [
        [{ hero: MVP_HEROES.h17A, col: 4, row: 6, line: 0, skills, policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 5000, 10, 0, 1, 12)],
      ],
    });
    for (let i = 0; i < 300; i++) step(b);
    const counts = {
      t17A: b.metrics[0].castsBySkill.t17A ?? 0,
      sk_l2_17A: b.metrics[0].castsBySkill.sk_l2_17A ?? 0,
      sk_l3_17A: b.metrics[0].castsBySkill.sk_l3_17A ?? 0,
      sk_l4_17A: b.metrics[0].castsBySkill.sk_l4_17A ?? 0,
      stanceSwitched: b.log.filter((e) => e.type === 'StanceSwitched' && e.team === 0).length,
    };
    if (!baseline) {
      baseline = counts;
      assert.ok(counts.t17A > 0, `t17A casts=${counts.t17A}`);
      assert.ok(counts.sk_l2_17A > 0, `L2 casts=${counts.sk_l2_17A}`);
      assert.ok(counts.sk_l3_17A > 0, `L3 casts=${counts.sk_l3_17A}`);
      assert.ok(counts.sk_l4_17A > 0, `L4 casts=${counts.sk_l4_17A}`);
      assert.ok(counts.stanceSwitched >= 6, `stanceSwitched=${counts.stanceSwitched}`);
    } else {
      assert.deepEqual(counts, baseline, `slot order ${perm.join(',')} should be identical`);
    }
  }

  for (const flip of [false, true]) {
    let w0 = 0; let w1 = 0; let draw = 0; let timeouts = 0;
    for (const seed of SEEDS) {
      const setup = {
        flip,
        teams: [
          [{ hero: MVP_HEROES.h17A, col: 4, row: 7, line: 0, skills: [...MVP_HEROES.h17A.chain, null], policies: [null, null, null, null] }],
          [{ hero: MVP_HEROES.h17A, col: 4, row: 4, line: 0, skills: [...MVP_HEROES.h17A.chain, null], policies: [null, null, null, null] }],
        ],
      };
      const res = runBattle(seed, setup);
      if (res.winner === 0) w0++;
      else if (res.winner === 1) w1++;
      else draw++;
      if (res.reason === 'timeout') timeouts++;
    }
    assert.deepEqual([w0, w1, draw], [0, 0, 30], `flip=${flip} 1v1 mirror must be 0:0:30`);
    assert.equal(timeouts, 0, `flip=${flip} 1v1 mirror should finish without timeout`);
  }
});
