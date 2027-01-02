import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, SKILL_BY_ID, choose, createBattle, step } from '../../.test-dist/sim/index.js';
import { describeSkill } from '../../.test-dist/sim/describe.js';
import { policyBranches } from '../../.test-dist/sim/policy.js';
import { resolveAction, flushEffects } from '../../.test-dist/sim/effects.js';
import { getStacks } from '../../.test-dist/sim/statuses.js';
import { catalogPrice, chainLevelKey } from '../../.test-dist/run/shop.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, SHOP_EXCLUDED_SKILL_IDS, UNRATED_CHAIN_WEIGHTS,
  chainEligibleIds, chooseOpeningHero, createRun, inspectSkillPurchase, shopSkillCandidates,
} from '../../.test-dist/run/index.js';

const probe = SKILL_BY_ID.get('sk_l1_probe');
const hero = MVP_HEROES.h04A;
const h14A = MVP_HEROES.h14A;

function dummyHero(id = 'legacy_dummy') {
  const t = { ...hero.talent, id: id + '_t', cost: 99, when: { type: 'chance' } };
  return { ...hero, id, hp: 200000, atk: 0, talent: t, chain: [] };
}

test('L01/L02/L03 + legacy sk_f* cleanup + H02..H09 batches: catalog shopPool split is 36 in shop and 31 outside while codex stays 67', () => {
  assert.equal(CODEX_CATALOG.length, 158);
  assert.equal(PLAYABLE_CATALOG.length, 127);
  assert.equal(CODEX_CATALOG.filter((entry) => !entry.shopPool).length, 31);
  assert.equal(SHOP_EXCLUDED_SKILL_IDS.size, 25);
  assert.ok(SHOP_EXCLUDED_SKILL_IDS.has('sk_f04_courier') && SHOP_EXCLUDED_SKILL_IDS.has('sk_f09_bank'));

  for (const id of SHOP_EXCLUDED_SKILL_IDS) {
    const inShop = PLAYABLE_CATALOG.some((entry) => entry.skill.id === id);
    assert.equal(inShop, false, `${id} excluded from shop pool`);
    const codexEntry = CODEX_CATALOG.find((entry) => entry.skill.id === id);
    assert.ok(codexEntry && codexEntry.shopPool === false, `${id} retained in codex with shopPool false`);
  }

  const probeEntry = PLAYABLE_CATALOG.find((entry) => entry.skill.id === 'sk_l1_probe');
  assert.ok(probeEntry && probeEntry.shopPool === true, 'L02 probe stays in shop');
  assert.equal(probeEntry.chainLevel, 'L1');
  assert.equal(chainLevelKey(probeEntry), 'L1');
  assert.equal(catalogPrice(probeEntry), 2);
  assert.equal(UNRATED_CHAIN_WEIGHTS.L1, 100);

  const nullRoots = PLAYABLE_CATALOG.filter((entry) => (entry.skill.prerequisite ?? null) === null);
  assert.equal(nullRoots.length, 28, '10 generic + 18 faction null-prereq roots remain in shop pool');
  for (const entry of nullRoots) {
    assert.ok(entry.skill.id.startsWith('sk_l1_') || entry.skill.id.startsWith('sk_p_') || entry.skill.id.startsWith('sk_f'), `expected generic/faction root, got ${entry.skill.id}`);
  }
});

test('L01/L03 fields unchanged and excluded cards never enter shop candidates or purchase visibility', () => {
  const courier = SKILL_BY_ID.get('sk_f04_courier');
  assert.deepEqual(
    { dmg: courier.dmg, cd: courier.cd, cost: courier.cost, castTime: courier.castTime, mark: courier.effects.find((e) => e.type === 'mark') },
    { dmg: 10, cd: 10, cost: 6, castTime: 2, mark: { type: 'mark', category: 'lease', ticks: 10 } },
  );
  const bank = SKILL_BY_ID.get('sk_f09_bank');
  assert.equal(bank.dmg, 10);
  assert.equal(bank.cd, 9);
  assert.equal(bank.cost, 5);
  assert.ok(bank.effects.some((e) => e.type === 'mark' && e.category === 'affliction' && e.ticks === 8));

  let state = chooseOpeningHero(createRun(99), createRun(99).opening[0]).state;
  state.roster.h05B = { ...structuredClone(state.roster[state.team[0]]), heroId: 'h05B', slots: [null, null, null, null] };
  for (let i = 0; i < 30; i++) {
    const candidates = shopSkillCandidates(state, PLAYABLE_CATALOG);
    assert.ok(!candidates.some((c) => SHOP_EXCLUDED_SKILL_IDS.has(c.entry.skill.id)));
  }
  for (const heroId of Object.keys(state.roster)) {
    const ids = chainEligibleIds(state, heroId, PLAYABLE_CATALOG);
    for (const excludedId of SHOP_EXCLUDED_SKILL_IDS) {
      assert.ok(!ids.has(excludedId), `${excludedId} must not be eligible for ${heroId}`);
    }
  }

  state.mode = 'preparation';
  state.gold = 100;
  state.shop = [{ id: 'forged-bank', kind: 'skill', heroId: state.team[0], skillId: 'sk_f09_bank', rarity: null, price: 2 }];
  assert.equal(inspectSkillPurchase(state, 'forged-bank', 0).reason, '技能不在当前池');
});

