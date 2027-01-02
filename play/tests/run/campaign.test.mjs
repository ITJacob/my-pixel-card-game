import test from 'node:test';
import assert from 'node:assert/strict';
import { MVP_HEROES, runBattle } from '../../.test-dist/sim/index.js';
import {
  CODEX_CATALOG, PLAYABLE_CATALOG, SHOP_EXCLUDED_SKILL_IDS, PITY_K, generateEnemy, generateEnemyChoices, enemyUnitSetups,
  createRun, chooseOpeningHero, chooseEnemy, buyHero, setHeroActive, rollShop, createHeroState,
  refreshShop, buySkill, setHeroPosition, swapHeroPositions, setPolicy, setTalentPolicy, prepareBattle, playerUnitSetups,
  settleBattle, advanceAfterSettlement, serializeRun, simulateAutoRun, benchmarkRun, autoPrepare,
  chainDepthProgress, inspectSkillPurchase, chainEligibleIds, shopSkillCandidates, visibleCatalogForHero,
  heroPrice, heroSellRefund, sellHero, setShopFocusHero, toggleShopLock, skillRefundPrice, HERO_OFFER_CHANCE_PERCENT, HERO_OFFER_EARLY_CHANCE_PERCENT, SHOP_SLOTS, START_GOLD,
} from '../../.test-dist/run/index.js';
import { isValidRunState } from '../../.test-dist/persistence.js';
import { createBattle } from '../../.test-dist/sim/battle.js';

function selectedRun(seed = 12345, enemyIndex = 0) {
  const created = createRun(seed);
  const picked = chooseOpeningHero(created, created.opening[0]).state;
  return chooseEnemy(picked, picked.enemyChoices[enemyIndex].id).state;
}

function findSeedWithOpening(seed, heroId) {
  let candidate = seed;
  while (!createRun(candidate).opening.includes(heroId)) candidate++;
  return candidate;
}

function preparation(seed = 12345, heroId) {
  let state = selectedRun(seed);
  if (heroId && heroId !== state.team[0]) {
    const picked = chooseOpeningHero(createRun(findSeedWithOpening(seed, heroId)), heroId).state;
    state = chooseEnemy(picked, picked.enemyChoices[0].id).state;
  }
  state.mode = 'preparation';
  state.gold = 1000;
  return state;
}

function skillOffer(id, heroId, skillId, price = 2, rarity = null) {
  return { id, kind: 'skill', heroId, skillId, rarity, price };
}

function buyHeroDirect(state, heroId, price = 30) {
  const offerId = `direct-hero-${heroId}-${state.purchasedHeroes}`;
  const withOffer = { ...state, shop: [...state.shop, { id: offerId, kind: 'hero', heroId, price }] };
  return buyHero(withOffer, offerId);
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
  assert.equal(START_GOLD, 12);
  assert.equal(a.gold, 12, 'new run starts with 12 gold startup fund');
  assert.equal(chosen.state.gold, 12, 'choosing opening hero is free and keeps startup gold');
  assert.equal(chosen.state.mode, 'choose_enemy', 'opening hero selection leads to round 1 enemy choice');
  assert.equal(chosen.state.enemyChoices.length, 2, 'round 1 offers two weak enemy options');
  const entered = chooseEnemy(chosen.state, chosen.state.enemyChoices[0].id);
  assert.equal(entered.ok, true);
  assert.equal(entered.state.mode, 'battle', 'choosing round 1 enemy enters battle directly');
  const winAfterRound1 = settleBattle(entered.state, { winner: 0, tick: 100, reason: 'clear', signature: 's-win' });
  assert.equal(winAfterRound1.gold, 16, 'round 1 normal win: 12 startup + 3 base + 1 interest = 16');
  const lossAfterRound1 = settleBattle(entered.state, { winner: 1, tick: 100, reason: 'clear', signature: 's-loss' });
  assert.equal(lossAfterRound1.gold, 15, 'round 1 loss: 12 startup + 2 base + 1 interest = 15');
  assert.equal(entered.state.team.length, 1);
  assert.equal(Object.keys(entered.state.roster).length, 1);
});

