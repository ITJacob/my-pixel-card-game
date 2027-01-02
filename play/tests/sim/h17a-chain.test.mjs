import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, mountStatus, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { cellKey } from '../../.test-dist/sim/geometry.js';
import { dealDamage, flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import { evalWhen } from '../../.test-dist/sim/policy.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { STATUS_CODEX_LIST, RULE_STATUS_CODEX_LIST, ZONE_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 900, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h17A full chain literals, describe text, visual profile, shop progression, and pool counts', () => {
  const hero = MVP_HEROES.h17A;
  assert.equal(hero.id, 'h17A');
  assert.equal(hero.name, '正午公证处·烈阳');
  assert.equal(hero.faction, '派系·捌');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 230);
  assert.equal(hero.atk, 10);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't17A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(l2.id, 'sk_l2_17A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 11);
  assert.equal(l3.id, 'sk_l3_17A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 9);
  assert.equal(l4.id, 'sk_l4_17A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 18);
  assert.equal(l4.cost, 5);
  assert.equal(l4.castTime, 3);

  assert.match(describeSkill(hero.talent), /灼蚀格域/);
  assert.match(describeSkill(hero.talent), /每 4 拍/);
  assert.match(describeSkill(l2), /圣歌协战/);
  assert.match(describeSkill(l2), /16 点护盾/);
  assert.match(describeSkill(l2), /能量 \+2/);
  assert.match(describeSkill(l3), /围困/);
  assert.match(describeSkill(l3), /重伤/);
  assert.match(describeSkill(l4), /灼蚀格域/);
  assert.match(describeSkill(l4), /吟唱 3 拍/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length}: ${text}`);
    assert.doesNotMatch(text, /间隔|影辉|1 环|六邻域|st_assist_oath|tickDmg|zoneKind/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '灼蚀格域' && item.role === 'zone'));
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '圣歌协战' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '围困' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '重伤' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '重伤' && item.role === 'read'));

  assert.deepEqual(unitVisualProfile('h17A', 0, 0), { color: 0xb53838, shape: 'pillar' });

  assert.equal(Object.keys(MVP_HEROES).length, 34);
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(PLAYABLE_CATALOG.filter((e) => e.skill.prerequisite && e.skill.id.startsWith('sk_l')).length, 102);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(RULE_STATUS_CODEX_LIST.length, 30);
  assert.equal(STATUS_CODEX_LIST.length, 42);
  assert.equal(ZONE_CODEX_LIST.length, 6);
  assert.equal(ZONE_CODEX_LIST.filter((z) => z.implemented).length, 6);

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

test('hazard active_zone ticks 3 times at age 4/8/12, does not wake sleep or trigger reflect, absorbs shield, scales in hell, and ignores default in_zone', () => {
  const b = createBattle(1702, {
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
  assert.deepEqual(ticksHit.map((x) => x.tick), [4, 8, 12]);
  assert.equal(ticksHit[0].hpLost, 5);
  assert.equal(ticksHit[1].hpLost, 10);
  assert.equal(ticksHit[2].hpLost, 10);
  assert.ok(getStacks(e, 'sleep') > 0);
  assert.equal(b.metrics[1].reflectDmg, 0);
  assert.equal(b.zones.length, 0);

  const bh = createBattle(1703, {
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
  assert.equal(500 - eh.hp, 13);
});

test('sk_l2_17A mounts assist_oath + shield + energy; sk_l3_17A applies snare+wound; sk_l4_17A deals ring 34 (+16 wound bonus) and refreshes hazard zone', () => {
  const hero = MVP_HEROES.h17A;
  const [l2, l3, l4] = hero.chain;

  const b2 = createBattle(1704, {
    teams: [
      [
        { hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        dummy('ally', 3, 7, 400, 10, 0, 1, 0),
      ],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h2, ally2, e2] = b2.units;
  h2.energy = 3;
  ally2.hp = 200;
  resolveAction(b2, h2, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e2);
  flushEffects(b2);
  assert.equal(getStacks(ally2, 'assist_oath'), 1);
  assert.equal(ally2.shields.reduce((s, sh) => s + sh.amount, 0), 16);
  assert.equal(h2.energy, 3, '3 - 2 + 2 = 3');

  const b3 = createBattle(1705, {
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
  assert.equal(getStacks(e3, 'snare'), 0);
  assert.ok(getStacks(e3, 'wound') > 0);

  const b4 = createBattle(1706, {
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
  assert.equal(500 - e40.hp, 50);
  assert.equal(500 - e41.hp, 34);
  assert.ok(b4.zones.some((z) => z.kind === 'hazard' && z.team === 0));
});

test('archived stance_fury and stance_calm engine trigger remains intact for future heroes', () => {
  const b = createBattle(1707, {
    teams: [
      [dummy('h', 4, 6, 900, 0, 0, 1, 0)],
      [dummy('e', 4, 5, 900, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  const openCalm = { id: 'syn_calm', name: 'calm', cd: 1, cost: 0, band: 1, when: { type: 'always' }, effects: [{ type: 'switch_stance', onSelf: true, stance: 'calm' }] };
  const toFury = { id: 'syn_fury', name: 'fury', cd: 1, cost: 0, band: 1, when: { type: 'always' }, effects: [{ type: 'switch_stance', onSelf: true, stance: 'fury' }] };
  h.energy = 4;
  h.gauge = 10;
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: openCalm, label: 'open_calm', reason: 'test' }, e, true);
  flushEffects(b);
  assert.equal(getStacks(h, 'stance_calm'), 1);
  const hpCalm = h.hp;
  dealDamage(b, e, h, 40);
  assert.equal(hpCalm - h.hp, 30);

  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: toFury, label: 'to_fury', reason: 'test' }, e, true);
  flushEffects(b);
  assert.equal(getStacks(h, 'stance_calm'), 0);
  assert.equal(getStacks(h, 'stance_fury'), 1);
  assert.equal(h.energy, 6);
  assert.equal(h.gauge, 30);
  const eHp = e.hp;
  dealDamage(b, h, e, 20);
  assert.equal(eHp - e.hp, 27);
});

test('h17A 300-tick rotation uses all 4 skills identically across all 6 slot orders', () => {
  const hero = MVP_HEROES.h17A;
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
    const b = createBattle(1708, {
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
    countsList.push({ t17A: c.t17A ?? 0, l2: c.sk_l2_17A ?? 0, l3: c.sk_l3_17A ?? 0, l4: c.sk_l4_17A ?? 0 });
  }
  const first = countsList[0];
  console.log('H17A_ROTATION_300T', JSON.stringify(first));
  assert.ok(first.t17A > 0 && first.l2 > 0 && first.l3 > 0 && first.l4 > 0, `all 4 skills must fire: ${JSON.stringify(first)}`);
  for (const row of countsList) assert.deepEqual(row, first);
});

test('h17A 1v1 and 2v2 full-chain 30-seed mirrors hold 0:0:30 with zero timeouts', () => {
  const hero = MVP_HEROES.h17A;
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
