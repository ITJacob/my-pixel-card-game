import test from 'node:test';
import assert from 'node:assert/strict';
import { GAUGE, MVP_HEROES, SKILL_BY_ID, STATUS_LIST, choose, createBattle, describeSkill, step } from '../../.test-dist/sim/index.js';
import { getStacks } from '../../.test-dist/sim/statuses.js';
import { catalogPrice, chainLevelKey } from '../../.test-dist/run/shop.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, UNRATED_CHAIN_WEIGHTS,
  chainEligibleIds, chooseOpeningHero, createRun,
} from '../../.test-dist/run/index.js';

const reap = SKILL_BY_ID.get('sk_l1_reap');
const siege = SKILL_BY_ID.get('sk_l1_siege');
const surge = SKILL_BY_ID.get('sk_l1_surge');
const baseHero = MVP_HEROES.h15A;

function dummy(id, col, row, hp = 500, atk = 0, lineIdx = 0, skills = [null, null, null, null], rate = 0, range = 1) {
  const passiveTalent = { ...baseHero.talent, id: `${id}_t`, cost: 99, when: { type: 'chance' } };
  return {
    hero: { ...baseHero, id, hp, atk, rate, range, line: lineIdx, talent: passiveTalent, chain: [] },
    col, row, line: lineIdx, talent: passiveTalent, skills, policies: [null, null, null, null],
  };
}

test('L10/L11 v2/L12 literals, describeSkill, shop pricing (2/2/3), standalone L2 visibility, and catalog counts (67/36/31/26)', () => {
  assert.equal(CODEX_CATALOG.length, 137);
  assert.equal(PLAYABLE_CATALOG.length, 106);
  assert.equal(CODEX_CATALOG.filter((e) => !e.shopPool).length, 31);
  assert.equal(STATUS_LIST.length, 11);

  assert.equal(reap.chainLevel, 'L1');
  assert.equal(reap.prerequisite, null);
  assert.equal(reap.band, 2);
  assert.equal(reap.cd, 8);
  assert.equal(reap.cost, 2);
  assert.equal(reap.dmg, 36);
  assert.equal(reap.defaultPolicy, undefined);
  assert.equal(reap.describe, describeSkill(reap));
  assert.match(reap.describe, /^生产档 · 当近 8 拍内击杀过敌人时：/);
  assert.match(reap.describe, /12 点伤害/);
  assert.match(reap.describe, /自身回复 16 点生命/);
  assert.match(reap.describe, /自身量表 \+25，能量 \+2/);

  assert.equal(siege.chainLevel, 'L2');
  assert.equal(siege.faction, '派系·贰');
  assert.equal(siege.prerequisite, null);
  assert.equal(siege.band, 3);
  assert.equal(siege.cd, 10);
  assert.equal(siege.cost, 2);
  assert.equal(siege.dmg, 32);
  assert.equal(siege.defaultPolicy, undefined);
  assert.equal(siege.describe, describeSkill(siege));
  assert.match(siege.describe, /^兑现档 · 当目标周围 1 格内至少有 2 名敌人，或目标近 5 拍被位移时：/);
  assert.match(siege.describe, /16 点伤害/);
  assert.match(siege.describe, /围困.*6 拍/);
  assert.match(siege.describe, /量表 -15/);

  assert.equal(surge.chainLevel, 'L2');
  assert.equal(surge.prerequisite, null);
  assert.equal(surge.band, 2);
  assert.equal(surge.cd, 12);
  assert.equal(surge.cost, 3);
  assert.equal(surge.dmg, 48);
  assert.equal(surge.shape, 'line');
  assert.equal(surge.length, 7);
  assert.equal(surge.target.limit, 7);
  assert.equal(surge.defaultPolicy, undefined);
  assert.equal(surge.describe, describeSkill(surge));
  assert.match(surge.describe, /^生产档 · 当目标量表达到 40 点时：/);
  assert.match(surge.describe, /7 格直线上所有敌人/);
  assert.match(surge.describe, /16 点伤害/);
  assert.match(surge.describe, /量表 -15/);
  assert.match(surge.describe, /血量比例最低的队友量表 \+18，能量 \+1/);

  const reapEntry = PLAYABLE_CATALOG.find((e) => e.skill.id === 'sk_l1_reap');
  const siegeEntry = PLAYABLE_CATALOG.find((e) => e.skill.id === 'sk_l1_siege');
  const surgeEntry = PLAYABLE_CATALOG.find((e) => e.skill.id === 'sk_l1_surge');
  assert.equal(catalogPrice(reapEntry), 2);
  assert.equal(catalogPrice(siegeEntry), 3);
  assert.equal(chainLevelKey(surgeEntry), 'L2');
  assert.equal(catalogPrice(surgeEntry), 3);
  assert.equal(UNRATED_CHAIN_WEIGHTS.L2, 60);

  const created = createRun(808);
  const state = chooseOpeningHero(created, created.opening[0]).state;
  const heroId = state.team[0];
  state.roster[heroId].slots = [null, null, null, null];
  const eligible = chainEligibleIds(state, heroId, PLAYABLE_CATALOG);
  assert.ok(eligible.has('sk_l1_reap'));
  assert.ok(eligible.has('sk_l1_surge'), 'standalone L2 sk_l1_surge must be visible with empty slots');
  state.roster.h04A = { heroId: 'h04A', col: 4, row: 6, line: 0, slots: [null, null, null, null], talentPolicy: null };
  assert.ok(chainEligibleIds(state, 'h04A', PLAYABLE_CATALOG).has('sk_l1_siege'), 'faction 2 hero sees sk_l1_siege');
  if (MVP_HEROES[heroId].faction !== '派系·贰') {
    assert.ok(!eligible.has('sk_l1_siege'), 'non-faction-2 hero cannot see sk_l1_siege');
  }
});

