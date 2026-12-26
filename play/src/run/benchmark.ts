import { runBattle } from '../sim/battle.js';
import { advanceAfterSettlement, chooseEnemy, chooseOpeningHero, createRun, prepareBattle, settleBattle } from './campaign.js';
import { buyHero, buySkill, setHeroActive } from './loadout.js';
import { PLAYABLE_CATALOG } from './catalog.js';
import type { RunState } from './types.js';

const LEVEL_RANK: Record<string, number> = { L1: 1, L2: 2, L3: 3, L4: 4 };

function skillRank(skillId: string | null): number {
  if (!skillId) return 0;
  const entry = PLAYABLE_CATALOG.find((item) => item.skill.id === skillId);
  return entry ? (LEVEL_RANK[entry.chainLevel] ?? 1) : 2;
}

export function autoPrepare(source: RunState): RunState {
  let state = source;
  for (const offer of [...state.shop]) {
    if (offer.kind !== 'hero') continue;
    const bought = buyHero(state, offer.id);
    if (bought.ok) {
      state = bought.state;
      if (state.team.length < 4) state = setHeroActive(state, offer.heroId, true).state;
    }
  }
  for (const offer of [...state.shop]) {
    if (offer.kind !== 'skill') continue;
    const heroState = state.roster[offer.heroId];
    if (!heroState) continue;
    const incomingRank = skillRank(offer.skillId);
    const candidates = [0, 1, 2, 3]
      .filter((slot) => skillRank(heroState.slots[slot]) < incomingRank)
      .sort((a, b) => skillRank(heroState.slots[a]) - skillRank(heroState.slots[b]) || a - b);
    for (const slot of candidates) {
      const result = buySkill(state, offer.id, slot);
      if (result.ok) {
        state = result.state;
        break;
      }
    }
  }
  return state;
}

export function simulateAutoRun(runSeed: number): RunState {
  let state = chooseOpeningHero(createRun(runSeed), createRun(runSeed).opening[0]).state;
  let guard = 0;
  while (!state.ended && guard++ < 200) {
    if (state.mode === 'choose_enemy') {
      state = chooseEnemy(state, state.enemyChoices[0].id).state;
    } else if (state.mode === 'battle') {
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
