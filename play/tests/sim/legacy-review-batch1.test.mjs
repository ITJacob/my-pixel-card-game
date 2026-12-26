import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, SKILL_BY_ID, choose, createBattle, step } from '../../.test-dist/sim/index.js';
import { describeSkill } from '../../.test-dist/sim/describe.js';
import { policyBranches } from '../../.test-dist/sim/policy.js';
import { catalogPrice, chainLevelKey } from '../../.test-dist/run/shop.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, SHOP_EXCLUDED_SKILL_IDS, UNRATED_CHAIN_WEIGHTS,
  chainEligibleIds, chooseOpeningHero, createRun, inspectSkillPurchase, shopSkillCandidates,
} from '../../.test-dist/run/index.js';

const probe = SKILL_BY_ID.get('sk_l1_probe');
const hero = MVP_HEROES.h04A;
const l2 = hero.chain.find((s) => s.id === 'sk_l2_04A');
const l3 = hero.chain.find((s) => s.id === 'sk_l3_04A');

function dummyHero(id = 'legacy_dummy') {
  const t = { ...hero.talent, id: id + '_t', cost: 99, when: { type: 'chance' } };
  return { ...hero, id, hp: 200000, atk: 0, talent: t, chain: [] };
}

test('L01/L02/L03 + H02 v2 + H03 batches: catalog shopPool split is 47 in shop and 8 outside while codex stays 55', () => {
  assert.equal(CODEX_CATALOG.length, 55);
  assert.equal(PLAYABLE_CATALOG.length, 47);
  assert.ok(SHOP_EXCLUDED_SKILL_IDS.has('sk_f04_courier') && SHOP_EXCLUDED_SKILL_IDS.has('sk_f09_bank'));

  for (const id of ['sk_f04_courier', 'sk_f09_bank']) {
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

  const nullRootCount = PLAYABLE_CATALOG.filter((entry) => (entry.skill.prerequisite ?? null) === null).length;
  assert.equal(nullRootCount, 32, '32 independent null-prereq roots remain in shop pool');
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
    assert.ok(!candidates.some((c) => c.entry.skill.id === 'sk_f04_courier' || c.entry.skill.id === 'sk_f09_bank'));
  }
  for (const heroId of Object.keys(state.roster)) {
    const ids = chainEligibleIds(state, heroId, PLAYABLE_CATALOG);
    assert.ok(!ids.has('sk_f04_courier') && !ids.has('sk_f09_bank'));
  }

  state.mode = 'preparation';
  state.gold = 100;
  state.shop = [{ id: 'forged-bank', kind: 'skill', heroId: state.team[0], skillId: 'sk_f09_bank', rarity: null, price: 2 }];
  assert.equal(inspectSkillPurchase(state, 'forged-bank', 0).reason, '技能不在当前池');
});

test('L02 probe literal, explicit band/when and Chinese describe match approved L02 card', () => {
  assert.equal(probe.chainLevel, 'L1');
  assert.equal(probe.prerequisite, null);
  assert.equal(probe.band, 3);
  assert.equal(probe.dmg, 20);
  assert.equal(probe.cd, 6);
  assert.equal(probe.cost, 3);
  assert.equal(probe.castTime, 0);
  assert.equal(probe.shape, 'single');
  assert.deepEqual(probe.target, { side: 'enemy', pick: 'stable', limit: 1 });
  assert.deepEqual(probe.when, { type: 'target_not_displaced', window: 5 });
  assert.deepEqual(probe.effects, [{ type: 'damage' }]);
  assert.equal(probe.defaultPolicy, undefined, 'defaultPolicy removed so enemy policies cannot override');
  assert.equal(probe.describe, describeSkill(probe));
  assert.equal(probe.describe, '兑现档 · 当目标站稳了 5 拍时：对目标敌人造成 20 点伤害（耗 3 能量，冷却 6 拍）。');

  const branch = policyBranches(probe, null)[0];
  assert.equal(branch.band, 3);
  assert.deepEqual(branch.when, { type: 'target_not_displaced', window: 5 });
});

test('L02 probe window boundary is strict: diff 5 stays quiet, diff 6 fires, and probe never displaces or refreshes displacedTick', () => {
  const e = dummyHero();
  for (const [diff, shouldFire] of [[0, false], [5, false], [6, true], [10, true]]) {
    const battle = createBattle(50, {
      teams: [
        [{ hero: { ...hero, range: 3 }, col: 4, row: 8, line: 0, skills: [probe, null, null, null] }],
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
    if (choice?.skill) assert.equal(choice.slot, 0);
  }

  // Full 100-tick battle: talent cadence unchanged (7 casts) and displacedTick only refreshed by talent pushes
  const runBattleWith = (skills) => {
    const b = createBattle(13, {
      teams: [
        [{ hero, col: 4, row: 9, line: 0, talent: hero.talent, skills }],
        [{ hero: dummyHero(), col: 4, row: 4, line: 0, skills: [] }],
      ],
    });
    while (!b.ended && b.tick < 100) step(b);
    return { b, total: b.metrics[0].damage };
  };
  const bare = runBattleWith([null, null, null, null]);
  const withProbe = runBattleWith([probe, null, null, null]);
  assert.equal(withProbe.b.metrics[0].castsBySkill.t04A, 7, 'talent still casts 7 times');
  assert.equal(withProbe.b.metrics[0].castsBySkill.t04A, bare.b.metrics[0].castsBySkill.t04A);
  assert.equal(withProbe.b.metrics[0].castsBySkill.sk_l1_probe, 6);
  assert.equal(withProbe.total, 337);
  assert.equal(bare.total, 295);
  const displaceEvents = withProbe.b.log.filter((ev) => ev.type === 'UnitDisplaced' && ev.team === 0);
  assert.equal(displaceEvents.length, 7, 'only 7 talent pushes displace target; probe causes zero displacements');
  assert.ok(displaceEvents.every((ev) => ev.data?.dir === 'push'));
});

test('L02 probe fills missing-L4 slot in h04A mix to 390 with zero steals, invariant to equip order permutations', () => {
  const perms = [
    [l2, l3, probe],
    [l2, probe, l3],
    [l3, l2, probe],
    [l3, probe, l2],
    [probe, l2, l3],
    [probe, l3, l2],
  ];
  const timelines = [];
  for (const perm of perms) {
    const b = createBattle(13, {
      teams: [
        [{ hero, col: 4, row: 9, line: 0, talent: hero.talent, skills: perm, policies: [null, null, null, null] }],
        [{ hero: dummyHero(), col: 4, row: 4, line: 0, skills: [] }],
      ],
    });
    const casts = [];
    let total = 0;
    let seen = 0;
    while (!b.ended && b.tick < 100) {
      step(b);
      for (const ev of b.log.slice(seen)) {
        if (ev.type === 'ActionResolved' && ev.team === 0) {
          casts.push(`${ev.tick}:${ev.skillId ?? 'basic'}`);
          total += ev.value || 0;
        }
      }
      seen = b.log.length;
    }
    assert.equal(b.metrics[0].castsBySkill.t04A, 5);
    assert.equal(b.metrics[0].castsBySkill.sk_l2_04A, 5);
    assert.equal(b.metrics[0].castsBySkill.sk_l3_04A, 5);
    assert.equal(b.metrics[0].castsBySkill.sk_l1_probe, 5);
    assert.equal(b.metrics[0].castsBySkill.basic ?? 0, 0);
    assert.equal(total, 390);
    timelines.push(casts.join('|'));
  }
  assert.ok(timelines.every((t) => t === timelines[0]), 'all 6 permutations share identical timeline');
});
