import test from 'node:test';
import assert from 'node:assert/strict';
import { hexDist, neighbors, mirrorCell, ringCells, lineCells, toCube, inBounds } from '../../.test-dist/sim/index.js';

test('offset hex grid distance, bounds and six-neighbor geometry', () => {
  assert.equal(hexDist({ col: 2, row: 6 }, { col: 3, row: 6 }), 1);
  assert.equal(hexDist({ col: 0, row: 0 }, { col: 3, row: 0 }), 3);
  assert.equal(neighbors(3, 3).length, 6);
  assert.equal(neighbors(0, 0).length, 3);
  assert.equal(neighbors(8, 0).length, 2);
  assert.equal(neighbors(0, 11).length, 2);
  assert.equal(neighbors(8, 11).length, 3);
  for (const cell of neighbors(4, 6)) assert.equal(hexDist(cell, { col: 4, row: 6 }), 1);
});

test('staggered offset grid keeps axial conversion exact and adjacency symmetric on all 108 cells', () => {
  const keys = new Set();
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 9; col++) {
      keys.add(`${col},${row}`);
      const cube = toCube({ col, row });
      assert.equal(cube.q, col - Math.floor((row + 1) / 2));
      assert.equal(cube.q + cube.r + cube.s, 0);
      const ns = neighbors(col, row);
      for (const n of ns) {
        assert.ok(inBounds(n.col, n.row));
        assert.equal(hexDist({ col, row }, n), 1);
        assert.ok(neighbors(n.col, n.row).some((back) => back.col === col && back.row === row));
      }
      const mirrored = mirrorCell({ col, row });
      assert.equal(hexDist({ col, row }, mirrored), hexDist(mirrorCell({ col, row }), { col, row }));
    }
  }
  assert.equal(keys.size, 108);
});

test('mirror is an isometry and shapes stay on the logical grid', () => {
  const a = { col: 2, row: 7 };
  const b = { col: 6, row: 3 };
  assert.equal(hexDist(a, b), hexDist(mirrorCell(a), mirrorCell(b)));
  assert.equal(ringCells(a, 1).length, 7);
  assert.ok(lineCells({ col: 2, row: 6 }, { col: 6, row: 6 }).length > 0);
});

test('lineCells is mirror-symmetric across non-collinear even-step rays', () => {
  const samplePairs = [
    [{ col: 2, row: 6 }, { col: 4, row: 5 }],
    [{ col: 1, row: 8 }, { col: 5, row: 4 }],
    [{ col: 3, row: 9 }, { col: 5, row: 3 }],
    [{ col: 0, row: 7 }, { col: 4, row: 5 }],
  ];
  for (const [from, to] of samplePairs) {
    const forward = lineCells(from, to, null, 4).map((cell) => `${cell.col},${cell.row}`);
    const mirrored = lineCells(mirrorCell(from), mirrorCell(to), null, 4)
      .map((cell) => {
        const back = mirrorCell(cell);
        return `${back.col},${back.row}`;
      });
    assert.deepEqual(mirrored, forward, `ray (${from.col},${from.row})->(${to.col},${to.row}) must mirror symmetrically`);

    const forward7 = lineCells(from, to, null, 7).map((cell) => `${cell.col},${cell.row}`);
    const mirrored7 = lineCells(mirrorCell(from), mirrorCell(to), null, 7)
      .map((cell) => {
        const back = mirrorCell(cell);
        return `${back.col},${back.row}`;
      });
    assert.deepEqual(mirrored7, forward7, `length-7 ray (${from.col},${from.row})->(${to.col},${to.row}) must mirror symmetrically`);
  }

  // Verify length-7 ray includes cells before target (dist 1..3), target itself (dist 4), and behind target (dist 5..7)
  const from = { col: 4, row: 9 };
  const to = { col: 4, row: 5 };
  const ray7 = lineCells(from, to, null, 7);
  const dists = ray7.map((cell) => hexDist(from, cell));
  assert.deepEqual(dists, [1, 2, 3, 4, 5, 6, 7], 'length-7 ray must step through every distance 1..7');
  assert.ok(ray7.some((cell) => cell.col === to.col && cell.row === to.row), 'length-7 ray must include target cell');
  assert.ok(ray7.some((cell) => hexDist(from, cell) < 4), 'length-7 ray must include cells before target');
  assert.ok(ray7.some((cell) => hexDist(from, cell) > 4), 'length-7 ray must include cells behind target');
});
