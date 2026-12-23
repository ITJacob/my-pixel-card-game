import { COLS, ROWS } from '../sim/constants.js';
import { inBounds } from '../sim/geometry.js';
import { boardBounds, hexPoints, hexToPixel, type BoardBounds } from '../view/coordinates.js';
import { FACTION_COLORS, PALETTE } from '../view/palette.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export type HexCellSide = 'enemy' | 'ally';

export interface HexCellGeom {
  col: number;
  row: number;
  key: string;
  x: number;
  y: number;
  points: string;
  side: HexCellSide;
}

export interface HexTokenInput {
  key: string;
  col: number;
  row: number;
  name: string;
  team: 0 | 1;
  line: number;
  colorIndex: number;
  selected?: boolean;
  ghost?: boolean;
}

export interface HexTokenModel extends HexTokenInput {
  x: number;
  y: number;
  shortLabel: string;
  bodyColor: string;
  teamColor: string;
  lineShape: 'triangle' | 'rect';
}

export function cssColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}

export function hexMapViewBox(): BoardBounds {
  return boardBounds();
}

export function hexMapMidline(): { x1: number; y1: number; x2: number; y2: number } {
  const left5 = hexToPixel({ col: 0, row: 5 });
  const left6 = hexToPixel({ col: 0, row: 6 });
  const right5 = hexToPixel({ col: COLS - 1, row: 5 });
  const right6 = hexToPixel({ col: COLS - 1, row: 6 });
  const midY = (left5.y + left6.y) / 2;
  return {
    x1: Math.min(left5.x, left6.x) - 34,
    y1: midY,
    x2: Math.max(right5.x, right6.x) + 34,
    y2: midY,
  };
}

export function hexMapCells(): HexCellGeom[] {
  const cells: HexCellGeom[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const point = hexToPixel({ col, row });
      cells.push({
        col,
        row,
        key: `${col},${row}`,
        x: point.x,
        y: point.y,
        points: hexPoints(point.x, point.y).map((n) => Number(n.toFixed(2))).join(' '),
        side: row < ROWS / 2 ? 'enemy' : 'ally',
      });
    }
  }
  return cells;
}

export function shortHeroLabel(name: string): string {
  return Array.from(name).slice(0, 2).join('');
}

export function hexTokenLineShape(line: number): 'triangle' | 'rect' {
  return line === 0 ? 'triangle' : 'rect';
}

export function buildHexTokens(inputs: HexTokenInput[]): HexTokenModel[] {
  const seenCells = new Set<string>();
  const seenKeys = new Set<string>();
  const out: HexTokenModel[] = [];
  for (const input of inputs) {
    if (!Number.isInteger(input.col) || !Number.isInteger(input.row) || !inBounds(input.col, input.row)) continue;
    const cellKey = `${input.col},${input.row}`;
    if (seenCells.has(cellKey) || seenKeys.has(input.key)) continue;
    seenCells.add(cellKey);
    seenKeys.add(input.key);
    const point = hexToPixel({ col: input.col, row: input.row });
    out.push({
      ...input,
      x: point.x,
      y: point.y,
      shortLabel: shortHeroLabel(input.name),
      bodyColor: cssColor(FACTION_COLORS[input.colorIndex % FACTION_COLORS.length]),
      teamColor: cssColor(input.team === 0 ? PALETTE.ally : PALETTE.enemy),
      lineShape: hexTokenLineShape(input.line),
    });
  }
  return out;
}

export interface HexMapRenderOptions {
  ariaLabel: string;
  className?: string;
  tokens: HexTokenInput[];
  enemyLabel?: string;
  allyLabel?: string;
  showEmptyCoords?: boolean;
  extraCellClass?: (col: number, row: number, token: HexTokenModel | null) => string;
  isCellInteractive?: (col: number, row: number, token: HexTokenModel | null) => boolean;
  isCellPlaceable?: (col: number, row: number, token: HexTokenModel | null) => boolean;
  isCellSelected?: (col: number, row: number, token: HexTokenModel | null) => boolean;
  cellTitle?: (col: number, row: number, token: HexTokenModel | null) => string;
  onCellClick?: (col: number, row: number, token: HexTokenModel | null) => void;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  return element;
}

function renderTokenShape(token: HexTokenModel): SVGGElement {
  const group = svgEl('g', {
    class: `hex-token team-${token.team}${token.selected ? ' selected' : ''}${token.ghost ? ' ghost' : ''}`,
    transform: `translate(${token.x} ${token.y})`,
    'data-token-key': token.key,
    'data-team': token.team,
    'data-col': token.col,
    'data-row': token.row,
  });
  if (token.selected) {
    group.append(svgEl('polygon', {
      points: hexPoints(0, 0, 30).map((n) => Number(n.toFixed(2))).join(' '),
      class: 'token-select-ring',
    }));
  }
  group.append(svgEl('ellipse', { cx: 0, cy: 12, rx: 14, ry: 4.5, class: 'token-shadow' }));
  if (token.lineShape === 'triangle') {
    group.append(svgEl('path', { d: 'M -19 9 L 0 -25 L 19 9 Z', class: 'token-line-shape' }));
  } else {
    group.append(svgEl('rect', { x: -19, y: -20, width: 38, height: 29, rx: 7, class: 'token-line-shape' }));
  }
  group.append(svgEl('circle', { cx: 0, cy: -3, r: 13.5, fill: 'none', stroke: token.teamColor, 'stroke-width': 3, class: 'token-team-ring' }));
  group.append(svgEl('circle', { cx: 0, cy: -3, r: 10.5, fill: token.bodyColor, class: 'token-body' }));
  group.append(svgEl('circle', { cx: -3.8, cy: -5, r: 1.8, class: 'token-face' }));
  group.append(svgEl('circle', { cx: 3.8, cy: -5, r: 1.8, class: 'token-face' }));
  group.append(svgEl('line', { x1: -3.5, y1: 1, x2: 3.5, y2: 1, class: 'token-face-line' }));
  const label = svgEl('text', { x: 0, y: 23.5, class: 'token-label', 'text-anchor': 'middle' });
  label.textContent = token.shortLabel;
  group.append(label);
  return group;
}

