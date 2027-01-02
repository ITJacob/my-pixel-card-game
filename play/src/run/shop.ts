import {
  HERO_OFFER_CHANCE_PERCENT, HERO_OFFER_EARLY_CHANCE_PERCENT, MAX_TEAM, MIN_ROUND, PRICES, PITY_K, QUOTAS,
  REFRESH_COST, SHOP_ACTIVE_TEAM_MULTIPLIER, SHOP_FOCUS_MULTIPLIER, SHOP_SCOPE_MULTIPLIERS, SHOP_SLOTS,
  UNRATED_CHAIN_PRICES, UNRATED_CHAIN_WEIGHTS, WEIGHTS, heroPrice,
} from './config.js';
import { PLAYABLE_CATALOG } from './catalog.js';
import { derive, SALT } from './seed.js';
import { MVP_HEROES } from '../sim/content/index.js';
import type { CommandResult, RunState, ShopOffer, CatalogEntry } from './types.js';
import type { Rarity } from '../sim/types.js';

type PoolLevel = 'L1' | 'L2' | 'L3' | 'L4';

export interface ShopSkillCandidate {
  heroId: string;
  entry: CatalogEntry;
}

export function chainLevelKey(entry: CatalogEntry): PoolLevel {
  const raw = entry.chainLevel ?? entry.skill.chainLevel;
  if (raw === 'L2' || raw === 'L3' || raw === 'L4') return raw;
  if (raw === 'L1') return 'L1';
  return entry.skill.prerequisite ? 'L2' : 'L1';
}

const LEVEL_RANK: Record<PoolLevel, number> = { L1: 1, L2: 2, L3: 3, L4: 4 };

export function catalogPrice(entry: CatalogEntry): number {
  return entry.rarity ? PRICES[entry.rarity] : UNRATED_CHAIN_PRICES[chainLevelKey(entry)];
}

function catalogMap(catalog: CatalogEntry[]): Map<string, CatalogEntry> {
  return new Map(catalog.map((entry) => [entry.skill.id, entry]));
}

function chainRootId(entry: CatalogEntry, byId: Map<string, CatalogEntry>): string {
  if (entry.chainRoot) return entry.chainRoot;
  let current = entry;
  const seen = new Set<string>([current.skill.id]);
  while (current.skill.prerequisite) {
    const nextId = current.skill.prerequisite;
    if (seen.has(nextId)) return nextId;
    seen.add(nextId);
    const next = byId.get(nextId);
    if (!next) return nextId;
    current = next;
  }
  return current.skill.id;
}

function isChainAdapted(heroId: string, chainRoot: string, byId: Map<string, CatalogEntry>): boolean {
  const hero = MVP_HEROES[heroId];
  if (!hero) return false;
  if (chainRoot === hero.talent.id) return true;
  const rootEntry = byId.get(chainRoot);
  if (!rootEntry || (rootEntry.skill.prerequisite ?? null) !== null) return false;
  if (rootEntry.skill.faction && rootEntry.skill.faction !== hero.faction) return false;
  return true;
}

export function chainEligibleIds(state: RunState, heroId: string, catalog: CatalogEntry[] = PLAYABLE_CATALOG): Set<string> {
  const result = new Set<string>();
  const hero = state.roster[heroId];
  if (!hero) return result;
  const equipped = new Set(hero.slots.filter((id): id is string => Boolean(id)));
  const byId = catalogMap(catalog);
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of catalog) {
    const root = chainRootId(entry, byId);
    const list = groups.get(root) ?? [];
    list.push(entry);
    groups.set(root, list);
  }

  const talentId = MVP_HEROES[heroId]?.talent.id;
  if (!talentId) return result;

  for (const [root, rawGroup] of groups) {
    if (!isChainAdapted(heroId, root, byId)) continue;
    const group = [...rawGroup].sort((a, b) => LEVEL_RANK[chainLevelKey(a)] - LEVEL_RANK[chainLevelKey(b)] || a.skill.id.localeCompare(b.skill.id));
    const held = group.filter((entry) => equipped.has(entry.skill.id));
    const candidates = new Map<string, CatalogEntry>();
    if (held.length === 0) {
      const minRank = LEVEL_RANK[chainLevelKey(group[0])];
      for (const entry of group) {
        if (LEVEL_RANK[chainLevelKey(entry)] === minRank) candidates.set(entry.skill.id, entry);
      }
    } else {
      for (const current of held) {
        const rank = LEVEL_RANK[chainLevelKey(current)];
        for (const entry of group) {
          if (LEVEL_RANK[chainLevelKey(entry)] < rank || (entry.skill.prerequisite ?? null) === current.skill.id) {
            candidates.set(entry.skill.id, entry);
          }
        }
      }
    }
    for (const skillId of candidates.keys()) {
      if (!equipped.has(skillId)) result.add(skillId);
    }
  }
  return result;
}

