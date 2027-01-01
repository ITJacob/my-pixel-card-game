import type { SkillDef } from '../sim/types.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export type IconKind =
  | 'hp' | 'atk' | 'rate' | 'range' | 'front' | 'back'
  | 'cd' | 'cost' | 'cast' | 'gold' | 'team'
  | 'boss' | 'risk' | 'swarm' | 'elite'
  | 'day' | 'night' | 'hell' | 'enemy' | 'ally';

const ICON_PATHS: Record<IconKind, string> = {
  hp: '<path d="M7 12.2C7 12.2 1.8 8.9 1.8 5.2A2.8 2.8 0 0 1 7 3.8a2.8 2.8 0 0 1 5.2 1.4c0 3.7-5.2 7-5.2 7z"/>',
  atk: '<path d="M3 11L11 3M8.5 3H11v2.5M4.5 9.5L2.5 11.5M11 11L3 3M5.5 3H3v2.5"/>',
  rate: '<path d="M8.4 1.5L3 8h4l-1.4 4.5L11 6H7z"/>',
  range: '<circle cx="7" cy="7" r="4.5" fill="none"/><circle cx="7" cy="7" r="1.4"/><path d="M7 1v2M7 11v2M1 7h2M11 7h2"/>',
  front: '<path d="M7 1.6L2.2 3.4v3.4c0 3 2.1 4.9 4.8 5.7 2.7-.8 4.8-2.7 4.8-5.7V3.4z"/>',
  back: '<path d="M2.5 11.5L11 3M11 3H7.5M11 3v3.5M4.2 3.5A7 7 0 0 1 10.5 9.8" fill="none"/>',
  cd: '<circle cx="7" cy="7" r="5" fill="none"/><path d="M7 4.2V7l2.2 1.5" fill="none"/>',
  cost: '<path d="M7 1.5L11.5 7 7 12.5 2.5 7z"/>',
  cast: '<path d="M3.5 2h7M3.5 12h7M4.5 2c0 2.6 2.5 3.6 2.5 5s-2.5 2.4-2.5 5M9.5 2c0 2.6-2.5 3.6-2.5 5s2.5 2.4 2.5 5" fill="none"/>',
  gold: '<circle cx="7" cy="7" r="5"/><path d="M7 4.3v5.4M5.4 6.1h3.2M5.4 7.9h3.2" fill="none"/>',
  team: '<circle cx="5" cy="4.8" r="2"/><path d="M1.8 11.4a3.2 3.2 0 0 1 6.4 0"/><circle cx="9.8" cy="5.5" r="1.6"/><path d="M8.5 11.4a2.7 2.7 0 0 1 3.7-2.2" fill="none"/>',
  boss: '<path d="M1.8 10.8l1-6.2 2.9 2.6L7 3.2l1.3 4 2.9-2.6 1 6.2z"/>',
  risk: '<path d="M7 1.8l5.4 9.9H1.6z" fill="none"/><path d="M7 5.5v3M7 10v.4" fill="none"/>',
  swarm: '<circle cx="4.5" cy="5" r="2"/><circle cx="9.5" cy="5" r="2"/><circle cx="7" cy="9.2" r="2"/>',
  elite: '<path d="M7 1.6l1.7 3.5 3.8.5-2.8 2.7.7 3.8L7 10.3l-3.4 1.8.7-3.8-2.8-2.7 3.8-.5z"/>',
  day: '<circle cx="7" cy="7" r="2.6"/><path d="M7 1.2v1.6M7 11.2v1.6M1.2 7h1.6M11.2 7h1.6M2.9 2.9l1.1 1.1M10 10l1.1 1.1M11.1 2.9L10 4M4 10l-1.1 1.1" fill="none"/>',
  night: '<path d="M9.6 2A4.9 4.9 0 1 0 12 9.4 4.1 4.1 0 0 1 9.6 2z"/>',
  hell: '<path d="M7 1.6c1.5 2.4 4 3.5 4 6.5a4 4 0 0 1-8 0c0-1.6.9-2.9 1.7-3.8 0 1.2.6 1.8 1.2 1.8-.3-1.7.3-3.2 1.1-4.5z"/>',
  enemy: '<path d="M3 3l8 8M11 3l-8 8" fill="none"/>',
  ally: '<path d="M7 2.2v9.6M2.2 7h9.6" fill="none"/>',
};

