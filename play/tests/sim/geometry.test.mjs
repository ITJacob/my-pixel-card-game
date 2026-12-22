import test from 'node:test';
import assert from 'node:assert/strict';
import { hexDist, neighbors, mirrorCell, ringCells, lineCells } from '../../.test-dist/sim/index.js';

test('axial distance, bounds and six-neighbor geometry', () => {
  assert.equal(hexDist({ col: 2, row: 6 }, { col: 3, row: 6 }), 1);
  assert.equal(hexDist({ col: 0, row: 0 }, { col: 3, row: 0 }), 3);
  assert.equal(neighbors(3, 3).length, 6);
  assert.equal(neighbors(0, 0).length, 2);
  for (const cell of neighbors(4, 6)) assert.equal(hexDist(cell, { col: 4, row: 6 }), 1);
});

test('mirror is an isometry and shapes stay on the logical grid', () => {
  const a = { col: 2, row: 7 };
  const b = { col: 6, row: 3 };
  assert.equal(hexDist(a, b), hexDist(mirrorCell(a), mirrorCell(b)));
  assert.equal(ringCells(a, 1).length, 7);
  assert.ok(lineCells({ col: 2, row: 6 }, { col: 6, row: 6 }).length > 0);
});
