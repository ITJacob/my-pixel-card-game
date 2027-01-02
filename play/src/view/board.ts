import { Container, Graphics, Text } from 'pixi.js';
import { COLS, ROWS } from '../sim/constants.js';
import { cellKey, neighbors, ringCells } from '../sim/geometry.js';
import { getStacks } from '../sim/statuses.js';
import { resolveBatch, selectVictims, shapeKeys } from '../sim/targeting.js';
import { unitById } from '../sim/policy.js';
import type { Battle, Cell, Team } from '../sim/types.js';
import { hexPoints, hexToPixel } from './coordinates.js';
import { PALETTE } from './palette.js';

export interface BoardLink {
  kind: 'fatal_link' | 'soul_link' | 'cover';
  from: Cell;
  to: Cell;
  team: Team;
}

export function collectBoardLinks(battle: Battle): BoardLink[] {
  const links: BoardLink[] = [];
  for (const team of [0, 1] as Team[]) {
    for (const kind of ['fatal_link', 'soul_link'] as const) {
      const members = battle.units
        .filter((u) => u.alive && u.team === team && getStacks(u, kind) > 0)
        .sort((a, b) => a.idx - b.idx);
      for (let i = 0; i < members.length; i++) {
        for (let j = i + 1; j < members.length; j++) {
          links.push({
            kind,
            from: { col: members[i].col, row: members[i].row },
            to: { col: members[j].col, row: members[j].row },
            team,
          });
        }
      }
    }
  }
  for (const unit of battle.units) {
    if (!unit.alive) continue;
    const coverSt = unit.statuses.find((st) => st.remain > 0 && st.category === 'cover' && st.sourceId);
    if (!coverSt?.sourceId) continue;
    const guardian = unitById(battle, coverSt.sourceId);
    if (guardian?.alive && guardian !== unit && guardian.team === unit.team) {
      links.push({
        kind: 'cover',
        from: { col: guardian.col, row: guardian.row },
        to: { col: unit.col, row: unit.row },
        team: unit.team,
      });
    }
  }
  return links;
}

export function collectTotemRangeCells(battle: Battle): Array<{ key: number; team: Team }> {
  const out: Array<{ key: number; team: Team }> = [];
  for (const zone of battle.zones) {
    if (zone.remain <= 0 || zone.kind !== 'totem') continue;
    const firstKey = [...zone.cells][0];
    if (firstKey === undefined) continue;
    const center = { col: firstKey % COLS, row: Math.floor(firstKey / COLS) };
    const radius = zone.pulseRadius ?? 2;
    for (const cell of ringCells(center, radius)) {
      const key = cellKey(cell.col, cell.row);
      if (key === firstKey) continue;
      out.push({ key, team: zone.team });
    }
  }
  return out;
}

export function intentPreviewCells(battle: Battle, team: 0 | 1): Cell[] {
  const keys = new Set<number>();
  for (const unit of battle.units) {
    if (!unit.alive || unit.team !== team || unit.intent.action !== 'skill') continue;
    const skill = unit.skills.find((item) => item?.id === unit.intent.skillId) ?? (unit.talent.id === unit.intent.skillId ? unit.talent : undefined);
    if (!skill || (skill.shape !== 'ring' && skill.shape !== 'line' && skill.shape !== 'cone' && skill.shape !== 'chain')) continue;
    const sticky = unitById(battle, unit.targetId) ?? unit;
    if (skill.shape === 'chain') {
      for (const victim of selectVictims(battle, unit, sticky, resolveBatch(skill))) keys.add(cellKey(victim.col, victim.row));
    } else {
      for (const key of shapeKeys(unit, sticky, resolveBatch(skill))) keys.add(key);
    }
  }
  for (const cast of battle.casts) {
    const unit = unitById(battle, cast.unitId);
    if (!unit?.alive || unit.team !== team) continue;
    const skill = cast.choice.skill;
    if (!skill || (skill.shape !== 'ring' && skill.shape !== 'line' && skill.shape !== 'cone' && skill.shape !== 'chain')) continue;
    const anchor = unitById(battle, cast.targetId) ?? unitById(battle, unit.targetId) ?? unit;
    if (skill.shape === 'chain') {
      for (const victim of selectVictims(battle, unit, anchor, resolveBatch(skill))) keys.add(cellKey(victim.col, victim.row));
    } else {
      for (const key of shapeKeys(unit, anchor, resolveBatch(skill))) keys.add(key);
    }
  }
  return [...keys].map((key) => ({ col: key % COLS, row: Math.floor(key / COLS) }));
}

export class HexBoard {
  readonly container = new Container();
  private readonly overlay = new Graphics();
  private readonly zoneLabels = new Container();
  private readonly labelPool: Text[] = [];
  private highlights = new Map<number, number>();

