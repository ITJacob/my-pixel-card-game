import type { Battle, BattleEvent } from './types.js';

export function emit(battle: Battle, event: Omit<BattleEvent, 'tick'> & { tick?: number }): BattleEvent {
  const entry: BattleEvent = { ...event, tick: event.tick ?? battle.tick };
  battle.log.push(entry);
  return entry;
}

export function canonicalLog(battle: Battle): string {
  return JSON.stringify(battle.log);
}
