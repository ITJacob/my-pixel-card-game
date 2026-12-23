import { MIN_ROUND, PRICES, PITY_K, QUOTAS, REFRESH_COST, SHOP_SLOTS, UNRATED_PRICE, WEIGHTS } from './config.js';
import { PLAYABLE_CATALOG } from './catalog.js';
import { derive, SALT } from './seed.js';
import type { CommandResult, RunState, ShopOffer, CatalogEntry } from './types.js';
import type { Rarity } from '../sim/types.js';

export function isUnlocked(state: RunState, entry: CatalogEntry): boolean {
  const prerequisite = entry.skill.prerequisite ?? null;
  if (!prerequisite) return true;
  return state.team.some((heroId) => state.roster[heroId]?.slots.includes(prerequisite));
}

export function visibleCatalog(state: RunState, catalog: CatalogEntry[] = PLAYABLE_CATALOG): CatalogEntry[] {
  return catalog.filter((entry) => {
    if (!isUnlocked(state, entry)) return false;
    if (entry.rarity && state.round < MIN_ROUND[entry.rarity]) return false;
    if (entry.rarity && state.quotaUsed[entry.rarity] >= QUOTAS[entry.rarity]) return false;
    return true;
  });
}

function makeOffer(entry: CatalogEntry, round: number, slot: number, refresh: number): ShopOffer {
  return {
    id: `${round}:${refresh}:${slot}:${entry.skill.id}`,
    skillId: entry.skill.id,
    rarity: entry.rarity,
    price: entry.rarity ? PRICES[entry.rarity] : UNRATED_PRICE,
  };
}

function shopSaltBase(state: RunState): number {
  return state.refreshIndex === 0 ? SALT.shop : SALT.refresh;
}

function drawRated(pool: CatalogEntry[], state: RunState, slot: number, forceHigh: boolean): CatalogEntry {
  const salt = shopSaltBase(state) + state.refreshIndex * 16 + slot;
  const tiers = (['T1', 'T2', 'T3', 'T4', 'T5'] as Rarity[]).filter((tier) => pool.some((entry) => entry.rarity === tier));
  const allowed = forceHigh ? tiers.filter((tier) => tier === 'T4' || tier === 'T5') : tiers;
  const usable = allowed.length ? allowed : tiers;
  const total = usable.reduce((sum, tier) => sum + WEIGHTS[tier] * pool.filter((entry) => entry.rarity === tier).length, 0);
  let value = derive(state.runSeed, state.round, salt) % total;
  let selected = usable[usable.length - 1];
  for (const tier of usable) {
    const weight = WEIGHTS[tier] * pool.filter((entry) => entry.rarity === tier).length;
    if (value < weight) {
      selected = tier;
      break;
    }
    value -= weight;
  }
  const cards = pool.filter((entry) => entry.rarity === selected);
  return cards[derive(state.runSeed, state.round, salt + SALT.shopCard) % cards.length];
}

export function rollShop(source: RunState, catalog: CatalogEntry[] = PLAYABLE_CATALOG, countPity = true): RunState {
  const state = structuredClone(source);
  let pool = visibleCatalog(state, catalog);
  const ratedPool = pool.filter((entry) => entry.rarity !== null);
  const canPity = state.round >= MIN_ROUND.T4;
  const highPool = pool.filter((entry) => entry.rarity === 'T4' || entry.rarity === 'T5');
  const forceHigh = canPity && highPool.length > 0 && state.pityDry >= PITY_K;
  const offers: ShopOffer[] = [];
  for (let slot = 0; slot < SHOP_SLOTS && pool.length; slot++) {
    let entry: CatalogEntry;
    if (ratedPool.length === 0) {
      const salt = shopSaltBase(state) + state.refreshIndex * 16 + slot;
      entry = pool[derive(state.runSeed, state.round, salt) % pool.length];
    } else {
      entry = drawRated(pool, state, slot, forceHigh && slot === 0);
    }
    offers.push(makeOffer(entry, state.round, slot, state.refreshIndex));
    pool = pool.filter((item) => item.skill.id !== entry.skill.id);
  }
  state.shop = offers;
  const hasHighOffer = offers.some((offer) => offer.rarity === 'T4' || offer.rarity === 'T5');
  if (forceHigh && hasHighOffer) {
    state.stats.pityTriggers++;
    state.pityDry = 0;
  } else if (canPity && hasHighOffer) {
    state.pityDry = 0;
  } else if (countPity && canPity && highPool.length > 0) {
    state.pityDry++;
  }
  return state;
}

export function refreshShop(source: RunState, catalog: CatalogEntry[] = PLAYABLE_CATALOG): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (source.gold < REFRESH_COST) return { ok: false, state: source, reason: '金币不足' };
  const state = structuredClone(source);
  state.gold -= REFRESH_COST;
  state.refreshIndex++;
  state.stats.refreshes++;
  return { ok: true, state: rollShop(state, catalog, false) };
}
