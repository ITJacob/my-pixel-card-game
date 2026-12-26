import { COLS } from '../constants.js';
import { lcg } from '../rng.js';
import type { BattleSetup, HeroDef, Line, SkillDef, Team, UnitSetup } from '../types.js';
import {
  BASELINE_BUILDS, BASELINE_COLUMN_BUILDS, BASELINE_ENEMY_ARCHETYPES,
  BASELINE_LOADOUT, P_MIX,
} from './legacy.js';
import { MIX_A_DATA, MIX_B_DATA } from './mvp.js';
import { BASE_HEROES, BASE_SHOP_SKILLS, BASE_TALENTS, MVP_HEROES } from './index.js';

export interface BaselinePick {
  row: Line;
  col: number;
  policy: string;
}

export interface BaselineOptions {
  symmetric?: boolean;
  flip?: boolean;
  enemyPicks?: readonly BaselinePick[];
  noSlots?: boolean;
  enemyNoSlots?: boolean;
  loadout?: Array<string | SkillDef>;
  enemyLoadout?: Array<string | SkillDef>;
  playerTalents?: Array<SkillDef | undefined>;
  enemyTalents?: Array<SkillDef | undefined>;
  killMode?: 'deferred' | 'immediate';
  immediateEffects?: boolean;
  noCdReset?: boolean;
  enemyWard?: { breachCategory: string } | null;
}

const rowFor = (team: Team, row: Line): number => team === 0 ? (row === 0 ? 6 : 10) : (row === 0 ? 5 : 1);
const colFor = (team: Team, col: number): number => team === 0 ? col : COLS - 1 - col;

function baselineUnits(team: Team, picks: readonly BaselinePick[], opts: BaselineOptions): UnitSetup[] {
  const slotsOn = team === 0 ? !opts.noSlots : !(opts.noSlots || opts.enemyNoSlots);
  const source = team === 1 && opts.enemyLoadout ? opts.enemyLoadout : (opts.loadout ?? BASELINE_LOADOUT);
  const loadout = source.map((entry) => typeof entry === 'string' ? BASE_SHOP_SKILLS[entry] : entry);
  return BASE_HEROES.map((hero, idx) => {
    const pick = picks[idx];
    const override = team === 0 ? opts.playerTalents?.[idx] : opts.enemyTalents?.[idx];
    const talent = override ?? BASE_TALENTS[hero.talent.id];
    return {
      hero: { ...hero, talent },
      col: colFor(team, pick.col),
      row: rowFor(team, pick.row),
      line: pick.row,
      talent,
      talentPolicy: pick.policy,
      skills: slotsOn ? loadout.slice(0, 4) : [],
      policies: loadout.map(() => null),
    };
  });
}

export function baselineSetup(seed: number, picks: readonly BaselinePick[], opts: BaselineOptions = {}): BattleSetup {
  let enemyPicks: BaselinePick[];
  if (opts.symmetric) enemyPicks = picks.map((pick) => ({ ...pick }));
  else if (opts.enemyPicks) enemyPicks = opts.enemyPicks.map((pick) => ({ ...pick }));
  else {
    const rand = lcg(seed);
    rand();
    enemyPicks = BASE_HEROES.map((_, idx) => {
      const sampledCol = 2 + Math.floor(rand() * 4);
      return {
        row: Math.floor(rand() * 2) as Line,
        col: sampledCol,
        policy: ['always', 'night_shadow', 'peril'][Math.floor(rand() * 3)],
      };
    });
    const occupied = new Set<string>();
    for (const pick of enemyPicks) {
      while (occupied.has(`${pick.col},${pick.row}`)) pick.col = (pick.col + 1) % COLS;
      occupied.add(`${pick.col},${pick.row}`);
    }
  }
  return {
    teams: [baselineUnits(0, picks, opts), baselineUnits(1, enemyPicks, opts)],
    flip: opts.flip,
    killMode: opts.killMode,
    immediateEffects: opts.immediateEffects,
    noCdReset: opts.noCdReset,
    enemyWard: opts.enemyWard,
  };
}

export const BUILDS = BASELINE_BUILDS as unknown as Record<string, BaselinePick[]>;
export const COLUMN_BUILDS = BASELINE_COLUMN_BUILDS as unknown as Record<string, BaselinePick[]>;
export const ENEMY_ARCHETYPES = BASELINE_ENEMY_ARCHETYPES as unknown as Record<string, BaselinePick[]>;
export { P_MIX };

const MVP_COLS = [2, 3, 5, 6];

export function mvpUnits(heroes: HeroDef[], team: Team, useChain = true): UnitSetup[] {
  return heroes.map((hero, idx) => ({
    hero,
    col: colFor(team, MVP_COLS[idx]),
    row: hero.line === 0 ? (team === 0 ? 6 : 5) : (team === 0 ? 9 : 2),
    line: hero.line ?? 0,
    talent: hero.talent,
    skills: useChain ? (hero.chain ?? []).slice(0, 4) : [],
    policies: [null, null, null, null],
  }));
}

export function mvpSetup(team0: HeroDef[], team1: HeroDef[], useChain = true, enemyWard = false): BattleSetup {
  return {
    teams: [mvpUnits(team0, 0, useChain), mvpUnits(team1, 1, useChain)],
    enemyWard: enemyWard ? { breachCategory: 'breach' } : null,
  };
}

export const F2 = [MVP_HEROES.h04A, MVP_HEROES.h05B, MVP_HEROES.h04A, MVP_HEROES.h05B];
export const F7 = [MVP_HEROES.h14A, MVP_HEROES.h15A, MVP_HEROES.h14A, MVP_HEROES.h15A];
export const F9 = [MVP_HEROES.h21A, MVP_HEROES.h22B, MVP_HEROES.h21A, MVP_HEROES.h22B];
export const MIX_A = MIX_A_DATA.map((id) => MVP_HEROES[id]);
export const MIX_B = MIX_B_DATA.map((id) => MVP_HEROES[id]);
export const SQUADS = { F2, F7, F9, MIX_A, MIX_B };
