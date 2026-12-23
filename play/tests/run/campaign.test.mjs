import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, runBattle } from '../../.test-dist/sim/index.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, PITY_K, generateEnemy, enemyUnitSetups,
  createRun, chooseOpeningHero, buyHero, setHeroActive, rollShop, createHeroState,
  refreshShop, buySkill, setHeroPosition, swapHeroPositions, setPolicy, prepareBattle, playerUnitSetups,
  settleBattle, advanceAfterSettlement, serializeRun, simulateAutoRun, benchmarkRun, autoPrepare,
  chainDepthProgress, inspectSkillPurchase,
} from '../../.test-dist/run/index.js';
import { createBattle } from '../../.test-dist/sim/battle.js';

function selectedRun(seed = 12345) {
  const created = createRun(seed);
  return chooseOpeningHero(created, created.opening[0]).state;
}

function preparation(seed = 12345, heroId) {
  let state = selectedRun(seed);
  if (heroId && heroId !== state.team[0]) {
    state = chooseOpeningHero(createRun(seed), heroId).state;
  }
  state.mode = 'preparation';
  state.gold = 1000;
  return state;
}

function summary(winner, tick = 100, signature = `sig-${winner}-${tick}`) {
  return { winner, tick, reason: 'clear', signature };
}

test('opening is deterministic, free and starts with exactly one hero', () => {
  const a = createRun(42);
  const b = createRun(42);
  assert.deepEqual(a.opening, b.opening);
  assert.equal(new Set(a.opening).size, 3);
  const chosen = chooseOpeningHero(a, a.opening[0]);
  assert.equal(chosen.ok, true);
  assert.equal(chosen.state.gold, 0);
  assert.equal(chosen.state.team.length, 1);
  assert.equal(Object.keys(chosen.state.roster).length, 1);
});

test('roster may grow while active team stays within 1..4 and positions stay legal', () => {
  let state = preparation();
  for (const heroId of [...state.heroShop].slice(0, 3)) {
    const bought = buyHero(state, heroId);
    assert.equal(bought.ok, true);
    state = bought.state;
    state = setHeroActive(state, heroId, true).state;
  }
  assert.equal(state.team.length, 4);
  const extra = state.heroShop[0];
  state.roster[extra] = createHeroState(extra, 5);
  assert.equal(setHeroActive(state, extra, true).reason, '出战上限为 4 人');
  assert.equal(setHeroActive(state, state.team[0], false).ok, true);
  state = setHeroActive(state, state.team[0], false).state;
  assert.equal(state.team.length, 3);
  const active = state.team[0];
  assert.equal(setHeroPosition(state, active, 0, 0).ok, false);
  assert.equal(setHeroPosition(state, active, 0, 8).ok, true);
});

test('unrated shop is reproducible, unique per roll and explicitly not tiered', () => {
  const state = preparation(777);
  const a = rollShop(state);
  const b = rollShop(state);
  assert.deepEqual(a.shop, b.shop);
  assert.equal(a.shop.length, 4);
  assert.equal(new Set(a.shop.map((offer) => offer.skillId)).size, 4);
  assert.ok(a.shop.every((offer) => offer.rarity === null));
  const refreshed = refreshShop({ ...a, gold: 10 });
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.state.gold, 9);
  assert.notDeepEqual(refreshed.state.shop.map((offer) => offer.id), a.shop.map((offer) => offer.id));
});

test('talent -> L2 -> L4 purchase replaces only the matching slot', () => {
  let state = preparation(99, 'h04A');
  const l2 = MVP_HEROES.h04A.chain[0];
  const l4 = MVP_HEROES.h04A.chain[1];
  state.shop = [{ id: 'l4-early', skillId: l4.id, rarity: null, price: 3 }];
  assert.equal(buySkill(state, 'l4-early', 'h04A', 1).reason, '该英雄缺少前置');
  state.shop = [{ id: 'l2', skillId: l2.id, rarity: null, price: 3 }];
  const boughtL2 = buySkill(state, 'l2', 'h04A', 1);
  assert.equal(boughtL2.ok, true);
  state = boughtL2.state;
  state.shop = [{ id: 'l4', skillId: l4.id, rarity: null, price: 3 }];
  assert.equal(buySkill(state, 'l4', 'h04A', 2).reason, '后继必须覆盖前置所在槽');
  const boughtL4 = buySkill(state, 'l4', 'h04A', 1);
  assert.equal(boughtL4.ok, true);
  assert.equal(boughtL4.state.roster.h04A.slots[0], MVP_HEROES.h04A.talent.id);
  assert.equal(boughtL4.state.roster.h04A.slots[1], l4.id);
  assert.equal(boughtL4.state.stats.firstL4Round, 1);
});

