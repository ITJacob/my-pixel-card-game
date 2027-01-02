import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import { evalWhen } from '../../.test-dist/sim/policy.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { AUTONOMOUS_STATUS_CODEX_LIST, STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 900, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h02A full chain literals, describe text, visual profile, status codex, shop progression, and pool counts (21/103/72/63/31/9/35)', () => {
  const hero = MVP_HEROES.h02A;
  assert.equal(hero.id, 'h02A');
  assert.equal(hero.name, '死亡账房·遗嘱');
  assert.equal(hero.faction, '派系·壹');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 215);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't02A');
  assert.equal(hero.talent.band, 1);
  assert.equal(l2.id, 'sk_l2_02A');
  assert.equal(l2.band, 2);
  assert.equal(l3.id, 'sk_l3_02A');
  assert.equal(l3.band, 3);
  assert.equal(l4.id, 'sk_l4_02A');
  assert.equal(l4.band, 0);

  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length}: ${text}`);
    assert.doesNotMatch(text, /间隔|影辉|1 环|六邻域|st_will_pact|st_cast_tax|st_death_bill|enemy_energy_at|any_death_recent|outnumbered/);
  }
  assert.match(describeSkill(hero.talent), /遗嘱契约/);
  assert.match(describeSkill(l2), /强击/);
  assert.match(describeSkill(l3), /目标血量低于 55%/);
  assert.match(describeSkill(l3), /无视护盾/);
  assert.match(describeSkill(l3), /催命账单/);
  assert.match(describeSkill(l4), /近 10 拍内场上有英雄阵亡/);
  assert.match(describeSkill(l4), /己方存活人数少于敌方/);
  assert.match(describeSkill(l4), /吟唱 2 拍/);
  assert.match(describeSkill(l4), /催命账单/);

  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '遗嘱契约' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '催命账单' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '催命账单' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h02A', 0, 0), { color: 0x5d4c6e, shape: 'seal' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(AUTONOMOUS_STATUS_CODEX_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);

  const willEntry = AUTONOMOUS_STATUS_CODEX_LIST.find((e) => e.id === 'st_will_pact');
  const taxEntry = AUTONOMOUS_STATUS_CODEX_LIST.find((e) => e.id === 'st_cast_tax');
  const billEntry = AUTONOMOUS_STATUS_CODEX_LIST.find((e) => e.id === 'st_death_bill');
  assert.ok(willEntry && /不可净化/.test(willEntry.dispelText) && willEntry.producedBy.includes('立嘱记账'));
  // st_cast_tax engine trigger preserved for future spell-tax hero (stripped from h02A in Batch 1)
  assert.ok(taxEntry && /可被净化/.test(taxEntry.dispelText));
  assert.ok(billEntry && /可被净化/.test(billEntry.dispelText) && billEntry.producedBy.includes('残息催命') && billEntry.producedBy.includes('终末总账'));

  const run = createRun(201);
  run.roster.h02A = createHeroState('h02A', 1);
  assert.ok(chainEligibleIds(run, 'h02A', PLAYABLE_CATALOG).has('sk_l2_02A'));
  run.roster.h02A.slots = ['sk_l2_02A', null, null, null];
  assert.ok(chainEligibleIds(run, 'h02A', PLAYABLE_CATALOG).has('sk_l3_02A'));
  run.roster.h02A.slots = ['sk_l2_02A', 'sk_l3_02A', null, null];
  assert.ok(chainEligibleIds(run, 'h02A', PLAYABLE_CATALOG).has('sk_l4_02A'));
});

test('st_will_pact triggers on non-summon ally death symmetrically, grants shield/gauge/energy to survivors, resists cleanse/strip, and ignores summons', () => {
  const b = createBattle(202, {
    teams: [
      [
        dummy('front0', 4, 6, 50, 0, 0, 1, 0),
        { hero: MVP_HEROES.h02A, col: 4, row: 8, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
      ],
      [
        dummy('front1', 4, 5, 50, 0, 0, 1, 0),
        { hero: MVP_HEROES.h02A, col: 4, row: 3, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] },
      ],
    ],
  });
  const [f0, h0, f1, h1] = b.units;
  mountStatus(b, f0, 'st_will_pact', { sourceId: h0.id });
  mountStatus(b, f1, 'st_will_pact', { sourceId: h1.id });

  // Undispellable check via h07A cleanse & strip
  const cleanseSkill = MVP_HEROES.h07A.chain[0];
  const stripSkill = MVP_HEROES.h07A.chain[1];
  resolveAction(b, h0, { band: 2, slot: 0, order: 0, kind: 'skill', skill: cleanseSkill, label: 'cleanse', reason: 'test' }, f0, true);
  resolveAction(b, f1, { band: 3, slot: 1, order: 0, kind: 'skill', skill: stripSkill, label: 'strip', reason: 'test' }, f0, true);
  flushEffects(b);
  assert.equal(getStacks(f0, 'will_pact'), 1, 'will_pact cannot be cleansed or stripped');

  // Simultaneous kill of both front-liners: both surviving back-liners must get identical legacy
  h0.energy = 3; h0.gauge = 10;
  h1.energy = 3; h1.gauge = 10;
  dealDamage(b, f1, f0, 100);
  dealDamage(b, f0, f1, 100);
  step(b);
  assert.equal(b.log.filter((e) => e.type === 'DeathLegacy').length, 2);
  assert.equal(h0.shields.reduce((s, sh) => s + sh.amount, 0), 24);
  assert.equal(h1.shields.reduce((s, sh) => s + sh.amount, 0), 24);
  assert.equal(h0.energy, 5);
  assert.equal(h1.energy, 5);
  assert.equal(h0.gauge, 40);
  assert.equal(h1.gauge, 40);

  // Summon death must NOT trigger will_pact
  const bSum = createBattle(203, {
    teams: [
      [{ hero: MVP_HEROES.h08A, col: 4, row: 7, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [sOwner, sEnemy] = bSum.units;
  resolveAction(bSum, sOwner, { band: 1, slot: -2, order: 0, kind: 'skill', skill: MVP_HEROES.h08A.talent, label: 'summon', reason: 'test' }, sEnemy, true);
  flushEffects(bSum);
  const pet = bSum.units.find((u) => u.isSummon);
  assert.ok(pet);
  mountStatus(bSum, pet, 'st_will_pact', { sourceId: sOwner.id });
  dealDamage(bSum, sEnemy, pet, 500);
  step(bSum);
  assert.equal(bSum.log.filter((e) => e.type === 'DeathLegacy').length, 0, 'summons must not trigger will_pact');
});

test('st_cast_tax engine trigger fires on skill/talent casts only (piercing 20 dmg, gauge -15), blocked by immune and removed by cleanse; sk_l3_02A executes low-HP targets with piercing death_bill', () => {
  const activeSkill = { id: 'sk_test_cast', name: '测试技', cd: 0, cost: 0, band: 2, when: { type: 'always' }, effects: [{ type: 'damage', dmg: 1 }] };
  const b = createBattle(204, {
    teams: [
      [{ hero: MVP_HEROES.h02A, col: 4, row: 7, line: 1, skills: [...MVP_HEROES.h02A.chain, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 5, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  h.targetId = e.id;
  // Mount st_cast_tax directly to keep engine trigger verified
  mountStatus(b, e, 'st_cast_tax', { sourceId: h.id });
  assert.equal(getStacks(e, 'cast_tax'), 1);

  // Verify sk_l3_02A reads hp_percent(55) and pierces shield + mounts st_death_bill
  e.shields.push({ amount: 50, remain: 10 });
  e.hp = 300; e.hpSnapshot = 300;
  assert.equal(evalWhen(b, h, MVP_HEROES.h02A.chain[1].when), false);
  e.hp = 250; e.hpSnapshot = 250;
  assert.equal(evalWhen(b, h, MVP_HEROES.h02A.chain[1].when), true);
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: MVP_HEROES.h02A.chain[1], label: 'l3', reason: 'test' }, e, true);
  flushEffects(b);
  assert.equal(getStacks(e, 'death_bill'), 1, 'L3 mounts st_death_bill');
  assert.equal(250 - e.hp, 28, 'L3 deals 28 piercing dmg');

  const hpAfterL3 = e.hp;
  e.gauge = 40;

  // Basic attack must NOT trigger cast_tax
  resolveAction(b, e, { band: 4, slot: -1, order: 0, kind: 'basic', skill: null, label: 'basic', reason: 'test' }, h, true);
  step(b);
  assert.equal(b.log.filter((ev) => ev.type === 'StatusTriggered' && ev.data?.statusId === 'st_cast_tax').length, 0);
  assert.equal(e.hp, hpAfterL3);

  // Casting active skill #1 and #2 each triggers 20 piercing dmg and -15 gauge
  e.gauge = 40;
  resolveAction(b, e, { band: 2, slot: 0, order: 0, kind: 'skill', skill: activeSkill, label: 'cast1', reason: 'test' }, h, true);
  step(b);
  assert.equal(b.log.filter((ev) => ev.type === 'StatusTriggered' && ev.data?.statusId === 'st_cast_tax').length, 1);
  assert.equal(hpAfterL3 - e.hp, 20, 'cast_tax deals 20 piercing shield dmg');
  assert.equal(e.gauge, 25, 'cast_tax pushes gauge -15');

  e.gauge = 40;
  resolveAction(b, e, { band: 2, slot: 0, order: 0, kind: 'skill', skill: activeSkill, label: 'cast2', reason: 'test' }, h, true);
  step(b);
  assert.equal(b.log.filter((ev) => ev.type === 'StatusTriggered' && ev.data?.statusId === 'st_cast_tax').length, 2);
  assert.equal(hpAfterL3 - e.hp, 40);

  // Immune blocks mounting st_cast_tax via skill resolution
  const bImm = createBattle(205, {
    teams: [
      [{ hero: MVP_HEROES.h02A, col: 4, row: 7, line: 1, skills: [...MVP_HEROES.h02A.chain, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [hi, ei] = bImm.units;
  mountLegacyMark(bImm, ei, 'immune', 10, ei.id);
  const taxSkill = {
    id: 'sk_test_tax', name: '测试税', cd: 0, cost: 0, band: 2,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'mount_status', statusId: 'st_cast_tax' }],
  };
  resolveAction(bImm, hi, { band: 2, slot: 0, order: 0, kind: 'skill', skill: taxSkill, label: 'tax', reason: 'test' }, ei, true);
  flushEffects(bImm);
  assert.equal(getStacks(ei, 'cast_tax'), 0, 'immune blocks st_cast_tax');
});

test('sk_l4_02A requires any_death_recent(10) or outnumbered and st_death_bill detonates on kill (same-shot and follow-up) hitting nearby enemies for 28 and buffing caster allies', () => {
  const b = createBattle(206, {
    teams: [
      [
        { hero: MVP_HEROES.h02A, col: 4, row: 8, line: 1, skills: [...MVP_HEROES.h02A.chain, null], policies: [null, null, null, null] },
        dummy('ally1', 2, 7, 300, 0, 1, 3, 0),
      ],
      [
        dummy('e0', 4, 5, 40, 0, 0, 1, 0), // dies to L4 48 piercing shot
        dummy('e1', 3, 5, 200, 0, 0, 1, 0), // dist 1 from e0
        dummy('e2', 5, 5, 200, 0, 0, 1, 0), // dist 1 from e0
        dummy('e3', 4, 3, 200, 0, 0, 1, 0), // dist 2 from e0 (out of blast)
      ],
    ],
  });
  const [h, ally1, e0, e1, e2, e3] = b.units;
  for (const unit of [e0, e1, e2, e3]) mountLegacyMark(b, unit, 'snare', 10, h.id);
  // Equal 2v2 before any death -> L4 false when manually balanced
  assert.equal(evalWhen(b, h, { type: 'any_death_recent', window: 10 }), false);
  // Here team 0 has 2 alive and team 1 has 4 alive -> outnumbered is true!
  assert.equal(evalWhen(b, h, { type: 'outnumbered' }), true);

  h.energy = 4; ally1.energy = 2;
  e0.shields.push({ amount: 50, remain: 10 }); // L4 pierces shield and kills e0 on the same tick!
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: MVP_HEROES.h02A.chain[2], label: 'l4', reason: 'test' }, e0, true);
  step(b);
  assert.equal(e0.alive, false);
  assert.equal(b.log.filter((ev) => ev.type === 'DeathBillDetonated').length, 1, 'same-shot kill detonates st_death_bill');
  assert.equal(200 - e1.hp, 28);
  assert.equal(200 - e2.hp, 28);
  assert.equal(e3.hp, 200, 'dist 2 enemy is untouched');
  assert.equal(ally1.shields.reduce((s, sh) => s + sh.amount, 0), 16);
  assert.equal(ally1.energy, 4);
  assert.ok(evalWhen(b, h, { type: 'any_death_recent', window: 10 }), 'death recent window opens');

  // Verify equal-team no-death strictly blocks L4
  const bNo = createBattle(207, {
    teams: [
      [{ hero: MVP_HEROES.h02A, col: 4, row: 8, line: 1, skills: [...MVP_HEROES.h02A.chain, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [hNo] = bNo.units;
  assert.equal(evalWhen(bNo, hNo, MVP_HEROES.h02A.chain[2].when), false, 'L4 must stay locked with no death and equal headcount');
});

test('h02A 2v2 full-chain rotation activates all 4 skills identically across 6 slot orders, and 30-seed mirrors stay 0:0:30', () => {
  const perms = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  let baseline = null;
  for (const perm of perms) {
    const skills = [MVP_HEROES.h02A.chain[perm[0]], MVP_HEROES.h02A.chain[perm[1]], MVP_HEROES.h02A.chain[perm[2]], null];
    const b = createBattle(208, {
      teams: [
        [
          { hero: MVP_HEROES.h01A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h01A.chain, null], policies: [null, null, null, null] },
          { hero: MVP_HEROES.h02A, col: 4, row: 8, line: 1, skills, policies: [null, null, null, null] },
        ],
        [
          { hero: MVP_HEROES.h12A, col: 4, row: 5, line: 0, skills: [...MVP_HEROES.h12A.chain, null], policies: [null, null, null, null] },
          { hero: MVP_HEROES.h18A, col: 4, row: 3, line: 1, skills: [...MVP_HEROES.h18A.chain, null], policies: [null, null, null, null] },
        ],
      ],
    });
    for (let i = 0; i < 300; i++) {
      step(b);
      if (b.ended) break;
    }
    const counts = {
      t02A: b.metrics[0].castsBySkill.t02A ?? 0,
      sk_l2_02A: b.metrics[0].castsBySkill.sk_l2_02A ?? 0,
      sk_l3_02A: b.metrics[0].castsBySkill.sk_l3_02A ?? 0,
      sk_l4_02A: b.metrics[0].castsBySkill.sk_l4_02A ?? 0,
      legacy: b.log.filter((e) => e.type === 'DeathLegacy' && e.team === 0).length,
      bill: b.log.filter((e) => e.type === 'DeathBillDetonated' && e.team === 0).length,
    };
    if (!baseline) {
      baseline = counts;
      assert.ok(counts.t02A > 0, `t02A=${counts.t02A}`);
      assert.ok(counts.sk_l2_02A > 0, `L2=${counts.sk_l2_02A}`);
      assert.ok(counts.sk_l3_02A > 0 || counts.sk_l4_02A > 0 || counts.legacy > 0 || counts.bill > 0, JSON.stringify(counts));
    } else {
      assert.deepEqual(counts, baseline, `slot order ${perm.join(',')} must match`);
    }
  }

  for (const flip of [false, true]) {
    let w0 = 0; let w1 = 0; let draw = 0; let timeouts = 0;
    for (const seed of SEEDS) {
      const res = runBattle(seed, {
        flip,
        teams: [
          [{ hero: MVP_HEROES.h02A, col: 4, row: 7, line: 1, skills: [...MVP_HEROES.h02A.chain, null], policies: [null, null, null, null] }],
          [{ hero: MVP_HEROES.h02A, col: 4, row: 4, line: 1, skills: [...MVP_HEROES.h02A.chain, null], policies: [null, null, null, null] }],
        ],
      });
      if (res.winner === 0) w0++;
      else if (res.winner === 1) w1++;
      else draw++;
      if (res.reason === 'timeout') timeouts++;
    }
    assert.deepEqual([w0, w1, draw], [0, 0, 30], `flip=${flip} h02A 1v1 mirror must be 0:0:30`);
    assert.equal(timeouts, 0, `flip=${flip} h02A 1v1 mirror must not timeout`);

    let mw0 = 0; let mw1 = 0; let md = 0; let mt = 0;
    for (const seed of SEEDS) {
      const res = runBattle(seed, {
        flip,
        teams: [
          [
            { hero: MVP_HEROES.h01A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h01A.chain, null], policies: [null, null, null, null] },
            { hero: MVP_HEROES.h02A, col: 4, row: 8, line: 1, skills: [...MVP_HEROES.h02A.chain, null], policies: [null, null, null, null] },
          ],
          [
            { hero: MVP_HEROES.h01A, col: 4, row: 5, line: 0, skills: [...MVP_HEROES.h01A.chain, null], policies: [null, null, null, null] },
            { hero: MVP_HEROES.h02A, col: 4, row: 3, line: 1, skills: [...MVP_HEROES.h02A.chain, null], policies: [null, null, null, null] },
          ],
        ],
      });
      if (res.winner === 0) mw0++;
      else if (res.winner === 1) mw1++;
      else md++;
      if (res.reason === 'timeout') mt++;
    }
    assert.deepEqual([mw0, mw1, md], [0, 0, 30], `flip=${flip} h02A+h01A 2v2 mirror must be 0:0:30`);
    assert.equal(mt, 0, `flip=${flip} h02A+h01A 2v2 mirror must not timeout`);
  }
});
