import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { cellKey } from '../../.test-dist/sim/geometry.js';
import { resolveAction } from '../../.test-dist/sim/effects.js';
import { evalWhen } from '../../.test-dist/sim/policy.js';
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

test('h19A full chain literals, describe text, visual profile, shop progression, pool counts (17/91/60/51/31/6) and 5/5 zones implemented', () => {
  const hero = MVP_HEROES.h19A;
  assert.equal(hero.id, 'h19A');
  assert.equal(hero.name, '观众席·炙域');
  assert.equal(hero.faction, '派系·捌');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 230);
  assert.equal(hero.atk, 10);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't19A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(l2.id, 'sk_l2_19A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 10);
  assert.equal(l3.id, 'sk_l3_19A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 9);
  assert.equal(l4.id, 'sk_l4_19A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);
  assert.equal(l4.cost, 5);
  assert.equal(l4.castTime, 3);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /灼蚀格域/);
  assert.match(dTalent, /每 4 拍/);
  assert.match(dTalent, /10 点持续伤害/);
  assert.match(dL2, /施放过技能或天赋/);
  assert.match(dL2, /灼蚀格域/);
  assert.match(dL2, /能量 \+2/);
  assert.match(dL3, /围困/);
  assert.match(dL3, /重伤/);
  assert.match(dL4, /灼蚀格域/);
  assert.match(dL4, /吟唱 3 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length}`);
    assert.doesNotMatch(text, /间隔|影辉|1 环|六邻域|tickDmg|tickHeal|has_zone|zoneKind|onLowestAlly/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '灼蚀格域' && item.role === 'zone'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '灼蚀格域' && item.role === 'zone'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '围困' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '重伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '重伤' && item.role === 'read'));

  assert.deepEqual(unitVisualProfile('h19A', 0, 0), { color: 0xb85d3b, shape: 'stage' });

  assert.equal(Object.keys(MVP_HEROES).length, 22);
  assert.equal(CODEX_CATALOG.length, 125);
  assert.equal(PLAYABLE_CATALOG.length, 94);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 66);
  assert.equal(STATUS_LIST.length, 11);
  assert.equal(ZONE_CODEX_LIST.length, 5);
  // sanctuary engine support remains implemented (5/5); producer moves from h19A to h15A in Batch 3
  assert.equal(ZONE_CODEX_LIST.filter((z) => z.implemented).length, 5);

  const run = createRun(1901);
  run.roster.h19A = createHeroState('h19A', 1);
  const s0 = chainEligibleIds(run, 'h19A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_19A') && !s0.has('sk_l3_19A') && !s0.has('sk_l4_19A'));
  run.roster.h19A.slots = ['sk_l2_19A', null, null, null];
  const s1 = chainEligibleIds(run, 'h19A', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_19A') && s1.has('sk_l3_19A') && !s1.has('sk_l4_19A'));
  run.roster.h19A.slots = ['sk_l2_19A', 'sk_l3_19A', null, null];
  assert.ok(chainEligibleIds(run, 'h19A', PLAYABLE_CATALOG).has('sk_l4_19A'));
});

test('hazard active_zone ticks 3 times at age 4/8/12, does not wake sleep or trigger reflect, absorbs shield, scales in hell, and ignores default in_zone', () => {
  const b = createBattle(1902, {
    teams: [
      [dummy('h0', 4, 7, 500, 0, 1, 3, 0)],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  mountLegacyMark(b, e, 'sleep', 20, h.id);
  mountStatus(b, e, 'st_affliction', { sourceId: e.id });
  e.shields.push({ amount: 5, remain: 20 });

  b.zones.push({
    cells: new Set([cellKey(e.col, e.row)]),
    remain: 12,
    team: 0,
    kind: 'hazard',
    tick: b.tick,
    used: false,
    sourceId: h.id,
    age: 0,
    interval: 4,
    tickDmg: 10,
  });

  // Does not pollute default in_zone (hunt/beacon)
  b.tick = 1;
  h.targetId = e.id;
  assert.equal(evalWhen(b, h, { type: 'in_zone' }), false);
  assert.equal(evalWhen(b, h, { type: 'in_zone', zoneKind: 'hazard', zoneSide: 'ally' }), true);

  b.tick = 0;
  const ticksHit = [];
  for (let i = 0; i < 12; i++) {
    const beforeHp = e.hp;
    const beforeShield = e.shields.reduce((s, sh) => s + sh.amount, 0);
    step(b);
    if (e.hp < beforeHp || e.shields.reduce((s, sh) => s + sh.amount, 0) < beforeShield) {
      ticksHit.push({ tick: b.tick, hpLost: beforeHp - e.hp });
    }
  }
  // Fired on ticks 4, 8, 12; first hit absorbed 5 by shield (lost 5 hp), next two lost 10 hp each
  assert.deepEqual(ticksHit.map((x) => x.tick), [4, 8, 12]);
  assert.equal(ticksHit[0].hpLost, 5);
  assert.equal(ticksHit[1].hpLost, 10);
  assert.equal(ticksHit[2].hpLost, 10);
  // Sleep NOT woken & affliction reflect NOT triggered
  assert.ok(getStacks(e, 'sleep') > 0, 'hazard DoT must not wake sleep');
  assert.equal(b.metrics[1].reflectDmg, 0, 'hazard DoT must not trigger reflect');
  assert.equal(b.zones.length, 0, 'hazard zone should expire after 12 ticks');

  // Hell x1.25 scaling check
  const bh = createBattle(1903, {
    teams: [
      [dummy('h0', 4, 7, 500, 0, 1, 3, 0)],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [hh, eh] = bh.units;
  bh.tick = 600;
  bh.hell = true;
  mountLegacyMark(bh, eh, 'snare', 20, hh.id);
  bh.zones.push({
    cells: new Set([cellKey(eh.col, eh.row)]),
    remain: 4, team: 0, kind: 'hazard', tick: 600, used: false,
    sourceId: hh.id, age: 0, interval: 4, tickDmg: 10,
  });
  for (let i = 0; i < 4; i++) step(bh);
  // round(10 * 1.25) = 13
  assert.equal(500 - eh.hp, 13);
});

test('sanctuary active_zone ticks 3 times at age 4/8/12, heals allies only, halves on wound, and ignores default in_zone', () => {
  const b = createBattle(1904, {
    teams: [
      [
        dummy('h0', 4, 8, 500, 0, 1, 3, 0),
        dummy('a1', 4, 7, 300, 0, 0, 1, 0),
        dummy('a2', 3, 7, 300, 0, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h, a1, a2, e] = b.units;
  a1.hp = 200;
  a2.hp = 200;
  e.hp = 200;
  mountLegacyMark(b, a1, 'snare', 20, e.id);
  mountLegacyMark(b, a2, 'snare', 20, e.id);
  mountLegacyMark(b, e, 'snare', 20, h.id);
  mountLegacyMark(b, a2, 'wound', 20, e.id);

  b.zones.push({
    cells: new Set([cellKey(a1.col, a1.row), cellKey(a2.col, a2.row), cellKey(e.col, e.row)]),
    remain: 12,
    team: 0,
    kind: 'sanctuary',
    tick: b.tick,
    used: false,
    sourceId: h.id,
    age: 0,
    interval: 4,
    tickHeal: 12,
  });

  b.tick = 1;
  h.targetId = e.id;
  assert.equal(evalWhen(b, h, { type: 'in_zone' }), false);
  assert.equal(evalWhen(b, h, { type: 'has_zone', zoneKind: 'sanctuary', zoneSide: 'ally' }), true);

  b.tick = 0;
  for (let i = 0; i < 12; i++) step(b);
  assert.equal(a1.hp, 236, 'ally without wound heals 3 * 12 = 36');
  assert.equal(a2.hp, 218, 'ally with wound heals 3 * 6 = 18');
  assert.equal(e.hp, 200, 'enemy must not be healed by ally sanctuary');
  assert.equal(b.zones.length, 0);
});

test('sk_l3_19A applies snare+wound (immune blocks first) and sk_l4_19A deals ring 34 (+16 wound bonus) and refreshes hazard zone', () => {
  const hero = MVP_HEROES.h19A;
  const [, l3, l4] = hero.chain;

  const b3 = createBattle(1905, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l3, null, null, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h3, e3] = b3.units;
  h3.targetId = e3.id;
  mountLegacyMark(b3, e3, 'immune', 10, e3.id);
  resolveAction(b3, h3, { band: 3, slot: 0, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e3);
  b3.immediateEffects = true;
  step(b3);
  assert.equal(500 - e3.hp, 24);
  assert.equal(getStacks(e3, 'snare'), 0, 'immune absorbs first debuff snare');
  assert.ok(getStacks(e3, 'wound') > 0, 'second debuff wound still lands');

  const b4 = createBattle(1906, {
    teams: [
      [{ hero, col: 4, row: 8, line: 1, skills: [l4, null, null, null], policies: [null, null, null, null] }],
      [
        dummy('e0', 4, 5, 500, 0, 0, 1, 0),
        dummy('e1', 3, 5, 500, 0, 0, 1, 0),
      ],
    ],
  });
  const [h4, e40, e41] = b4.units;
  h4.targetId = e40.id;
  mountLegacyMark(b4, e40, 'wound', 10, h4.id);
  resolveAction(b4, h4, { band: 0, slot: 0, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e40);
  step(b4);
  assert.equal(500 - e40.hp, 50, 'wound target takes 34 + 16 = 50');
  assert.equal(500 - e41.hp, 34, 'non-wound neighbor takes 34');
  assert.ok(b4.zones.some((z) => z.kind === 'hazard' && z.team === 0), 'L4 refreshes hazard zone');
});

test('h19A 300-tick rotation uses all 4 skills identically across all 6 slot orders', () => {
  const hero = MVP_HEROES.h19A;
  const [l2, l3, l4] = hero.chain;
  const casterTalent = {
    id: 't_dummy_cast', name: '挥击', cd: 4, cost: 0, band: 2,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' }, effects: [{ type: 'damage', dmg: 1 }],
  };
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
    const b = createBattle(1907, {
      teams: [
        [
          { hero, col: 4, row: 8, line: 1, skills, policies: [null, null, null, null] },
          dummy('tank', 4, 6, 4000, 0, 0, 1, 0),
        ],
        [dummy('e0', 4, 5, 4000, 0, 0, 1, 12, casterTalent)],
      ],
    });
    for (let i = 0; i < 300; i++) step(b);
    const c = b.metrics[0].castsBySkill;
    countsList.push({ t19A: c.t19A ?? 0, l2: c.sk_l2_19A ?? 0, l3: c.sk_l3_19A ?? 0, l4: c.sk_l4_19A ?? 0 });
  }
  const first = countsList[0];
  assert.ok(first.t19A > 0 && first.l2 > 0 && first.l3 > 0 && first.l4 > 0, `all 4 skills must fire: ${JSON.stringify(first)}`);
  for (const row of countsList) assert.deepEqual(row, first);
});

test('h19A 1v1 and 2v2 full-chain 30-seed mirrors hold 0:0:30 with zero timeouts', () => {
  const hero = MVP_HEROES.h19A;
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
