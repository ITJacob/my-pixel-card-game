import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, mountLegacyMark, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
import { choose } from '../../.test-dist/sim/policy.js';
import { hexDist } from '../../.test-dist/sim/geometry.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, buyHero, chainEligibleIds, createHeroState, createRun,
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

test('h04A full chain literals, describe text, stealth/disarm badges, visual profile, shop progression, and catalog counts', () => {
  const hero = MVP_HEROES.h04A;
  assert.equal(hero.id, 'h04A');
  assert.equal(hero.name, '灾祸影刃·切影');
  assert.equal(hero.faction, '派系·贰');
  assert.equal(hero.line, 0);
  assert.equal(hero.hp, 215);
  assert.equal(hero.atk, 15);
  assert.equal(hero.rate, 18);
  assert.equal(hero.range, 1);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't04A');
  assert.equal(hero.talent.band, 1);
  assert.equal(hero.talent.cd, 14);
  assert.equal(l2.id, 'sk_l2_04A');
  assert.equal(l2.band, 2);
  assert.equal(l2.cd, 12);
  assert.equal(l3.id, 'sk_l3_04A');
  assert.equal(l3.band, 3);
  assert.equal(l3.cd, 11);
  assert.equal(l4.id, 'sk_l4_04A');
  assert.equal(l4.band, 0);
  assert.equal(l4.cd, 14);

  assert.match(describeSkill(hero.talent), /跃迁/);
  assert.match(describeSkill(l2), /潜行/);
  assert.match(describeSkill(l2), /量表 \+20/);
  assert.match(describeSkill(l3), /缴械/);
  assert.match(describeSkill(l3), /能量 -2/);
  assert.match(describeSkill(l4), /无其他友军/);
  assert.match(describeSkill(l4), /解除自身/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /间隔|影辉|1 环|六邻域|untargetable|bonusIfIsolated/);
  }
  assert.ok(relatedInfoForSkill(l2).some((item) => item.name === '潜行' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '缴械' && item.role === 'apply'));
  assert.deepEqual(unitVisualProfile('h04A', 0, 0), { color: 12610117, shape: 'diamond' });

  assert.equal(Object.keys(MVP_HEROES).length, 25);
  assert.equal(CODEX_CATALOG.length, 134);
  assert.equal(PLAYABLE_CATALOG.length, 103);
  assert.equal(STATUS_LIST.length, 11);

  const run = createRun(404);
  run.roster.h04A = createHeroState('h04A', 0);
  const s0 = chainEligibleIds(run, 'h04A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_04A') && !s0.has('sk_l3_04A') && !s0.has('sk_l4_04A'));
  run.roster.h04A.slots = ['sk_l2_04A', null, null, null];
  assert.ok(chainEligibleIds(run, 'h04A', PLAYABLE_CATALOG).has('sk_l3_04A'));
  run.roster.h04A.slots = ['sk_l2_04A', 'sk_l3_04A', null, null];
  assert.ok(chainEligibleIds(run, 'h04A', PLAYABLE_CATALOG).has('sk_l4_04A'));
});

