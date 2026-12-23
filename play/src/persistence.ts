import { MVP_HEROES, SKILL_BY_ID } from './sim/content/index.js';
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
export const SAVE_VERSION = 1;
export const MAX_RECORDS = 100;

const RUN_MODES = new Set<RunMode>(['opening', 'battle', 'settlement', 'preparation', 'ended']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isHeroId(value: unknown): value is string {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MVP_HEROES, value);
}

function isKnownSkillId(value: unknown): value is string {
  return typeof value === 'string' && SKILL_BY_ID.has(value);
}

function isHeroRunState(value: unknown, key: string): boolean {
  if (!isRecord(value) || value.heroId !== key || !isHeroId(key)) return false;
  if (!Number.isInteger(value.col) || !Number.isInteger(value.row)) return false;
  if (value.line !== 0 && value.line !== 1) return false;
  if (!Array.isArray(value.slots) || value.slots.length !== 4) return false;
  return value.slots.every((slot, index) => (index === 0 ? isKnownSkillId(slot) : slot === null || isKnownSkillId(slot)));
}

function isEnemyIntel(value: unknown): boolean {
  if (!isRecord(value) || typeof value.type !== 'string' || typeof value.name !== 'string' || typeof value.boss !== 'boolean') return false;
  if (!Array.isArray(value.units)) return false;
  return value.units.every((unit) => isRecord(unit) && isHeroId(unit.heroId)
    && Number.isInteger(unit.col) && Number.isInteger(unit.row)
    && Array.isArray(unit.skillIds) && unit.skillIds.every(isKnownSkillId));
}

export function isValidRunState(value: unknown): value is RunState {
  if (!isRecord(value)) return false;
  if (typeof value.mode !== 'string' || !RUN_MODES.has(value.mode as RunMode)) return false;
  if (!isFiniteNumber(value.runSeed) || !isFiniteNumber(value.round) || !isFiniteNumber(value.life) || !isFiniteNumber(value.gold)) return false;
  if (!Array.isArray(value.opening) || !value.opening.every(isHeroId)) return false;
  if (!isRecord(value.roster)) return false;
  for (const [key, heroState] of Object.entries(value.roster)) {
    if (!isHeroRunState(heroState, key)) return false;
  }
  if (!Array.isArray(value.team) || !value.team.every((id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(value.roster, id))) return false;
  if (!isRecord(value.policies) || !isRecord(value.quotaUsed) || !isRecord(value.stats)) return false;
  if (!Array.isArray(value.heroShop) || !value.heroShop.every(isHeroId)) return false;
  if (!Array.isArray(value.shop) || !value.shop.every((offer) => isRecord(offer)
    && typeof offer.id === 'string' && isKnownSkillId(offer.skillId) && isFiniteNumber(offer.price))) return false;
  if (value.enemy !== null && !isEnemyIntel(value.enemy)) return false;
  if (!Array.isArray(value.history)) return false;
  if (value.lastSettlement !== null && !isRecord(value.lastSettlement)) return false;
  for (const key of ['purchasedHeroes', 'refreshIndex', 'pityDry', 'streakWin', 'streakLoss'] as const) {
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
      && isValidRunState(parsed.run)) {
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