test('rated fixture exercises minimum round, quota and pity without rating production content', () => {
  const skill = (id, rarity) => ({ skill: { id, dmg: 1, cd: 1, cost: 0, effects: [{ type: 'damage' }], prerequisite: null }, chainLevel: 'L1', rarity });
  const catalog = [skill('a', 'T1'), skill('b', 'T2'), skill('c', 'T3'), skill('d', 'T4'), skill('e', 'T5')];
  const early = preparation(11);
  early.round = 1;
  assert.ok(rollShop(early, catalog).shop.every((offer) => offer.rarity !== 'T4' && offer.rarity !== 'T5'));
  const dry = preparation(12);
  dry.round = 25;
  dry.pityDry = 3;
  const forced = rollShop(dry, catalog);
  assert.ok(forced.shop.some((offer) => offer.rarity === 'T4' || offer.rarity === 'T5'));
  assert.equal(forced.stats.pityTriggers, 1);
  const capped = preparation(13);
  capped.round = 25;
  capped.quotaUsed.T5 = 1;
  assert.ok(rollShop(capped, catalog).shop.every((offer) => offer.rarity !== 'T5'));
});

test('battle uses real sim and economy has only life-zero and boss-win exits', () => {
  let state = selectedRun(2026);
  const round = prepareBattle(state);
  const result = runBattle(round.seed, round.setup);
  state = settleBattle(round.state, result);
  assert.equal(state.history.length, 1);
  assert.equal(state.gold, result.winner === 0 ? 3 : 0);
  if (!state.ended) {
    state = advanceAfterSettlement(state);
    assert.equal(state.mode, 'preparation');
    assert.ok(state.enemy);
    assert.equal(state.shop.length, 4);
  }
  const bossWin = preparation(21);
  bossWin.mode = 'battle';
  bossWin.round = 50;
  bossWin.gold = 100;
  const won = settleBattle(bossWin, summary(0));
  assert.equal(won.ended.outcome, 'victory');
  const bossLoss = settleBattle({ ...bossWin, gold: 100 }, summary(1));
  assert.equal(bossLoss.ended, null);
  assert.equal(bossLoss.mode, 'settlement');
  assert.equal(advanceAfterSettlement(bossLoss).round, 50);
});

test('same seed and automatic decisions replay the entire run bit for bit', () => {
  const a = simulateAutoRun(9988);
  const b = simulateAutoRun(9988);
  assert.equal(serializeRun(a), serializeRun(b));
  assert.ok(a.history.length > 0);
  const report = benchmarkRun([111, 222]);
  assert.equal(report.seeds, 2);
  assert.equal(report.traces.length, 2);
  assert.ok(report.traces.every((trace) => trace.outcome === 'victory' || trace.outcome === 'defeat'));
});

test('hero shop allows buying all remaining MVP heroes and allHeroesRound is reachable', () => {
  let state = preparation(1234);
  state.gold = 1000;
  const remaining = [...state.heroShop];
  assert.equal(remaining.length, 5);
  const prices = [];
  for (const heroId of remaining) {
    const beforeGold = state.gold;
    const result = buyHero(state, heroId);
    assert.equal(result.ok, true, result.reason);
    prices.push(beforeGold - result.state.gold);
    state = result.state;
  }
  assert.deepEqual(prices, [30, 50, 75, 75, 75]);
  assert.equal(Object.keys(state.roster).length, 6);
  assert.equal(state.heroShop.length, 0);
  assert.equal(state.stats.allHeroesRound, state.round);

  let auto = preparation(1235);
  auto = autoPrepare(auto);
  assert.equal(Object.keys(auto.roster).length, 6);
  assert.notEqual(auto.stats.allHeroesRound, null);
});

