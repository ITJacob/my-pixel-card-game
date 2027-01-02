import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST,
  createBattle, describeSkill, getStacks, mountLegacyMark,
  relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, chainEligibleIds, createHeroState, createRun,
} from '../../.test-dist/run/index.js';
import { unitVisualProfile } from '../../.test-dist/view/appearance.js';
import { RULE_STATUS_CODEX_LIST } from '../../.test-dist/view/codex-meta.js';

function dummy(id, col, row, hp = 800, atk = 0, line = 0, range = 1, rate = 0, talent = null) {
  return {
    hero: {
      id, name: id, hp, atk, rate, range, line,
      talent: talent ?? { id: `t_${id}`, name: '空', cd: 99, cost: 99, band: 1, when: { type: 'always' }, effects: [] },
    },
    col, row, line, skills: [null, null, null, null], policies: [null, null, null, null],
  };
}

test('h09B full chain literals, 空间锚 rename, describe text, badges, visual profile, shop progression, and catalog counts (25/134/103/31/75/11)', () => {
  const hero = MVP_HEROES.h09B;
  assert.equal(hero.id, 'h09B');
  assert.equal(hero.name, '时空行商·折跃');
  assert.equal(hero.faction, '派系·肆');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 255);
  assert.equal(hero.atk, 12);
  assert.equal(hero.rate, 16);
  assert.equal(hero.range, 2);

  assert.equal(hero.talent.id, 't09B');
  assert.equal(hero.talent.name, '界标锚定');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 8);
  assert.equal(hero.talent.cost, 2);

  const [l2, l3, l4] = hero.chain;
  assert.equal(l2.id, 'sk_l2_09B');
  assert.equal(l2.name, '折跃换位');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 9);
  assert.equal(l2.cost, 2);
  assert.equal(l3.id, 'sk_l3_09B');
  assert.equal(l3.name, '锚点扩散');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 10);
  assert.equal(l3.cost, 3);
  assert.equal(l4.id, 'sk_l4_09B');
  assert.equal(l4.name, '星门坍缩');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 15);
  assert.equal(l4.cost, 4);
  assert.equal(l4.shape, 'ring');
  assert.equal(l4.radius, 1);

  const dTalent = describeSkill(hero.talent);
  const dL2 = describeSkill(l2);
  const dL3 = describeSkill(l3);
  const dL4 = describeSkill(l4);
  assert.match(dTalent, /空间锚/);
  assert.match(dTalent, /击退 1 格/);
  assert.match(dTalent, /壁咚/);
  assert.match(dTalent, /3 拍眩晕/);
  assert.match(dL2, /交换位置/);
  assert.match(dL2, /22 点护盾/);
  assert.match(dL2, /量表 \+15/);
  assert.match(dL3, /空间锚/);
  assert.match(dL3, /传染/);
  assert.match(dL3, /量表 -12/);
  assert.match(dL4, /20 点伤害/);
  assert.match(dL4, /引爆空间锚/);
  assert.match(dL4, /拉拽 1 格/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    const text = describeSkill(sk);
    assert.ok(text.length <= 280, `${sk.id} describe length ${text.length} > 280: ${text}`);
    assert.doesNotMatch(text, /面单|waybill|wallSlam|spread_status|detonate_category|影辉|间隔|1 环|六邻域/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '空间锚' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '眩晕' && item.role === 'apply'));
  const waybillRule = RULE_STATUS_CODEX_LIST.find((e) => e.id === 'rule_waybill');
  assert.equal(waybillRule?.name, '空间锚');
  assert.doesNotMatch(`${waybillRule.summary}${waybillRule.detail}`, /面单/);

  assert.deepEqual(unitVisualProfile('h09B', 0, 0), { color: 0x5677b8, shape: 'portal' });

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

  const run = createRun(1090);
  run.roster.h09B = createHeroState('h09B', 1);
  const s0 = chainEligibleIds(run, 'h09B', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_09B') && !s0.has('sk_l3_09B') && !s0.has('sk_l4_09B'));
  run.roster.h09B.slots = ['sk_l2_09B', null, null, null];
  const s1 = chainEligibleIds(run, 'h09B', PLAYABLE_CATALOG);
  assert.ok(!s1.has('sk_l2_09B') && s1.has('sk_l3_09B') && !s1.has('sk_l4_09B'));
  run.roster.h09B.slots = ['sk_l2_09B', 'sk_l3_09B', null, null];
  assert.ok(chainEligibleIds(run, 'h09B', PLAYABLE_CATALOG).has('sk_l4_09B'));
});