const FILLED_ICONS = new Set<IconKind>(['hp', 'rate', 'gold', 'boss', 'swarm', 'elite', 'day', 'night', 'hell', 'cost', 'front']);

export function svgIcon(kind: IconKind, extraClass = ''): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 14 14');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `ui-icon ui-icon-${kind}${extraClass ? ` ${extraClass}` : ''}`);
  svg.setAttribute('fill', FILLED_ICONS.has(kind) ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.4');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = ICON_PATHS[kind];
  return svg;
}

export function iconStat(kind: IconKind, value: string | number, label: string, extraClass = ''): HTMLElement {
  const wrap = document.createElement('span');
  wrap.className = `icon-stat icon-stat-${kind}${extraClass ? ` ${extraClass}` : ''}`;
  wrap.title = `${label} ${value}`;
  wrap.setAttribute('aria-label', `${label} ${value}`);
  wrap.append(svgIcon(kind));
  const val = document.createElement('span');
  val.className = 'icon-stat-val';
  val.textContent = String(value);
  wrap.append(val);
  return wrap;
}

export function iconStatRow(
  items: Array<{ kind: IconKind; value: string | number; label: string }>,
  extraClass = '',
): HTMLElement {
  const row = document.createElement('div');
  row.className = `icon-stat-row${extraClass ? ` ${extraClass}` : ''}`;
  for (const item of items) row.append(iconStat(item.kind, item.value, item.label));
  return row;
}

export function unitStatsBar(
  stats: { hp?: number; atk?: number; rate?: number; range?: number; line?: number },
  extraClass = '',
): HTMLElement {
  const items: Array<{ kind: IconKind; value: string | number; label: string }> = [];
  if (stats.hp !== undefined) items.push({ kind: 'hp', value: stats.hp, label: '生命' });
  if (stats.atk !== undefined) items.push({ kind: 'atk', value: stats.atk, label: '攻击' });
  if (stats.rate !== undefined) items.push({ kind: 'rate', value: stats.rate, label: '速率' });
  if (stats.range !== undefined) items.push({ kind: 'range', value: stats.range, label: '射程' });
  if (stats.line !== undefined) {
    items.push({ kind: stats.line === 0 ? 'front' : 'back', value: stats.line === 0 ? '前' : '后', label: '站位' });
  }
  return iconStatRow(items, `unit-stats-bar${extraClass ? ` ${extraClass}` : ''}`);
}

export function skillMetaBar(skill: Pick<SkillDef, 'cd' | 'cost' | 'castTime' | 'passive'>, extraClass = ''): HTMLElement {
  if (skill.passive) {
    const row = document.createElement('div');
    row.className = `icon-stat-row skill-meta-bar${extraClass ? ` ${extraClass}` : ''}`;
    if (skill.cd > 0) {
      row.append(iconStat('cd', skill.cd, '冷却'));
    } else {
      const badge = document.createElement('span');
      badge.className = 'icon-stat icon-stat-passive';
      badge.textContent = '常驻生效';
      row.append(badge);
    }
    return row;
  }
  const items: Array<{ kind: IconKind; value: string | number; label: string }> = [
    { kind: 'cd', value: skill.cd, label: '冷却' },
    { kind: 'cost', value: skill.cost, label: '能耗' },
  ];
  if (skill.castTime && skill.castTime > 0) items.push({ kind: 'cast', value: skill.castTime, label: '吟唱' });
  return iconStatRow(items, `skill-meta-bar${extraClass ? ` ${extraClass}` : ''}`);
}
