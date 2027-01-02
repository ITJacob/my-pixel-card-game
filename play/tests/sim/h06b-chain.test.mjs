import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  createBattle, describeSkill, getStacks, mountLegacyMark, mountStatus,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, flushTriggers, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { AUTONOMOUS_STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST, STATUS_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h06B full chain literals, describe text, badges, visual profile, shop progression, and catalog/status counts (27/140/109/31/81/12/39)', () => {
  const hero = MVP_HEROES.h06B;
  assert.equal(hero.id, 'h06B');
  assert.equal(hero.name, '秩序法庭·查封');
  assert.equal(hero.faction, '派系·叁');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 215);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 3);

  assert.equal(hero.talent.id, 't06B');
  assert.equal(hero.talent.name, '签发查封令');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_06B');
  assert.equal(l2.name, '冻结资产');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 9);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_06B');
  assert.equal(l3.name, '强拆清算');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_06B');
  assert.equal(l4.name, '全额罚没');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 16);
  assert.equal(l4.cost, 4);
  assert.equal(l4.castTime, 1);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /查封令/);
  assert.match(dTalent, /18/);
  assert.match(dTalent, /能量 \+1/);
  assert.match(dL2, /重伤/);
  assert.match(dL2, /量表 -14/);
  assert.match(dL3, /剥离/);
  assert.match(dL3, /查封令/);
  assert.match(dL3, /能量 -1/);
  assert.match(dL4, /28 点无视护盾伤害/);
  assert.match(dL4, /查封令/);
  assert.match(dL4, /重伤/);
  assert.match(dL4, /吟唱 1 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /st_seal_order|seal_order|on_sustain|pierceShield|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '查封令' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '重伤' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h06B', 0, 0), { color: 0x3b4d78, shape: 'gavel' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(AUTONOMOUS_STATUS_CODEX_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);
  const sealEntry = AUTONOMOUS_STATUS_CODEX_LIST.find((e) => e.id === 'st_seal_order');
  assert.ok(sealEntry && /可被净化/.test(sealEntry.dispelText) && sealEntry.producedBy.includes('签发查封令'));

  const frontline = Object.values(MVP_HEROES).filter((h) => h.line === 0).length;
  const backline = Object.values(MVP_HEROES).filter((h) => h.line === 1).length;
  assert.equal(frontline, 17);
  assert.equal(backline, 17);

  const run = createRun(1060);
  run.roster.h06B = createHeroState('h06B', 1);
  const s0 = chainEligibleIds(run, 'h06B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_06B') && !s0.has('sk_l3_06B') && !s0.has('sk_l4_06B'));
  run.roster.h06B.slots = ['sk_l2_06B', null, null, null];
  const s1 = chainEligibleIds(run, 'h06B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_06B') && s1.has('sk_l3_06B') && !s1.has('sk_l4_06B'));
  run.roster.h06B.slots = ['sk_l2_06B', 'sk_l3_06B', null, null];
  assert.ok(chainEligibleIds(run, 'h06B', PLAYABLE_CATALOG).has('sk_l4_06B'));
});

