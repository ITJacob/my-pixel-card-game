import { runBattle } from '../sim/battle.js';
import { advanceAfterSettlement, chooseOpeningHero, createRun, prepareBattle, settleBattle } from './campaign.js';
import { buyHero, buySkill, setHeroActive } from './loadout.js';
import type { RunState } from './types.js';

export function autoPrepare(source: RunState): RunState {
  let state = source;
  for (const heroId of [...state.heroShop]) {
    const bought = buyHero(state, heroId);
    if (bought.ok) {
      state = bought.state;
      if (state.team.length < 4) state = setHeroActive(state, heroId, true).state;
    }
  }
  for (const offer of [...state.shop]) {
    let purchased = false;
    for (const heroId of state.team) {
      for (let slot = 1; slot <= 3; slot++) {
        const result = buySkill(state, offer.id, heroId, slot);
        if (result.ok) {
          state = result.state;
          purchased = true;
          break;
        }
      }
      if (purchased) break;
    }
  }
  return state;
}

export function simulateAutoRun(runSeed: number): RunState {
  let state = chooseOpeningHero(createRun(runSeed), createRun(runSeed).opening[0]).state;
  let guard = 0;
  while (!state.ended && guard++ < 200) {
    if (state.mode === 'battle') {
      const battle = prepareBattle(state);
      state = settleBattle(battle.state, runBattle(battle.seed, battle.setup));
    } else if (state.mode === 'settlement') {
      state = advanceAfterSettlement(state);
    } else if (state.mode === 'preparation') {
      state = autoPrepare(state);
      const battle = prepareBattle(state);
      state = settleBattle(battle.state, runBattle(battle.seed, battle.setup));
    }
  }
  return state;
}

export function benchmarkRun(seeds: number[]) {
  const runs = seeds.map(simulateAutoRun);
  const average = (select: (state: RunState) => number) => runs.reduce((sum, state) => sum + select(state), 0) / runs.length;
  const completed = (select: (state: RunState) => number | null) => {
    const values = runs.map(select).filter((value): value is number => value !== null);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  };
  return {
    seeds: runs.length,
    victories: runs.filter((state) => state.ended?.outcome === 'victory').length,
    averageRound: average((state) => state.round),
    averageLife: average((state) => state.life),
    averageGold: average((state) => state.gold),
    averageSkillPurchases: average((state) => state.stats.skillPurchases),
    averageHeroPurchases: average((state) => state.stats.heroPurchases),
    filledSlotsRound: completed((state) => state.stats.filledSlotsRound),
    firstL2Round: completed((state) => state.stats.firstL2Round),
    firstL4Round: completed((state) => state.stats.firstL4Round),
    allHeroesRound: completed((state) => state.stats.allHeroesRound),
    traces: runs.map((state) => ({
      seed: state.runSeed, round: state.round, outcome: state.ended?.outcome,
      history: state.history.map((entry) => [entry.round, entry.winner, entry.goldAfter, entry.lifeAfter]),
      stats: state.stats,
    })),
  };
}
