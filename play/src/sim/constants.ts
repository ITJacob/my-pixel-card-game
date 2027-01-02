export const COLS = 9;
export const ROWS = 12;
export const GAUGE = 75;
export const TALENT_SLOT = -2;
export const MAX_TICKS = 900;
export const TICK_MS = 200;
export const ENERGY_START = 3;
export const ENERGY_MAX = 10;
export const ENERGY_REGEN_INTERVAL = 2;
export const BASIC_ATTACK_ENERGY = 1;
export const SUBPHASE_TICKS = 50;
export const SUBPHASE_SEQUENCE = ['dawn', 'morning', 'noon', 'dusk', 'evening', 'midnight'] as const;
export const SUBPHASE_LABELS = {
  dawn: '黎明',
  morning: '晨午',
  noon: '正午',
  dusk: '傍晚',
  evening: '夜晚',
  midnight: '深夜',
} as const;
export const PHASE_SEGMENT_TICKS = 150;
export const PHASE_SEQUENCE = ['day', 'night', 'day', 'night', 'day', 'night'] as const;
export const HELL_START_TICK = 601;
export const HELL_DAMAGE_MULT = 1.25;
export const PHASE_VALUES = { day: 0, night: 1 } as const;
export const isHellTick = (tick: number): boolean => tick >= HELL_START_TICK;
export const isHellPhase = (phase: string): boolean => phase === 'hell' || phase === 'hell_day' || phase === 'hell_night';
export const phaseForTick = (tick: number): 'day' | 'night' => {
  const index = Math.min(PHASE_SEQUENCE.length - 1, Math.max(0, Math.floor((tick - 1) / PHASE_SEGMENT_TICKS)));
  return PHASE_SEQUENCE[index];
};
export const subPhaseForTick = (tick: number): (typeof SUBPHASE_SEQUENCE)[number] => {
  const index = Math.floor(Math.max(0, tick - 1) / SUBPHASE_TICKS) % SUBPHASE_SEQUENCE.length;
  return SUBPHASE_SEQUENCE[index];
};
export const EVENT_WINDOW = 3;
export const DISTANCE_BAND = [2, 4] as const;
export const SURROUND_MIN = 2;
export const DISPLACE_WINDOW = 3;
export const METER_TIERS = { common: 30, normal: 40, rare: 55 } as const;
export const HP_TIERS = { common: 65, normal: 50, rare: 35 } as const;
export const METER_BAND = METER_TIERS.normal;
export const HP_BAND = HP_TIERS.normal;
export const BASE_PATTERN = [0, 1, 1, 0, 0, 1, 1, 0] as const;
export const MAX_ENEMY_UNITS = 6;
export const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 13);