test('PLAYABLE_CATALOG isolates unreachable t1..t4 chains while codex retains all 52 candidates', () => {
  const unreachable = [
    'sk_l2_t1_vanguard', 'sk_l2_t1_breaker', 'sk_l2_t2_bolt',
    'sk_l2_t3_arc', 'sk_l2_t4_ward', 'sk_l3_t1_finale',
  ];
  assert.equal(CODEX_CATALOG.length, 52);
  assert.equal(PLAYABLE_CATALOG.length, 46);
  for (const id of unreachable) {
    assert.equal(PLAYABLE_CATALOG.some((entry) => entry.skill.id === id), false, id);
    assert.equal(CODEX_CATALOG.some((entry) => entry.skill.id === id), true, id);
  }
});

test('enemy lineups have no duplicate hero and L4 replaces L2 instead of coexisting', () => {
  for (let round = 1; round <= 50; round++) {
    for (let seed = 1; seed <= 12; seed++) {
      const enemy = generateEnemy(seed * 977, round);
      const ids = enemy.units.map((unit) => unit.heroId);
      assert.equal(new Set(ids).size, ids.length, `round ${round} duplicate heroes`);
      for (const unit of enemy.units) {
        const hero = MVP_HEROES[unit.heroId];
        const l2 = hero.chain[0].id;
        const l4 = hero.chain[hero.chain.length - 1].id;
        assert.equal(unit.skillIds.includes(l2) && unit.skillIds.includes(l4), false);
        if (round >= 25) assert.ok(unit.skillIds.includes(l4), `round ${round} should equip L4`);
        else assert.equal(unit.skillIds.includes(l4), false);
      }
      const battle = createBattle(seed, { teams: [playerUnitSetups(selectedRun(seed)), enemyUnitSetups(enemy)] });
      assert.ok(battle.units.length >= 2);
    }
  }
});

test('win and loss streak marginal bonus are symmetric from the first result and capped at three layers', () => {
  const playSequence = (win) => {
    let state = { ...selectedRun(55), mode: 'battle', gold: 0, life: 10 };
    const rewards = [];
    for (let i = 0; i < 6; i++) {
      state = settleBattle({ ...state, mode: 'battle' }, summary(win ? 0 : 1, 50 + i, `s-${win}-${i}`));
      rewards.push(state.lastSettlement.streakGold);
    }
    return rewards;
  };
  assert.deepEqual(playSequence(true), [0, 1, 2, 3, 3, 3]);
  assert.deepEqual(playSequence(false), [0, 1, 2, 3, 3, 3]);
});

test('manual refresh consumes pending pity once and resets pityDry; missing high pool never counts triggers', () => {
  const skill = (id, rarity) => ({
    skill: { id, dmg: 1, cd: 1, cost: 0, effects: [{ type: 'damage' }], prerequisite: null },
    chainLevel: 'L1', rarity,
  });
  const catalog = [skill('p1', 'T1'), skill('p2', 'T2'), skill('p3', 'T3'), skill('p4', 'T4'), skill('p5', 'T5')];
  let state = { ...preparation(81), round: 25, gold: 50, pityDry: PITY_K };
  const first = refreshShop(state, catalog);
  assert.equal(first.ok, true);
  assert.equal(first.state.pityDry, 0);
  assert.equal(first.state.stats.pityTriggers, 1);
  assert.ok(first.state.shop.some((offer) => offer.rarity === 'T4' || offer.rarity === 'T5'));

  const second = refreshShop(first.state, catalog);
  assert.equal(second.ok, true);
  assert.equal(second.state.stats.pityTriggers, 1, '保底未重新积攒时普通刷新不应重复计保底触发');

  let noHigh = { ...preparation(82), round: 10, gold: 50, pityDry: PITY_K, quotaUsed: { T1: 0, T2: 0, T3: 0, T4: 5, T5: 0 } };
  const onlyT5High = [skill('h1', 'T1'), skill('h5', 'T5')];
  const refreshed = refreshShop(noHigh, onlyT5High);
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.state.stats.pityTriggers, 0);
  assert.equal(refreshed.state.pityDry, PITY_K);
  assert.ok(refreshed.state.shop.every((offer) => offer.rarity !== 'T4' && offer.rarity !== 'T5'));
  noHigh = null;
});

