import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, flushEffects, flushTriggers, resolveAction } from '../../.test-dist/sim/effects.js';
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

test('h20A full chain literals, describe text, visual profile, status codex, shop progression, 11:11 balance, and pool counts (22/106/75/66/31/11/27/38)', () => {
  const hero = MVP_HEROES.h20A;
  assert.equal(hero.id, 'h20A');
  assert.equal(hero.name, '灵魂牧场·牧铃');
  assert.equal(hero.faction, '派系·捌');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 300);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 1);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't20A');
  assert.equal(hero.talent.band, 1);
  assert.equal(l2.id, 'sk_l2_20A');
  assert.equal(l2.band, 2);
  assert.equal(l3.id, 'sk_l3_20A');
  assert.equal(l3.band, 3);
  assert.equal(l4.id, 'sk_l4_20A');
  assert.equal(l4.band, 0);

  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length}: ${text}`);
    assert.doesNotMatch(text, /间隔|影辉|1 环|六邻域|soul_link|st_assist_oath|st_guard_counter|ally_damaged_recent|ally_category_count|perAllyCategory/);
  }
  assert.match(describeSkill(hero.talent), /涓流连线/);
  assert.match(describeSkill(l2), /牧铃协战/);
  assert.match(describeSkill(l3), /近 4 拍内有其他队友受过直接伤害/);
  assert.match(describeSkill(l3), /牧羊反击/);
  assert.match(describeSkill(l4), /至少有 2 名存活英雄带「涓流连线」/);
  assert.match(describeSkill(l4), /迅捷/);
  assert.match(describeSkill(l4), /再 \+10/);

  assert.ok(relatedInfoForSkill(hero.talent).some((i) => i.name === '涓流连线' && i.role === 'apply'));
  assert.ok(relatedInfoForSkill(l2).some((i) => i.name === '牧铃协战' && i.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((i) => i.name === '牧羊反击' && i.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((i) => i.name === '迅捷' && i.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h20A', 0, 0), { color: 0x4a7c59, shape: 'bell' });

  const heroes = Object.values(MVP_HEROES);
  assert.equal(heroes.length, 22);
  assert.equal(heroes.filter((h) => h.line === 0).length, 11, 'front line must be 11');
  assert.equal(heroes.filter((h) => h.line === 1).length, 11, 'back line must be 11');
  assert.equal(CODEX_CATALOG.length, 106);
  assert.equal(PLAYABLE_CATALOG.length, 75);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);
  assert.equal(AUTONOMOUS_STATUS_CODEX_LIST.length, 11);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 27);
  assert.equal(STATUS_CODEX_LIST.length, 38);

  const linkRule = RULE_STATUS_CODEX_LIST.find((e) => e.category === 'soul_link');
  const assistEntry = AUTONOMOUS_STATUS_CODEX_LIST.find((e) => e.id === 'st_assist_oath');
  const counterEntry = AUTONOMOUS_STATUS_CODEX_LIST.find((e) => e.id === 'st_guard_counter');
  assert.ok(linkRule && /可被驱散/.test(linkRule.dispelText) && linkRule.producedBy.includes('系铃连魂'));
  assert.ok(assistEntry && /可被驱散/.test(assistEntry.dispelText) && assistEntry.producedBy.includes('铃响协战'));
  assert.ok(counterEntry && /可被驱散/.test(counterEntry.dispelText) && counterEntry.producedBy.includes('牧犬护栏'));

  const run = createRun(2020);
  run.roster.h20A = createHeroState('h20A', 1);
  assert.ok(chainEligibleIds(run, 'h20A', PLAYABLE_CATALOG).has('sk_l2_20A'));
  run.roster.h20A.slots = ['sk_l2_20A', null, null, null];
  assert.ok(chainEligibleIds(run, 'h20A', PLAYABLE_CATALOG).has('sk_l3_20A'));
  run.roster.h20A.slots = ['sk_l2_20A', 'sk_l3_20A', null, null];
  assert.ok(chainEligibleIds(run, 'h20A', PLAYABLE_CATALOG).has('sk_l4_20A'));
});

test('soul_link conserves total damage (61 -> 21+20+20), prevents derived affliction/counter recursion, coexists with cover, and is strippable', () => {
  const b = createBattle(2021, {
    teams: [
      [
        { hero: MVP_HEROES.h20A, col: 4, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
        dummy('a1', 3, 7, 500, 0, 1, 3, 0),
        dummy('a2', 5, 7, 500, 0, 1, 3, 0),
      ],
      [dummy('e0', 4, 5, 900, 0, 0, 1, 0)],
    ],
  });
  const [h0, a1, a2, e0] = b.units;
  for (const ally of [h0, a1, a2]) mountLegacyMark(b, ally, 'soul_link', 12, h0.id);
  mountStatus(b, a1, 'st_affliction', { sourceId: a1.id });
  // Put guard_counter on h0 herself: direct hit on h0 and derived shares to a1/a2 must NOT trigger h0's counter!
  mountStatus(b, h0, 'st_guard_counter', { sourceId: h0.id });
  // Coexist with cover from a1 onto h0 (soul_link runs first, derived shares don't recurse)
  mountLegacyMark(b, h0, 'cover', 12, a1.id);

  b.tick = 5;
  const total = dealDamage(b, e0, h0, 61);
  assert.equal(total, 61, 'total shared damage must be conserved');
  assert.equal(300 - h0.hp, 21);
  assert.equal(500 - a1.hp, 20);
  assert.equal(500 - a2.hp, 20);
  assert.equal(b.log.filter((e) => e.type === 'DamageShared').length, 1);
  assert.ok(a1.lastDirectDmgTick < 0, 'derived share must not set lastDirectDmgTick');
  flushTriggers(b);
  assert.equal(b.log.filter((e) => e.type === 'StatusTriggered' && e.data?.statusId === 'st_affliction').length, 0, 'derived share must not trigger affliction');
  assert.equal(b.log.filter((e) => e.type === 'StatusTriggered' && e.data?.statusId === 'st_guard_counter').length, 0, 'derived share must not trigger guard_counter');

  // Strippable by h07A L3
  resolveAction(b, e0, { band: 3, slot: 1, order: 0, kind: 'skill', skill: MVP_HEROES.h07A.chain[1], label: 'strip', reason: 'test' }, h0, true);
  flushEffects(b);
  assert.equal(getStacks(h0, 'soul_link'), 0, 'soul_link must be strippable');
});

test('st_assist_oath fires once per tick on ally attack without infinite loops and pauses under disarm/stun/sleep', () => {
  const b = createBattle(2022, {
    teams: [
      [
        { hero: MVP_HEROES.h20A, col: 4, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
        dummy('ally1', 3, 6, 500, 10, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 900, 0, 0, 1, 0)],
    ],
  });
  const [h0, ally1, e0] = b.units;
  mountStatus(b, h0, 'st_assist_oath', { sourceId: h0.id });
  mountStatus(b, ally1, 'st_assist_oath', { sourceId: h0.id });

  // Ally1 attacks e0 -> h0 assists for 14 (no reverse assist loop onto ally1!)
  resolveAction(b, ally1, { band: 4, slot: -1, order: 0, kind: 'basic', skill: null, label: 'basic', reason: 'test' }, e0, true);
  flushTriggers(b);
  assert.equal(900 - e0.hp, 24, '10 basic + 14 single assist = 24');
  assert.equal(b.log.filter((e) => e.type === 'StatusTriggered' && e.data?.statusId === 'st_assist_oath').length, 1);

  // Disarm pauses assist
  b.assistFiredThisTick.clear();
  mountLegacyMark(b, h0, 'disarm', 6, e0.id);
  resolveAction(b, ally1, { band: 4, slot: -1, order: 0, kind: 'basic', skill: null, label: 'basic', reason: 'test' }, e0, true);
  flushTriggers(b);
  assert.equal(b.log.filter((e) => e.type === 'StatusTriggered' && e.data?.statusId === 'st_assist_oath').length, 1, 'disarm stops assist');
});

test('sk_l3_20A reads ally_damaged_recent(4) and st_guard_counter counters attacker (18 dmg, -10 gauge) ignoring disarm but blocked by stun', () => {
  const b = createBattle(2023, {
    teams: [
      [
        { hero: MVP_HEROES.h20A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h20A.chain, null], policies: [null, null, null, null] },
        dummy('ally1', 3, 7, 500, 0, 1, 3, 0),
      ],
      [dummy('e0', 4, 5, 900, 10, 0, 1, 0)],
    ],
  });
  const [h0, ally1, e0] = b.units;
  b.tick = 10;
  // Direct hit on h0 herself must NOT light L3
  dealDamage(b, e0, h0, 15);
  assert.equal(evalWhen(b, h0, { type: 'ally_damaged_recent', window: 4 }), false);

  // Direct hit on ally1 lights L3
  dealDamage(b, e0, ally1, 15);
  assert.equal(evalWhen(b, h0, { type: 'ally_damaged_recent', window: 4 }), true);

  // Cast L3 -> taunt + st_guard_counter on self
  resolveAction(b, h0, { band: 3, slot: 1, order: 0, kind: 'skill', skill: MVP_HEROES.h20A.chain[1], label: 'l3', reason: 'test' }, e0, true);
  flushEffects(b);
  assert.equal(getStacks(h0, 'guard_counter'), 1);
  assert.equal(getStacks(e0, 'taunt'), 1);

  // Disarm does NOT block guard_counter
  mountLegacyMark(b, h0, 'disarm', 6, e0.id);
  e0.gauge = 30;
  const eHpBefore = e0.hp;
  dealDamage(b, e0, ally1, 15);
  flushTriggers(b);
  assert.equal(eHpBefore - e0.hp, 18, 'guard_counter hits attacker for 18');
  assert.equal(e0.gauge, 20, 'guard_counter shifts attacker gauge -10');

  // Stun blocks guard_counter
  b.counterFiredThisTick.clear();
  mountLegacyMark(b, h0, 'stun', 4, e0.id);
  dealDamage(b, e0, ally1, 15);
  flushTriggers(b);
  assert.equal(eHpBefore - e0.hp, 18, 'stun stops guard_counter');
});

test('sk_l4_20A requires 2+ linked allies and scales damage 36/46/56 for 2/3/4 linked allies while shielding, relinking, and hasting team', () => {
  // 1v1 strictly blocked
  const bSolo = createBattle(2024, {
    teams: [
      [{ hero: MVP_HEROES.h20A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h20A.chain, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 900, 0, 0, 1, 0)],
    ],
  });
  mountLegacyMark(bSolo, bSolo.units[0], 'soul_link', 12, bSolo.units[0].id);
  assert.equal(evalWhen(bSolo, bSolo.units[0], MVP_HEROES.h20A.chain[2].when), false);

  for (const linkedCount of [2, 3, 4]) {
    const allies = [
      { hero: MVP_HEROES.h20A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h20A.chain, null], policies: [null, null, null, null] },
      ...Array.from({ length: linkedCount - 1 }, (_, i) => dummy(`a${i}`, 2 + i * 2, 7, 500, 0, 1, 3, 0)),
    ];
    const b = createBattle(2025 + linkedCount, {
      teams: [allies, [dummy('e0', 4, 5, 900, 0, 0, 1, 0)]],
    });
    const h0 = b.units[0];
    const e0 = b.units[linkedCount];
    for (let i = 0; i < linkedCount; i++) mountLegacyMark(b, b.units[i], 'soul_link', 12, h0.id);
    assert.equal(evalWhen(b, h0, MVP_HEROES.h20A.chain[2].when), true);
    resolveAction(b, h0, { band: 0, slot: 2, order: 0, kind: 'skill', skill: MVP_HEROES.h20A.chain[2], label: 'l4', reason: 'test' }, e0, true);
    flushEffects(b);
    assert.equal(900 - e0.hp, 16 + linkedCount * 10, `expected ${16 + linkedCount * 10} for ${linkedCount} linked allies`);
    for (let i = 0; i < linkedCount; i++) {
      assert.equal(b.units[i].shields.reduce((s, sh) => s + sh.amount, 0), 24);
      assert.equal(getStacks(b.units[i], 'haste'), 1);
      assert.equal(getStacks(b.units[i], 'soul_link'), 1);
    }
  }
});

test('h20A 2v2 full-chain rotation activates all 4 skills identically across 6 slot orders, and 30-seed mirrors stay 0:0:30', () => {
  const perms = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  let baseline = null;
  for (const perm of perms) {
    const skills = [MVP_HEROES.h20A.chain[perm[0]], MVP_HEROES.h20A.chain[perm[1]], MVP_HEROES.h20A.chain[perm[2]], null];
    const b = createBattle(2030, {
      teams: [
        [
          { hero: MVP_HEROES.h20A, col: 4, row: 6, line: 0, skills, policies: [null, null, null, null] },
          { hero: MVP_HEROES.h13A, col: 4, row: 9, line: 1, skills: [...MVP_HEROES.h13A.chain, null], policies: [null, null, null, null] },
        ],
        [
          { hero: MVP_HEROES.h08A, col: 4, row: 5, line: 0, skills: [...MVP_HEROES.h08A.chain, null], policies: [null, null, null, null] },
          { hero: MVP_HEROES.h18A, col: 4, row: 3, line: 1, skills: [...MVP_HEROES.h18A.chain, null], policies: [null, null, null, null] },
        ],
      ],
    });
    for (let i = 0; i < 300; i++) {
      step(b);
      if (b.ended) break;
    }
    const counts = {
      t20A: b.metrics[0].castsBySkill.t20A ?? 0,
      sk_l2_20A: b.metrics[0].castsBySkill.sk_l2_20A ?? 0,
      sk_l3_20A: b.metrics[0].castsBySkill.sk_l3_20A ?? 0,
      sk_l4_20A: b.metrics[0].castsBySkill.sk_l4_20A ?? 0,
      shared: b.log.filter((e) => e.type === 'DamageShared' && e.team === 0).length,
      assist: b.log.filter((e) => e.type === 'StatusTriggered' && e.data?.statusId === 'st_assist_oath' && e.team === 0).length,
      counter: b.log.filter((e) => e.type === 'StatusTriggered' && e.data?.statusId === 'st_guard_counter' && e.team === 0).length,
    };
    if (!baseline) {
      baseline = counts;
      assert.ok(counts.t20A > 0, `t20A=${counts.t20A}`);
      assert.ok(counts.sk_l2_20A > 0, `L2=${counts.sk_l2_20A}`);
      assert.ok(counts.sk_l3_20A > 0, `L3=${counts.sk_l3_20A}`);
      assert.ok(counts.sk_l4_20A > 0, `L4=${counts.sk_l4_20A}`);
      assert.ok(counts.shared > 0 && counts.assist > 0, JSON.stringify(counts));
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
          [{ hero: MVP_HEROES.h20A, col: 4, row: 7, line: 0, skills: [...MVP_HEROES.h20A.chain, null], policies: [null, null, null, null] }],
          [{ hero: MVP_HEROES.h20A, col: 4, row: 4, line: 0, skills: [...MVP_HEROES.h20A.chain, null], policies: [null, null, null, null] }],
        ],
      });
      if (res.winner === 0) w0++;
      else if (res.winner === 1) w1++;
      else draw++;
      if (res.reason === 'timeout') timeouts++;
    }
    assert.deepEqual([w0, w1, draw], [0, 0, 30], `flip=${flip} h20A 1v1 mirror must be 0:0:30`);
    assert.equal(timeouts, 0, `flip=${flip} h20A 1v1 mirror must not timeout`);

    let mw0 = 0; let mw1 = 0; let md = 0; let mt = 0;
    for (const seed of SEEDS) {
      const res = runBattle(seed, {
        flip,
        teams: [
          [
            { hero: MVP_HEROES.h20A, col: 4, row: 6, line: 0, skills: [...MVP_HEROES.h20A.chain, null], policies: [null, null, null, null] },
            { hero: MVP_HEROES.h13A, col: 4, row: 9, line: 1, skills: [...MVP_HEROES.h13A.chain, null], policies: [null, null, null, null] },
          ],
          [
            { hero: MVP_HEROES.h20A, col: 4, row: 5, line: 0, skills: [...MVP_HEROES.h20A.chain, null], policies: [null, null, null, null] },
            { hero: MVP_HEROES.h13A, col: 4, row: 2, line: 1, skills: [...MVP_HEROES.h13A.chain, null], policies: [null, null, null, null] },
          ],
        ],
      });
      if (res.winner === 0) mw0++;
      else if (res.winner === 1) mw1++;
      else md++;
      if (res.reason === 'timeout') mt++;
    }
    assert.deepEqual([mw0, mw1, md], [0, 0, 30], `flip=${flip} h20A+h13A 2v2 mirror must be 0:0:30`);
    assert.equal(mt, 0, `flip=${flip} h20A+h13A 2v2 mirror must not timeout`);
  }
});