test('reworked sk_l1_probe is band 1 brittle setup with clean Chinese describe and zero defaultPolicy', () => {
  assert.equal(probe.chainLevel, 'L1');
  assert.equal(probe.prerequisite, null);
  assert.equal(probe.band, 1);
  assert.equal(probe.dmg, 14);
  assert.equal(probe.cd, 10);
  assert.equal(probe.cost, 2);
  assert.equal(probe.castTime, 0);
  assert.equal(probe.shape, 'single');
  assert.deepEqual(probe.target, { side: 'enemy', pick: 'stable', limit: 1 });
  assert.deepEqual(probe.when, {
    type: 'all_of',
    conditions: [
      { type: 'target_not_displaced', window: 5 },
      { type: 'missing_category', category: 'brittle' },
    ],
  });
  assert.deepEqual(probe.effects, [
    { type: 'damage', dmg: 14 },
    { type: 'mark', category: 'brittle', ticks: 6 },
  ]);
  assert.equal(probe.defaultPolicy, undefined);
  assert.equal(probe.describe, describeSkill(probe));
  assert.match(probe.describe, /^布设档 · /);
  assert.match(probe.describe, /碎甲/);
  assert.match(probe.describe, /\+4/);

  const branch = policyBranches(probe, null)[0];
  assert.equal(branch.band, 1);
});

test('sk_l1_probe applies brittle (+4 flat non-reflect damage), respects window boundary, and stops when already brittle', () => {
  const e = dummyHero();
  for (const [diff, shouldFire] of [[0, false], [5, false], [6, true], [10, true]]) {
    const battle = createBattle(50, {
      teams: [
        [{ hero: { ...hero, range: 3, talent: { ...hero.talent, cost: 99, when: { type: 'chance' } } }, col: 4, row: 8, line: 0, skills: [probe, null, null, null] }],
        [{ hero: e, col: 4, row: 5, line: 0, skills: [] }],
      ],
    });
    const unit = battle.units[0];
    const target = battle.units[1];
    unit.targetId = target.id;
    unit.energy = 10;
    battle.tick = 20;
    target.displacedTick = 20 - diff;
    const choice = choose(battle, unit);
    assert.equal(choice?.skill?.id === 'sk_l1_probe', shouldFire, `diff=${diff} probe fire expectation`);
  }

  const battle = createBattle(51, {
    teams: [
      [{ hero: { ...hero, range: 3 }, col: 4, row: 8, line: 0, skills: [probe, null, null, null] }],
      [{ hero: e, col: 4, row: 5, line: 0, skills: [] }],
    ],
  });
  const [unit, target] = battle.units;
  unit.targetId = target.id;
  const hp0 = target.hp;
  resolveAction(battle, unit, { band: 1, slot: 0, order: 0, kind: 'skill', skill: probe, label: probe.displayName, reason: '测试' }, target);
  flushEffects(battle);
  assert.equal(hp0 - target.hp, 14, 'first hit applies base 14 before brittle mounts');
  assert.equal(getStacks(target, 'brittle'), 1);

  unit.cd[0] = 0;
  unit.energy = 10;
  unit.talentCd = 99;
  assert.equal(choose(battle, unit)?.skill?.id === 'sk_l1_probe', false, 'does not recast while target already brittle');

  const strike = {
    id: 'test_brittle_strike', name: '重斩', band: 2, cd: 2, cost: 0, shape: 'single',
    target: { side: 'enemy', pick: 'stable', limit: 1 }, when: { type: 'always' },
    effects: [{ type: 'damage', dmg: 40 }],
  };
  const hp1 = target.hp;
  resolveAction(battle, unit, { band: 2, slot: 1, order: 0, kind: 'skill', skill: strike, label: strike.name, reason: '测试' }, target);
  assert.equal(hp1 - target.hp, 44, 'brittle adds flat +4 damage to 40 -> 44');
});

test('sk_l1_probe in slot 0 no longer starves h14A exclusive L3 because probe is band 1 with cd 10 and self-stopping vulnerable condition', () => {
  const l3 = h14A.chain.find((s) => s.id === 'sk_l3_14A');
  const b = createBattle(13, {
    teams: [
      [{ hero: h14A, col: 4, row: 9, line: 1, talent: h14A.talent, skills: [probe, l3, null, null] }],
      [{ hero: dummyHero('h14a_probe_dummy'), col: 4, row: 5, line: 1, skills: [] }],
    ],
  });
  while (!b.ended && b.tick < 120) step(b);
  assert.ok((b.metrics[0].castsBySkill.sk_l1_probe ?? 0) >= 2, 'probe casts regularly to keep vulnerable up');
  assert.ok((b.metrics[0].castsBySkill.sk_l3_14A ?? 0) >= 4, 'probe never starves h14A L3 in later slot');
});
