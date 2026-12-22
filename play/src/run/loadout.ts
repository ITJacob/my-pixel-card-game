import { MVP_HEROES } from '../sim/content/index.js';
import { ownHalf } from '../sim/geometry.js';
import { HERO_PRICES, MAX_TEAM, QUOTAS } from './config.js';
import { catalogEntry, PLAYABLE_CATALOG } from './catalog.js';
import type { CommandResult, HeroRunState, RunState, CatalogEntry } from './types.js';
import type { Line } from '../sim/types.js';

const POSITION_COLS = [4, 2, 6, 3];

export function createHeroState(heroId: string, index: number): HeroRunState {
  const hero = MVP_HEROES[heroId];
  const line = (hero.line ?? 0) as Line;
  return {
    heroId,
    col: POSITION_COLS[index % POSITION_COLS.length],
    row: line === 0 ? 6 : 9,
    line,
    slots: [hero.talent.id, null, null, null],
  };
}

export function buyHero(source: RunState, heroId: string): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.heroShop.includes(heroId) || source.roster[heroId]) return { ok: false, state: source, reason: '英雄不可购买' };
  const price = HERO_PRICES[source.purchasedHeroes];
  if (price === undefined) return { ok: false, state: source, reason: '英雄商店已买齐' };
  if (source.gold < price) return { ok: false, state: source, reason: `需要 ${price} 金币` };
  const state = structuredClone(source);
  state.gold -= price;
  state.purchasedHeroes++;
  state.stats.heroPurchases++;
  state.roster[heroId] = createHeroState(heroId, Object.keys(state.roster).length);
  state.heroShop = state.heroShop.filter((id) => id !== heroId);
  if (Object.keys(state.roster).length === Object.keys(MVP_HEROES).length && state.stats.allHeroesRound === null) {
    state.stats.allHeroesRound = state.round;
  }
  return { ok: true, state };
}

export function setHeroActive(source: RunState, heroId: string, active: boolean): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.roster[heroId]) return { ok: false, state: source, reason: '英雄不在名册' };
  const state = structuredClone(source);
  const index = state.team.indexOf(heroId);
  if (active) {
    if (index >= 0) return { ok: true, state: source };
    if (state.team.length >= MAX_TEAM) return { ok: false, state: source, reason: '出战上限为 4 人' };
    const used = new Set(state.team.map((id) => `${state.roster[id].col},${state.roster[id].row}`));
    const hero = state.roster[heroId];
    while (used.has(`${hero.col},${hero.row}`)) hero.col = (hero.col + 1) % 9;
    state.team.push(heroId);
  } else {
    if (index < 0) return { ok: true, state: source };
    if (state.team.length <= 1) return { ok: false, state: source, reason: '至少出战 1 人' };
    state.team.splice(index, 1);
  }
  return { ok: true, state };
}

export function setHeroPosition(source: RunState, heroId: string, col: number, row: number): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.team.includes(heroId)) return { ok: false, state: source, reason: '英雄未出战' };
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= 9 || !ownHalf(0, row) || row >= 12) {
    return { ok: false, state: source, reason: '格位超出己方半区' };
  }
  if (source.team.some((id) => id !== heroId && source.roster[id].col === col && source.roster[id].row === row)) {
    return { ok: false, state: source, reason: '格位已被占用' };
  }
  const state = structuredClone(source);
  state.roster[heroId].col = col;
  state.roster[heroId].row = row;
  return { ok: true, state };
}

export function buySkill(source: RunState, offerId: string, heroId: string, targetSlot: number,
  catalog: CatalogEntry[] = PLAYABLE_CATALOG): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.team.includes(heroId)) return { ok: false, state: source, reason: '英雄未出战' };
  if (!Number.isInteger(targetSlot) || targetSlot < 1 || targetSlot > 3) return { ok: false, state: source, reason: '槽 0 不可替换' };
  const offer = source.shop.find((item) => item.id === offerId);
  if (!offer) return { ok: false, state: source, reason: '商店条目已失效' };
  const entry = catalogEntry(offer.skillId, catalog);
  if (!entry) return { ok: false, state: source, reason: '技能不在当前池' };
  if (offer.rarity && source.quotaUsed[offer.rarity] >= QUOTAS[offer.rarity]) return { ok: false, state: source, reason: '该档购买配额已用完' };
  if (source.gold < offer.price) return { ok: false, state: source, reason: '金币不足' };
  const hero = source.roster[heroId];
  const prerequisite = entry.skill.prerequisite ?? null;
  if (prerequisite) {
    const prerequisiteSlot = hero.slots.indexOf(prerequisite);
    if (prerequisiteSlot < 0) return { ok: false, state: source, reason: '该英雄缺少前置' };
    if (prerequisiteSlot === 0 && hero.slots[targetSlot] !== null) return { ok: false, state: source, reason: '天赋后继需要空槽' };
    if (prerequisiteSlot > 0 && prerequisiteSlot !== targetSlot) return { ok: false, state: source, reason: '后继必须覆盖前置所在槽' };
  } else if (hero.slots[targetSlot] !== null) {
    return { ok: false, state: source, reason: '基础技能只能填入空槽' };
  }
  if (hero.slots.includes(entry.skill.id)) return { ok: false, state: source, reason: '该英雄已装配此技能' };
  const state = structuredClone(source);
  state.gold -= offer.price;
  state.roster[heroId].slots[targetSlot] = entry.skill.id;
  state.shop = state.shop.filter((item) => item.id !== offerId);
  if (offer.rarity) state.quotaUsed[offer.rarity]++;
  state.stats.skillPurchases++;
  if (entry.chainLevel === 'L2' && state.stats.firstL2Round === null) state.stats.firstL2Round = state.round;
  if (entry.chainLevel === 'L4' && state.stats.firstL4Round === null) state.stats.firstL4Round = state.round;
  if (state.team.every((id) => state.roster[id].slots.slice(1).every(Boolean)) && state.stats.filledSlotsRound === null) {
    state.stats.filledSlotsRound = state.round;
  }
  return { ok: true, state };
}

export function setPolicy(source: RunState, heroId: string, slot: number, policy: string | null): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.team.includes(heroId) || slot < 0 || slot > 3) return { ok: false, state: source, reason: '单位或槽位无效' };
  const state = structuredClone(source);
  state.policies[heroId] ??= [null, null, null, null];
  state.policies[heroId][slot] = policy;
  return { ok: true, state };
}
