import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHexTokens, cssColor, hexMapCells, hexMapMidline, hexMapViewBox, hexTokenLineShape, shortHeroLabel,
} from '../../.test-dist/ui/hex-map.js';
import { boardBounds, hexPoints, hexToPixel, HEX_SIZE } from '../../.test-dist/view/coordinates.js';
import { FACTION_COLORS, PALETTE } from '../../.test-dist/view/palette.js';

test('hexMapCells 生成 9×12 蜂窝格且与战场坐标完全一致', () => {
  const cells = hexMapCells();
  assert.equal(cells.length, 108);
  const keys = new Set(cells.map((cell) => cell.key));
  assert.equal(keys.size, 108);
  for (const cell of cells) {
    assert.ok(cell.col >= 0 && cell.col < 9);
    assert.ok(cell.row >= 0 && cell.row < 12);
    const expected = hexToPixel({ col: cell.col, row: cell.row });
    assert.equal(cell.x, expected.x);
    assert.equal(cell.y, expected.y);
    assert.equal(cell.side, cell.row < 6 ? 'enemy' : 'ally');
    assert.equal(cell.points, hexPoints(expected.x, expected.y).map((n) => Number(n.toFixed(2))).join(' '));
  }
  const even = hexToPixel({ col: 2, row: 6 });
  const odd = hexToPixel({ col: 2, row: 7 });
  assert.ok(Math.abs((odd.x - even.x) + (HEX_SIZE * Math.sqrt(3)) / 2) < 1e-9, '奇数行左错半格');
});

test('hexMapViewBox 与中场线覆盖全部格盘且不与棋盘重叠', () => {
  const vb = hexMapViewBox();
  assert.deepEqual(vb, boardBounds());
  for (const cell of hexMapCells()) {
    const nums = cell.points.split(' ').map(Number);
    for (let i = 0; i < nums.length; i += 2) {
      assert.ok(nums[i] >= vb.x && nums[i] <= vb.x + vb.width, `x ${nums[i]} 在 viewBox 内`);
      assert.ok(nums[i + 1] >= vb.y && nums[i + 1] <= vb.y + vb.height, `y ${nums[i + 1]} 在 viewBox 内`);
    }
  }
  const line = hexMapMidline();
  assert.equal(line.y1, line.y2);
  assert.ok(line.y1 > hexToPixel({ col: 4, row: 5 }).y);
  assert.ok(line.y1 < hexToPixel({ col: 4, row: 6 }).y);
  assert.ok(line.x1 < hexToPixel({ col: 0, row: 5 }).x);
  assert.ok(line.x2 > hexToPixel({ col: 8, row: 6 }).x);
});

test('buildHexTokens 过滤越界与重复占位、映射颜色与标签', () => {
  const tokens = buildHexTokens([
    { key: 'a', col: 3, row: 8, name: '灾祸快递·投递', team: 0, line: 0, colorIndex: 0 },
    { key: 'b', col: 3, row: 8, name: '重复格', team: 0, line: 1, colorIndex: 1 },
    { key: 'c', col: -1, row: 8, name: '越界左', team: 0, line: 0, colorIndex: 0 },
    { key: 'd', col: 8, row: 12, name: '越界下', team: 1, line: 0, colorIndex: 0 },
    { key: 'e', col: 2.5, row: 3, name: '非整数', team: 1, line: 1, colorIndex: 0 },
    { key: 'f', col: 5, row: 2, name: '大地农会·留根', team: 1, line: 1, colorIndex: 7 },
  ]);
  assert.equal(tokens.length, 2);
  const [ally, enemy] = tokens;
  assert.equal(ally.shortLabel, '灾祸');
  assert.equal(ally.lineShape, 'triangle');
  assert.equal(ally.teamColor, cssColor(PALETTE.ally));
  assert.equal(ally.bodyColor, cssColor(FACTION_COLORS[0]));
  assert.deepEqual([ally.x, ally.y], [hexToPixel({ col: 3, row: 8 }).x, hexToPixel({ col: 3, row: 8 }).y]);

  assert.equal(enemy.shortLabel, '大地');
  assert.equal(enemy.lineShape, 'rect');
  assert.equal(enemy.teamColor, cssColor(PALETTE.enemy));
  assert.equal(enemy.bodyColor, cssColor(FACTION_COLORS[7 % FACTION_COLORS.length]));
});

test('短标签与前后排造型映射稳定', () => {
  assert.equal(shortHeroLabel('围猎指挥部·收网'), '围猎');
  assert.equal(shortHeroLabel('甲'), '甲');
  assert.equal(hexTokenLineShape(0), 'triangle');
  assert.equal(hexTokenLineShape(1), 'rect');
});
