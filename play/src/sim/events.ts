import type { Battle, BattleEvent } from './types.js';

export function emit(battle: Battle, event: Omit<BattleEvent, 'tick'> & { tick?: number }): void {
  battle.log.push({ ...event, tick: event.tick ?? battle.tick });
}

export function canonicalLog(battle: Battle): string {
  return JSON.stringify(battle.log);
}