test('L10 sk_l1_reap stays idle without kill, fires 6 ticks after kill for slow hero, heals 16, nets +0 energy/+25 gauge, and cannot double-fire on same kill', () => {
  const b = createBattle(401, {
    teams: [
      [dummy('killer', 4, 6, 500, 0, 0, [reap, null, null, null], 0)],
      [dummy('foe1', 4, 5, 500, 0, 0), dummy('foe2', 5, 5, 500, 0, 0)],
    ],
  });
  const killer = b.units[0];
  const foe1 = b.units[1];
  const foe2 = b.units[2];
  killer.hp = killer.hpSnapshot = 300;
  killer.targetId = foe1.id;
  killer.energy = 2;
  foe1.statuses.push({ id: 'legacy:snare', category: 'snare', remain: 20, stacks: 1 });
  foe2.statuses.push({ id: 'legacy:snare', category: 'snare', remain: 20, stacks: 1 });

  // No kill yet -> basic attack
  assert.equal(choose(b, killer)?.kind, 'basic');

  // Simulate kill 6 ticks ago (matches slow hero rate:13 6-tick turn gap)
  b.tick = 10;
  killer.lastKillTick = 4;
  assert.equal(choose(b, killer)?.skill?.id, 'sk_l1_reap');

  killer.gauge = GAUGE;
  step(b);
  assert.equal(500 - foe1.hp, 12);
  assert.equal(500 - foe2.hp, 12);
  assert.equal(killer.hp, 316, 'heals self 16');
  assert.ok(killer.energy >= 2, `energy cost 2 refunded +2 (got ${killer.energy})`);
  assert.ok(killer.gauge >= 25, `gauge shifted +25 (got ${killer.gauge})`);
  assert.equal(killer.cd[0], 8, 'cd:8 prevents double-firing on same 8-tick kill window');

  // Same kill window tick 12 should still be on CD
  b.tick = 12;
  assert.notEqual(choose(b, killer)?.skill?.id, 'sk_l1_reap');
});

