import { MVP_HEROES, skillById } from '../sim/content/index.js';
import { runBattle } from '../sim/battle.js';
import type { BattleSummary, UnitSetup } from '../sim/types.js';
import { INTEREST_CAP, INTEREST_RATE, LIFE_START, START_GOLD, ROUNDS, GOLD_LOSS, GOLD_WIN, STREAK_BONUS, STREAK_CAP } from './config.js';
import { createHeroState } from './loadout.js';
import { generateEnemyChoices, enemyUnitSetups } from './enemy.js';
import { rollShop } from './shop.js';
import { derive, SALT } from './seed.js';
import type { CommandResult, RoundBattle, RunState, Settlement } from './types.js';

const HERO_IDS = Object.keys(MVP_HEROES);

export function createRun(runSeed: number): RunState {
  const pool = [...HERO_IDS];
  const opening: string[] = [];
  for (let index = 0; index < 3; index++) {
    opening.push(...pool.splice(derive(runSeed, 0, SALT.opening + index) % pool.length, 1));
  }
  return {
    runSeed, mode: 'opening', round: 1, life: LIFE_START, gold: START_GOLD,
    opening, roster: {}, team: [], policies: {}, heroShop: [...HERO_IDS], shop: [],
    enemyChoices: [], selectedEnemyId: null, enemy: null,
    quotaUsed: { T1: 0, T2: 0, T3: 0, T4: 0, T5: 0 },
    purchasedHeroes: 0, shopRefresh: 0, shopLocked: false, shopFocusHeroId: null, pityDry: 0, streakWin: 0, streakLoss: 0,
    history: [], lastSettlement: null,
    stats: {
      skillPurchases: 0, heroPurchases: 0, refreshes: 0, pityTriggers: 0,
      filledSlotsRound: null, firstL2Round: null, firstL4Round: null, allHeroesRound: null,
    },
    ended: null,
  };
}

export function chooseOpeningHero(source: RunState, heroId: string): CommandResult {
  if (source.mode !== 'opening' || !source.opening.includes(heroId)) {
    return { ok: false, state: source, reason: '开局候选无效' };
  }
  const state = structuredClone(source);
  state.roster[heroId] = createHeroState(heroId, 0);
  state.team = [heroId];
  state.policies[heroId] = [null, null, null, null];
  state.heroShop = state.heroShop.filter((id) => id !== heroId);
  state.enemyChoices = generateEnemyChoices(state.runSeed, 1);
  state.selectedEnemyId = null;
  state.enemy = null;
  state.mode = 'choose_enemy';
  return { ok: true, state };
}

export function chooseEnemy(source: RunState, encounterId: string): CommandResult {
  if (source.mode !== 'choose_enemy' && source.mode !== 'preparation') {
    return { ok: false, state: source, reason: '当前阶段不可选择对手' };
  }
  const chosen = source.enemyChoices.find((item) => item.id === encounterId);
  if (!chosen) return { ok: false, state: source, reason: '对手选项无效' };
  const state = structuredClone(source);
  state.enemy = structuredClone(chosen);
  state.selectedEnemyId = chosen.id;
  if (source.mode === 'choose_enemy') state.mode = 'battle';
  return { ok: true, state };
}

export function playerUnitSetups(state: RunState): UnitSetup[] {
  return state.team.map((heroId) => {
    const heroState = state.roster[heroId];
    const hero = MVP_HEROES[heroId];
    return {
      hero,
      col: heroState.col,
      row: heroState.row,
      line: heroState.line,
      talent: hero.talent,
      talentPolicy: heroState.talentPolicy ?? null,
      skills: [0, 1, 2, 3].map((slot) => {
        const id = heroState.slots[slot];
        return id ? skillById(id) : null;
      }),
      policies: [0, 1, 2, 3].map((slot) => state.policies[heroId]?.[slot] ?? null),
    };
  });
}

export function prepareBattle(source: RunState): RoundBattle {
  if (!source.enemy || (source.mode !== 'preparation' && source.mode !== 'battle')) throw new Error('当前阶段不可开战');
  if (source.team.length < 1 || source.team.length > 4) throw new Error('出战人数必须为 1 至 4 人');
  const state = structuredClone(source);
  state.mode = 'battle';
  return {
    state,
    seed: derive(state.runSeed, state.round, SALT.battle),
    setup: { teams: [playerUnitSetups(state), enemyUnitSetups(state.enemy!)], resonances: true },
  };
}

export function settleBattle(source: RunState, result: BattleSummary): RunState {
  if (source.mode !== 'battle') throw new Error('当前没有可结算的对局');
  const state = structuredClone(source);
  const win = result.winner === 0;
  state.streakWin = win ? state.streakWin + 1 : 0;
  state.streakLoss = win ? 0 : state.streakLoss + 1;
  const baseGold = win ? GOLD_WIN : GOLD_LOSS;
  const streakGold = win
    ? Math.min(Math.max(0, state.streakWin - 1), STREAK_CAP) * STREAK_BONUS
    : Math.min(Math.max(0, state.streakLoss - 1), STREAK_CAP) * STREAK_BONUS;
  const interestGold = Math.min(INTEREST_CAP, Math.floor(state.gold * INTEREST_RATE + 1e-9));
  const bonusGold = win ? (state.enemy?.bonusGold ?? 0) : 0;
  state.gold += baseGold + streakGold + interestGold + bonusGold;
  const lifeLost = win ? 0 : 1;
  state.life -= lifeLost;
  const settlement: Settlement = {
    round: state.round, winner: result.winner, reason: result.reason,
    baseGold, streakGold, interestGold, bonusGold, lifeLost,
  };
  state.lastSettlement = settlement;
  state.history.push({
    round: state.round, enemyType: state.enemy?.type ?? '', team: [...state.team],
    winner: result.winner, tick: result.tick, goldAfter: state.gold, lifeAfter: state.life,
    signature: result.signature,
  });
  if (state.life <= 0) {
    state.mode = 'ended';
    state.ended = { outcome: 'defeat', reason: '生命归零' };
  } else if (state.round >= ROUNDS && win) {
    state.mode = 'ended';
    state.ended = { outcome: 'victory', reason: '通关第 50 轮 Boss' };
  } else {
    state.mode = 'settlement';
  }
  return state;
}

export function advanceAfterSettlement(source: RunState): RunState {
  if (source.mode !== 'settlement') throw new Error('当前没有可推进的结算');
  let state = structuredClone(source);
  const won = state.lastSettlement?.winner === 0;
  if (won) {
    if (state.round < ROUNDS) state.round++;
    state.shopRefresh = 0;
    state.enemyChoices = generateEnemyChoices(state.runSeed, state.round);
    state.enemy = structuredClone(state.enemyChoices[0]);
    state.selectedEnemyId = state.enemy.id;
  } else {
    state.shopRefresh += 1;
    if (!state.enemyChoices.length) {
      state.enemyChoices = generateEnemyChoices(state.runSeed, state.round);
    }
    if (!state.enemy) {
      const kept = state.enemyChoices.find((item) => item.id === state.selectedEnemyId) ?? state.enemyChoices[0];
      state.enemy = structuredClone(kept);
      state.selectedEnemyId = state.enemy.id;
    }
  }
  state.mode = 'preparation';
  if (state.shopLocked) {
    state.shopLocked = false;
  } else {
    state = rollShop(state);
  }
  return state;
}

export function simulateRound(source: RunState): RunState {
  const round = prepareBattle(source);
  return settleBattle(round.state, runBattle(round.seed, round.setup));
}

export function serializeRun(state: RunState): string {
  return JSON.stringify(state);
}