  constructor() {
    const grid = new Graphics();
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const point = hexToPixel({ col, row });
        grid.poly(hexPoints(point.x, point.y));
        grid.fill(row < ROWS / 2 ? 0xeadbc7 : PALETTE.paper);
        grid.stroke({ color: PALETTE.paperDark, width: 1.4 });
      }
    }
    const left5 = hexToPixel({ col: 0, row: ROWS / 2 - 1 });
    const left6 = hexToPixel({ col: 0, row: ROWS / 2 });
    const right5 = hexToPixel({ col: COLS - 1, row: ROWS / 2 - 1 });
    const right6 = hexToPixel({ col: COLS - 1, row: ROWS / 2 });
    const midY = (left5.y + left6.y) / 2;
    grid.moveTo(Math.min(left5.x, left6.x) - 34, midY).lineTo(Math.max(right5.x, right6.x) + 34, midY).stroke({ color: PALETTE.muted, width: 2 });
    this.container.addChild(grid, this.overlay, this.zoneLabels);
    this.container.zIndex = 0;
  }

  setHighlights(cells: Cell[], color: number): void {
    this.highlights = new Map(cells.map((cell) => [cellKey(cell.col, cell.row), color]));
  }

  clear(): void {
    this.highlights.clear();
    this.overlay.clear();
    this.zoneLabels.removeChildren();
  }

  showStaticHighlights(items: Array<{ cell: Cell; color: number; alpha?: number }>): void {
    this.overlay.clear();
    for (const item of items) {
      const point = hexToPixel(item.cell);
      const alpha = item.alpha ?? 0.2;
      this.overlay.poly(hexPoints(point.x, point.y)).fill({ color: item.color, alpha });
      this.overlay.poly(hexPoints(point.x, point.y, 25)).stroke({ color: item.color, alpha: Math.min(0.85, alpha + 0.25), width: 1.6 });
    }
  }

  update(battle: Battle): void {
    this.overlay.clear();
    const allyPreview = intentPreviewCells(battle, 0);
    this.setHighlights(allyPreview, PALETTE.ally);
    const cells = new Map(this.highlights);
    const wallCells = new Set<number>();
    const totemCells = new Map<number, number>();
    const hazardCells = new Map<number, number>();
    const sanctuaryCells = new Map<number, number>();
    for (const cell of intentPreviewCells(battle, 1)) cells.set(cellKey(cell.col, cell.row), PALETTE.enemy);
    for (const zone of battle.zones) {
      if (zone.kind === 'wall') {
        for (const key of zone.cells) wallCells.add(key);
      } else if (zone.kind === 'totem') {
        for (const key of zone.cells) totemCells.set(key, zone.team === 0 ? PALETTE.ally : PALETTE.enemy);
      } else if (zone.kind === 'hazard') {
        for (const key of zone.cells) hazardCells.set(key, zone.team === 0 ? PALETTE.ally : PALETTE.enemy);
      } else if (zone.kind === 'sanctuary') {
        for (const key of zone.cells) sanctuaryCells.set(key, zone.team === 0 ? PALETTE.ally : PALETTE.enemy);
      } else {
        for (const key of zone.cells) cells.set(key, zone.team === 0 ? PALETTE.ally : PALETTE.enemy);
      }
    }
    for (const [key, color] of cells) {
      const cell = { col: key % COLS, row: Math.floor(key / COLS) };
      const point = hexToPixel(cell);
      this.overlay.poly(hexPoints(point.x, point.y)).fill({ color, alpha: 0.2 });
      this.overlay.poly(hexPoints(point.x, point.y, 24)).stroke({ color, alpha: 0.45, width: 1.2 });
    }
    for (const [key, border] of sanctuaryCells) {
      const cell = { col: key % COLS, row: Math.floor(key / COLS) };
      const point = hexToPixel(cell);
      this.overlay.poly(hexPoints(point.x, point.y, 24)).fill({ color: PALETTE.sanctuary, alpha: 0.22 });
      this.overlay.poly(hexPoints(point.x, point.y, 24)).stroke({ color: border, alpha: 0.65, width: 1.6 });
    }
    for (const [key, border] of hazardCells) {
      const cell = { col: key % COLS, row: Math.floor(key / COLS) };
      const point = hexToPixel(cell);
      this.overlay.poly(hexPoints(point.x, point.y, 22)).fill({ color: PALETTE.hazard, alpha: 0.24 });
      this.overlay.poly(hexPoints(point.x, point.y, 22)).stroke({ color: border, alpha: 0.72, width: 1.8 });
    }
    for (const key of wallCells) {
      const cell = { col: key % COLS, row: Math.floor(key / COLS) };
      const point = hexToPixel(cell);
      this.overlay.poly(hexPoints(point.x, point.y, 25)).fill({ color: PALETTE.wall, alpha: 0.58 });
      this.overlay.poly(hexPoints(point.x, point.y, 25)).stroke({ color: PALETTE.ink, alpha: 0.88, width: 2.4 });
      this.overlay.moveTo(point.x - 12, point.y - 6).lineTo(point.x + 12, point.y - 6).stroke({ color: PALETTE.ink, alpha: 0.45, width: 1.6 });
      this.overlay.moveTo(point.x - 12, point.y + 6).lineTo(point.x + 12, point.y + 6).stroke({ color: PALETTE.ink, alpha: 0.45, width: 1.6 });
    }
    for (const item of collectTotemRangeCells(battle)) {
      const cell = { col: item.key % COLS, row: Math.floor(item.key / COLS) };
      const point = hexToPixel(cell);
      this.overlay.poly(hexPoints(point.x, point.y, 24)).fill({ color: PALETTE.totem, alpha: 0.09 });
      this.overlay.poly(hexPoints(point.x, point.y, 24)).stroke({ color: PALETTE.totem, alpha: 0.36, width: 1.2 });
    }
    for (const [key, border] of totemCells) {
      const cell = { col: key % COLS, row: Math.floor(key / COLS) };
      const point = hexToPixel(cell);
      this.overlay.poly(hexPoints(point.x, point.y, 24)).fill({ color: PALETTE.totem, alpha: 0.46 });
      this.overlay.poly(hexPoints(point.x, point.y, 24)).stroke({ color: border, alpha: 0.9, width: 2.2 });
      this.overlay.circle(point.x, point.y, 8).stroke({ color: PALETTE.white, alpha: 0.78, width: 1.8 });
    }
    for (const link of collectBoardLinks(battle)) {
      const p1 = hexToPixel(link.from);
      const p2 = hexToPixel(link.to);
      if (link.kind === 'fatal_link') {
        this.overlay.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).stroke({ color: 0xa83b84, alpha: 0.78, width: 2.6 });
        this.overlay.circle(p1.x, p1.y, 3.5).fill({ color: 0xa83b84, alpha: 0.85 });
        this.overlay.circle(p2.x, p2.y, 3.5).fill({ color: 0xa83b84, alpha: 0.85 });
      } else if (link.kind === 'soul_link') {
        this.overlay.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).stroke({ color: PALETTE.sanctuary, alpha: 0.68, width: 2.4 });
        this.overlay.circle(p1.x, p1.y, 3.5).fill({ color: PALETTE.sanctuary, alpha: 0.82 });
        this.overlay.circle(p2.x, p2.y, 3.5).fill({ color: PALETTE.sanctuary, alpha: 0.82 });
      } else {
        this.overlay.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).stroke({ color: 0x5da9c8, alpha: 0.75, width: 2.4 });
        this.overlay.circle(p2.x, p2.y, 5).stroke({ color: 0x5da9c8, alpha: 0.9, width: 2 });
      }
    }
    for (const unit of battle.units) {
      if (!unit.alive || !unit.intent.moveDest) continue;
      const point = hexToPixel(unit.intent.moveDest);
      this.overlay.poly(hexPoints(point.x, point.y, 25)).stroke({ color: unit.team === 0 ? PALETTE.ally : PALETTE.enemy, width: 2 });
    }

    this.zoneLabels.removeChildren();
    battle.zones.slice(0, 12).forEach((zone, index) => {
      let label = this.labelPool[index];
      if (!label) {
        label = new Text({
          text: '',
          style: { fill: PALETTE.ink, fontSize: 10, fontFamily: 'sans-serif', fontWeight: 'bold', stroke: { color: PALETTE.paper, width: 3 } },
        });
        label.anchor.set(0.5);
        this.labelPool[index] = label;
      }
      const keys = [...zone.cells];
      const anchorKey = keys[Math.floor(keys.length / 2)] ?? 0;
      const point = hexToPixel({ col: anchorKey % COLS, row: Math.floor(anchorKey / COLS) });
      label.position.set(point.x, point.y);
      const kindLabel = zone.kind === 'beacon' ? '日耀'
        : zone.kind === 'hunt' ? '猎场'
          : zone.kind === 'hazard' ? '灼蚀'
            : zone.kind === 'sanctuary' ? '庇护'
              : zone.kind === 'wall' ? '阻挡'
                : zone.kind === 'totem' ? '磁塔'
                  : '域';
      label.text = `${kindLabel} ${zone.remain}拍`;
      label.visible = true;
      this.zoneLabels.addChild(label);
    });
  }

  neighborsOf(cell: Cell): Cell[] {
    return neighbors(cell.col, cell.row);
  }
}