export function visibleCatalogForHero(state: RunState, heroId: string, catalog: CatalogEntry[] = PLAYABLE_CATALOG): CatalogEntry[] {
  const eligible = chainEligibleIds(state, heroId, catalog);
  return catalog.filter((entry) => {
    if (!eligible.has(entry.skill.id)) return false;
    if (entry.rarity && state.round < MIN_ROUND[entry.rarity]) return false;
    if (entry.rarity && state.quotaUsed[entry.rarity] >= QUOTAS[entry.rarity]) return false;
    return true;
  });
}

export function shopSkillCandidates(state: RunState, catalog: CatalogEntry[] = PLAYABLE_CATALOG): ShopSkillCandidate[] {
  const candidates: ShopSkillCandidate[] = [];
  for (const heroId of Object.keys(state.roster)) {
    for (const entry of visibleCatalogForHero(state, heroId, catalog)) {
      candidates.push({ heroId, entry });
    }
  }
  return candidates;
}

function makeSkillOffer(candidate: ShopSkillCandidate, round: number, refreshIndex: number, slot: number): ShopOffer {
  return {
    id: `${round}:${refreshIndex}:${slot}:s:${candidate.heroId}:${candidate.entry.skill.id}`,
    kind: 'skill',
    heroId: candidate.heroId,
    skillId: candidate.entry.skill.id,
    rarity: candidate.entry.rarity,
    price: catalogPrice(candidate.entry),
  };
}

function makeHeroOffer(heroId: string, round: number, refreshIndex: number, slot: number, price: number): ShopOffer {
  return { id: `${round}:${refreshIndex}:${slot}:h:${heroId}`, kind: 'hero', heroId, price };
}

function saltBase(refreshIndex: number): number {
  return (refreshIndex === 0 ? SALT.shop : SALT.refresh) + refreshIndex * 16;
}

function candidateScope(entry: CatalogEntry): 'exclusive' | 'faction' | 'generic' {
  if ((entry.skill.prerequisite ?? null) !== null) return 'exclusive';
  if (entry.skill.faction) return 'faction';
  return 'generic';
}

function unratedRoundMultiplier(level: PoolLevel, round: number): number {
  if (round >= 25) return { L1: 1.0, L2: 1.1, L3: 1.8, L4: 2.5 }[level];
  if (round >= 15) return { L1: 1.0, L2: 1.05, L3: 1.5, L4: 1.8 }[level];
  return 1.0;
}

function unratedCandidateWeight(candidate: ShopSkillCandidate, round: number, state?: RunState): number {
  const level = chainLevelKey(candidate.entry);
  const scope = candidateScope(candidate.entry);
  let weight = UNRATED_CHAIN_WEIGHTS[level] * SHOP_SCOPE_MULTIPLIERS[scope] * unratedRoundMultiplier(level, round);
  if (state) {
    if (state.team.includes(candidate.heroId)) weight *= SHOP_ACTIVE_TEAM_MULTIPLIER;
    if (state.shopFocusHeroId && state.shopFocusHeroId === candidate.heroId) weight *= SHOP_FOCUS_MULTIPLIER;
  }
  return Math.max(1, Math.round(weight));
}

function drawUnratedCandidate(pool: ShopSkillCandidate[], salt: number, runSeed: number, round: number, state?: RunState): ShopSkillCandidate {
  const weights = pool.map((candidate) => unratedCandidateWeight(candidate, round, state));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let value = derive(runSeed, round, salt) % total;
  for (let index = 0; index < pool.length; index++) {
    if (value < weights[index]) return pool[index];
    value -= weights[index];
  }
  return pool[pool.length - 1];
}

