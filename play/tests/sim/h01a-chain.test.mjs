import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { dealDamage, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { ZONE_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h01A full chain literals, describe text, visual profile, shop progression, and pool counts (18/94/63/54/31/6)', () => {
  const hero = MVP_HEROES.h01A;
  assert.equal(hero.id, 'h01A');
  assert.equal(hero.name, '黄昏中转站·摆渡');
  assert.equal(hero.faction, '派系·壹');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 290);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 1);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't01A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(l2.id, 'sk_l2_01A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 11);
  assert.equal(l3.id, 'sk_l3_01A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 9);
  assert.equal(l4.id, 'sk_l4_01A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /自身没有护盾/);
  assert.match(dTalent, /被伤害击破时/);
  assert.match(dTalent, /反震 14 点伤害/);
  assert.match(dL2, /近 4 拍内有其他队友受过直接伤害/);
  assert.match(dL2, /被伤害击破时/);
  assert.match(dL2, /反震 18 点伤害/);
  assert.match(dL3, /嘲讽/);
  assert.match(dL3, /碎甲/);
  assert.match(dL4, /至多 2 名队友/);
  assert.match(dL4, /36 点护盾/);
  assert.match(dL4, /3 拍眩晕/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length}`);
    assert.doesNotMatch(text, /间隔|影辉|1 环|六邻域|onBreak|stunTicks|self_has_shield|ally_hp_below|enemy_charging/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '护盾' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '嘲讽' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '碎甲' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '护盾' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '眩晕' && item.role === 'apply'));

  assert.deepEqual(unitVisualProfile('h01A', 0, 0), { color: 0xc28642, shape: 'lantern' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  // sanctuary engine support remains implemented (5/5); producer moves from h19A to h15A in Batch 3
  assert.equal(ZONE_CODEX_LIST.filter((z) => z.implemented).length, 6);

  const run = createRun(101);
  run.roster.h01A = createHeroState('h01A', 1);
  const s0 = chainEligibleIds(run, 'h01A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_01A') && !s0.has('sk_l3_01A') && !s0.has('sk_l4_01A'));
  run.roster.h01A.slots = ['sk_l2_01A', null, null, null];
  const s1 = chainEligibleIds(run, 'h01A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_01A') && s1.has('sk_l3_01A') && !s1.has('sk_l4_01A'));
  run.roster.h01A.slots = ['sk_l2_01A', 'sk_l3_01A', null, null];
  assert.ok(chainEligibleIds(run, 'h01A', PLAYABLE_CATALOG).has('sk_l4_01A'));
});

test('on_shield_break fires on damage break only, skips expire/strip/pierceShield, and isolates reflect/sleep/brittle while honoring hell/immune', () => {
  // 1. Damage break triggers ShieldBroken, AoE reflect dmg, gauge push, does not trigger reflect recursion, does not wake sleep, ignores brittle
  const b = createBattle(102, {
    teams: [
      [dummy('h0', 4, 6, 500, 0, 0, 1, 0)],
      [
        dummy('e0', 4, 5, 500, 0, 0, 1, 0),
        dummy('e1', 5, 5, 500, 0, 0, 1, 0),
      ],
    ],
  });
  const [h, e0, e1] = b.units;
  h.shields.push({ amount: 22, remain: 8, onBreak: { dmg: 16, radius: 1, limit: 3, gauge: -10 } });
  e0.gauge = 30;
  mountStatus(b, e0, 'st_affliction', { sourceId: e0.id });
  mountLegacyMark(b, e0, 'brittle', 10, h.id);
  mountLegacyMark(b, e1, 'sleep', 10, h.id);
  dealDamage(b, e0, h, 30);
  step(b);
  assert.equal(b.log.filter((ev) => ev.type === 'ShieldBroken').length, 1);
  assert.equal(500 - e0.hp, 16, 'onBreak ignores brittle +4');
  assert.equal(500 - e1.hp, 16, 'neighbor also takes 16');
  assert.equal(e0.gauge, 20, 'gauge pushed -10');
  assert.equal(b.metrics[1].reflectDmg, 0, 'onBreak isReflect does not trigger affliction reflect');
  assert.ok(getStacks(e1, 'sleep') > 0, 'onBreak must not wake sleep');

  // 2. Natural expiry must NOT trigger
  const bExp = createBattle(103, {
    teams: [
      [dummy('h0', 4, 6, 500, 0, 0, 1, 0)],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  bExp.units[0].shields.push({ amount: 22, remain: 1, onBreak: { dmg: 16, radius: 1, limit: 3 } });
  step(bExp);
  assert.equal(bExp.log.filter((ev) => ev.type === 'ShieldBroken').length, 0);
  assert.equal(bExp.units[1].hp, 500);

  // 3. strip (h07A L3) must NOT trigger
  const bStrip = createBattle(104, {
    teams: [
      [dummy('h0', 4, 6, 500, 0, 0, 1, 0)],
      [{ hero: MVP_HEROES.h07A, col: 4, row: 5, line: 0, skills: [MVP_HEROES.h07A.chain[1], null, null, null], policies: [null, null, null, null] }],
    ],
  });
  const [hs, eStrip] = bStrip.units;
  hs.shields.push({ amount: 22, remain: 8, onBreak: { dmg: 16, radius: 1, limit: 3 } });
  resolveAction(bStrip, eStrip, { band: 3, slot: 0, order: 0, kind: 'skill', skill: MVP_HEROES.h07A.chain[1], label: 'strip', reason: 'test' }, hs);
  step(bStrip);
  assert.equal(hs.shields.length, 0, 'shield stripped by h07A');
  assert.equal(bStrip.log.filter((ev) => ev.type === 'ShieldBroken').length, 0, 'strip must not trigger onBreak');

  // 4. pierceShield must NOT trigger
  const bPierce = createBattle(105, {
    teams: [
      [dummy('h0', 4, 6, 500, 0, 0, 1, 0)],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [hp, ep] = bPierce.units;
  hp.shields.push({ amount: 22, remain: 8, onBreak: { dmg: 16, radius: 1, limit: 3 } });
  dealDamage(bPierce, ep, hp, 40, false, false, false, true);
  step(bPierce);
  assert.equal(500 - hp.hp, 40);
  assert.equal(bPierce.log.filter((ev) => ev.type === 'ShieldBroken').length, 0, 'pierceShield must not trigger onBreak');

  // 5. Hell x1.25 scaling & immune blocking stunTicks
  const bHell = createBattle(106, {
    teams: [
      [dummy('h0', 4, 6, 500, 0, 0, 1, 0)],
      [
        dummy('e0', 4, 5, 500, 0, 0, 1, 0),
        dummy('e1', 5, 5, 500, 0, 0, 1, 0),
      ],
    ],
  });
  const [hh, eh0, eh1] = bHell.units;
  bHell.tick = 600;
  bHell.hell = true;
  mountLegacyMark(bHell, eh0, 'immune', 10, eh0.id);
  hh.shields.push({ amount: 10, remain: 8, onBreak: { dmg: 20, radius: 1, limit: 3, stunTicks: 3 } });
  dealDamage(bHell, eh0, hh, 15);
  step(bHell);
  assert.equal(500 - eh0.hp, 25, 'hell x1.25 scales 20 -> 25');
  assert.equal(getStacks(eh0, 'stun'), 0, 'immune blocks break stun');
  assert.ok(getStacks(eh1, 'stun') > 0, 'non-immune neighbor stunned by break');
});

test('sk_l3_01A interrupts cast with taunt+brittle and sk_l4_01A shields up to 2 lowest allies with 36 stun break shield+gauge', () => {
  const hero = MVP_HEROES.h01A;
  const [, l3, l4] = hero.chain;

  const b3 = createBattle(107, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h3, e3] = b3.units;
  h3.targetId = e3.id;
  b3.casts.push({
    unitId: e3.id,
    choice: { band: 0, slot: 0, order: 0, kind: 'skill', skill: MVP_HEROES.h03A.chain[2], label: 'bell', reason: 'test' },
    targetId: h3.id, remain: 2, startedTick: 0,
  });
  resolveAction(b3, h3, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e3);
  step(b3);
  assert.equal(500 - e3.hp, 24);
  assert.ok(getStacks(e3, 'taunt') > 0);
  assert.ok(getStacks(e3, 'brittle') > 0);
  assert.ok(b3.log.some((ev) => ev.type === 'CastVoided' && ev.unitId === e3.id));

  const b4 = createBattle(108, {
    teams: [
      [
        { hero, col: 4, row: 6, line: 0, skills: [l4, null, null, null], policies: [null, null, null, null] },
        dummy('ally', 4, 7, 200, 0, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h4, ally, e4] = b4.units;
  h4.targetId = e4.id;
  ally.hp = 50;
  ally.hpSnapshot = 50;
  resolveAction(b4, h4, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, ally);
  step(b4);
  assert.equal(getStacks(ally, 'undying'), 0, 'undying stripped from h01A L4');
  assert.equal(ally.shields.reduce((s, sh) => s + sh.amount, 0), 36, 'lowest ally receives 36 break shield');
  assert.equal(h4.shields.reduce((s, sh) => s + sh.amount, 0), 36, 'second lowest ally (self) also receives 36 break shield');
  assert.equal(ally.gauge, 20, 'lowest ally gets gauge +20');

  // Massive hit breaks shield and triggers ShieldBroken
  dealDamage(b4, e4, ally, 100);
  step(b4);
  assert.equal(b4.log.filter((ev) => ev.type === 'ShieldBroken' && ev.unitId === ally.id).length, 1);
});

test('h01A 300-tick rotation uses all 4 skills identically across all 6 slot orders', () => {
  const hero = MVP_HEROES.h01A;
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
    const b = createBattle(109, {
      teams: [
        [
          { hero, col: 3, row: 6, line: 0, skills, policies: [null, null, null, null] },
          dummy('ally', 4, 6, 4000, 0, 0, 1, 0),
        ],
        [dummy('e0', 4, 5, 4000, 28, 0, 1, 15, {
          id: 't_e0_sweep', name: '横扫', cd: 4, cost: 0, band: 2,
          shape: 'ring', radius: 1,
          target: { side: 'enemy', area: { center: 'target', n: 1 }, pick: 'nearest', limit: 3 },
          when: { type: 'always' }, effects: [{ type: 'damage', dmg: 24 }],
        })],
      ],
    });
    b.units[1].hp = 3500;
    b.units[1].hpSnapshot = 3500;
    for (let i = 0; i < 300; i++) step(b);
    const c = b.metrics[0].castsBySkill;
    countsList.push({ t01A: c.t01A ?? 0, l2: c.sk_l2_01A ?? 0, l3: c.sk_l3_01A ?? 0, l4: c.sk_l4_01A ?? 0 });
  }
  const first = countsList[0];
  assert.ok(first.t01A > 0 && first.l2 > 0 && first.l3 > 0 && first.l4 > 0, `all 4 skills must fire: ${JSON.stringify(first)}`);
  for (const row of countsList) assert.deepEqual(row, first);
});

test('h01A 1v1 and 2v2 full-chain 30-seed mirrors hold 0:0:30 with zero timeouts', () => {
  const hero = MVP_HEROES.h01A;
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
        [{ hero, col: 4, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 5, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      ],
    });
    wins1[b1.winner]++;
    if (b1.reason === 'timeout') timeouts1++;

    const b2 = runBattle(seed, {
      flip: seed % 2 === 0,
      teams: [
        [
          { hero, col: 3, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
          { hero: h05, col: 5, row: 8, line: 1, skills: [...h05.chain, null], policies: [null, null, null, null] },
        ],
        [
          { hero, col: 5, row: 5, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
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