test('roster may grow while active team stays within 1..4 and positions stay legal', () => {
  let state = preparation();
  for (const heroId of [...state.heroShop].slice(0, 3)) {
    const bought = buyHeroDirect(state, heroId);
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

test('unrated shared shop is reproducible, priced by chain level and refreshable for 1 gold', () => {
  const state = { ...preparation(777), heroShop: [] };
  const heroId = state.team[0];
  const a = rollShop(state);
  const b = rollShop(state);
  assert.equal(SHOP_SLOTS, 5);
  assert.deepEqual(a.shop, b.shop);
  assert.equal(a.shop.length, 5);
  assert.ok(a.shop.every((offer) => offer.kind === 'skill' && offer.heroId === heroId && offer.rarity === null));
  assert.ok(a.shop.every((offer) => {
    if (offer.kind !== 'skill') return false;
    const level = PLAYABLE_CATALOG.find((entry) => entry.skill.id === offer.skillId).chainLevel;
    return offer.price === ({ L1: 2, L2: 3, L3: 5, L4: 8 })[level] && !state.roster[heroId].slots.includes(offer.skillId);
  }));
  assert.equal(new Set(a.shop.map((offer) => `${offer.heroId}:${offer.skillId}`)).size, a.shop.length);

  const refreshed = refreshShop({ ...a, gold: 10 });
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.state.gold, 9);
  assert.equal(refreshed.state.shopRefresh, 1);
  assert.notDeepEqual(refreshed.state.shop.map((offer) => offer.id), a.shop.map((offer) => offer.id));
  assert.equal(refreshShop({ ...state, gold: 0 }).reason, '金币不足');
  assert.equal(refreshShop({ ...state, mode: 'battle' }).reason, '当前不在整备期');
});

test('same skillId can roll in one batch for different owned heroes (pair dedup, never skillId dedup)', () => {
  let state = preparation(99, 'h04A');
  const extraIds = state.heroShop.slice(0, 2);
  for (const id of extraIds) state = buyHeroDirect(state, id).state;
  assert.equal(Object.keys(state.roster).length, 3);

  const shared = {
    skill: { id: 'shared_general_skill', name: '共享技', cd: 4, cost: 2, effects: [{ type: 'damage', dmg: 5 }], prerequisite: null, chainLevel: 'L1' },
    chainLevel: 'L1', rarity: null,
  };
  const candidates = shopSkillCandidates(state, [shared]);
  assert.equal(candidates.length, 3, 'each owned hero contributes its own bound candidate for the same skill');

  const pureSkill = { ...state, heroShop: [] };
  const rolled = rollShop(pureSkill, [shared]);
  assert.equal(rolled.shop.length, 3);
  assert.ok(rolled.shop.every((offer) => offer.kind === 'skill' && offer.skillId === 'shared_general_skill'));
  assert.equal(new Set(rolled.shop.map((offer) => offer.heroId)).size, 3, 'three different heroes rolled same skillId simultaneously');
});

test('shared shop mixes owners or concentrates 5 on one hero and caps hero offers at 1 with configured rate', () => {
  let state = preparation(99, 'h04A');
  const extraIds = state.heroShop.slice(0, 2);
  for (const id of extraIds) state = buyHeroDirect(state, id).state;
  state.round = 3;

  const pureSkills = { ...state, heroShop: [] };
  let sawMixedOwners = false;
  let sawAllOnOneHero = false;
  for (let seed = 1; seed <= 500; seed++) {
    const rolled = rollShop({ ...pureSkills, runSeed: seed });
    assert.equal(rolled.shop.length, 5);
    const skillOffers = rolled.shop.filter((offer) => offer.kind === 'skill');
    assert.equal(new Set(skillOffers.map((offer) => `${offer.heroId}:${offer.skillId}`)).size, skillOffers.length);
    for (const offer of skillOffers) {
      if (offer.kind !== 'skill') continue;
      assert.ok(chainEligibleIds(rolled, offer.heroId, PLAYABLE_CATALOG).has(offer.skillId));
    }
    const owners = new Set(skillOffers.map((offer) => offer.heroId));
    if (owners.size >= 2) sawMixedOwners = true;
    if (owners.size === 1 && skillOffers.length === 5) sawAllOnOneHero = true;
  }
  assert.ok(sawMixedOwners, 'expected batches mixing skills of different heroes');
  assert.ok(sawAllOnOneHero, 'expected batches with 5 skills all bound to one hero');

  assert.equal(HERO_OFFER_CHANCE_PERCENT, 40);
  assert.equal(HERO_OFFER_EARLY_CHANCE_PERCENT, 65);
  let earlyHeroBatches = 0;
  for (let seed = 1000; seed < 1200; seed++) {
    const rolled = rollShop({ ...state, runSeed: seed });
    const heroOffers = rolled.shop.filter((offer) => offer.kind === 'hero');
    assert.ok(heroOffers.length <= 1, 'at most one hero offer per shop');
    assert.equal(heroOffers.length > 0, heroOffers.length === 1);
    for (const offer of heroOffers) {
      assert.ok(!state.roster[offer.heroId] && state.heroShop.includes(offer.heroId));
      assert.equal(offer.price, heroPrice(state.purchasedHeroes));
    }
    assert.ok(rolled.shop.length <= 5);
    if (heroOffers.length) earlyHeroBatches++;
  }
  assert.ok(earlyHeroBatches >= 105 && earlyHeroBatches <= 155, `expected ~65% early hero offer rate (<4 heroes), got ${earlyHeroBatches}/200`);

  const fourthId = state.heroShop[0];
  const fullState = buyHeroDirect(state, fourthId).state;
  assert.equal(Object.keys(fullState.roster).length, 4);
  let lateHeroBatches = 0;
  for (let seed = 1000; seed < 1200; seed++) {
    const rolled = rollShop({ ...fullState, runSeed: seed });
    if (rolled.shop.some((offer) => offer.kind === 'hero')) lateHeroBatches++;
  }
  assert.ok(lateHeroBatches >= 55 && lateHeroBatches <= 105, `expected ~40% hero offer rate (>=4 heroes), got ${lateHeroBatches}/200`);
});

test('chain shop visibility matches equipped tier rule L1..L4 and excludes skills on self', () => {
  const mk = (id, level, prerequisite) => ({
    skill: { id, name: id, cd: 4, cost: 2, effects: [{ type: 'damage', dmg: 5 }], prerequisite, chainLevel: level },
    chainLevel: level, rarity: null,
  });
  const talentId = MVP_HEROES.h04A.talent.id;
  const catalog = [
    mk('g_l1', 'L1', null), mk('g_l2', 'L2', 'g_l1'), mk('g_l3', 'L3', 'g_l2'), mk('g_l4', 'L4', 'g_l3'),
    mk('h_l1', 'L1', null), mk('h_l2', 'L2', 'h_l1'), mk('h_l3', 'L3', 'h_l2'), mk('h_l4', 'L4', 'h_l3'),
    mk('t_l2', 'L2', talentId), mk('t_l3', 'L3', 't_l2'), mk('t_l4', 'L4', 't_l3'),
  ];
  const base = preparation(99, 'h04A');
  const heroId = 'h04A';
  const idsFor = (slots) => {
    const state = structuredClone(base);
    state.roster[heroId].slots = slots;
    return chainEligibleIds(state, heroId, catalog);
  };
  const fromG = (set) => [...set].filter((id) => id.startsWith('g_')).sort();
  const fromT = (set) => [...set].filter((id) => id.startsWith('t_')).sort();

  const empty = idsFor([null, null, null, null]);
  assert.deepEqual(fromG(empty), ['g_l1']);
  assert.deepEqual(fromT(empty), ['t_l2']);
  assert.ok(empty.has('h_l1'));

  assert.deepEqual(fromG(idsFor(['g_l1', null, null, null])), ['g_l2']);
  assert.deepEqual(fromG(idsFor(['g_l2', null, null, null])), ['g_l1', 'g_l3']);
  assert.deepEqual(fromG(idsFor(['g_l3', null, null, null])), ['g_l1', 'g_l2', 'g_l4']);
  assert.deepEqual(fromG(idsFor(['g_l4', null, null, null])), ['g_l1', 'g_l2', 'g_l3']);
  assert.deepEqual(fromG(idsFor(['g_l4', 'g_l1', null, null])), ['g_l2', 'g_l3']);
  assert.deepEqual(fromG(idsFor(['g_l2', 'g_l3', null, null])), ['g_l1', 'g_l4']);
  assert.deepEqual(fromG(idsFor([null, null, null, 'g_l4'])), ['g_l1', 'g_l2', 'g_l3'], '4th equip slot participates in chain visibility');

  assert.deepEqual(fromT(idsFor(['t_l2', null, null, null])), ['t_l3']);
  assert.deepEqual(fromT(idsFor(['t_l3', null, null, null])), ['t_l2', 't_l4']);
  assert.deepEqual(fromT(idsFor(['t_l4', null, null, null])), ['t_l2', 't_l3']);
  assert.deepEqual(fromT(idsFor([null, null, null, null])), ['t_l2']);

  const other = structuredClone(base);
  other.roster.h05B = { ...structuredClone(base.roster.h04A), heroId: 'h05B', slots: [null, null, null, null] };
  other.roster[heroId].slots = ['g_l1', null, null, null];
  const otherVisible = visibleCatalogForHero(other, 'h05B', catalog).map((entry) => entry.skill.id);
  assert.ok(!otherVisible.some((id) => id.startsWith('t_')), 'h05B never sees h04A exclusive chain');
  assert.ok(otherVisible.includes('g_l1') || otherVisible.includes('g_l2'));
});

test('hero offer buys into roster at locked price without auto-fielding; bench heroes join skill pool and pre-equip', () => {
  let state = preparation(99, 'h04A');
  state.gold = 100;
  const benchId = state.heroShop.find((id) => id !== 'h04A');
  state.shop = [{ id: 'hero-o1', kind: 'hero', heroId: benchId, price: 30 }];
  const bought = buyHero(state, 'hero-o1');
  assert.equal(bought.ok, true);
  state = bought.state;
  assert.equal(state.gold, 70);
  assert.deepEqual(state.roster[benchId].slots, [null, null, null, null]);
  assert.deepEqual(state.team, ['h04A'], 'buying hero must not auto-field');
  assert.ok(!state.shop.some((offer) => offer.id === 'hero-o1') && !state.heroShop.includes(benchId));

  const l2Bench = MVP_HEROES[benchId].chain[0].id;
  const l2Main = MVP_HEROES.h04A.chain[0].id;
  const tinyCatalog = PLAYABLE_CATALOG.filter((entry) => entry.skill.id === l2Bench || entry.skill.id === l2Main);
  const candidates = shopSkillCandidates(state, tinyCatalog);
  assert.ok(candidates.some((c) => c.heroId === benchId && c.entry.skill.id === l2Bench), 'bench owned hero contributes its exclusive chain skills');
  assert.ok(!candidates.some((c) => c.heroId === 'h04A' && c.entry.skill.id === l2Bench), 'h04A never rolls another talent exclusive chain');

  state.shop = [skillOffer('bench-skill', benchId, l2Bench, 3)];
  const equipped = buySkill(state, 'bench-skill', 2);
  assert.equal(equipped.ok, true);
  state = equipped.state;
  assert.equal(state.roster[benchId].slots[2], l2Bench);
  assert.deepEqual(state.team, ['h04A']);
  assert.equal(playerUnitSetups(state).length, 1, 'bench equipment stays out of battle Setup while not fielded');

  state = setHeroActive(state, benchId, true).state;
  const setups = playerUnitSetups(state);
  assert.equal(setups.length, 2);
  assert.equal(setups[1].skills[2].id, l2Bench, 'pre-equipped skill enters Setup once hero is fielded');
});

test('buySkill freely overwrites bound hero 4 equip slots with 50% refund, supports retraining, and keeps talent outside slots', () => {
  let state = preparation(99, 'h04A');
  const heroId = 'h04A';
  const l2 = MVP_HEROES.h04A.chain[0];
  const l4 = MVP_HEROES.h04A.chain[2];
  const base = PLAYABLE_CATALOG.find((entry) => entry.skill.id === 'sk_l1_probe').skill;
  state.roster[heroId].slots = [l4.id, 'sk_l1_siege', 'sk_l1_reap', null];
  state.gold = 30;
  state.shop = [
    skillOffer('o-base', heroId, base.id, 2),
    skillOffer('o-l2', heroId, l2.id, 3),
  ];

  const before = state.gold;
  const retrainStart = buySkill(state, 'o-base', 0);
  assert.equal(retrainStart.ok, true);
  state = retrainStart.state;
  assert.equal(state.gold, before - 2 + 4, 'overwriting L4 (8g) refunds 4g');
  assert.deepEqual(state.roster[heroId].slots, [base.id, 'sk_l1_siege', 'sk_l1_reap', null]);
  assert.equal(state.shop.length, 1);

  assert.equal(inspectSkillPurchase(state, 'o-l2', -1).reason, '装配槽无效（须为槽 1–4）');
  assert.equal(inspectSkillPurchase(state, 'o-l2', 4).reason, '装配槽无效（须为槽 1–4）');
  assert.equal(inspectSkillPurchase(state, 'o-l2', 3).ok, true, '4th equip slot accepts purchase');
  assert.equal(inspectSkillPurchase(state, 'o-l2', 2).ok, true);

  const beforeL2 = state.gold;
  const climb = buySkill(state, 'o-l2', 0);
  assert.equal(climb.ok, true);
  state = climb.state;
  assert.equal(state.gold, beforeL2 - 3 + 1, 'overwriting L1 (2g) refunds 1g');
  assert.equal(state.roster[heroId].slots[0], l2.id);
  assert.deepEqual(playerUnitSetups(state)[0].skills.map((skill) => skill?.id ?? null), [l2.id, 'sk_l1_siege', 'sk_l1_reap', null]);
  assert.equal(playerUnitSetups(state)[0].talent.id, MVP_HEROES.h04A.talent.id, 'talent stays in dedicated talent field');
});

test('rated fixture exercises minimum round, quota and pity without rating production content', () => {
  const skill = (id, rarity) => ({ skill: { id, dmg: 1, cd: 1, cost: 0, effects: [{ type: 'damage' }], prerequisite: null }, chainLevel: 'L1', rarity });
  const catalog = [skill('a', 'T1'), skill('b', 'T2'), skill('c', 'T3'), skill('d', 'T4'), skill('e', 'T5')];
  const early = { ...preparation(11), heroShop: [] };
  early.round = 1;
  assert.ok(rollShop(early, catalog).shop.every((offer) => offer.kind === 'skill' && offer.rarity !== 'T4' && offer.rarity !== 'T5'));
  const dry = { ...preparation(12), heroShop: [], round: 25, pityDry: 3 };
  const forced = rollShop(dry, catalog);
  assert.ok(forced.shop.some((offer) => offer.kind === 'skill' && (offer.rarity === 'T4' || offer.rarity === 'T5')));
  assert.equal(forced.stats.pityTriggers, 1);
  const capped = { ...preparation(13), heroShop: [], round: 25 };
  capped.quotaUsed.T5 = 1;
  assert.ok(rollShop(capped, catalog).shop.every((offer) => offer.kind === 'skill' && offer.rarity !== 'T5'));
});

test('battle uses real sim and economy has only life-zero and boss-win exits', () => {
  let state = selectedRun(2026);
  const round = prepareBattle(state);
  const result = runBattle(round.seed, round.setup);
  state = settleBattle(round.state, result);
  assert.equal(state.history.length, 1);
  assert.equal(state.gold, result.winner === 0 ? 16 : 15, 'includes 12 startup gold and its 1 gold interest');
  if (!state.ended) {
    state = advanceAfterSettlement(state);
    assert.equal(state.mode, 'preparation');
    assert.ok(state.enemy);
    assert.equal(state.shop.length, 5);
    assert.ok(state.shop.filter((offer) => offer.kind === 'hero').length <= 1);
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

test('rolled hero offers allow buying all remaining heroes at 14/24/36/48 and allHeroesRound reachable', () => {
  let state = preparation(1234);
  state.gold = 5000;
  assert.equal(state.heroShop.length, 33);
  const prices = [];
  let guard = 0;
  while (state.heroShop.length && guard++ < 200) {
    const heroOffer = state.shop.find((offer) => offer.kind === 'hero');
    if (!heroOffer) {
      state = rollShop({ ...state, shopRefresh: state.shopRefresh + 1 }, undefined, false);
      continue;
    }
    const beforeGold = state.gold;
    const result = buyHero(state, heroOffer.id);
    assert.equal(result.ok, true, result.reason);
    prices.push(beforeGold - result.state.gold);
    assert.equal(result.state.team.includes(heroOffer.heroId), false, 'hero offer purchase does not auto-field');
    state = result.state;
  }
  assert.deepEqual(prices, [14, 24, 36, ...Array(30).fill(48)]);
  assert.equal(Object.keys(state.roster).length, 34);
  assert.equal(state.heroShop.length, 0);
  assert.equal(state.stats.allHeroesRound, state.round);
  for (let i = 0; i < 20; i++) {
    const rolled = rollShop({ ...state, shopRefresh: state.shopRefresh + 1 });
    assert.ok(rolled.shop.every((offer) => offer.kind === 'skill'), 'no hero offers once all heroes owned');
  }

  let auto = preparation(1235);
  auto.gold = 5000;
  for (let i = 0; i < 120 && auto.heroShop.length; i++) {
    auto = rollShop({ ...auto, shopRefresh: auto.shopRefresh + 1 }, undefined, false);
    auto = autoPrepare(auto);
  }
  assert.equal(Object.keys(auto.roster).length, 34);
  assert.notEqual(auto.stats.allHeroesRound, null);
});

test('PLAYABLE_CATALOG isolates unreachable t1..t4 chains and legacy-excluded cards while codex retains all 70 candidates', () => {
  const unreachable = [
    'sk_l2_t1_vanguard', 'sk_l2_t1_breaker', 'sk_l2_t2_bolt',
    'sk_l2_t3_arc', 'sk_l2_t4_ward', 'sk_l3_t1_finale',
  ];
  assert.equal(CODEX_CATALOG.length, 161);
  assert.equal(PLAYABLE_CATALOG.length, 130);
  for (const id of [...unreachable, ...SHOP_EXCLUDED_SKILL_IDS]) {
    assert.equal(PLAYABLE_CATALOG.some((entry) => entry.skill.id === id), false, id);
    assert.equal(CODEX_CATALOG.some((entry) => entry.skill.id === id), true, id);
  }
  for (const id of unreachable) {
    assert.equal(PLAYABLE_CATALOG.some((entry) => entry.skill.id === id), false, id);
    assert.equal(CODEX_CATALOG.some((entry) => entry.skill.id === id), true, id);
  }
});

test('enemy encounters progress with dual choices, boss rounds, unique elites and up to 6 minions', () => {
  for (let round = 1; round <= 50; round++) {
    for (let seed = 1; seed <= 8; seed++) {
      const choices = generateEnemyChoices(seed * 977, round);
      const isBoss = round % 10 === 0;
      assert.equal(choices.length, isBoss ? 1 : 2, `round ${round} choice count`);
      for (const enemy of choices) {
        assert.ok(enemy.units.length >= 1 && enemy.units.length <= 6);
        assert.equal(enemy.boss, isBoss);
        const eliteIds = enemy.units.filter((u) => u.tier === 'elite').map((u) => u.heroId);
        assert.equal(new Set(eliteIds).size, eliteIds.length, `round ${round} duplicate elites`);
        const battle = createBattle(seed, { teams: [playerUnitSetups(selectedRun(seed)), enemyUnitSetups(enemy)] });
        assert.ok(battle.units.length >= 2);
      }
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
  let state = { ...preparation(81), heroShop: [], round: 25, gold: 50, pityDry: PITY_K };
  const first = refreshShop(state, catalog);
  assert.equal(first.ok, true);
  assert.equal(first.state.pityDry, 0);
  assert.equal(first.state.stats.pityTriggers, 1);
  assert.ok(first.state.shop.some((offer) => offer.kind === 'skill' && (offer.rarity === 'T4' || offer.rarity === 'T5')));

  const second = refreshShop(first.state, catalog);
  assert.equal(second.ok, true);
  assert.equal(second.state.stats.pityTriggers, 1, '保底未重新积攒时普通刷新不应重复计保底触发');

  let noHigh = { ...preparation(82), heroShop: [], round: 10, gold: 50, pityDry: PITY_K, quotaUsed: { T1: 0, T2: 0, T3: 0, T4: 5, T5: 0 } };
  const onlyT5High = [skill('h1', 'T1'), skill('h5', 'T5')];
  const refreshed = refreshShop(noHigh, onlyT5High);
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.state.stats.pityTriggers, 0);
  assert.equal(refreshed.state.pityDry, PITY_K);
  assert.ok(refreshed.state.shop.every((offer) => offer.kind === 'skill' && offer.rarity !== 'T4' && offer.rarity !== 'T5'));
  noHigh = null;
});

test('sparse skill slots keep slotOrder/policy alignment and position swap and policy validation work', () => {
  let state = preparation(91, 'h04A');
  const heroId = state.team[0];
  const hero = MVP_HEROES[heroId];
  const l2 = hero.chain[0].id;
  state.roster[heroId].slots = [null, l2, null, null];
  state.roster[heroId].talentPolicy = 'peril';
  state.policies[heroId] = ['always', 'night_shadow', 'twin', null];
  const setup = playerUnitSetups(state)[0];
  assert.equal(setup.talent.id, hero.talent.id);
  assert.equal(setup.talentPolicy, 'peril');
  assert.equal(setup.skills[0], null);
  assert.equal(setup.skills[1].id, l2);
  assert.equal(setup.skills[2], null);
  assert.equal(setup.skills[3], null);
  assert.deepEqual(setup.policies, ['always', 'night_shadow', 'twin', null]);

  const badPolicy = setPolicy(state, heroId, 4, 'twin');
  assert.equal(badPolicy.ok, false);
  const badTalentPolicy = setTalentPolicy(state, heroId, 'not_a_policy');
  assert.equal(badTalentPolicy.ok, false);
  const goodTalentPolicy = setTalentPolicy(state, heroId, 'peril');
  assert.equal(goodTalentPolicy.ok, true);
  const goodPolicy = setPolicy(state, heroId, 3, 'twin');
  assert.equal(goodPolicy.ok, true);

  const otherId = state.heroShop[0];
  state = buyHeroDirect(state, otherId).state;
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
  assert.equal(talent.upgradesToL4, 3);
  assert.equal(talent.nextSkillId, hero.chain[0].id);

  const l2 = chainDepthProgress(hero.chain[0]);
  assert.equal(l2.remainingLevels, 2);
  assert.equal(l2.upgradesToL4, 2);
  assert.equal(l2.nextSkillId, hero.chain[1].id);

  const l3 = chainDepthProgress(hero.chain[1]);
  assert.equal(l3.level, 3);
  assert.equal(l3.remainingLevels, 1);
  assert.equal(l3.upgradesToL4, 1);
  assert.equal(l3.nextSkillId, hero.chain[2].id);

  const l4 = chainDepthProgress(hero.chain[2]);
  assert.equal(l4.remainingLevels, 0);
  assert.equal(l4.upgradesToL4, 0);
  assert.match(l4.text, /已达 L4/);
});

test('inspectSkillPurchase checks offer kind, slot bounds, duplicates and current chain visibility for bound hero', () => {
  const baseSkill = PLAYABLE_CATALOG.find((entry) => entry.skill.id === 'sk_l1_probe').skill;
  const secondBase = PLAYABLE_CATALOG.find((entry) => entry.skill.id === 'sk_l1_siege').skill;
  let state = preparation(99, 'h04A');
  const heroId = state.team[0];
  const l2 = MVP_HEROES.h04A.chain[0];
  const l3 = MVP_HEROES.h04A.chain[1];
  const l4 = MVP_HEROES.h04A.chain[2];
  state.shop = [
    skillOffer('offer-base', heroId, baseSkill.id, 2),
    skillOffer('offer-base-2', heroId, secondBase.id, 2),
    skillOffer('offer-l2', heroId, l2.id, 3),
    skillOffer('offer-l4', heroId, l4.id, 8),
  ];
  assert.equal(inspectSkillPurchase(state, 'offer-base', 1).ok, true);
  state.gold = 1;
  assert.equal(inspectSkillPurchase(state, 'offer-base', 1).reason, '金币不足');
  state.gold = 20;
  assert.equal(inspectSkillPurchase(state, 'offer-base', -1).reason, '装配槽无效（须为槽 1–4）');
  assert.equal(inspectSkillPurchase(state, 'offer-base', 4).reason, '装配槽无效（须为槽 1–4）');
  assert.equal(inspectSkillPurchase(state, 'offer-base', 0).ok, true);
  assert.equal(inspectSkillPurchase(state, 'offer-base', 3).ok, true);
  assert.equal(inspectSkillPurchase(state, 'offer-l4', 1).reason, '装备已变化，请刷新商店');
  state.shop.push({ id: 'hero-card', kind: 'hero', heroId: 'h05B', price: 30 });
  assert.equal(inspectSkillPurchase(state, 'hero-card', 1).reason, '商店条目已失效');

  state = buySkill(state, 'offer-base', 0).state;
  assert.equal(inspectSkillPurchase(state, 'offer-base-2', 1).ok, true);
  assert.equal(inspectSkillPurchase(state, 'offer-l2', 1).ok, true);

  const l2State = structuredClone(state);
  l2State.roster[heroId].slots = [l2.id, null, null, null];
  l2State.shop = [
    skillOffer('offer-l3', heroId, l3.id, 5),
    skillOffer('offer-l4', heroId, l4.id, 8),
    skillOffer('offer-l2-dup', heroId, l2.id, 3),
  ];
  assert.equal(inspectSkillPurchase(l2State, 'offer-l3', 1).ok, true);
  assert.equal(inspectSkillPurchase(l2State, 'offer-l4', 2).reason, '装备已变化，请刷新商店');
  assert.equal(inspectSkillPurchase(l2State, 'offer-l2-dup', 2).reason, '该英雄已装备此技能');

  const l3State = structuredClone(l2State);
  l3State.roster[heroId].slots = [l2.id, l3.id, null, null];
  assert.equal(inspectSkillPurchase(l3State, 'offer-l4', 3).ok, true);
});

test('buySkill rejects non-prep, skill offers always write bound hero only, and handles duplicates and replacements', () => {
  const [s1, s2, s3] = PLAYABLE_CATALOG.filter((entry) => !entry.skill.prerequisite).map((entry) => entry.skill);
  let state = preparation(99, 'h04A');
  const firstHero = state.team[0];
  const secondHeroId = state.heroShop.find((id) => id !== 'h04A');
  state.gold = 1000;
  state = buyHeroDirect(state, secondHeroId).state;
  state = setHeroActive(state, secondHeroId, true).state;

  assert.equal(buySkill({ ...state, mode: 'battle' }, 'x', 1).reason, '当前不在整备期');
  assert.equal(buySkill(state, 'missing-offer', 1).reason, '商店条目已失效');

  state.shop = [skillOffer('wrong-hero-l2', secondHeroId, MVP_HEROES.h04A.chain[0].id, 1)];
  assert.equal(buySkill(state, 'wrong-hero-l2', 1).reason, '装备已变化，请刷新商店');

  state.shop = [
    skillOffer('s1', firstHero, s1.id, 2),
    skillOffer('s2', firstHero, s2.id, 2),
  ];
  const secondBefore = structuredClone(state.roster[secondHeroId].slots);
  state = buySkill(state, 's1', 1).state;
  assert.deepEqual(state.roster[secondHeroId].slots, secondBefore, 'buying offer bound to hero A never writes hero B slots');
  state.shop.push(skillOffer('s1-again', firstHero, s1.id, 2));
  assert.equal(buySkill(state, 's1-again', 2).reason, '该英雄已装备此技能');

  state = buySkill(state, 's2', 2).state;
  state.shop = [skillOffer('s3', firstHero, s3.id, 2)];
  assert.equal(buySkill(state, 's3', 2).ok, true);
});

test('rollShop safely handles mixed rated and unrated pools in shared shop', () => {
  const baseSkill = (id) => ({
    id, name: id, cd: 4, cost: 3, effects: [{ type: 'damage', dmg: 5 }], prerequisite: null,
  });
  const mixedCatalog = [
    { skill: baseSkill('rated_one'), chainLevel: 'L1', rarity: 'T2' },
    { skill: baseSkill('unrated_a'), chainLevel: 'L1', rarity: null },
    { skill: baseSkill('unrated_b'), chainLevel: 'L1', rarity: null },
    { skill: baseSkill('unrated_c'), chainLevel: 'L1', rarity: null },
  ];
  const state = { ...preparation(303, 'h04A'), heroShop: [] };
  const rolled = rollShop(state, mixedCatalog);
  const offers = rolled.shop;
  assert.equal(offers.length, 4);
  assert.equal(new Set(offers.map((offer) => offer.kind === 'skill' ? offer.skillId : offer.heroId)).size, 4);
  assert.ok(offers.every((offer) => Number.isFinite(offer.price)));
});

test('loss and draw stay on the same round with preserved encounter and refreshed shop; win advances', () => {
  const base = { ...preparation(707), round: 4, life: 5, gold: 20, shopRefresh: 1 };
  base.enemyChoices = generateEnemyChoices(base.runSeed, 4);
  base.enemy = structuredClone(base.enemyChoices[1]);
  base.selectedEnemyId = base.enemy.id;

  for (const winner of [1, 2]) {
    const settled = settleBattle({ ...structuredClone(base), mode: 'battle' }, summary(winner, 120, `w-${winner}`));
    const retry = advanceAfterSettlement(settled);
    assert.equal(retry.round, 4, `winner=${winner} should retry round 4`);
    assert.equal(retry.selectedEnemyId, base.selectedEnemyId);
    assert.equal(retry.enemy.id, base.enemy.id);
    assert.deepEqual(retry.enemyChoices.map((c) => c.id), base.enemyChoices.map((c) => c.id));
    assert.equal(retry.shopRefresh, 2);
  }

  const won = settleBattle({ ...structuredClone(base), mode: 'battle' }, summary(0, 120, 'win'));
  const next = advanceAfterSettlement(won);
  assert.equal(next.round, 5);
  assert.equal(next.shopRefresh, 0);
  const expectedNext = generateEnemyChoices(base.runSeed, 5);
  assert.deepEqual(next.enemyChoices.map((c) => c.id), expectedNext.map((c) => c.id));
  assert.equal(next.selectedEnemyId, expectedNext[0].id);
});

test('rollShop only offers unowned heroes when current gold can afford the next hero price', () => {
  let affordableCount = 0;
  for (let i = 0; i < 200; i++) {
    const low = { ...preparation(3000 + i), purchasedHeroes: 0, gold: heroPrice(0) - 1 };
    const lowRolled = rollShop(low);
    assert.equal(lowRolled.shop.some((offer) => offer.kind === 'hero'), false, `seed ${3000 + i} should not roll hero when gold < price`);

    const lowSecond = { ...preparation(3000 + i), purchasedHeroes: 1, gold: heroPrice(1) - 1 };
    assert.equal(rollShop(lowSecond).shop.some((offer) => offer.kind === 'hero'), false);

    const high = { ...preparation(3000 + i), purchasedHeroes: 0, gold: heroPrice(0) };
    if (rollShop(high).shop.some((offer) => offer.kind === 'hero')) affordableCount++;
  }
  assert.ok(affordableCount >= 95 && affordableCount <= 165, `expected ~65% early hero offers when affordable, got ${affordableCount}/200`);
});

test('skillRefundPrice returns 50% floor and inspectSkillPurchase checks net cost on overwrite', () => {
  const l1 = PLAYABLE_CATALOG.find((entry) => entry.chainLevel === 'L1').skill.id;
  const l2 = MVP_HEROES.h04A.chain[0].id;
  const l3 = MVP_HEROES.h04A.chain[1].id;
  const l4 = MVP_HEROES.h04A.chain[2].id;
  assert.equal(skillRefundPrice(null), 0);
  assert.equal(skillRefundPrice(l1), 1);
  assert.equal(skillRefundPrice(l2), 1);
  assert.equal(skillRefundPrice(l3), 2);
  assert.equal(skillRefundPrice(l4), 4);

  const state = preparation(412, 'h04A');
  state.roster.h04A.slots = [l3, null, null, null];
  state.gold = 6; // L4 costs 8g, L3 refunds 2g => net 6g
  state.shop = [skillOffer('buy-l4', 'h04A', l4, 8)];
  assert.equal(inspectSkillPurchase(state, 'buy-l4', 0).ok, true, 'net cost 6g affordable when overwriting L3');
  assert.equal(inspectSkillPurchase(state, 'buy-l4', 1).reason, '金币不足', 'empty slot requires full 8g');
  const bought = buySkill(state, 'buy-l4', 0);
  assert.equal(bought.ok, true);
  assert.equal(bought.state.gold, 0);
  assert.equal(bought.state.roster.h04A.slots[0], l4);
});

test('unrated exclusive-chain pity triggers after PITY_K dry rolls on PLAYABLE_CATALOG', () => {
  const dry = { ...preparation(515, 'h04A'), heroShop: [], round: 3, pityDry: PITY_K };
  const rolled = rollShop(dry, PLAYABLE_CATALOG);
  const exclusiveOffers = rolled.shop.filter((offer) => {
    if (offer.kind !== 'skill') return false;
    const entry = PLAYABLE_CATALOG.find((item) => item.skill.id === offer.skillId);
    return Boolean(entry?.skill.prerequisite);
  });
  assert.ok(exclusiveOffers.length >= 1, 'unrated pity guarantees at least one exclusive chain offer');
  assert.equal(rolled.stats.pityTriggers, 1);
  assert.equal(rolled.pityDry, 0);
});

test('unrated pool weighting prioritizes exclusive chains and scales L3/L4 up in late rounds', () => {
  const base = { ...preparation(616, 'h04A'), heroShop: [] };
  const hero = MVP_HEROES.h04A;
  base.roster.h04A.slots = [hero.chain[1].id, null, null, null]; // exposes L2 + L4 exclusive plus generic/faction L1
  const countHigh = (round) => {
    let l4Hits = 0;
    let total = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rolled = rollShop({ ...base, round, runSeed: seed }, PLAYABLE_CATALOG, false);
      for (const offer of rolled.shop) {
        if (offer.kind !== 'skill') continue;
        total++;
        const entry = PLAYABLE_CATALOG.find((item) => item.skill.id === offer.skillId);
        if (entry?.chainLevel === 'L4') l4Hits++;
      }
    }
    return { l4Hits, total, rate: l4Hits / total };
  };
  const early = countHigh(3);
  const late = countHigh(25);
  assert.ok(late.rate > early.rate, `expected round 25 L4 rate (${late.rate.toFixed(3)}) > round 3 (${early.rate.toFixed(3)})`);

  let exclusiveSeen = 0;
  let skillTotal = 0;
  const fresh = { ...preparation(717, 'h04A'), heroShop: [], round: 3 };
  for (let seed = 1; seed <= 200; seed++) {
    const rolled = rollShop({ ...fresh, runSeed: seed }, PLAYABLE_CATALOG, false);
    for (const offer of rolled.shop) {
      if (offer.kind !== 'skill') continue;
      skillTotal++;
      if (offer.skillId === hero.chain[0].id) exclusiveSeen++;
    }
  }
  assert.ok(exclusiveSeen / skillTotal > 0.08, `expected boosted exclusive L2 rate > 8%, got ${(exclusiveSeen / skillTotal * 100).toFixed(1)}%`);
});

test('isValidRunState accepts 5-card shop and rejects 6-card shop', () => {
  const valid = rollShop(preparation(818, 'h04A'));
  assert.equal(valid.shop.length, 5);
  assert.equal(isValidRunState(valid), true);
  const tooMany = {
    ...valid,
    shop: [...valid.shop, skillOffer('extra-6', valid.team[0], 'sk_l1_probe', 2)],
  };
  assert.equal(isValidRunState(tooMany), false);
});

test('toggleShopLock preserves shop across win/loss settlement, auto-unlocks, and clears on manual refresh', () => {
  let state = rollShop(preparation(901, 'h04A'));
  const savedShop = state.shop.map((o) => o.id);
  const locked = toggleShopLock(state);
  assert.equal(locked.ok, true);
  assert.equal(locked.state.shopLocked, true);
  assert.equal(isValidRunState(locked.state), true);

  // Win keeps shop & auto-unlocks
  const roundWin = prepareBattle(locked.state);
  const settledWin = settleBattle(roundWin.state, summary(0, 80, 'lock-win'));
  const nextWin = advanceAfterSettlement(settledWin);
  assert.deepEqual(nextWin.shop.map((o) => o.id), savedShop);
  assert.equal(nextWin.shopLocked, false);

  // Loss keeps shop & auto-unlocks
  const relocked = toggleShopLock(nextWin, true).state;
  const roundLoss = prepareBattle(relocked);
  const settledLoss = settleBattle(roundLoss.state, summary(1, 90, 'lock-loss'));
  const nextLoss = advanceAfterSettlement(settledLoss);
  assert.deepEqual(nextLoss.shop.map((o) => o.id), savedShop);
  assert.equal(nextLoss.shopLocked, false);

  // Manual refresh clears lock and re-rolls
  const lockAgain = toggleShopLock(nextLoss, true).state;
  const refreshed = refreshShop(lockAgain);
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.state.shopLocked, false);
  assert.notDeepEqual(refreshed.state.shop.map((o) => o.id), savedShop);
  assert.equal(toggleShopLock({ ...nextLoss, mode: 'battle' }).ok, false);
});

test('sellHero refunds 50% of hero + skills, returns to heroShop, cleans up shop/focus, and blocks last-hero or arbitrage', () => {
  let state = { ...preparation(902, 'h04A'), gold: 100 };
  const starterId = state.team[0];
  assert.equal(sellHero(state, starterId).reason, '至少保留 1 名英雄');

  const secondId = state.heroShop[0];
  const bought = buyHeroDirect(state, secondId, 14);
  assert.equal(bought.ok, true);
  state = bought.state;
  assert.equal(state.purchasedHeroes, 1);
  assert.equal(state.gold, 86);

  // Equip a 2-gold skill on bench hero -> refund floor(14/2) + floor(2/2) = 7 + 1 = 8
  state = {
    ...state,
    shop: [
      skillOffer('s-bench-1', secondId, 'sk_l1_probe', 2),
      skillOffer('s-bench-2', secondId, 'sk_l1_charge', 3),
    ],
  };
  const equipRes = buySkill(state, 's-bench-1', 0);
  assert.equal(equipRes.ok, true);
  state = equipRes.state;
  state = setShopFocusHero(state, secondId).state;
  assert.equal(state.shopFocusHeroId, secondId);
  assert.equal(heroSellRefund(state, secondId), 8);

  const goldBeforeSell = state.gold;
  const sold = sellHero(state, secondId);
  assert.equal(sold.ok, true);
  state = sold.state;
  assert.equal(state.gold, goldBeforeSell + 8);
  assert.equal(state.roster[secondId], undefined);
  assert.equal(state.policies[secondId], undefined);
  assert.equal(state.team.includes(secondId), false);
  assert.equal(state.heroShop.includes(secondId), true);
  assert.equal(state.shopFocusHeroId, null);
  assert.ok(state.shop.every((o) => !(o.kind === 'skill' && o.heroId === secondId)));
  assert.equal(state.purchasedHeroes, 1, 'purchasedHeroes must not decrement on sell');

  // Cannot sell last active hero even when bench hero exists
  const thirdId = state.heroShop.find((id) => id !== secondId);
  state = buyHeroDirect(state, thirdId, 24).state;
  assert.equal(sellHero(state, starterId).reason, '至少保留 1 名出战英雄');
  // Starter is free (purchasePrice 0), selling after fielding third refunds 0
  state = setHeroActive(state, thirdId, true).state;
  assert.equal(heroSellRefund(state, starterId), 0);
  const soldStarter = sellHero(state, starterId);
  assert.equal(soldStarter.ok, true);
  assert.equal(soldStarter.state.team.length, 1);
  assert.equal(soldStarter.state.team[0], thirdId);
});

test('active team (x1.5) and shopFocusHeroId (x1.8) bias shop skill draws deterministically and persist cleanly', () => {
  let state = { ...preparation(903, 'h04A'), heroShop: [] };
  const activeId = state.team[0];
  const benchId = MVP_HEROES.h05A ? 'h05A' : Object.keys(MVP_HEROES).find((id) => id !== activeId);
  state.roster[benchId] = createHeroState(benchId, 1, 14);
  state.policies[benchId] = [null, null, null, null];

  const countFor = (focusId, samples = 200) => {
    let activeHits = 0;
    let benchHits = 0;
    const base = { ...state, shopFocusHeroId: focusId };
    for (let seed = 1; seed <= samples; seed++) {
      const rolled = rollShop({ ...base, runSeed: seed }, PLAYABLE_CATALOG, false);
      for (const offer of rolled.shop) {
        if (offer.kind !== 'skill') continue;
        if (offer.heroId === activeId) activeHits++;
        else if (offer.heroId === benchId) benchHits++;
      }
    }
    return { activeHits, benchHits };
  };

  const balanced = countFor(null);
  const focusedBench = countFor(benchId);
  assert.ok(balanced.activeHits > balanced.benchHits, `active hero should outdraw bench (${balanced.activeHits} vs ${balanced.benchHits})`);
  assert.ok(focusedBench.benchHits > balanced.benchHits, `focusing bench hero must raise its draw rate (${focusedBench.benchHits} > ${balanced.benchHits})`);

  const withFocus = setShopFocusHero(state, benchId).state;
  assert.equal(isValidRunState(withFocus), true);
  const badFocus = { ...withFocus, shopFocusHeroId: 'h99Z' };
  assert.equal(isValidRunState(badFocus), false);
});