function drawRatedCandidate(pool: ShopSkillCandidate[], salt: number, runSeed: number, round: number, forceHigh: boolean): ShopSkillCandidate {
  const tiers = (['T1', 'T2', 'T3', 'T4', 'T5'] as Rarity[]).filter((tier) => pool.some((candidate) => candidate.entry.rarity === tier));
  const allowed = forceHigh ? tiers.filter((tier) => tier === 'T4' || tier === 'T5') : tiers;
  const usable = allowed.length ? allowed : tiers;
  const total = usable.reduce((sum, tier) => sum + WEIGHTS[tier] * pool.filter((candidate) => candidate.entry.rarity === tier).length, 0);
  let value = derive(runSeed, round, salt) % total;
  let selected = usable[usable.length - 1];
  for (const tier of usable) {
    const weight = WEIGHTS[tier] * pool.filter((candidate) => candidate.entry.rarity === tier).length;
    if (value < weight) {
      selected = tier;
      break;
    }
    value -= weight;
  }
  const cards = pool.filter((candidate) => candidate.entry.rarity === selected);
  return cards[derive(runSeed, round, salt + SALT.shopCard) % cards.length];
}

export function rollShop(source: RunState, catalog: CatalogEntry[] = PLAYABLE_CATALOG, countPity = true): RunState {
  const state = structuredClone(source);
  const refreshIndex = state.shopRefresh;
  const baseSalt = saltBase(refreshIndex);
  let pool = shopSkillCandidates(state, catalog);
  const isUnratedPool = !pool.some((item) => item.entry.rarity !== null);
  const highPool = isUnratedPool
    ? pool.filter((candidate) => candidateScope(candidate.entry) === 'exclusive')
    : pool.filter((candidate) => candidate.entry.rarity === 'T4' || candidate.entry.rarity === 'T5');
  const canPity = isUnratedPool ? true : state.round >= MIN_ROUND.T4;
  const forceHigh = canPity && highPool.length > 0 && state.pityDry >= PITY_K;

  const unownedHeroes = state.heroShop.filter((id) => !state.roster[id] && Boolean(MVP_HEROES[id]));
  const nextHeroPrice = heroPrice(state.purchasedHeroes);
  const heroOfferChance = Object.keys(state.roster).length < MAX_TEAM
    ? HERO_OFFER_EARLY_CHANCE_PERCENT
    : HERO_OFFER_CHANCE_PERCENT;
  let heroOfferHeroId: string | null = null;
  let heroOfferSlot: number | null = null;
  if (unownedHeroes.length > 0 && state.gold >= nextHeroPrice) {
    const chanceRoll = derive(state.runSeed, state.round, baseSalt + SALT.heroOffer) % 100;
    if (chanceRoll < heroOfferChance) {
      heroOfferHeroId = unownedHeroes[derive(state.runSeed, state.round, baseSalt + SALT.heroOfferPick) % unownedHeroes.length];
      heroOfferSlot = derive(state.runSeed, state.round, baseSalt + SALT.heroOfferSlot) % SHOP_SLOTS;
    }
  }

  const offers: ShopOffer[] = [];
  let skillDraws = 0;
  let hasHighOffer = false;
  for (let slot = 0; slot < SHOP_SLOTS; slot++) {
    if (slot === heroOfferSlot && heroOfferHeroId) {
      offers.push(makeHeroOffer(heroOfferHeroId, state.round, refreshIndex, slot, nextHeroPrice));
      continue;
    }
    if (!pool.length) continue;
    const salt = baseSalt + slot * 4;
    const isForcedSkill = forceHigh && skillDraws === 0;
    const drawUnratedNow = isUnratedPool || !pool.some((item) => item.entry.rarity !== null);
    const candidate = drawUnratedNow
      ? drawUnratedCandidate(isUnratedPool && isForcedSkill ? highPool : pool, salt, state.runSeed, state.round, state)
      : drawRatedCandidate(pool, salt, state.runSeed, state.round, isForcedSkill);
    skillDraws++;
    if (isUnratedPool ? candidateScope(candidate.entry) === 'exclusive' : (candidate.entry.rarity === 'T4' || candidate.entry.rarity === 'T5')) {
      hasHighOffer = true;
    }
    offers.push(makeSkillOffer(candidate, state.round, refreshIndex, slot));
    pool = pool.filter((item) => item !== candidate);
  }

  state.shop = offers;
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
  state.shopRefresh += 1;
  state.shopLocked = false;
  state.stats.refreshes++;
  return { ok: true, state: rollShop(state, catalog, false) };
}

export function toggleShopLock(source: RunState, locked?: boolean): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  const state = structuredClone(source);
  state.shopLocked = locked !== undefined ? locked : !Boolean(source.shopLocked);
  return { ok: true, state };
}

export function setShopFocusHero(source: RunState, heroId: string | null): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (heroId !== null && !source.roster[heroId]) return { ok: false, state: source, reason: '英雄不在名册' };
  const state = structuredClone(source);
  state.shopFocusHeroId = heroId;
  return { ok: true, state };
}
