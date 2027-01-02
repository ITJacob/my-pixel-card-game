import { ENEMY_SKILLS, ENEMY_UNITS, MVP_HEROES, SKILL_BY_ID } from './sim/content/index.js';
import { COLS, ROWS } from './sim/constants.js';
import { ownHalf } from './sim/geometry.js';
import { isPolicyId } from './sim/policy.js';
import { MAX_ENEMY_UNITS, MAX_TEAM, ROUNDS, SHOP_SLOTS } from './run/config.js';
import type { RunMode, RunState } from './run/types.js';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SavedRunEnvelope {
  version: number;
  runId: string;
  savedAt: number;
  run: RunState;
}

export interface RunRecord {
  id: string;
  runSeed: number;
  outcome: 'victory' | 'defeat';
  reason: string;
  round: number;
  life: number;
  wins: number;
  losses: number;
  team: string[];
  rosterIds: string[];
  recordedAt: number;
}

export interface RecordSummary {
  total: number;
  victories: number;
  bestRound: number;
  clearRate: number;
}

export const SAVE_KEY = 'mpcg:save:v1';
export const RECORDS_KEY = 'mpcg:records:v1';
export const SAVE_VERSION = 3;
export const MAX_RECORDS = 100;

const RUN_MODES = new Set<RunMode>(['opening', 'choose_enemy', 'battle', 'settlement', 'preparation', 'ended']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isHeroId(value: unknown): value is string {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MVP_HEROES, value);
}

function isEnemyUnitId(value: unknown): value is string {
  return typeof value === 'string' && (Object.prototype.hasOwnProperty.call(ENEMY_UNITS, value)
    || Object.prototype.hasOwnProperty.call(MVP_HEROES, value));
}

function isKnownEnemySkillId(value: unknown): value is string {
  return typeof value === 'string' && (SKILL_BY_ID.has(value) || Object.prototype.hasOwnProperty.call(ENEMY_SKILLS, value));
}

function isKnownSkillId(value: unknown): value is string {
  return typeof value === 'string' && SKILL_BY_ID.has(value);
}

function isBoardPosition(col: unknown, row: unknown, team: 0 | 1): boolean {
  return typeof col === 'number' && Number.isInteger(col) && col >= 0 && col < COLS
    && typeof row === 'number' && Number.isInteger(row) && row >= 0 && row < ROWS && ownHalf(team, row);
}

function isHeroRunState(value: unknown, key: string): boolean {
  if (!isRecord(value) || value.heroId !== key || !isHeroId(key)) return false;
  if (!isBoardPosition(value.col, value.row, 0)) return false;
  if (value.line !== 0 && value.line !== 1) return false;
  if (!Array.isArray(value.slots) || value.slots.length !== 4) return false;
  if (value.talentPolicy !== undefined && value.talentPolicy !== null && !isPolicyId(value.talentPolicy)) return false;
  if (value.purchasePrice !== undefined && (!isFiniteNumber(value.purchasePrice) || value.purchasePrice < 0)) return false;
  return value.slots.every((slot) => slot === null || (isKnownSkillId(slot) && slot !== MVP_HEROES[key].talent.id));
}

function isEnemyIntel(value: unknown): boolean {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.type !== 'string'
    || typeof value.name !== 'string' || typeof value.boss !== 'boolean'
    || typeof value.summary !== 'string' || !isFiniteNumber(value.bonusGold)
    || (value.formation !== 'swarm' && value.formation !== 'elite' && value.formation !== 'mixed' && value.formation !== 'boss')
    || (value.risk !== 'normal' && value.risk !== 'high' && value.risk !== 'boss')) return false;
  if (!Array.isArray(value.units) || value.units.length < 1 || value.units.length > MAX_ENEMY_UNITS) return false;
  const cells = new Set<string>();
  for (const unit of value.units) {
    if (!isRecord(unit) || !isEnemyUnitId(unit.heroId) || !isBoardPosition(unit.col, unit.row, 1)) return false;
    if (unit.line !== 0 && unit.line !== 1) return false;
    if (unit.hp !== undefined && (!isFiniteNumber(unit.hp) || unit.hp <= 0)) return false;
    if (unit.atk !== undefined && (!isFiniteNumber(unit.atk) || unit.atk < 0)) return false;
    if (unit.dmgScalePct !== undefined && (!isFiniteNumber(unit.dmgScalePct) || unit.dmgScalePct <= 0)) return false;
    const key = `${unit.col},${unit.row}`;
    if (cells.has(key)) return false;
    cells.add(key);
    if (!Array.isArray(unit.skillIds) || !unit.skillIds.length || unit.skillIds.length > 5 || !unit.skillIds.every(isKnownEnemySkillId)) return false;
    if (unit.policies !== undefined && (!Array.isArray(unit.policies) || unit.policies.length !== unit.skillIds.length
      || !unit.policies.every((policy) => policy === null || isPolicyId(policy)))) return false;
  }
  return true;
}

