import { FACTION_COLORS, HERO_COLORS } from './palette.js';

export type UnitShapeKind = 'circle' | 'diamond' | 'hex' | 'pentagon' | 'square' | 'downTriangle' | 'shield';

const HERO_SHAPES: Record<string, UnitShapeKind> = {
  h04A: 'diamond',
  h05B: 'hex',
  h14A: 'pentagon',
  h15A: 'square',
  h21A: 'downTriangle',
  h22B: 'shield',
  h_breach: 'hex',
};

export function unitVisualProfile(heroId: string, team: number, idx: number): { color: number; shape: UnitShapeKind } {
  return {
    color: HERO_COLORS[heroId] ?? FACTION_COLORS[(team * 3 + idx) % FACTION_COLORS.length],
    shape: HERO_SHAPES[heroId] ?? 'circle',
  };
}