test('sparse skill slots keep slotOrder/policy alignment and position swap and policy validation work', () => {
  let state = preparation(91, 'h04A');
  const heroId = state.team[0];
  const hero = MVP_HEROES[heroId];
  const l2 = hero.chain[0].id;
  state.roster[heroId].slots = [hero.talent.id, null, l2, null];
  state.policies[heroId] = ['peril', 'always', 'night_shadow', 'twin'];
  const setup = playerUnitSetups(state)[0];
  assert.equal(setup.skills[0].id, hero.talent.id);
  assert.equal(setup.skills[1], null);
  assert.equal(setup.skills[2].id, l2);
  assert.equal(setup.skills[3], null);
  assert.deepEqual(setup.policies, ['peril', 'always', 'night_shadow', 'twin']);

  const badPolicy = setPolicy(state, heroId, 2, 'not_a_policy');
  assert.equal(badPolicy.ok, false);
  const goodPolicy = setPolicy(state, heroId, 2, 'twin');
  assert.equal(goodPolicy.ok, true);

  const otherId = state.heroShop[0];
  state = buyHero(state, otherId).state;
  state = setHeroActive(state, otherId, true).state;
  const a0 = { ...state.roster[heroId] };
  const b0 = { ...state.roster[otherId] };
  const swapped = swapHeroPositions(state, heroId, otherId);
  assert.equal(swapped.ok, true);
  assert.equal(swapped.state.roster[heroId].col, b0.col);
  assert.equal(swapped.state.roster[heroId].row, b0.row);
  assert.equal(swapped.state.roster[otherId].col, a0.col);
  assert.equal(swapped.state.roster[otherId].row, a0.row);
});

test('chainDepthProgress reports remaining levels to L4 and real successor steps', () => {
  const hero = MVP_HEROES.h04A;
  const empty = chainDepthProgress(null);
  assert.equal(empty.remainingLevels, null);
  assert.match(empty.text, /距 L4/);

  const talent = chainDepthProgress(hero.talent);
  assert.equal(talent.level, 0);
  assert.equal(talent.remainingLevels, 4);
  assert.equal(talent.upgradesToL4, 2);
  assert.equal(talent.nextSkillId, hero.chain[0].id);

  const l2 = chainDepthProgress(hero.chain[0]);
  assert.equal(l2.remainingLevels, 2);
  assert.equal(l2.upgradesToL4, 1);
  assert.equal(l2.nextSkillId, hero.chain[1].id);

  const l4 = chainDepthProgress(hero.chain[1]);
  assert.equal(l4.remainingLevels, 0);
  assert.equal(l4.upgradesToL4, 0);
  assert.match(l4.text, /已达 L4/);
});

test('inspectSkillPurchase exposes slot fit and non-purchase reasons matching buySkill', () => {
  const roots = PLAYABLE_CATALOG.filter((entry) => !entry.skill.prerequisite);
  const baseSkill = roots[0].skill;
  const secondBase = roots[1].skill;
  let state = preparation(99, 'h04A');
  const heroId = state.team[0];
  const l2 = MVP_HEROES.h04A.chain[0];
  state.shop = [
    { id: 'offer-base', skillId: baseSkill.id, rarity: null, price: 3 },
    { id: 'offer-base-2', skillId: secondBase.id, rarity: null, price: 3 },
    { id: 'offer-l2', skillId: l2.id, rarity: null, price: 3 },
  ];
  state.gold = 2;
  assert.equal(inspectSkillPurchase(state, 'offer-base', heroId, 1).reason, '金币不足');
  state.gold = 20;
  assert.equal(inspectSkillPurchase(state, 'offer-base', heroId, 0).reason, '槽 0 不可替换');
  assert.equal(inspectSkillPurchase(state, 'offer-base', heroId, 1).ok, true);

  state = buySkill(state, 'offer-base', heroId, 1).state;
  assert.equal(inspectSkillPurchase(state, 'offer-base-2', heroId, 2).ok, true);
  assert.equal(inspectSkillPurchase(state, 'offer-base-2', heroId, 1).reason, '基础技能只能填入空槽');
  assert.equal(inspectSkillPurchase(state, 'offer-l2', heroId, 2).ok, true);
  assert.equal(inspectSkillPurchase(state, 'offer-l2', heroId, 1).ok, false);
  assert.equal(inspectSkillPurchase(state, 'offer-l2', heroId, 1).reason, '天赋后继需要空槽');

  const l2FromOtherSlotState = structuredClone(state);
  l2FromOtherSlotState.roster[heroId].slots = [MVP_HEROES.h04A.talent.id, l2.id, null, null];
  l2FromOtherSlotState.shop = [{ id: 'offer-l4', skillId: MVP_HEROES.h04A.chain[1].id, rarity: null, price: 3 }];
  assert.equal(inspectSkillPurchase(l2FromOtherSlotState, 'offer-l4', heroId, 1).ok, true);
  assert.equal(inspectSkillPurchase(l2FromOtherSlotState, 'offer-l4', heroId, 2).reason, '后继必须覆盖前置所在槽');
});

