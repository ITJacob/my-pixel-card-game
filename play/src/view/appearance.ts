import { FACTION_COLORS, HERO_COLORS } from './palette.js';

export type UnitShapeKind = 'circle' | 'diamond' | 'hex' | 'pentagon' | 'square' | 'downTriangle' | 'shield' | 'star' | 'chevron' | 'cross' | 'octa' | 'kite' | 'hourglass' | 'crescent' | 'gear' | 'bastion' | 'scales' | 'stage' | 'lantern' | 'ledger' | 'pillar' | 'seal' | 'bell';

const HERO_SHAPES: Record<string, UnitShapeKind> = {
  h04A: 'diamond',
  h05B: 'hex',
  h14A: 'pentagon',
  h15A: 'square',
  h21A: 'downTriangle',
  h22B: 'shield',
  h13A: 'star',
  h08A: 'chevron',
  h18A: 'cross',
  h07A: 'octa',
  h11A: 'kite',
  h03A: 'hourglass',
  h10A: 'crescent',
  h16A: 'gear',
  h12A: 'bastion',
  h06A: 'scales',
  h19A: 'stage',
  h01A: 'lantern',
  h09A: 'ledger',
  h17A: 'pillar',
  h02A: 'seal',
  h20A: 'bell',
  sm_automaton: 'diamond',
  h_breach: 'hex',
  em_scout: 'circle',
  em_archer: 'circle',
  em_shield: 'square',
  em_bomber: 'circle',
  em_trapper: 'circle',
  em_shaman: 'circle',
  em_pusher: 'square',
  em_leech: 'circle',
  ee_ram: 'diamond',
  ee_hunter: 'hex',
  ee_thorn: 'shield',
  ee_alchemist: 'downTriangle',
  ee_nightblade: 'diamond',
  ee_apothecary: 'pentagon',
  eb_mid_warden: 'hex',
  eb_mid_juggernaut: 'shield',
  eb_mid_plague: 'downTriangle',
  eb_mid_nocturne: 'diamond',
  eb_final_colossus: 'shield',
  eb_final_eclipse: 'downTriangle',
  eb_final_swarmking: 'pentagon',
};

export function unitVisualProfile(heroId: string, team: number, idx: number): { color: number; shape: UnitShapeKind } {
  return {
    color: HERO_COLORS[heroId] ?? FACTION_COLORS[(team * 3 + idx) % FACTION_COLORS.length],
    shape: HERO_SHAPES[heroId] ?? 'circle',
  };
}
