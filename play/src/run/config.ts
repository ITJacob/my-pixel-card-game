import type { Rarity } from '../sim/types.js';

export const ROUNDS = 50;
export const BOSS_INTERVAL = 10;
export const isBossRound = (round: number): boolean => round > 0 && round % BOSS_INTERVAL === 0;
export const LIFE_START = 10;
export const START_GOLD = 12;
export const MAX_TEAM = 4;
export const MAX_ENEMY_UNITS = 6;
export const SHOP_SLOTS = 5;
export const GOLD_WIN = 3;
export const GOLD_LOSS = 2;
export const STREAK_BONUS = 1;
export const INTEREST_RATE = 0.1;
export const INTEREST_CAP = 5;
export const HERO_PRICES = [14, 24, 36, 48] as const;
export const HERO_OFFER_CHANCE_PERCENT = 40;
export const HERO_OFFER_EARLY_CHANCE_PERCENT = 65;
export const SHOP_SCOPE_MULTIPLIERS = { exclusive: 2.5, faction: 1.4, generic: 1.0 } as const;
export const SHOP_ACTIVE_TEAM_MULTIPLIER = 1.5;
export const SHOP_FOCUS_MULTIPLIER = 1.8;

export function heroPrice(purchasedCount: number): number {
  const index = Math.min(Math.max(0, Math.floor(purchasedCount)), HERO_PRICES.length - 1);
  return HERO_PRICES[index];
}
export const STREAK_CAP = 3;
export const REFRESH_COST = 1;
export const PITY_K = 3;
export const PRICES: Record<Rarity, number> = { T1: 1, T2: 2, T3: 3, T4: 5, T5: 8 };
export const WEIGHTS: Record<Rarity, number> = { T1: 100, T2: 60, T3: 30, T4: 12, T5: 4 };
export const MIN_ROUND: Record<Rarity, number> = { T1: 1, T2: 1, T3: 1, T4: 10, T5: 25 };
export const QUOTAS: Record<Rarity, number> = { T1: 99, T2: 99, T3: 6, T4: 5, T5: 1 };
export const UNRATED_CHAIN_PRICES: Record<'L1' | 'L2' | 'L3' | 'L4', number> = { L1: 2, L2: 3, L3: 5, L4: 8 };
export const UNRATED_CHAIN_WEIGHTS: Record<'L1' | 'L2' | 'L3' | 'L4', number> = { L1: 100, L2: 60, L3: 30, L4: 12 };
export const BENCHMARK_SEEDS = Array.from({ length: 40 }, (_, index) => 20261222 + index * 7919);