test('h09B mechanics: t09B anchor+wallSlam, L2 swap+shield+gauge, L3 bonus+spread+gauge-12, L4 ring detonate+pull', () => {
  const hero = MVP_HEROES.h09B;
  const [l2, l3, l4] = hero.chain;

  // t09B blocked by board edge -> wallSlam +12 and stun 3
  const b1 = createBattle(1091, {
    teams: [
      [{ hero, col: 4, row: 6, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 0, 500, 0, 0, 1, 0)],
    ],
  });
  const [h1, e1] = b1.units;
  resolveAction(b1, h1, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, e1);
  flushEffects(b1);
  assert.equal(500 - e1.hp, 26, '14 base + 12 wallSlam = 26');
  assert.equal(getStacks(e1, 'waybill'), 1);
  assert.equal(getStacks(e1, 'stun'), 1);

  // L2 swap with frontline enemy + self shield 22 + self gauge +15
  const b2 = createBattle(1092, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h2, e2] = b2.units;
  h2.gauge = 0;
  resolveAction(b2, h2, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, e2);
  flushEffects(b2);
  assert.deepEqual([h2.col, h2.row], [4, 5]);
  assert.deepEqual([e2.col, e2.row], [4, 7]);
  assert.equal(500 - e2.hp, 16);
  assert.equal(h2.shields.reduce((s, sh) => s + sh.amount, 0), 22);
  assert.equal(h2.gauge, 15);

  // L3 bonus +8 vs waybill, spreads waybill to up to 2 adjacent enemies, gauge -12
  const b3 = createBattle(1093, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 500, 0, 0, 1, 0), dummy('e1', 3, 5, 500, 0, 0, 1, 0), dummy('e2', 5, 5, 500, 0, 0, 1, 0)],
    ],
  });
  const [h3, e3a, e3b, e3c] = b3.units;
  e3a.gauge = 30;
  mountLegacyMark(b3, e3a, 'waybill', 10);
  resolveAction(b3, h3, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e3a);
  flushEffects(b3);
  assert.equal(500 - e3a.hp, 30, '22 + 8 waybill bonus = 30');
  assert.equal(e3a.gauge, 18, '30 - 12 = 18');
  assert.equal(getStacks(e3b, 'waybill'), 1, 'spread to neighbor 1');
  assert.equal(getStacks(e3c, 'waybill'), 1, 'spread to neighbor 2');

  // L4 ring 20/target + detonate waybill (+28/target = 48) + pull 1 hex
  const b4 = createBattle(1094, {
    teams: [
      [{ hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 4, 500, 0, 0, 1, 0), dummy('e1', 4, 3, 500, 0, 0, 1, 0)],
    ],
  });
  const [h4, e4a, e4b] = b4.units;
  mountLegacyMark(b4, e4a, 'waybill', 10);
  mountLegacyMark(b4, e4b, 'waybill', 10);
  resolveAction(b4, h4, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, e4a);
  flushEffects(b4);
  assert.equal(500 - e4a.hp, 48, '20 ring + 28 detonate = 48');
  assert.equal(500 - e4b.hp, 48, '20 ring + 28 detonate = 48');
  assert.equal(getStacks(e4a, 'waybill'), 0);
  assert.equal(getStacks(e4b, 'waybill'), 0);
  assert.ok(e4a.row > 4, 'target pulled 1 hex closer');
});

test('h09B full chain 300-tick rotation hits all 4 skills and is identical across all 6 slot orders', () => {
  const hero = MVP_HEROES.h09B;
  const [l2, l3, l4] = hero.chain;
  const runChain = (slots) => {
    const b = createBattle(1095, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills: [...slots, null], policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 3000, 0, 0, 1, 0), dummy('e1', 4, 4, 3000, 0, 0, 1, 0)],
      ],
    });
    const counts = { t09B: 0, sk_l2_09B: 0, sk_l3_09B: 0, sk_l4_09B: 0 };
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
  console.log('H09B_ROTATION_300T', JSON.stringify(base));
  assert.ok(base.t09B > 0, `t09B must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l2_09B > 0, `L2 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l3_09B > 0, `L3 must cast, got ${JSON.stringify(base)}`);
  assert.ok(base.sk_l4_09B > 0, `L4 must cast, got ${JSON.stringify(base)}`);
  for (const perm of perms.slice(1)) {
    assert.deepEqual(runChain(perm), base, 'all 6 slot orders identical');
  }
});

test('h09B 1v1 and 2v2 (with h09A) mirrors are 0:0:30 across all 30 seeds', () => {
  const hero = MVP_HEROES.h09B;
  const ally2 = MVP_HEROES.h09A;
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
  assert.deepEqual(mirror1, [0, 0, 30], `h09B 1v1 mirror expected 0:0:30, got ${mirror1.join(':')}`);
  assert.deepEqual(mirror2, [0, 0, 30], `h09B 2v2 mirror expected 0:0:30, got ${mirror2.join(':')}`);
});
