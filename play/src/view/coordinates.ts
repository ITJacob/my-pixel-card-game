import type { Cell } from '../sim/types.js';

export const HEX_SIZE = 34;
export const ORIGIN = { x: 74, y: 44 };

export function hexToPixel(cell: Cell): { x: number; y: number } {
  return {
    x: ORIGIN.x + HEX_SIZE * Math.sqrt(3) * (cell.col + cell.row / 2),
    y: ORIGIN.y + HEX_SIZE * 1.5 * cell.row,
  };
}

export function hexPoints(x: number, y: number, size = HEX_SIZE - 2): number[] {
  const points: number[] = [];
  for (let index = 0; index < 6; index++) {
    const angle = Math.PI / 180 * (60 * index - 30);
    points.push(x + size * Math.cos(angle), y + size * Math.sin(angle));
  }
  return points;
}
