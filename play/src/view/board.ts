import { Container, Graphics } from 'pixi.js';
import { cellKey, neighbors } from '../sim/geometry.js';
import type { Battle, Cell } from '../sim/types.js';
import { hexPoints, hexToPixel } from './coordinates.js';
import { PALETTE } from './palette.js';

export class HexBoard {
  readonly container = new Container();
  private readonly overlay = new Graphics();
  private highlights = new Map<number, number>();

  constructor() {
    const grid = new Graphics();
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 9; col++) {
        const point = hexToPixel({ col, row });
        grid.poly(hexPoints(point.x, point.y));
        grid.fill(row < 6 ? 0xeadbc7 : PALETTE.paper);
        grid.stroke({ color: PALETTE.paperDark, width: 1.4 });
      }
    }
    const left5 = hexToPixel({ col: 0, row: 5 });
    const left6 = hexToPixel({ col: 0, row: 6 });
    const right5 = hexToPixel({ col: 8, row: 5 });
    const right6 = hexToPixel({ col: 8, row: 6 });
    const midY = (left5.y + left6.y) / 2;
    grid.moveTo(Math.min(left5.x, left6.x) - 34, midY).lineTo(Math.max(right5.x, right6.x) + 34, midY).stroke({ color: PALETTE.muted, width: 2 });
    this.container.addChild(grid, this.overlay);
    this.container.zIndex = 0;
  }

  setHighlights(cells: Cell[], color: number): void {
    this.highlights = new Map(cells.map((cell) => [cellKey(cell.col, cell.row), color]));
  }

  update(battle: Battle): void {
    this.overlay.clear();
    const cells = new Map(this.highlights);
    for (const zone of battle.zones) {
      for (const key of zone.cells) cells.set(key, zone.team === 0 ? PALETTE.ally : PALETTE.enemy);
    }
    for (const [key, color] of cells) {
      const cell = { col: key % 9, row: Math.floor(key / 9) };
      const point = hexToPixel(cell);
      this.overlay.poly(hexPoints(point.x, point.y)).fill({ color, alpha: 0.2 });
    }
    for (const unit of battle.units) {
      if (!unit.alive || !unit.intent.moveDest) continue;
      const point = hexToPixel(unit.intent.moveDest);
      this.overlay.poly(hexPoints(point.x, point.y, 25)).stroke({ color: unit.team === 0 ? PALETTE.ally : PALETTE.enemy, width: 2 });
    }
  }

  neighborsOf(cell: Cell): Cell[] {
    return neighbors(cell.col, cell.row);
  }
}