export function renderHexMap(options: HexMapRenderOptions): SVGSVGElement {
  const vb = hexMapViewBox();
  const svg = svgEl('svg', {
    class: `hex-map-svg ${options.className ?? ''}`.trim(),
    viewBox: `${vb.x} ${vb.y} ${vb.width} ${vb.height}`,
    preserveAspectRatio: 'xMidYMid meet',
    role: 'group',
    'aria-label': options.ariaLabel,
  });

  svg.append(svgEl('rect', { x: vb.x, y: vb.y, width: vb.width, height: vb.height, rx: 10, class: 'hex-map-bg' }));

  const topLabel = svgEl('text', { x: vb.x + vb.width / 2, y: 4, class: 'hex-zone-label', 'text-anchor': 'middle' });
  topLabel.textContent = options.enemyLabel ?? '敌方半场';
  const bottomLabel = svgEl('text', { x: vb.x + vb.width / 2, y: 654, class: 'hex-zone-label', 'text-anchor': 'middle' });
  bottomLabel.textContent = options.allyLabel ?? '己方半场';
  svg.append(topLabel, bottomLabel);

  const tokens = buildHexTokens(options.tokens);
  const tokenByCell = new Map(tokens.map((token) => [`${token.col},${token.row}`, token]));

  const cellsLayer = svgEl('g', { class: 'hex-cells-layer' });
  const tintsLayer = svgEl('g', { class: 'hex-tints-layer' });
  const tokensLayer = svgEl('g', { class: 'hex-tokens-layer' });

  for (const cell of hexMapCells()) {
    const token = tokenByCell.get(cell.key) ?? null;
    const interactive = options.isCellInteractive?.(cell.col, cell.row, token) ?? false;
    const placeable = options.isCellPlaceable?.(cell.col, cell.row, token) ?? false;
    const selected = token?.selected || (options.isCellSelected?.(cell.col, cell.row, token) ?? false);

    const classes = [
      'hex-cell',
      cell.side === 'enemy' ? 'enemy-half-cell' : 'ally-half-cell',
      token ? 'occupied' : 'empty',
      token?.team === 1 ? 'enemy-occupied' : '',
      interactive ? 'interactive' : '',
      placeable ? 'placeable' : '',
      selected ? 'selected-cell' : '',
      options.extraCellClass?.(cell.col, cell.row, token) ?? '',
    ].filter(Boolean).join(' ');

    const group = svgEl('g', {
      class: classes,
      'data-col': cell.col,
      'data-row': cell.row,
    });
    group.append(svgEl('polygon', { points: cell.points, class: 'hex-fill' }));
    if (!token && options.showEmptyCoords !== false) {
      const coord = svgEl('text', { x: cell.x, y: cell.y + 3.5, class: 'hex-coord', 'text-anchor': 'middle' });
      coord.textContent = `${cell.col},${cell.row}`;
      group.append(coord);
    }

    const titleText = options.cellTitle?.(cell.col, cell.row, token) ?? `${cell.col},${cell.row}`;
    const title = svgEl('title');
    title.textContent = titleText;
    group.insertBefore(title, group.firstChild);
    group.setAttribute('aria-label', titleText);

    if (interactive) {
      group.setAttribute('tabindex', '0');
      group.setAttribute('role', 'button');
      group.addEventListener('click', () => options.onCellClick?.(cell.col, cell.row, token));
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          options.onCellClick?.(cell.col, cell.row, token);
        }
      });
    }

    if (token) {
      tintsLayer.append(svgEl('polygon', {
        points: cell.points,
        class: `hex-tint team-${token.team}`,
        fill: token.team === 0 ? cssColor(PALETTE.ally) : cssColor(PALETTE.enemy),
        'fill-opacity': token.team === 1 ? (token.ghost ? 0.16 : 0.2) : (token.ghost ? 0.08 : 0.16),
      }));
      tokensLayer.append(renderTokenShape(token));
    }
    cellsLayer.append(group);
  }

  const line = hexMapMidline();
  const midline = svgEl('line', {
    x1: line.x1, y1: line.y1, x2: line.x2, y2: line.y2,
    class: 'hex-midline',
  });

  svg.append(cellsLayer, midline, tintsLayer, tokensLayer);
  return svg;
}
