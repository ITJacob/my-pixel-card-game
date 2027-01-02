import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, resolveAction } from '../../.test-dist/sim/effects.js';
import { evalWhen } from '../../.test-dist/sim/policy.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h09A full chain literals, describe text, visual profile, shop progression, and pool counts (19/97/66/57/31/6/30)', () => {
  const hero = MVP_HEROES.h09A;
  assert.equal(hero.id, 'h09A');
  assert.equal(hero.name, '时空行商·期票');
  assert.equal(hero.faction, '派系·肆');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 225);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't09A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(l2.id, 'sk_l2_09A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l2.cost, 1);
  assert.equal(l3.id, 'sk_l3_09A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 8);
  assert.equal(l4.id, 'sk_l4_09A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.castTime, 2);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /期票记账/);
  assert.match(dTalent, /40%/);
  assert.match(dTalent, /160/);
  assert.match(dL2, /扣除 14 点生命/);
  assert.match(dL2, /冷却 -2/);
  assert.match(dL3, /30/);
  assert.match(dL3, /迟缓/);
  assert.match(dL4, /提前清算/);
  assert.match(dL4, /70%/);
  assert.match(dL4, /吟唱 2 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length}`);
    assert.doesNotMatch(text, /间隔|影辉|1 环|六邻域|debt_bank|banked_at|settle_bank|bankPct|bankMax/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '期票记账' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '期票记账' && item.role === 'read'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '迟缓' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '期票记账'));

  assert.deepEqual(unitVisualProfile('h09A', 0, 0), { color: 0x9c8432, shape: 'ledger' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);

  const run = createRun(901);
  run.roster.h09A = createHeroState('h09A', 1);
  const s0 = chainEligibleIds(run, 'h09A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_09A') && !s0.has('sk_l3_09A') && !s0.has('sk_l4_09A'));
  run.roster.h09A.slots = ['sk_l2_09A', null, null, null];
  const s1 = chainEligibleIds(run, 'h09A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_09A') && s1.has('sk_l3_09A') && !s1.has('sk_l4_09A'));
  run.roster.h09A.slots = ['sk_l2_09A', 'sk_l3_09A', null, null];
  assert.ok(chainEligibleIds(run, 'h09A', PLAYABLE_CATALOG).has('sk_l4_09A'));
});

test('debt_bank tracks direct dmg (including shielded) up to 160, ignores reflect/DoT/derived, settles piercing shield on expiry, respects undying/sleep, and cancels on cleanse', () => {
  const b = createBattle(902, {
    teams: [
      [
        dummy('h0', 4, 7, 500, 0, 1, 3, 0),
        dummy('h1', 5, 7, 500, 0, 1, 3, 0),
      ],
      [dummy('e0', 4, 5, 1000, 0, 0, 1, 0)],
    ],
  });
  const [h0, h1, e0] = b.units;
  mountLegacyMark(b, e0, 'snare', 20, h0.id);
  mountLegacyMark(b, e0, 'debt_bank', 4, h0.id, { bankPct: 40, bankMax: 160 });
  e0.shields.push({ amount: 50, remain: 20 });

  // Ally 0 and Ally 1 direct damage both bank (including damage absorbed by shield)
  dealDamage(b, h0, e0, 40);
  dealDamage(b, h1, e0, 150); // capped at 160
  // Passive / derived damage must NOT bank
  dealDamage(b, h0, e0, 99, true); // reflect
  dealDamage(b, h0, e0, 99, false, true); // DoT
  dealDamage(b, h0, e0, 99, false, false, true); // derived

  const st = e0.statuses.find((s) => s.category === 'debt_bank');
  assert.equal(st.bankedDmg, 160, 'bankedDmg capped at 160 and ignores passive/derived');

  h0.targetId = e0.id;
  assert.equal(evalWhen(b, h0, { type: 'banked_at', min: 20 }), true);

  // Give enemy sleep (must not be woken by settlement) and fresh shield (must be pierced!)
  mountLegacyMark(b, e0, 'sleep', 20, h0.id);
  e0.shields.push({ amount: 100, remain: 20 });
  const hpBeforeExpiry = e0.hp;
  for (let i = 0; i < 4; i++) step(b);
  assert.equal(b.log.filter((ev) => ev.type === 'DebtSettled').length, 1);
  // 40% of 160 = 64 piercing shield
  assert.equal(hpBeforeExpiry - e0.hp, 64, 'expiry settles 40% piercing shield');
  assert.ok(getStacks(e0, 'sleep') > 0, 'settlement must not wake sleep');

  // Cleanse cancels debt_bank with zero settlement
  const bCleanse = createBattle(903, {
    teams: [
      [dummy('h0', 4, 7, 500, 0, 1, 3, 0)],
      [{ hero: MVP_HEROES.h07A, col: 4, row: 5, line: 0, skills: [MVP_HEROES.h07A.chain[0], null, null, null], policies: [null, null, null, null] }],
    ],
  });
  const [hc, ec] = bCleanse.units;
  mountLegacyMark(bCleanse, ec, 'debt_bank', 2, hc.id, { bankPct: 40, bankMax: 160 });
  dealDamage(bCleanse, hc, ec, 100);
  // Cleanse ec via h07A L2
  resolveAction(bCleanse, ec, { band: 2, slot: 0, order: 0, kind: 'skill', skill: MVP_HEROES.h07A.chain[0], label: 'cleanse', reason: 'test' }, ec);
  for (let i = 0; i < 3; i++) step(bCleanse);
  assert.equal(bCleanse.log.filter((ev) => ev.type === 'DebtSettled').length, 0, 'cleanse cancels payout');

  // Undying clamps payout at 1 HP
  const bUndying = createBattle(904, {
    teams: [
      [dummy('h0', 4, 7, 500, 0, 1, 3, 0)],
      [dummy('e0', 4, 5, 100, 0, 0, 1, 0)],
    ],
  });
  const [hu, eu] = bUndying.units;
  eu.hp = 20;
  mountLegacyMark(bUndying, eu, 'debt_bank', 1, hu.id, { bankPct: 40, bankMax: 160 });
  mountLegacyMark(bUndying, eu, 'undying', 5, eu.id);
  const stU = eu.statuses.find((s) => s.category === 'debt_bank');
  stU.bankedDmg = 150; // payout = 60 > 20 hp
  step(bUndying);
  assert.equal(eu.hp, 1, 'undying keeps target alive at 1 HP');
});

test('h09A L2+L3 combo lands inside tick 13 window and L4 settle_bank casts 2 ticks (interruptible) and pays 70% clearing mark', () => {
  const hero = MVP_HEROES.h09A;
  const [l2, l3, l4] = hero.chain;

  // L2+L3 combo test (after replacing haste with self gauge +25, T -> L2 -> T -> L3 fires within 20 ticks)
  const bCombo = createBattle(905, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l2, l3, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1000, 0, 0, 1, 0)],
    ],
  });
  for (let i = 0; i < 25; i++) step(bCombo);
  const c = bCombo.metrics[0].castsBySkill;
  assert.ok((c.t09A ?? 0) >= 1 && (c.sk_l2_09A ?? 0) >= 1 && (c.sk_l3_09A ?? 0) >= 1, `expected T+L2+L3 combo: ${JSON.stringify(c)}`);
  assert.ok(bCombo.log.some((ev) => ev.type === 'DebtSettled' && ev.value >= 12), `expected expiry payout >= 12`);

  // L4 early settle 70% + clears debt_bank so no second payout on expiry
  const b4 = createBattle(906, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1000, 0, 0, 1, 0)],
    ],
  });
  const [h4, e4] = b4.units;
  h4.targetId = e4.id;
  mountLegacyMark(b4, e4, 'debt_bank', 6, h4.id, { bankPct: 40, bankMax: 160 });
  e4.statuses.find((s) => s.category === 'debt_bank').bankedDmg = 100;
  e4.shields.push({ amount: 200, remain: 10 });
  resolveAction(b4, h4, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e4);
  step(b4);
  // 30 + 70% of 100 = 100 piercing shield
  assert.equal(1000 - e4.hp, 100, 'early settle deals 30 + 70 = 100 piercing shield');
  assert.equal(getStacks(e4, 'debt_bank'), 0, 'debt_bank cleared after early settle');
  for (let i = 0; i < 6; i++) step(b4);
  assert.equal(b4.log.filter((ev) => ev.type === 'DebtSettled').length, 1, 'no double payout after early settle');

  // L4 castTime:2 interrupted by silence
  const bInt = createBattle(907, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1000, 0, 0, 1, 0)],
    ],
  });
  const [hi, ei] = bInt.units;
  bInt.casts.push({
    unitId: hi.id,
    choice: { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' },
    targetId: ei.id, remain: 2, startedTick: 0,
  });
  mountLegacyMark(bInt, hi, 'silence', 4, ei.id);
  step(bInt);
  assert.ok(bInt.log.some((ev) => ev.type === 'CastVoided' && ev.unitId === hi.id));
});

test('h09A 300-tick rotation uses all 4 skills identically across all 6 slot orders', () => {
  const hero = MVP_HEROES.h09A;
  const [l2, l3, l4] = hero.chain;
  const orders = [
    [l2, l3, l4, null],
    [l2, l4, l3, null],
    [l3, l2, l4, null],
    [l3, l4, l2, null],
    [l4, l2, l3, null],
    [l4, l3, l2, null],
  ];
  const countsList = [];
  for (const skills of orders) {
    const b = createBattle(908, {
      teams: [
        [
          { hero, col: 4, row: 8, line: 1, skills, policies: [null, null, null, null] },
          dummy('ally', 4, 6, 4000, 12, 0, 1, 15),
        ],
        [dummy('e0', 4, 5, 4000, 0, 0, 1, 0)],
      ],
    });
    for (let i = 0; i < 300; i++) step(b);
    const c = b.metrics[0].castsBySkill;
    countsList.push({ t09A: c.t09A ?? 0, l2: c.sk_l2_09A ?? 0, l3: c.sk_l3_09A ?? 0, l4: c.sk_l4_09A ?? 0 });
  }
  const first = countsList[0];
  assert.ok(first.t09A > 0 && first.l2 > 0 && first.l3 > 0 && first.l4 > 0, `all 4 skills must fire: ${JSON.stringify(first)}`);
  for (const row of countsList) assert.deepEqual(row, first);
});

test('h09A 1v1 and 2v2 full-chain 30-seed mirrors hold 0:0:30 with zero timeouts', () => {
  const hero = MVP_HEROES.h09A;
  const [l2, l3, l4] = hero.chain;
  const h05 = MVP_HEROES.h05B;
  const wins1 = [0, 0, 0];
  const wins2 = [0, 0, 0];
  let timeouts1 = 0;
  let timeouts2 = 0;
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      flip: seed % 2 === 0,
      teams: [
        [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      ],
    });
    wins1[b1.winner]++;
    if (b1.reason === 'timeout') timeouts1++;

    const b2 = runBattle(seed, {
      flip: seed % 2 === 0,
      teams: [
        [
          { hero, col: 3, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
          { hero: h05, col: 5, row: 8, line: 1, skills: [...h05.chain, null], policies: [null, null, null, null] },
        ],
        [
          { hero, col: 5, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
          { hero: h05, col: 3, row: 3, line: 1, skills: [...h05.chain, null], policies: [null, null, null, null] },
        ],
      ],
    });
    wins2[b2.winner]++;
    if (b2.reason === 'timeout') timeouts2++;
  }
  assert.deepEqual(wins1, [0, 0, 30], `1v1 mirror broken: ${wins1}`);
  assert.deepEqual(wins2, [0, 0, 30], `2v2 mirror broken: ${wins2}`);
  assert.equal(timeouts1, 0, '1v1 mirror must not timeout');
  assert.equal(timeouts2, 0, '2v2 mirror must not timeout');
});
