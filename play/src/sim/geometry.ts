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

function symRound(value: number): number {
  return value < 0 ? -Math.floor(-value + 0.5) : Math.floor(value + 0.5);
}

function roundCubeDelta(dq: number, dr: number, preferred?: CubeAxis | null): { q: number; r: number; s: number } {
  const ds = -dq - dr;
  let rq = symRound(dq);
  let rr = symRound(dr);
  let rs = symRound(ds);
  const deltas = { q: Math.abs(rq - dq), r: Math.abs(rr - dr), s: Math.abs(rs - ds) };
  const order: CubeAxis[] = preferred
    ? [preferred, ...(['q', 'r', 's'] as CubeAxis[]).filter((axis) => axis !== preferred)]
    : ['q', 'r', 's'];
  const largest = Math.max(deltas.q, deltas.r, deltas.s);
  const adjust = order.find((axis) => deltas[axis] >= largest - 1e-9) ?? 'q';
  if (adjust === 'q') rq = -rr - rs;
  else if (adjust === 'r') rr = -rq - rs;
  else rs = -rq - rr;
  return { q: rq, r: rr, s: rs };
}

export function lineCells(from: Cell, to: Cell, axis?: CubeAxis | null, length = 3): Cell[] {
  const a = toCube(from);
  const b = toCube(to);
  const span = Math.max(1, hexDist(from, to));
  const limit = length > 0 ? length : 3;
  const out: Cell[] = [];
  const seen = new Set<number>([cellKey(from.col, from.row)]);
  for (let step = 1; step <= Math.max(limit, span); step++) {
    const t = step / span;
    const delta = roundCubeDelta((b.q - a.q) * t, (b.r - a.r) * t, axis);
    const cell = fromAxial(a.q + delta.q, a.r + delta.r);
    if (!inBounds(cell.col, cell.row)) continue;
    const key = cellKey(cell.col, cell.row);
    const distance = hexDist(from, cell);
    if (seen.has(key) || distance < 1 || distance > limit) continue;
    seen.add(key);
    out.push(cell);
  }
  return out.sort((x, y) => hexDist(from, x) - hexDist(from, y) || keyOf(x) - keyOf(y));
}

export function coneCells(from: Cell, to: Cell, length = 2): Cell[] {
  const c = toCube(from);
  const t = toCube(to);
  const vq = t.q - c.q;
  const vr = t.r - c.r;
  const vs = t.s - c.s;
  const maxDist = Math.max(0, length);
  const out: Cell[] = [];
  for (const cell of ringCells(to, maxDist)) {
    const d = hexDist(to, cell);
    if (d === 0) {
      out.push(cell);
      continue;
    }
    const p = toCube(cell);
    const dot = (p.q - t.q) * vq + (p.r - t.r) * vr + (p.s - t.s) * vs;
    if (dot > 0) out.push(cell);
  }
  return out.sort((a, b) => hexDist(to, a) - hexDist(to, b) || keyOf(a) - keyOf(b));
}
