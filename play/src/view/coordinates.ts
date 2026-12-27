import { COLS, ROWS } from '../sim/constants.js';
import type { Cell } from '../sim/types.js';

export const HEX_SIZE = 34;
export const ORIGIN = { x: 74, y: 44 };

export interface BoardBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function hexToPixel(cell: Cell): { x: number; y: number } {
  return {
    x: ORIGIN.x + HEX_SIZE * Math.sqrt(3) * (cell.col - (cell.row % 2) * 0.5),
    y: ORIGIN.y + HEX_SIZE * 1.5 * cell.row,
  };
}

export function cellAtPoint(point: { x: number; y: number }, maxDistance = HEX_SIZE + 1): Cell | null {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  let best: Cell | null = null;
  let bestDistanceSq = Number.POSITIVE_INFINITY;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const center = hexToPixel({ col, row });
      const distanceSq = (center.x - point.x) ** 2 + (center.y - point.y) ** 2;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        best = { col, row };
      }
    }
  }
  return bestDistanceSq <= maxDistance * maxDistance ? best : null;
}

export function hexPoints(x: number, y: number, size = HEX_SIZE - 2): number[] {
  const points: number[] = [];
  for (let index = 0; index < 6; index++) {
    const angle = Math.PI / 180 * (60 * index - 30);
    points.push(x + size * Math.cos(angle), y + size * Math.sin(angle));
  }
  return points;
}

export function boardBounds(): BoardBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const point = hexToPixel({ col, row });
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
  }
  const padX = 38;
  const padTop = 66;
  const padBottom = 54;
  return {
    x: minX - padX,
    y: minY - padTop,
    width: maxX - minX + padX * 2,
    height: maxY - minY + padTop + padBottom,
  };
}
