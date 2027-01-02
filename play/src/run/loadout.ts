import { MVP_HEROES } from '../sim/content/index.js';
import { ownHalf } from '../sim/geometry.js';
import { COLS, ROWS } from '../sim/constants.js';
import { isPolicyId } from '../sim/policy.js';
import { MAX_TEAM, QUOTAS } from './config.js';
import { catalogEntry, CODEX_CATALOG, PLAYABLE_CATALOG } from './catalog.js';
import { catalogPrice, visibleCatalogForHero } from './shop.js';
import type { CommandResult, HeroRunState, RunState, CatalogEntry } from './types.js';
import type { Line, SkillDef } from '../sim/types.js';

const POSITION_COLS = [4, 2, 6, 3];

export function createHeroState(heroId: string, index: number, purchasePrice = 0): HeroRunState {
  const hero = MVP_HEROES[heroId];
  const line = (hero.line ?? 0) as Line;
  return {
    heroId,
    col: POSITION_COLS[index % POSITION_COLS.length],
    row: line === 0 ? 6 : 9,
    line,
    slots: [null, null, null, null],
    talentPolicy: null,
    purchasePrice,
  };
}

export function heroSellRefund(source: RunState, heroId: string, catalog: CatalogEntry[] = PLAYABLE_CATALOG): number {
  const hero = source.roster[heroId];
  if (!hero) return 0;
  const heroRefund = Math.floor((hero.purchasePrice ?? 0) / 2);
  const skillsRefund = hero.slots.reduce((sum, skillId) => sum + skillRefundPrice(skillId, catalog), 0);
  return heroRefund + skillsRefund;
}

export function buyHero(source: RunState, offerId: string): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  const offer = source.shop.find((item) => item.kind === 'hero' && item.id === offerId);
  if (!offer || offer.kind !== 'hero') return { ok: false, state: source, reason: '商店条目已失效' };
  const heroId = offer.heroId;
  if (!source.heroShop.includes(heroId) || source.roster[heroId]) return { ok: false, state: source, reason: '英雄不可购买' };
  if (source.gold < offer.price) return { ok: false, state: source, reason: '金币不足' };
  const state = structuredClone(source);
  state.gold -= offer.price;
  state.purchasedHeroes++;
  state.stats.heroPurchases++;
  state.roster[heroId] = createHeroState(heroId, Object.keys(state.roster).length, offer.price);
  state.heroShop = state.heroShop.filter((id) => id !== heroId);
  state.shop = state.shop.filter((item) => item.id !== offerId);
  if (Object.keys(state.roster).length === Object.keys(MVP_HEROES).length && state.stats.allHeroesRound === null) {
    state.stats.allHeroesRound = state.round;
  }
  return { ok: true, state };
}

export function sellHero(source: RunState, heroId: string, catalog: CatalogEntry[] = PLAYABLE_CATALOG): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.roster[heroId]) return { ok: false, state: source, reason: '英雄不在名册' };
  if (Object.keys(source.roster).length <= 1) return { ok: false, state: source, reason: '至少保留 1 名英雄' };
  if (source.team.includes(heroId) && source.team.length <= 1) {
    return { ok: false, state: source, reason: '至少保留 1 名出战英雄' };
  }
  const state = structuredClone(source);
  state.gold += heroSellRefund(source, heroId, catalog);
  delete state.roster[heroId];
  delete state.policies[heroId];
  state.team = state.team.filter((id) => id !== heroId);
  state.shop = state.shop.filter((item) => !(item.kind === 'skill' && item.heroId === heroId));
  if (state.shopFocusHeroId === heroId) state.shopFocusHeroId = null;
  if (!state.heroShop.includes(heroId) && MVP_HEROES[heroId]) state.heroShop.push(heroId);
  return { ok: true, state };
}

function canArrangeFormation(state: RunState): boolean {
  return state.mode === 'preparation' || state.mode === 'choose_enemy';
}