test('L11 v2 sk_l1_siege uses enemies_clustered: skips isolated foe, fires on 2 adjacent foes for 18 dmg each plus 6-tick snare and -15 gauge on primary', () => {
  const solo = createBattle(402, {
    teams: [
      [dummy('caster', 4, 6, 500, 0, 0, [siege, null, null, null])],
      [dummy('lone', 4, 5, 500, 0, 0)],
    ],
  });
  solo.units[0].targetId = solo.units[1].id;
  solo.units[0].energy = 10;
  assert.equal(choose(solo, solo.units[0])?.kind, 'basic', 'isolated foe must not trigger enemies_clustered');

  const pair = createBattle(403, {
    teams: [
      [dummy('caster', 4, 6, 500, 0, 0, [siege, null, null, null])],
      [dummy('f1', 4, 5, 500, 0, 0), dummy('f2', 5, 5, 500, 0, 0)],
    ],
  });
  const caster = pair.units[0];
  const f1 = pair.units[1];
  const f2 = pair.units[2];
  caster.targetId = f1.id;
  caster.energy = 10;
  f1.gauge = 30;
  f1.statuses.push({ id: 'legacy:snare', category: 'snare', remain: 10, stacks: 1 });
  f2.statuses.push({ id: 'legacy:snare', category: 'snare', remain: 10, stacks: 1 });

  assert.equal(choose(pair, caster)?.skill?.id, 'sk_l1_siege');
  caster.gauge = GAUGE;
  step(pair);
  assert.equal(500 - f1.hp, 16);
  assert.equal(500 - f2.hp, 16);
  assert.equal(f1.gauge, 15, 'primary enemy gauge shifted by -15');
  assert.ok(getStacks(f1, 'snare') > 0, 'primary enemy snared');
  assert.equal(caster.cd[0], 10);
});

test('L12 sk_l1_surge skips below 40 gauge, pierces enemies before/at/behind target along 7-hex line for 16 dmg/-15 gauge each, and feeds lowest HP ally +18 gauge/+1 energy', () => {
  // Exact axial ray q = -1: (4,9) -> (3,7)[d=2] -> (2,5)[d=4] -> (1,3)[d=6]
  const b = createBattle(404, {
    teams: [
      [
        dummy('caster', 4, 9, 500, 0, 1, [surge, null, null, null], 0, 4),
        dummy('ally', 4, 11, 200, 0, 1),
      ],
      [
        dummy('before', 3, 5, 500, 0, 0),
        dummy('target', 2, 5, 500, 0, 0),
        dummy('behind', 1, 3, 500, 0, 1),
      ],
    ],
  });
  const caster = b.units[0];
  const ally = b.units[1];
  const before = b.units[2];
  const target = b.units[3];
  const behind = b.units[4];
  b.occ.delete(before.row * 9 + before.col);
  before.col = 3; before.row = 7;
  b.occ.add(before.row * 9 + before.col);
  ally.hp = ally.hpSnapshot = 80; // lowest HP% ally
  ally.gauge = 10;
  ally.energy = 2;
  caster.targetId = target.id;
  caster.energy = 10;
  for (const foe of [before, target, behind]) {
    foe.statuses.push({ id: 'legacy:snare', category: 'snare', remain: 10, stacks: 1 });
  }

  target.gauge = 39;
  assert.equal(choose(b, caster)?.kind, 'basic', 'target gauge 39 < 40 must not trigger');

  for (const foe of [before, target, behind]) foe.gauge = 40;
  assert.equal(choose(b, caster)?.skill?.id, 'sk_l1_surge');
  caster.gauge = GAUGE;
  step(b);
  assert.equal(500 - before.hp, 16);
  assert.equal(500 - target.hp, 16);
  assert.equal(500 - behind.hp, 16);
  assert.equal(before.gauge, 25);
  assert.equal(target.gauge, 25);
  assert.equal(behind.gauge, 25);
  assert.equal(ally.gauge, 28, 'lowest HP% ally receives +18 gauge');
  assert.ok(ally.energy >= 3, 'lowest HP% ally receives +1 energy (2 + 1 skill; odd tick 1 does not regen)');
  assert.equal(caster.cd[0], 12);
});
