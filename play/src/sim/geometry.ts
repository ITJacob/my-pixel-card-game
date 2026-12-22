import { COLS, ROWS } from './constants.js';
import type { Cell, CubeAxis, Team } from './types.js';

export const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const;

export const cellKey = (col: number, row: number): number => row * COLS + col;
export const keyOf = (cell: Cell): number => cellKey(cell.col, cell.row);
export const inBounds = (col: number, row: number): boolean => col >= 0 && col < COLS && row >= 0 && row < ROWS;
export const ownHalf = (team: Team, row: number): boolean => team === 0 ? row >= ROWS / 2 : row < ROWS / 2;
export const lrow = (team: Team, row: number): number => team === 0 ? row : ROWS - 1 - row;
export const lcol = (team: Team, col: number): number => team === 0 ? col : COLS - 1 - col;
export const mirrorCell = (cell: Cell): Cell => ({ col: COLS - 1 - cell.col, row: ROWS - 1 - cell.row });

function fromAxial(q: number, r: number): Cell {
  return { col: q + Math.floor((r + 1) / 2), row: r };
}

export function toCube(cell: Cell): { q: number; r: number; s: number } {
  const q = cell.col - Math.floor((cell.row + 1) / 2);
  const r = cell.row;
  return { q, r, s: -q - r };
}

export function hexDist(a: Cell, b: Cell): number {
  const ca = toCube(a);
  const cb = toCube(b);
  const dq = ca.q - cb.q;
  const dr = ca.r - cb.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(-dq - dr)) / 2;
}

export function neighbors(col: number, row: number): Cell[] {
  const origin = toCube({ col, row });
  const out: Cell[] = [];
  for (const [dq, dr] of DIRS) {
    const cell = fromAxial(origin.q + dq, origin.r + dr);
    if (inBounds(cell.col, cell.row)) out.push(cell);
  }
  return out;
}

export function ringCells(center: Cell, radius: number): Cell[] {
  const out = new Set<number>([keyOf(center)]);
  let frontier = [center];
  for (let i = 0; i < Math.max(0, radius); i++) {
    const next: Cell[] = [];
    for (const cell of frontier) {
      for (const n of neighbors(cell.col, cell.row)) {
        const key = keyOf(n);
        if (!out.has(key)) {
          out.add(key);
          next.push(n);
        }
      }
    }
    frontier = next;
  }
  return [...out].map((key) => ({ col: key % COLS, row: Math.floor(key / COLS) }));
}

export function lineCells(from: Cell, to: Cell, axis?: CubeAxis | null, length = 0): Cell[] {
  const a = toCube(from);
  const b = toCube(to);
  const deviation = { q: Math.abs(b.q - a.q), r: Math.abs(b.r - a.r), s: Math.abs(b.s - a.s) };
  const selected = axis ?? (['q', 'r', 's'] as CubeAxis[]).sort((x, y) => deviation[x] - deviation[y])[0];
  const out: Cell[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const cell = { col, row };
      if (toCube(cell)[selected] !== a[selected]) continue;
      if (length && hexDist(cell, to) > length) continue;
      out.push(cell);
    }
  }
  return out;
}