export function setHeroActive(source: RunState, heroId: string, active: boolean): CommandResult {
  if (!canArrangeFormation(source)) return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.roster[heroId]) return { ok: false, state: source, reason: '英雄不在名册' };
  const state = structuredClone(source);
  const index = state.team.indexOf(heroId);
  if (active) {
    if (index >= 0) return { ok: true, state: source };
    if (state.team.length >= MAX_TEAM) return { ok: false, state: source, reason: '出战上限为 4 人' };
    const used = new Set(state.team.map((id) => `${state.roster[id].col},${state.roster[id].row}`));
    const hero = state.roster[heroId];
    while (used.has(`${hero.col},${hero.row}`)) hero.col = (hero.col + 1) % COLS;
    state.team.push(heroId);
  } else {
    if (index < 0) return { ok: true, state: source };
    if (state.team.length <= 1) return { ok: false, state: source, reason: '至少出战 1 人' };
    state.team.splice(index, 1);
  }
  return { ok: true, state };
}

export function setHeroPosition(source: RunState, heroId: string, col: number, row: number): CommandResult {
  if (!canArrangeFormation(source)) return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.team.includes(heroId)) return { ok: false, state: source, reason: '英雄未出战' };
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= COLS || !ownHalf(0, row) || row >= ROWS) {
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

export function swapHeroPositions(source: RunState, firstHeroId: string, secondHeroId: string): CommandResult {
  if (!canArrangeFormation(source)) return { ok: false, state: source, reason: '当前不在整备期' };
  if (firstHeroId === secondHeroId || !source.team.includes(firstHeroId) || !source.team.includes(secondHeroId)) {
    return { ok: false, state: source, reason: '只能选择两名已出战英雄换位' };
  }
  const state = structuredClone(source);
  const first = state.roster[firstHeroId];
  const second = state.roster[secondHeroId];
  const col = first.col;
  const row = first.row;
  first.col = second.col;
  first.row = second.row;
  second.col = col;
  second.row = row;
  return { ok: true, state };
}

export function skillRefundPrice(skillId: string | null, catalog: CatalogEntry[] = PLAYABLE_CATALOG): number {
  if (!skillId) return 0;
  const entry = catalogEntry(skillId, catalog) ?? catalogEntry(skillId, CODEX_CATALOG);
  if (!entry) return 0;
  return Math.floor(catalogPrice(entry) / 2);
}

export interface SkillPurchaseInspection {
  ok: boolean;
  reason: string;
}

export function inspectSkillPurchase(source: RunState, offerId: string, targetSlot: number,
  catalog: CatalogEntry[] = PLAYABLE_CATALOG): SkillPurchaseInspection {
  const fail = (reason: string): SkillPurchaseInspection => ({ ok: false, reason });
  if (source.mode !== 'preparation') return fail('当前不在整备期');
  const offer = source.shop.find((item) => item.kind === 'skill' && item.id === offerId);
  if (!offer || offer.kind !== 'skill') return fail('商店条目已失效');
  if (!Number.isInteger(targetSlot) || targetSlot < 0 || targetSlot > 3) return fail('装配槽无效（须为槽 1–4）');
  const entry = catalogEntry(offer.skillId, catalog);
  if (!entry) return fail('技能不在当前池');
  const hero = source.roster[offer.heroId];
  if (!hero) return fail('英雄不在名册');
  if (offer.rarity && source.quotaUsed[offer.rarity] >= QUOTAS[offer.rarity]) return fail('该档购买配额已用完');
  const refund = skillRefundPrice(hero.slots[targetSlot] ?? null, catalog);
  const netCost = Math.max(0, offer.price - refund);
  if (source.gold < netCost) return fail('金币不足');
  if (hero.slots.includes(entry.skill.id)) return fail('该英雄已装备此技能');
  if (!visibleCatalogForHero(source, offer.heroId, catalog).some((item) => item.skill.id === entry.skill.id)) {
    return fail('装备已变化，请刷新商店');
  }
  return { ok: true, reason: '' };
}

export interface ChainDepthProgress {
  level: number | null;
  targetLevel: 4;
  remainingLevels: number | null;
  upgradesToL4: number | null;
  nextSkillId: string | null;
  text: string;
}

function chainNumber(skill: SkillDef): number {
  const match = (skill.chainLevel ?? '').match(/L(\d)/) ?? skill.id.match(/_l(\d)_/);
  return match ? Number(match[1]) : skill.prerequisite ? 2 : 1;
}

export function chainDepthProgress(skill: SkillDef | null, catalog: CatalogEntry[] = PLAYABLE_CATALOG): ChainDepthProgress {
  if (!skill) {
    return { level: null, targetLevel: 4, remainingLevels: null, upgradesToL4: null, nextSkillId: null, text: '空槽 · 填入技能后计算距 L4 剩余级数' };
  }
  const level = Math.min(4, Math.max(0, chainNumber(skill)));
  const remainingLevels = Math.max(0, 4 - level);
  const nextEntry = catalog
    .filter((entry) => entry.skill.prerequisite === skill.id && chainNumber(entry.skill) > level)
    .sort((a, b) => chainNumber(a.skill) - chainNumber(b.skill))[0];
  let upgradesToL4: number | null = level === 4 ? 0 : null;
  if (upgradesToL4 === null) {
    const queue: Array<{ id: string; steps: number }> = [{ id: skill.id, steps: 0 }];
    const visited = new Set<string>([skill.id]);
    while (queue.length) {
      const current = queue.shift()!;
      const next = catalog.filter((entry) => entry.skill.prerequisite === current.id);
      for (const candidate of next) {
        if (visited.has(candidate.skill.id)) continue;
        visited.add(candidate.skill.id);
        const steps = current.steps + 1;
        if (chainNumber(candidate.skill) >= 4) {
          upgradesToL4 = steps;
          queue.length = 0;
          break;
        }
        queue.push({ id: candidate.skill.id, steps });
      }
    }
  }
  const head = remainingLevels === 0 ? '已达 L4（距 L4 剩余 0 级）' : `距 L4 剩余 ${remainingLevels} 级`;
  const tail = upgradesToL4 !== null ? ` · 当前链需 ${upgradesToL4} 次升级` : '';
  return {
    level, targetLevel: 4, remainingLevels, upgradesToL4,
    nextSkillId: nextEntry?.skill.id ?? null,
    text: remainingLevels > 0 && upgradesToL4 === null ? '无固定升级后继 · 可自由换购商店技能' : `${head}${tail}`,
  };
}

export function buySkill(source: RunState, offerId: string, targetSlot: number,
  catalog: CatalogEntry[] = PLAYABLE_CATALOG): CommandResult {
  const inspection = inspectSkillPurchase(source, offerId, targetSlot, catalog);
  if (!inspection.ok) return { ok: false, state: source, reason: inspection.reason };
  const offer = source.shop.find((item) => item.kind === 'skill' && item.id === offerId);
  if (!offer || offer.kind !== 'skill') return { ok: false, state: source, reason: '商店条目已失效' };
  const entry = catalogEntry(offer.skillId, catalog)!;
  const state = structuredClone(source);
  const refund = skillRefundPrice(state.roster[offer.heroId].slots[targetSlot] ?? null, catalog);
  state.gold = state.gold - offer.price + refund;
  state.roster[offer.heroId].slots[targetSlot] = entry.skill.id;
  state.shop = state.shop.filter((item) => item.id !== offerId);
  if (offer.rarity) state.quotaUsed[offer.rarity]++;
  state.stats.skillPurchases++;
  if (entry.chainLevel === 'L2' && state.stats.firstL2Round === null) state.stats.firstL2Round = state.round;
  if (entry.chainLevel === 'L4' && state.stats.firstL4Round === null) state.stats.firstL4Round = state.round;
  if (state.team.every((id) => state.roster[id].slots.every(Boolean)) && state.stats.filledSlotsRound === null) {
    state.stats.filledSlotsRound = state.round;
  }
  return { ok: true, state };
}

export interface SkillChainInfo {
  kind: 'exclusive' | 'generic-chain' | 'standalone' | 'none';
  ownerHeroId: string | null;
  nodes: SkillDef[];
  currentIndex: number;
  prerequisiteId: string | null;
  nextIds: string[];
}

export function skillChainInfo(skill: SkillDef, catalog: CatalogEntry[] = PLAYABLE_CATALOG): SkillChainInfo {
  const byId = new Map<string, SkillDef>();
  for (const hero of Object.values(MVP_HEROES)) {
    byId.set(hero.talent.id, hero.talent);
  }
  for (const entry of CODEX_CATALOG) {
    byId.set(entry.skill.id, entry.skill);
  }
  for (const entry of catalog) {
    byId.set(entry.skill.id, entry.skill);
  }
  const start = byId.get(skill.id);
  if (!start) {
    return { kind: 'none', ownerHeroId: null, nodes: [], currentIndex: -1, prerequisiteId: null, nextIds: [] };
  }

  let root = start;
  const seenRoot = new Set<string>([root.id]);
  while (root.prerequisite) {
    if (seenRoot.has(root.prerequisite)) break;
    const parent = byId.get(root.prerequisite);
    if (!parent) break;
    seenRoot.add(parent.id);
    root = parent;
  }

  const ownerHero = Object.values(MVP_HEROES).find((hero) => hero.talent.id === root.id);
  let nodes: SkillDef[] = [];
  let kind: SkillChainInfo['kind'] = 'standalone';
  let ownerHeroId: string | null = null;
  if (ownerHero) {
    ownerHeroId = ownerHero.id;
    nodes = [ownerHero.talent, ...(ownerHero.chain ?? [])];
    kind = 'exclusive';
  } else {
    const searchCatalog = catalog.some((entry) => entry.skill.id === root.id || entry.skill.id === skill.id)
      ? catalog
      : CODEX_CATALOG;
    const collected: Array<{ skill: SkillDef; order: number }> = [{ skill: root, order: -1 }];
    const visited = new Set<string>([root.id]);
    const queue: SkillDef[] = [root];
    while (queue.length) {
      const current = queue.shift()!;
      searchCatalog.forEach((entry, order) => {
        if (entry.skill.prerequisite === current.id && !visited.has(entry.skill.id)) {
          visited.add(entry.skill.id);
          collected.push({ skill: entry.skill, order });
          queue.push(entry.skill);
        }
      });
    }
    collected.sort((a, b) => chainNumber(a.skill) - chainNumber(b.skill) || a.order - b.order);
    nodes = collected.map((item) => item.skill);
    kind = nodes.length > 1 ? 'generic-chain' : 'standalone';
  }

  const currentIndex = nodes.findIndex((node) => node.id === skill.id);
  const prerequisiteId = skill.prerequisite ?? null;
  const nextIds = catalog.filter((entry) => entry.skill.prerequisite === skill.id).map((entry) => entry.skill.id);
  return { kind, ownerHeroId, nodes, currentIndex, prerequisiteId, nextIds };
}

export function swapHeroSlots(source: RunState, heroId: string, firstSlot: number, secondSlot: number): CommandResult {
  if (!canArrangeFormation(source)) return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.roster[heroId]) return { ok: false, state: source, reason: '英雄不在名册' };
  if (!Number.isInteger(firstSlot) || firstSlot < 0 || firstSlot > 3
    || !Number.isInteger(secondSlot) || secondSlot < 0 || secondSlot > 3) {
    return { ok: false, state: source, reason: '装配槽无效（须为槽 1–4）' };
  }
  if (firstSlot === secondSlot) return { ok: true, state: source };
  const hero = source.roster[heroId];
  if (!hero.slots[firstSlot] && !hero.slots[secondSlot]) {
    return { ok: false, state: source, reason: '两个槽位均为空' };
  }
  const state = structuredClone(source);
  const slots = state.roster[heroId].slots;
  const tmpSlot = slots[firstSlot];
  slots[firstSlot] = slots[secondSlot];
  slots[secondSlot] = tmpSlot;
  if (state.policies[heroId]) {
    const policies = state.policies[heroId];
    const tmpPolicy = policies[firstSlot] ?? null;
    policies[firstSlot] = policies[secondSlot] ?? null;
    policies[secondSlot] = tmpPolicy;
  }
  return { ok: true, state };
}

export function setPolicy(source: RunState, heroId: string, slot: number, policy: string | null): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.roster[heroId] || !Number.isInteger(slot) || slot < 0 || slot > 3) return { ok: false, state: source, reason: '单位或槽位无效' };
  if (policy !== null && !isPolicyId(policy)) return { ok: false, state: source, reason: '策略不在封闭枚举内' };
  const state = structuredClone(source);
  state.policies[heroId] ??= [null, null, null, null];
  state.policies[heroId][slot] = policy;
  return { ok: true, state };
}

export function setTalentPolicy(source: RunState, heroId: string, policy: string | null): CommandResult {
  if (source.mode !== 'preparation') return { ok: false, state: source, reason: '当前不在整备期' };
  if (!source.roster[heroId]) return { ok: false, state: source, reason: '英雄不在名册' };
  if (policy !== null && !isPolicyId(policy)) return { ok: false, state: source, reason: '策略不在封闭枚举内' };
  const state = structuredClone(source);
  state.roster[heroId].talentPolicy = policy;
  return { ok: true, state };
}