function isHistoryEntry(value: unknown): boolean {
  return isRecord(value)
    && Number.isInteger(value.round) && (value.round as number) >= 1 && (value.round as number) <= ROUNDS
    && typeof value.enemyType === 'string'
    && Array.isArray(value.team) && value.team.length >= 1 && value.team.length <= MAX_TEAM && value.team.every(isHeroId)
    && (value.winner === 0 || value.winner === 1 || value.winner === 2)
    && Number.isInteger(value.tick) && (value.tick as number) >= 0
    && isFiniteNumber(value.goldAfter) && isFiniteNumber(value.lifeAfter)
    && typeof value.signature === 'string';
}

function isSettlement(value: unknown): boolean {
  return isRecord(value)
    && Number.isInteger(value.round) && (value.round as number) >= 1 && (value.round as number) <= ROUNDS
    && (value.winner === 0 || value.winner === 1 || value.winner === 2) && typeof value.reason === 'string'
    && isFiniteNumber(value.baseGold) && isFiniteNumber(value.streakGold)
    && isFiniteNumber(value.interestGold)
    && (value.bonusGold === undefined || isFiniteNumber(value.bonusGold))
    && isFiniteNumber(value.lifeLost);
}

export function isValidRunState(value: unknown): value is RunState {
  if (!isRecord(value)) return false;
  if (typeof value.mode !== 'string' || !RUN_MODES.has(value.mode as RunMode)) return false;
  if (!isFiniteNumber(value.runSeed) || !isFiniteNumber(value.round) || !Number.isInteger(value.round)
    || value.round < 1 || value.round > ROUNDS || !isFiniteNumber(value.life) || !isFiniteNumber(value.gold)) return false;
  if (!Array.isArray(value.opening) || !value.opening.every(isHeroId)) return false;
  if (!isRecord(value.roster)) return false;
  for (const [key, heroState] of Object.entries(value.roster)) {
    if (!isHeroRunState(heroState, key)) return false;
  }
  const minTeam = value.mode === 'opening' ? 0 : 1;
  if (!Array.isArray(value.team) || value.team.length < minTeam || value.team.length > MAX_TEAM
    || !value.team.every((id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(value.roster, id))) return false;
  if (new Set(value.team).size !== value.team.length) return false;
  const teamCells = new Set<string>();
  for (const id of value.team) {
    const heroState = value.roster[id] as { col: number; row: number };
    const cell = `${heroState.col},${heroState.row}`;
    if (teamCells.has(cell)) return false;
    teamCells.add(cell);
  }
  if (!isRecord(value.policies) || !Object.values(value.policies).every((list) => Array.isArray(list)
    && list.length <= 4 && list.every((policy) => policy === null || isPolicyId(policy)))) return false;
  if (!isRecord(value.quotaUsed) || !isRecord(value.stats)) return false;
  if (!Array.isArray(value.heroShop) || !value.heroShop.every(isHeroId)) return false;
  if (!Array.isArray(value.shop) || value.shop.length > SHOP_SLOTS || !value.shop.every((offer) => {
    if (!isRecord(offer) || typeof offer.id !== 'string' || typeof offer.heroId !== 'string' || !isFiniteNumber(offer.price)) return false;
    if (offer.kind === 'hero') return isHeroId(offer.heroId);
    if (offer.kind === 'skill') {
      return Object.prototype.hasOwnProperty.call(value.roster, offer.heroId) && isKnownSkillId(offer.skillId)
        && (offer.rarity === null || offer.rarity === 'T1' || offer.rarity === 'T2' || offer.rarity === 'T3' || offer.rarity === 'T4' || offer.rarity === 'T5');
    }
    return false;
  })) return false;
  if (!Number.isInteger(value.shopRefresh) || (value.shopRefresh as number) < 0) return false;
  if (value.shopLocked !== undefined && typeof value.shopLocked !== 'boolean') return false;
  if (value.shopFocusHeroId !== undefined && value.shopFocusHeroId !== null) {
    if (typeof value.shopFocusHeroId !== 'string' || !Object.prototype.hasOwnProperty.call(value.roster, value.shopFocusHeroId)) return false;
  }
  if (!Array.isArray(value.enemyChoices) || value.enemyChoices.length > 2 || !value.enemyChoices.every(isEnemyIntel)) return false;
  if (value.selectedEnemyId !== null && typeof value.selectedEnemyId !== 'string') return false;
  if (value.enemy !== null && !isEnemyIntel(value.enemy)) return false;
  if (!Array.isArray(value.history) || !value.history.every(isHistoryEntry)) return false;
  if (value.lastSettlement !== null && !isSettlement(value.lastSettlement)) return false;
  for (const key of ['purchasedHeroes', 'pityDry', 'streakWin', 'streakLoss'] as const) {
    if (!isFiniteNumber(value[key])) return false;
  }
  if (value.ended !== null) {
    if (!isRecord(value.ended) || (value.ended.outcome !== 'victory' && value.ended.outcome !== 'defeat') || typeof value.ended.reason !== 'string') return false;
  }
  return true;
}

export function browserStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createRunId(): string {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {}
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function clearSavedRun(storage: StorageLike | null): void {
  try {
    storage?.removeItem(SAVE_KEY);
  } catch {}
}

export function loadSavedRun(storage: StorageLike | null): SavedRunEnvelope | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && parsed.version === SAVE_VERSION && typeof parsed.runId === 'string' && parsed.runId.length > 0
      && isValidRunState(parsed.run) && !parsed.run.ended && parsed.run.mode !== 'ended') {
      return {
        version: SAVE_VERSION,
        runId: parsed.runId,
        savedAt: isFiniteNumber(parsed.savedAt) ? parsed.savedAt : 0,
        run: parsed.run,
      };
    }
  } catch {}
  clearSavedRun(storage);
  return null;
}