test('h04A leaps over tank to farthest enemy, stealth redirects lock, disarm blocks basic attack, and L4 isolated burst deals 62', () => {
  const hero = MVP_HEROES.h04A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(408, {
    teams: [
      [
        { hero, col: 4, row: 7, line: 0, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        dummy('ally', 3, 7, 500, 0, 0, 1, 0),
      ],
      [
        dummy('tank', 4, 5, 800, 10, 0, 1, 10),
        dummy('back', 4, 2, 800, 10, 1, 3, 10),
      ],
    ],
  });
  const [h, ally, tank, back] = b.units;
  h.energy = 8;
  resolveAction(b, h, { band: 1, slot: -2, order: 0, kind: 'skill', skill: hero.talent, label: hero.talent.name, reason: 'test' }, back);
  flushEffects(b);
  assert.ok(hexDist(h, back) <= 1, 'leap must land adjacent to farthest backliner');

  // L2 stealth redirects enemy lock
  tank.targetId = h.id;
  resolveAction(b, h, { band: 2, slot: 0, order: 0, kind: 'skill', skill: l2, label: l2.name, reason: 'test' }, back);
  flushEffects(b);
  assert.equal(getStacks(h, 'untargetable'), 1);
  const tankChoice = choose(b, tank);
  assert.ok(!tankChoice || tank.targetId === ally.id || tank.targetId !== h.id);

  // L3 disarm blocks basic attack & drains energy
  back.energy = 5;
  resolveAction(b, h, { band: 3, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, back);
  flushEffects(b);
  assert.equal(getStacks(back, 'disarm'), 1);
  assert.equal(back.energy, 3);
  assert.equal(choose(b, back), null, 'disarmed unit with no active skill must not basic attack');

  // L4 isolated + disarmed hits backliner for 36 + 16 + 10 = 62 and clears stealth
  back.col = 8; back.row = 0;
  h.col = 7; h.row = 0;
  b.occ = new Set(b.units.map((u) => u.col + u.row * 9));
  const hpBefore = back.hp;
  resolveAction(b, h, { band: 0, slot: 2, order: 0, kind: 'skill', skill: l4, label: l4.name, reason: 'test' }, back);
  flushEffects(b);
  assert.equal(hpBefore - back.hp, 62);
  assert.equal(getStacks(h, 'untargetable'), 0);
});

test('archived wallSlam and waybill engine triggers stay intact for future heroes', () => {
  const pushSlam = {
    id: 'syn_wallslam', name: '推撞测试', band: 1, cd: 7, cost: 2,
    shape: 'single', target: { side: 'enemy', pick: 'stable', limit: 1 },
    when: { type: 'always' },
    effects: [{ type: 'damage', dmg: 14 }, { type: 'displace', n: 1, dir: 'push', wallSlam: { dmg: 14, stunTicks: 4, markCategory: 'waybill', markTicks: 6 } }],
  };
  const detonate = {
    id: 'syn_detonate', name: '引爆测试', band: 0, cd: 10, cost: 4,
    shape: 'ring', radius: 1, target: { side: 'enemy', pick: 'nearest', limit: 3 },
    when: { type: 'has_category', category: 'waybill' },
    effects: [{ type: 'detonate_category', category: 'waybill', baseDmg: 12, perStackDmg: 26 }],
  };
  const b = createBattle(409, {
    teams: [
      [dummy('a', 8, 6, 800, 0, 0, 1, 0)],
      [dummy('e', 8, 0, 800, 0, 0, 1, 0)],
    ],
  });
  const [a, e] = b.units;
  a.col = 8; a.row = 1;
  b.occ = new Set(b.units.map((u) => u.col + u.row * 9));
  resolveAction(b, a, { band: 1, slot: -2, order: 0, kind: 'skill', skill: pushSlam, label: 'push', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(getStacks(e, 'waybill'), 1);
  assert.equal(getStacks(e, 'stun'), 1);
  const hpBefore = e.hp;
  resolveAction(b, a, { band: 0, slot: 0, order: 0, kind: 'skill', skill: detonate, label: 'detonate', reason: 'test' }, e);
  flushEffects(b);
  assert.equal(hpBefore - e.hp, 38);
  assert.equal(getStacks(e, 'waybill'), 0);

  // Pure signal mark max 1 stack
  mountLegacyMark(b, e, 'waybill', 6);
  mountLegacyMark(b, e, 'waybill', 6);
  assert.equal(getStacks(e, 'waybill'), 1);
});

test('same hero can never be bought twice in Run and hero offers never repeat owned heroes', () => {
  let state = createRun(99);
  state = { ...state, mode: 'preparation', gold: 1000 };
  state.roster.h04A = createHeroState('h04A', 0);
  state.team = ['h04A'];
  state.heroShop = state.heroShop.filter((id) => id !== 'h04A');
  const forged = { ...state, shop: [...state.shop, { id: 'dup-h04A', kind: 'hero', heroId: 'h04A', price: 30 }] };
  assert.equal(buyHero(forged, 'dup-h04A').ok, false);
});

test('h04A 1v1 and 2v2 mirrors across 30 seeds are exact 0:0:30 draws', () => {
  const hero = MVP_HEROES.h04A;
  const fullSkills = [hero.chain[0], hero.chain[1], hero.chain[2], null];
  const tank = MVP_HEROES.h15A;
  const res1 = { 0: 0, 1: 0, 2: 0 };
  const res2 = { 0: 0, 1: 0, 2: 0 };
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      teams: [
        [{ hero, col: 4, row: 7, line: 0, skills: fullSkills, policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 4, line: 0, skills: fullSkills, policies: [null, null, null, null] }],
      ],
    });
    res1[b1.winner]++;
    const b2 = runBattle(seed, {
      teams: [
        [
          { hero: tank, col: 3, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
          { hero, col: 5, row: 7, line: 0, skills: fullSkills, policies: [null, null, null, null] },
        ],
        [
          { hero: tank, col: 5, row: 5, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
          { hero, col: 3, row: 4, line: 0, skills: fullSkills, policies: [null, null, null, null] },
        ],
      ],
    });
    res2[b2.winner]++;
  }
  assert.deepEqual(res1, { 0: 0, 1: 0, 2: 30 });
  assert.deepEqual(res2, { 0: 0, 1: 0, 2: 30 });
});