test('buySkill rejects non-prep, wrong hero prerequisite, duplicate skill and occupied basic slot', () => {
  const baseRoots = PLAYABLE_CATALOG.filter((entry) => !entry.skill.prerequisite).map((entry) => entry.skill);
  const [s1, s2, s3] = baseRoots;
  let state = preparation(99, 'h04A');
  const firstHero = state.team[0];
  const secondHeroId = state.heroShop[0];
  state = buyHero(state, secondHeroId).state;
  state = setHeroActive(state, secondHeroId, true).state;

  assert.equal(buySkill({ ...state, mode: 'battle' }, 'x', firstHero, 1).reason, '当前不在整备期');

  const l2 = MVP_HEROES.h04A.chain[0].id;
  state.shop = [{ id: 'wrong-hero-l2', skillId: l2, rarity: null, price: 1 }];
  const otherHasPrereq = state.roster[secondHeroId].slots.includes(MVP_HEROES.h04A.talent.id);
  if (!otherHasPrereq) {
    assert.equal(buySkill(state, 'wrong-hero-l2', secondHeroId, 1).reason, '该英雄缺少前置');
  }

  state.shop = [
    { id: 's1', skillId: s1.id, rarity: null, price: 1 },
    { id: 's2', skillId: s2.id, rarity: null, price: 1 },
    { id: 's3', skillId: s3.id, rarity: null, price: 1 },
  ];
  let bought = buySkill(state, 's1', firstHero, 1);
  assert.equal(bought.ok, true);
  state = bought.state;
  state.shop.push({ id: 's1-again', skillId: s1.id, rarity: null, price: 1 });
  assert.equal(buySkill(state, 's1-again', firstHero, 2).reason, '该英雄已装配此技能');

  state = buySkill(state, 's2', firstHero, 2).state;
  assert.equal(buySkill(state, 's3', firstHero, 2).reason, '基础技能只能填入空槽');
});

test('rollShop safely falls back to uniform draw on mixed rated and unrated pools', () => {
  const baseSkill = (id) => ({
    id, name: id, cd: 4, cost: 3, effects: [{ type: 'damage', dmg: 5 }], prerequisite: null,
  });
  const mixedCatalog = [
    { skill: baseSkill('rated_one'), chainLevel: 'L1', rarity: 'T2' },
    { skill: baseSkill('unrated_a'), chainLevel: 'L1', rarity: null },
    { skill: baseSkill('unrated_b'), chainLevel: 'L1', rarity: null },
    { skill: baseSkill('unrated_c'), chainLevel: 'L1', rarity: null },
  ];
  const state = preparation(303, 'h04A');
  const rolled = rollShop(state, mixedCatalog);
  assert.equal(rolled.shop.length, 4);
  assert.equal(new Set(rolled.shop.map((offer) => offer.skillId)).size, 4);
  assert.ok(rolled.shop.every((offer) => typeof offer.skillId === 'string' && Number.isFinite(offer.price)));
});