export function saveRun(storage: StorageLike | null, run: RunState, runId: string, savedAt = Date.now()): boolean {
  if (run.ended || run.mode === 'ended') {
    clearSavedRun(storage);
    return false;
  }
  if (!storage || !isValidRunState(run)) return false;
  try {
    const envelope: SavedRunEnvelope = { version: SAVE_VERSION, runId, savedAt, run };
    storage.setItem(SAVE_KEY, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

function isValidRecord(value: unknown): value is RunRecord {
  if (!isRecord(value)) return false;
  return typeof value.id === 'string' && value.id.length > 0
    && isFiniteNumber(value.runSeed) && (value.outcome === 'victory' || value.outcome === 'defeat')
    && typeof value.reason === 'string' && isFiniteNumber(value.round) && isFiniteNumber(value.life)
    && isFiniteNumber(value.wins) && isFiniteNumber(value.losses)
    && Array.isArray(value.team) && value.team.every((id) => typeof id === 'string')
    && Array.isArray(value.rosterIds) && value.rosterIds.every((id) => typeof id === 'string')
    && isFiniteNumber(value.recordedAt);
}

export function buildRunRecord(run: RunState, id: string, recordedAt = Date.now()): RunRecord | null {
  if (!run.ended) return null;
  const wins = run.history.filter((entry) => entry.winner === 0).length;
  return {
    id,
    runSeed: run.runSeed,
    outcome: run.ended.outcome,
    reason: run.ended.reason,
    round: run.round,
    life: run.life,
    wins,
    losses: Math.max(0, run.history.length - wins),
    team: [...run.team],
    rosterIds: Object.keys(run.roster),
    recordedAt,
  };
}

export function loadRecords(storage: StorageLike | null): RunRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECORDS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidRecord);
  } catch {
    return [];
  }
}

export function rankRecords(records: readonly RunRecord[]): RunRecord[] {
  return [...records].sort((a, b) => {
    const winDiff = (b.outcome === 'victory' ? 1 : 0) - (a.outcome === 'victory' ? 1 : 0);
    if (winDiff !== 0) return winDiff;
    if (b.round !== a.round) return b.round - a.round;
    if (b.life !== a.life) return b.life - a.life;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.recordedAt - b.recordedAt;
  });
}

export function saveRecord(storage: StorageLike | null, record: RunRecord, maxRecords = MAX_RECORDS): RunRecord[] {
  const existing = loadRecords(storage).filter((item) => item.id !== record.id);
  const kept = [record, ...existing]
    .sort((a, b) => b.recordedAt - a.recordedAt)
    .slice(0, Math.max(1, maxRecords));
  try {
    storage?.setItem(RECORDS_KEY, JSON.stringify(kept));
  } catch {}
  return rankRecords(kept);
}

export function clearRecords(storage: StorageLike | null): void {
  try {
    storage?.removeItem(RECORDS_KEY);
  } catch {}
}

export function summarizeRecords(records: readonly RunRecord[]): RecordSummary {
  const total = records.length;
  const victories = records.filter((record) => record.outcome === 'victory').length;
  const bestRound = records.reduce((best, record) => Math.max(best, record.round), 0);
  return { total, victories, bestRound, clearRate: total > 0 ? victories / total : 0 };
}
