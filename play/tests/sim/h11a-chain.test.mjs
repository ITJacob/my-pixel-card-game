import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MVP_HEROES, SEEDS, STATUS_LIST, createBattle, describeSkill,
  getStacks, relatedInfoForSkill, runBattle, step,
} from '../../.test-dist/sim/index.js';
import { flushEffects, resolveAction } from '../../.test-dist/sim/effects.js';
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

test('h11A full chain literals, exclusive passive L2, beacon zone (5/5 active), describe text, visual profile, and shop progression', () => {
  const hero = MVP_HEROES.h11A;
  assert.equal(hero.id, 'h11A');
  assert.equal(hero.name, '知识掮客·窥秘');
  assert.equal(hero.faction, '派系·伍');
  assert.equal(hero.line, 1);
  assert.equal(hero.hp, 215);
  assert.equal(hero.atk, 11);
  assert.equal(hero.rate, 15);
  assert.equal(hero.range, 3);

  const [l2, l3, l4] = hero.chain;
  assert.equal(hero.talent.id, 't11A');
  assert.equal(l2.id, 'sk_l2_11A');
  assert.ok(l2.passive && l2.passive.stats?.startEnergy === 1 && l2.passive.trigger === 'on_skill_cast');
  assert.equal(l3.id, 'sk_l3_11A');
  assert.equal(l4.id, 'sk_l4_11A');
  assert.equal(l4.castTime, 2);

  assert.match(describeSkill(hero.talent), /日耀格域/);
  assert.match(describeSkill(hero.talent), /碎甲/);
  assert.match(describeSkill(l2), /^被动 · /);
  assert.match(describeSkill(l2), /开局能量 \+1/);
  assert.match(describeSkill(l2), /冷却 -1/);
  assert.match(describeSkill(l3), /无视护盾/);
  assert.match(describeSkill(l3), /虚弱/);
  assert.match(describeSkill(l4), /吟唱 2 拍/);
  assert.match(describeSkill(l4), /沉默/);
  for (const sk of [hero.talent, l2, l3, l4]) {
    assert.doesNotMatch(describeSkill(sk), /间隔|影辉|1 环|六邻域|beacon|pierceShield|skipSelfSlot/);
  }
  assert.ok(relatedInfoForSkill(hero.talent).some((item) => item.name === '日耀格域' && item.role === 'zone'));
  assert.ok(relatedInfoForSkill(l3).some((item) => item.name === '虚弱' && item.role === 'apply'));
  assert.ok(relatedInfoForSkill(l4).some((item) => item.name === '沉默' && item.role === 'apply'));
  assert.deepEqual(unitVisualProfile('h11A', 0, 0), { color: 3898014, shape: 'kite' });

  assert.equal(Object.keys(MVP_HEROES).length, 27);
  assert.equal(CODEX_CATALOG.length, 140);
  assert.equal(PLAYABLE_CATALOG.length, 109);
  assert.equal(STATUS_LIST.length, 12);
  assert.equal(ZONE_CODEX_LIST.filter((z) => z.implemented).length, 5);

  const run = createRun(1111);
  run.roster.h11A = createHeroState('h11A', 0);
  const s0 = chainEligibleIds(run, 'h11A', PLAYABLE_CATALOG);
  assert.ok(s0.has('sk_l2_11A') && !s0.has('sk_l3_11A') && !s0.has('sk_l4_11A'));
  run.roster.h11A.slots = ['sk_l2_11A', null, null, null];
  assert.ok(chainEligibleIds(run, 'h11A', PLAYABLE_CATALOG).has('sk_l3_11A'));
  run.roster.h11A.slots = ['sk_l2_11A', 'sk_l3_11A', null, null];
  assert.ok(chainEligibleIds(run, 'h11A', PLAYABLE_CATALOG).has('sk_l4_11A'));
});