test('st_seal_order triggers on heal/shield/sanctuary/root (1/unit/tick), pierces shield, drains energy -1, skips 0-gain heal, does not wake sleep, and respects cleanse/immune', () => {
  const hero = MVP_HEROES.h06B;
  const b = createBattle(1061, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  mountStatus(b, e, 'st_seal_order', { sourceId: h.id });
  e.energy = 5;

  // 0-gain heal at full HP does NOT trigger
  b.pendingEffects.push({ unitId: e.id, targetId: e.id, effect: { type: 'heal', amount: 30 } });
  flushEffects(b);
  flushTriggers(b);
  assert.equal(e.hp, 500, 'full-HP 0-gain heal must not trigger seal_order');
  assert.equal(e.energy, 5);

  // Valid heal + shield in same tick triggers ONLY ONCE, pierces shield, drains energy -1, does not wake sleep
  e.hp = 400;
  mountLegacyMark(b, e, 'sleep', 6);
  b.pendingEffects.push({ unitId: e.id, targetId: e.id, effect: { type: 'heal', amount: 25 } });
  b.pendingEffects.push({ unitId: e.id, targetId: e.id, effect: { type: 'shield', amount: 40, ticks: 6 } });
  flushEffects(b);
  flushTriggers(b);
  assert.equal(e.hp, 407, '400 + 25 heal - 18 seal_order = 407 (1 trigger cap)');
  assert.equal(e.shields.reduce((s, sh) => s + sh.amount, 0), 40, 'seal_order pierces shield');
  assert.equal(e.energy, 4, '5 - 1 energy');
  assert.equal(getStacks(e, 'sleep'), 1, 'derived seal_order must not wake sleep');

  // Next tick: shield alone triggers
  b.sealFiredThisTick.clear();
  e.shields = [];
  b.pendingEffects.push({ unitId: e.id, targetId: e.id, effect: { type: 'shield', amount: 30, ticks: 6 } });
  flushEffects(b);
  flushTriggers(b);
  assert.equal(e.hp, 389, '407 - 18 = 389');
  assert.equal(e.energy, 3, '4 - 1 = 3');

  // st_root on_tick heal triggers on_sustain on the same tick via bounded flushTriggers loop
  b.sealFiredThisTick.clear();
  mountStatus(b, e, 'st_root', { sourceId: e.id });
  const root = e.statuses.find((s) => s.id === 'st_root');
  root.age = 3; // next step hits interval=4
  const hpBeforeRoot = e.hp;
  const energyBeforeRoot = e.energy;
  step(b);
  assert.equal(e.hp, hpBeforeRoot + 2 - 18, 'st_root heals 2 then seal_order deals 18');
  assert.ok(e.energy <= energyBeforeRoot, 'energy drained by seal_order on same tick');

  // Cleanse removes seal_order
  const cleanseSkill = MVP_HEROES.h07A.chain[0];
  resolveAction(b, e, { band: 2, slot: 0, order: 0, kind: 'skill', skill: cleanseSkill, label: '越权清洗', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(e, 'seal_order'), 0, 'cleanse removes seal_order');

  // Immune blocks seal_order
  mountLegacyMark(b, e, 'immune', 6);
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(e, 'seal_order'), 0, 'immune blocks seal_order');
  assert.equal(getStacks(e, 'immune'), 0, 'immune consumed');
});

test('h06B L2/L3/L4 mechanics and sanctuary zone sustain trigger', () => {
  const hero = MVP_HEROES.h06B;
  const [l2, l3, l4] = hero.chain;

  const b = createBattle(1062, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 600, 0, 0, 1, 0), dummy('e1', 5, 5, 600, 0, 0, 1, 0)],
    ],
  });
  const [h, e0, e1] = b.units;

  // L2: 18 dmg + wound 8 + gauge -14
  e0.gauge = 30;
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 18);
  assert.equal(getStacks(e0, 'wound'), 1);
  assert.equal(e0.gauge, 16);

  // L3: strip 2 (shield + empower) + 22 base + 10 seal bonus + 20 perStrip = 52 dmg + energy -1
  e0.hp = 600;
  e0.energy = 5;
  e0.shields.push({ amount: 40, remain: 6 });
  mountLegacyMark(b, e0, 'empower', 6);
  mountStatus(b, e0, 'st_seal_order', { sourceId: h.id });
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(e0.shields.length, 0);
  assert.equal(getStacks(e0, 'empower'), 0);
  assert.equal(600 - e0.hp, 52, '22 base + 10 seal bonus + 20 perStrip = 52');
  assert.equal(e0.energy, 4);

  // L4: ring 28 (+14 vs seal_order = 42 pierced) + mounts seal_order + wound 6
  e0.hp = 600;
  e1.hp = 600;
  e0.shields.push({ amount: 50, remain: 6 });
  mountStatus(b, e0, 'st_seal_order', { sourceId: h.id });
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e0);
  flushEffects(b);
  assert.equal(600 - e0.hp, 42, '28 + 14 seal_order bonus = 42 pierced');
  assert.equal(600 - e1.hp, 28, '28 pierced on unsealed target');
  assert.equal(e0.shields.reduce((s, sh) => s + sh.amount, 0), 50, 'shield untouched');
  assert.equal(getStacks(e1, 'seal_order'), 1, 'seal_order applied to ring target');
  assert.equal(getStacks(e1, 'wound'), 1, 'wound applied to ring target');

  // Sanctuary zone heal triggers seal_order
  const bs = createBattle(1063, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [null, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 600, 0, 0, 1, 0)],
    ],
  });
  const [hs, es] = bs.units;
  es.hp = 400;
  es.energy = 5;
  mountStatus(bs, es, 'st_seal_order', { sourceId: hs.id });
  bs.pendingEffects.push({
    unitId: es.id, targetId: es.id,
    effect: { type: 'hex_zone', zoneKind: 'sanctuary', radius: 1, ticks: 8, interval: 1, tickHeal: 12 },
  });
  flushEffects(bs);
  step(bs);
  assert.equal(es.hp, 400 + 12 - 18, 'sanctuary heal 12 triggers seal_order 18');
  assert.equal(es.energy, 4);
});

test('h06B full chain 300-tick rotation hits all 4 skills and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h06B;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1064, {
      teams: [
        [{ hero, col: 4, row: 8, line: 1, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 3000, 0, 0, 1, 0)],
      ],
    });
    const counts = { t06B: 0, sk_l2_06B: 0, sk_l3_06B: 0, sk_l4_06B: 0 };
    for (let t = 0; t < 300 && !b.ended; t++) {
      step(b);
      for (const ev of b.log) {
        if (ev.tick === b.tick && ev.team === 0 && ev.type === 'ActionResolved' && ev.skillId && ev.skillId in counts) {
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
  console.log('H06B_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t06B > 0, `t06B must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l2_06B > 0, `L2 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_06B > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_06B > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h06B 1v1 and 2v2 (with h14A healer actively triggering on_sustain) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h06B;
  const healer = MVP_HEROES.h14A;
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
        { hero, col: 3, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: healer, col: 5, row: 8, line: 1, skills: [...healer.chain, null], policies: [null, null, null, null] },
      ],
      [
        { hero, col: 5, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        { hero: healer, col: 3, row: 3, line: 1, skills: [...healer.chain, null], policies: [null, null, null, null] },
      ],
    ],
  }));
  assert.deepEqual(mirror1, [0, 0, 30], `h06B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h06B 2v2 mirror (with h14A) expected 0:0:30, got ${mirror2.join(':')}`);
});
