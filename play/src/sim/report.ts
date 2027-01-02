import type { Battle, BattleEvent, Cell, SubPhase, Team } from './types.js';

export interface BattleReport {
  winner: number;
  reason: string;
  tick: number;
  totalDamage: [number, number];
  totalActions: number;
  phase: string;
  subPhase: SubPhase;
  hell: boolean;
  topDamage: Array<{ unitId: string; team: Team; damage: number; representative: BattleEvent | null }>;
  conditions: Array<{
    tick: number;
    unitId: string;
    targetId?: string;
    skillId?: string;
    reason?: string;
    damage: number;
    band?: number;
    slot?: number;
    cells: Cell[];
  }>;
  keyEvents: BattleEvent[];
}

export function buildReport(battle: Battle): BattleReport {
  const damage = new Map<string, { unitId: string; team: Team; damage: number }>();
  for (const event of battle.log) {
    if (event.type !== 'DamageApplied' || !event.unitId || event.team === undefined) continue;
    const row = damage.get(event.unitId) ?? { unitId: event.unitId, team: event.team, damage: 0 };
    row.damage += event.value ?? 0;
    damage.set(event.unitId, row);
  }
  const actions = battle.log.filter((event) => event.type === 'ActionResolved');
  const topDamage = [...damage.values()].sort((a, b) => b.damage - a.damage || a.unitId.localeCompare(b.unitId))
    .slice(0, 3).map((row) => {
      const ownActions = actions.filter((event) => event.unitId === row.unitId);
      const representative = [...ownActions].sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || a.tick - b.tick)[0] ?? null;
      return { ...row, representative };
    });
  return {
    winner: battle.ended?.winner ?? 2,
    reason: battle.ended?.reason ?? 'none',
    tick: battle.tick,
    totalDamage: [battle.metrics[0].damage, battle.metrics[1].damage],
    totalActions: actions.length,
    phase: battle.phase,
    subPhase: battle.subPhase,
    hell: battle.hell,
    topDamage,
    conditions: actions.slice(-30).map((event) => ({
      tick: event.tick, unitId: event.unitId ?? '', targetId: event.targetId, skillId: event.skillId,
      reason: event.reason, damage: event.value ?? 0,
      band: typeof event.data?.band === 'number' ? event.data.band : undefined,
      slot: typeof event.data?.slot === 'number' ? event.data.slot : undefined,
      cells: (event.cells ?? []).map((cell) => ({ ...cell })),
    })),
    keyEvents: [
      ...battle.log.filter((event) => event.type === 'ResonanceActivated'),
      ...battle.log.filter((event) => [
        'WardBroken', 'UnitDisplaced', 'StatusTriggered', 'CastVoided',
        'TotemPulse', 'ClockAdvanced', 'HellEntered', 'FatalLinkTriggered',
        'CharmAttack', 'DamageRedirected', 'DamageShared', 'ShieldBroken',
        'DebtSettled', 'DeathLegacy', 'DeathBillDetonated', 'BuffStolen',
        'DebuffTransferred', 'AtkStolen',
      ].includes(event.type)
        || (event.type === 'PhaseChanged' && event.data?.phase === 'night')
        || (event.type === 'StatusMounted' && event.data?.category === 'exile')).slice(-36),
    ],
  };
}