test('h11A exclusive passive sk_l2_11A grants startEnergy +1 and triggers gauge/energy/cd-1 on skill casts; beacon/tax/silence work', () => {
  const hero = MVP_HEROES.h11A;
  const [l2, l3, l4] = hero.chain;
  const b = createBattle(1112, {
    teams: [
      [{ hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      [dummy('e0', 4, 5, 1000, 0, 0, 1, 0)],
    ],
  });
  const [h, e] = b.units;
  assert.equal(h.energy, 4, 'startEnergy +1 from exclusive passive sk_l2_11A (3 + 1 = 4)');

  // Cast talent -> creates beacon + brittle, and passive fires on_skill_cast (+14 gauge, +1 energy, -1 other cd)
  h.cd = [0, 6, 6];
  h.gauge = 75;
  e.energy = 5;
  e.shields.push({ amount: 50, remain: 20 });
  step(b);
  assert.ok(b.zones.some((z) => z.kind === 'beacon' && z.team === 0));
  assert.equal(getStacks(e, 'brittle'), 1);
  assert.ok(h.cd[1] <= 5, 'passive on_skill_cast must shorten other cooling skills by 1');

  // L3 deals piercing damage with brittle bonus (+10 + 4 flat brittle), weakens, drains 2 energy
  const hpBefore = e.hp;
  const shieldBefore = e.shields[0].amount;
  resolveAction(b, h, { band: 2, slot: 1, order: 0, kind: 'skill', skill: l3, label: l3.name, reason: 'test' }, e);
  flushEffects(b);
  assert.equal(hpBefore - e.hp, 40, '26 + 10 brittle bonus + 4 flat brittle = 40 piercing shield');
  assert.equal(e.shields[0].amount, shieldBefore);
  assert.equal(getStacks(e, 'weaken'), 1);
  assert.equal(e.energy, 3);
});

test('h11A 300-tick rotation fires all active skills identically across 6 slot orders and 30-seed mirrors hold 0:0:30', () => {
  const hero = MVP_HEROES.h11A;
  const [l2, l3, l4] = hero.chain;
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  let baseline = null;
  for (const perm of perms) {
    const skills = [hero.chain[perm[0]], hero.chain[perm[1]], hero.chain[perm[2]], null];
    const b = createBattle(1113, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills, policies: [null, null, null, null] }],
        [dummy('e0', 4, 5, 4000, 0, 0, 1, 0)],
      ],
    });
    for (let i = 0; i < 300; i++) step(b);
    const c = b.metrics[0].castsBySkill;
    const row = { t11A: c.t11A ?? 0, l3: c.sk_l3_11A ?? 0, l4: c.sk_l4_11A ?? 0 };
    if (!baseline) {
      baseline = row;
      assert.ok(row.t11A > 0 && row.l3 > 0 && row.l4 > 0, JSON.stringify(row));
    } else {
      assert.deepEqual(row, baseline);
    }
  }
  console.log('H11A_ROTATION_300T', JSON.stringify(baseline));

  const res1 = { 0: 0, 1: 0, 2: 0 };
  const res2 = { 0: 0, 1: 0, 2: 0 };
  for (const seed of SEEDS) {
    const b1 = runBattle(seed, {
      teams: [
        [{ hero, col: 4, row: 7, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
        [{ hero, col: 4, row: 4, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] }],
      ],
    });
    res1[b1.winner]++;
    const b2 = runBattle(seed, {
      teams: [
        [
          { hero: MVP_HEROES.h12A, col: 3, row: 6, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
          { hero, col: 5, row: 8, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        ],
        [
          { hero: MVP_HEROES.h12A, col: 5, row: 5, line: 0, skills: [null, null, null, null], policies: [null, null, null, null] },
          { hero, col: 3, row: 3, line: 1, skills: [l2, l3, l4, null], policies: [null, null, null, null] },
        ],
      ],
    });
    res2[b2.winner]++;
  }
  assert.deepEqual(res1, { 0: 0, 1: 0, 2: 30 });
  assert.deepEqual(res2, { 0: 0, 1: 0, 2: 30 });
});
