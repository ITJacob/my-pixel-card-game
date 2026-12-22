import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, runBattle } from '../../.test-dist/sim/index.js';
import {
  createRun, chooseOpeningHero, buyHero, setHeroActive, rollShop, createHeroState,
  refreshShop, buySkill, setHeroPosition, prepareBattle, settleBattle,
  advanceAfterSettlement, serializeRun, simulateAutoRun, benchmarkRun,
} from '../../.test-dist/run/index.js';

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
  assert.equal(state.gold, result.winner === 0 ? 3 : 1);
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
